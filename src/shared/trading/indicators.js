'use strict';
/** Technical indicators. Inputs are plain arrays; outputs are arrays aligned to input (null until warmed up). */
function sma(v, n) {
  const out = Array(v.length).fill(null); let s = 0;
  for (let i = 0; i < v.length; i++) { s += v[i]; if (i >= n) s -= v[i - n]; if (i >= n - 1) out[i] = s / n; }
  return out;
}
function ema(v, n) {
  const out = Array(v.length).fill(null); if (v.length < n) return out;
  const k = 2 / (n + 1); let e = 0; for (let i = 0; i < n; i++) e += v[i]; e /= n; out[n - 1] = e;
  for (let i = n; i < v.length; i++) { e = v[i] * k + e * (1 - k); out[i] = e; }
  return out;
}
/** Wilder RSI */
function rsi(v, n = 14) {
  const out = Array(v.length).fill(null); if (v.length <= n) return out;
  let g = 0; let l = 0;
  for (let i = 1; i <= n; i++) { const d = v[i] - v[i - 1]; if (d >= 0) g += d; else l -= d; }
  g /= n; l /= n; out[n] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
  for (let i = n + 1; i < v.length; i++) {
    const d = v[i] - v[i - 1]; g = (g * (n - 1) + Math.max(d, 0)) / n; l = (l * (n - 1) + Math.max(-d, 0)) / n;
    out[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
  }
  return out;
}
function macd(v, fast = 12, slow = 26, signal = 9) {
  const f = ema(v, fast); const s = ema(v, slow);
  const line = v.map((_, i) => (f[i] == null || s[i] == null ? null : f[i] - s[i]));
  const start = line.findIndex((x) => x != null);
  const sig = Array(v.length).fill(null);
  if (start >= 0) { const e = ema(line.slice(start), signal); e.forEach((x, i) => { sig[start + i] = x; }); }
  return { macd: line, signal: sig, hist: line.map((x, i) => (x == null || sig[i] == null ? null : x - sig[i])) };
}
function bollinger(v, n = 20, k = 2) {
  const mid = sma(v, n); const upper = Array(v.length).fill(null); const lower = Array(v.length).fill(null);
  for (let i = n - 1; i < v.length; i++) {
    let s = 0; for (let j = i - n + 1; j <= i; j++) s += (v[j] - mid[i]) ** 2;
    const sd = Math.sqrt(s / n); upper[i] = mid[i] + k * sd; lower[i] = mid[i] - k * sd;
  }
  return { mid, upper, lower };
}
/** candles: [{time,open,high,low,close,volume}] - VWAP resets each IST calendar day */
function vwap(c) {
  const out = []; let pv = 0; let vol = 0; let day = null;
  for (const x of c) {
    const d = istDay(x.time);
    if (d !== day) { day = d; pv = 0; vol = 0; }
    const tp = (x.high + x.low + x.close) / 3; pv += tp * (x.volume || 0); vol += x.volume || 0;
    out.push(vol ? pv / vol : tp);
  }
  return out;
}
function istDay(t) { const ms = (t > 1e12 ? t : t * 1000) + 5.5 * 3600e3; return Math.floor(ms / 86400e3); }
/** Wilder ATR */
function atr(c, n = 14) {
  const tr = c.map((x, i) => (i === 0 ? x.high - x.low : Math.max(x.high - x.low, Math.abs(x.high - c[i - 1].close), Math.abs(x.low - c[i - 1].close))));
  const out = Array(c.length).fill(null); if (c.length < n) return out;
  let a = 0; for (let i = 0; i < n; i++) a += tr[i]; a /= n; out[n - 1] = a;
  for (let i = n; i < c.length; i++) { a = (a * (n - 1) + tr[i]) / n; out[i] = a; }
  return out;
}
/** Supertrend: returns {line[], dir[]} dir 1 = up (bullish), -1 = down */
function supertrend(c, n = 10, mult = 3) {
  const a = atr(c, n); const line = Array(c.length).fill(null); const dir = Array(c.length).fill(null);
  let fu = null; let fl = null; let d = 1;
  for (let i = 0; i < c.length; i++) {
    if (a[i] == null) continue;
    const hl2 = (c[i].high + c[i].low) / 2; const bu = hl2 + mult * a[i]; const bl = hl2 - mult * a[i];
    const pc = i > 0 ? c[i - 1].close : c[i].close;
    fu = fu == null || bu < fu || pc > fu ? bu : fu;
    fl = fl == null || bl > fl || pc < fl ? bl : fl;
    if (line[i - 1] == null) d = c[i].close >= hl2 ? 1 : -1;
    else if (d === 1 && c[i].close < fl) d = -1;
    else if (d === -1 && c[i].close > fu) d = 1;
    dir[i] = d; line[i] = d === 1 ? fl : fu;
  }
  return { line, dir };
}
/** true when series a crossed above (dir='above') or below b at the last index */
function crossed(a, b, dir = 'above', i = a.length - 1) {
  if (i < 1) return false;
  const bv = (s, k) => (typeof s === 'number' ? s : s[k]);
  const a0 = a[i - 1]; const a1 = a[i]; const b0 = bv(b, i - 1); const b1 = bv(b, i);
  if ([a0, a1, b0, b1].some((x) => x == null)) return false;
  return dir === 'above' ? a0 <= b0 && a1 > b1 : a0 >= b0 && a1 < b1;
}
const last = (a) => { for (let i = a.length - 1; i >= 0; i--) if (a[i] != null) return a[i]; return null; };

/** Aggregate ticks into OHLCV candles of `sec` seconds (in place on `candles`). Returns true if a new candle opened. */
function addTick(candles, price, cumVol, tsMs, sec = 60) {
  const t = Math.floor(tsMs / 1000 / sec) * sec; const lc = candles[candles.length - 1];
  if (lc && lc.time === t) { lc.high = Math.max(lc.high, price); lc.low = Math.min(lc.low, price); lc.close = price; if (cumVol != null) { lc.volume = Math.max(0, cumVol - (lc._v0 || cumVol)); } return false; }
  candles.push({ time: t, open: price, high: price, low: price, close: price, volume: 0, _v0: cumVol != null ? cumVol : 0 });
  if (candles.length > 2000) candles.shift();
  return true;
}

module.exports = { sma, ema, rsi, macd, bollinger, vwap, atr, supertrend, crossed, last, addTick, istDay };
