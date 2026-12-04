'use strict';
/**
 * Synthetic market feed (random walk with 5-level depth). Since v0.8.2 it is OFF in the shipped app: Jiv Trade shows
 * only real data (Kite / NSE public) or an honest "not connected / unavailable" state. It is switched on only for the
 * automated smoke run (deterministic screenshots) via setEnabled(true). While off, DEMO is an empty list, so every
 * code path that used to fall back to synthetic symbols/prices finds nothing.
 */
const LIST = Object.freeze([
  { instrument_token: 9000001, exchange: 'NSE', tradingsymbol: 'DEMO-RELIANCE', name: 'Demo Reliance', base: 1400, tick_size: 0.1, lot_size: 1, instrument_type: 'EQ' },
  { instrument_token: 9000002, exchange: 'NSE', tradingsymbol: 'DEMO-INFY', name: 'Demo Infosys', base: 1500, tick_size: 0.1, lot_size: 1, instrument_type: 'EQ' },
  { instrument_token: 9000003, exchange: 'NSE', tradingsymbol: 'DEMO-TCS', name: 'Demo TCS', base: 3100, tick_size: 0.1, lot_size: 1, instrument_type: 'EQ' },
  { instrument_token: 9000004, exchange: 'NSE', tradingsymbol: 'DEMO-HDFCBANK', name: 'Demo HDFC Bank', base: 950, tick_size: 0.05, lot_size: 1, instrument_type: 'EQ' },
  { instrument_token: 9000005, exchange: 'NSE', tradingsymbol: 'DEMO-SBIN', name: 'Demo SBI', base: 820, tick_size: 0.05, lot_size: 1, instrument_type: 'EQ' },
]);
let enabled = false;
const isDemoToken = (t) => Number(t) >= 9000000 && Number(t) < 9000100;
function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
class DemoFeed {
  constructor({ seed = Date.now() } = {}) { this.r = rng(seed); this.st = new Map(); }
  next(inst, now = Date.now()) {
    let s = this.st.get(inst.instrument_token);
    if (!s) { s = { ltp: inst.base, open: inst.base, high: inst.base, low: inst.base, close: inst.base * (1 + (this.r() - 0.5) * 0.02), vol: 100000 + Math.floor(this.r() * 50000), tbq: 0, tsq: 0 }; this.st.set(inst.instrument_token, s); }
    const ts = inst.tick_size || 0.05; const step = Math.round(((this.r() - 0.5) * inst.base * 0.0015) / ts) * ts;
    s.ltp = Math.max(ts, +(s.ltp + step).toFixed(2)); s.high = Math.max(s.high, s.ltp); s.low = Math.min(s.low, s.ltp);
    const tv = Math.floor(this.r() * (this.r() < 0.03 ? 20000 : 1500)); s.vol += tv;
    const lvl = (i, side) => ({ price: +(s.ltp + (side === 'b' ? -1 : 1) * ts * (i + 1)).toFixed(2), quantity: Math.floor(50 + this.r() * (this.r() < 0.05 ? 20000 : 1500)), orders: 1 + Math.floor(this.r() * 25) });
    const buy = [0, 1, 2, 3, 4].map((i) => lvl(i, 'b')); const sell = [0, 1, 2, 3, 4].map((i) => lvl(i, 's'));
    s.tbq = Math.max(1000, Math.floor((s.tbq || 200000) * (0.97 + this.r() * 0.06))); s.tsq = Math.max(1000, Math.floor((s.tsq || 200000) * (0.97 + this.r() * 0.06)));
    return { instrument_token: inst.instrument_token, tradable: true, mode: 'full', demo: true, last_price: s.ltp, last_traded_quantity: tv, average_traded_price: (s.high + s.low) / 2, volume_traded: s.vol, total_buy_quantity: s.tbq, total_sell_quantity: s.tsq, ohlc: { open: s.open, high: s.high, low: s.low, close: s.close }, change_pct: ((s.ltp - s.close) / s.close) * 100, exchange_timestamp: now, recv_ts: now, depth: { buy, sell } };
  }
  candles(inst, n = 300, sec = 60, end = Date.now()) {
    const out = []; let p = inst.base; const t0 = Math.floor(end / 1000 / sec) * sec - n * sec;
    const vol = sec >= 86400 ? 0.032 : 0.006; const drift = sec >= 86400 ? (this.r() - 0.5) * 0.004 : 0;
    for (let i = 0; i < n; i++) { const o = p; const c = +(o * (1 + drift + (this.r() - 0.5) * vol)).toFixed(2); out.push({ time: t0 + i * sec, open: o, high: +(Math.max(o, c) * (1 + this.r() * vol / 3)).toFixed(2), low: +(Math.min(o, c) * (1 - this.r() * vol / 3)).toFixed(2), close: c, volume: Math.floor((sec >= 86400 ? 200 : 1) * (1000 + this.r() * 9000)) }); p = c; }
    const cur = this.st.get(inst.instrument_token); const k = (cur ? cur.ltp : inst.base) / (p || 1);
    if (Number.isFinite(k) && k > 0) { for (const x of out) { x.open = +(x.open * k).toFixed(2); x.high = +(x.high * k).toFixed(2); x.low = +(x.low * k).toFixed(2); x.close = +(x.close * k).toFixed(2); } p = out[out.length - 1].close; }
    const s = this.st.get(inst.instrument_token); if (!s) this.st.set(inst.instrument_token, { ltp: p, open: out[0].open, high: Math.max(...out.map((x) => x.high)), low: Math.min(...out.map((x) => x.low)), close: inst.base, vol: 100000, tbq: 0, tsq: 0 });
    return out;
  }
}
module.exports = {
  get DEMO() { return enabled ? LIST : []; },
  DemoFeed, isDemoToken,
  enabled: () => enabled,
  setEnabled: (v) => { enabled = !!v; },
};
