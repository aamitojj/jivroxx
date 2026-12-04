'use strict';
/** Option chain helpers: build chain from Kite instruments + quotes, PCR, max pain, Black-Scholes IV/greeks. */
function chainInstruments(instruments, name, expiry) {
  const opts = instruments.filter((i) => i.name === name && (i.instrument_type === 'CE' || i.instrument_type === 'PE') && (i.exchange === 'NFO' || i.exchange === 'BFO'));
  const expiries = [...new Set(opts.map((i) => i.expiry))].filter(Boolean).sort();
  const exp = expiry || expiries[0];
  return { expiries, expiry: exp, list: opts.filter((i) => i.expiry === exp) };
}
/** quotes: { 'NFO:SYMBOL': {last_price, oi, volume, ...} } */
function build(list, quotes, spot) {
  const rows = new Map();
  for (const i of list) {
    const q = quotes[`${i.exchange}:${i.tradingsymbol}`] || {};
    const r = rows.get(i.strike) || { strike: i.strike, CE: null, PE: null }; r[i.instrument_type] = { tradingsymbol: i.tradingsymbol, ltp: q.last_price || 0, oi: q.oi || 0, volume: q.volume || 0, change: q.net_change || 0, lot: i.lot_size };
    rows.set(i.strike, r);
  }
  const arr = [...rows.values()].sort((a, b) => a.strike - b.strike);
  const ceOi = arr.reduce((s, r) => s + ((r.CE && r.CE.oi) || 0), 0); const peOi = arr.reduce((s, r) => s + ((r.PE && r.PE.oi) || 0), 0);
  const atm = spot ? arr.reduce((b, r) => (b == null || Math.abs(r.strike - spot) < Math.abs(b - spot) ? r.strike : b), null) : null;
  return { rows: arr, pcr: ceOi ? +(peOi / ceOi).toFixed(3) : null, ceOi, peOi, maxPain: maxPain(arr), atm };
}
function maxPain(rows) {
  let best = null; let bestLoss = Infinity;
  for (const k of rows) {
    let loss = 0; for (const r of rows) { if (r.CE) loss += Math.max(0, k.strike - r.strike) * r.CE.oi; if (r.PE) loss += Math.max(0, r.strike - k.strike) * r.PE.oi; }
    if (loss < bestLoss) { bestLoss = loss; best = k.strike; }
  }
  return best;
}
function ncdf(x) { const t = 1 / (1 + 0.2316419 * Math.abs(x)); const d = 0.3989423 * Math.exp((-x * x) / 2); const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return x > 0 ? 1 - p : p; }
function bs(type, S, K, T, r, v) {
  if (T <= 0 || v <= 0) return { price: Math.max(0, type === 'CE' ? S - K : K - S), delta: 0 };
  const d1 = (Math.log(S / K) + (r + (v * v) / 2) * T) / (v * Math.sqrt(T)); const d2 = d1 - v * Math.sqrt(T);
  const price = type === 'CE' ? S * ncdf(d1) - K * Math.exp(-r * T) * ncdf(d2) : K * Math.exp(-r * T) * ncdf(-d2) - S * ncdf(-d1);
  const pdf = Math.exp((-d1 * d1) / 2) / Math.sqrt(2 * Math.PI);
  return { price, delta: type === 'CE' ? ncdf(d1) : ncdf(d1) - 1, gamma: pdf / (S * v * Math.sqrt(T)), vega: (S * pdf * Math.sqrt(T)) / 100, theta: (-(S * pdf * v) / (2 * Math.sqrt(T)) - (type === 'CE' ? 1 : -1) * r * K * Math.exp(-r * T) * ncdf((type === 'CE' ? 1 : -1) * d2)) / 365 };
}
function iv(type, price, S, K, T, r = 0.065) {
  if (!(price > 0) || !(T > 0)) return null; let lo = 0.001; let hi = 5;
  for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (bs(type, S, K, T, r, m).price > price) hi = m; else lo = m; }
  return (lo + hi) / 2;
}
module.exports = { chainInstruments, build, maxPain, bs, iv };
