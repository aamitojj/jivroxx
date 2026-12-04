'use strict';
/**
 * Pre-open analyser. NSE pre-open: 09:00–09:08 order entry (random close in the last minute), 09:08–09:12 matching, 09:12–09:15 buffer.
 * Kite: during order entry last_price = previous close; ohlc.open carries the indicative equilibrium price (IEP).
 * NSE public JSON (/api/market-data-pre-open) carries iep, totalBuyQuantity, totalSellQuantity, finalQuantity.
 */
function row(symbol, iep, prevClose, buyQty, sellQty, iepVolume, extra = {}) {
  const gapPct = prevClose > 0 && iep > 0 ? ((iep - prevClose) / prevClose) * 100 : null;
  const ratio = sellQty > 0 ? buyQty / sellQty : (buyQty > 0 ? Infinity : null);
  return { symbol, iep, prevClose, gapPct: gapPct == null ? null : +gapPct.toFixed(2), buyQty, sellQty, imbalance: ratio == null ? null : ratio === Infinity ? Infinity : +ratio.toFixed(2), iepVolume: iepVolume || 0, iepValue: (iepVolume || 0) * (iep || 0), ...extra };
}
function fromNse(json) {
  return ((json && json.data) || []).map((d) => {
    const m = d.metadata || {}; const p = (d.detail && d.detail.preOpenMarket) || {};
    return row(String(m.symbol || '').toUpperCase(), Number(p.IEP || m.iep || m.lastPrice) || 0, Number(p.prevClose || m.previousClose) || 0, Number(p.totalBuyQuantity) || 0, Number(p.totalSellQuantity) || 0, Number(p.finalQuantity || m.finalQuantity) || 0, { series: m.series, yearHigh: m.yearHigh, yearLow: m.yearLow, source: 'NSE' });
  }).filter((r) => r.symbol);
}
/** quotes: Kite /quote response map { 'NSE:SYM': {...} } */
function fromKite(quotes) {
  return Object.entries(quotes || {}).map(([k, q]) => {
    const sym = k.split(':')[1] || k; const o = q.ohlc || {};
    const iep = Number(o.open) > 0 ? Number(o.open) : Number(q.last_price);
    return row(sym.toUpperCase(), iep, Number(o.close) || 0, Number(q.buy_quantity) || 0, Number(q.sell_quantity) || 0, Number(q.volume) || 0, { source: 'Kite', upper: q.upper_circuit_limit, lower: q.lower_circuit_limit });
  });
}
/**
 * Rank gap-ups / gap-downs. Strength = |gap%| × imbalance agreement (buy/sell for ups, sell/buy for downs, capped 5).
 * opts: {universe:Set, minIepValue (₹), minGapPct, top}
 */
function rank(rows, { universe, minIepValue = 5e5, minGapPct = 1, top = 25 } = {}) {
  const ok = rows.filter((r) => r.gapPct != null && (!universe || universe.has(r.symbol)) && r.iepValue >= minIepValue && Math.abs(r.gapPct) >= minGapPct);
  const agree = (r) => { const x = r.gapPct > 0 ? r.imbalance : (r.imbalance ? 1 / r.imbalance : Infinity); return Math.min(5, x === Infinity || x == null ? 5 : x); };
  const scored = ok.map((r) => {
    const a = agree(r); const s = +(Math.abs(r.gapPct) * a).toFixed(2);
    const why = [`${r.gapPct > 0 ? 'Gap up' : 'Gap down'} ${Math.abs(r.gapPct).toFixed(2)}% at IEP ₹${r.iep}`, `buy/sell qty ${r.imbalance === Infinity ? '∞' : r.imbalance}`, `IEP volume ${r.iepVolume}`];
    if (a < 1) why.push('order imbalance disagrees with the gap – gap may fade');
    return { ...r, strength: s, agreement: +a.toFixed(2), reasons: why };
  });
  return { gapUps: scored.filter((r) => r.gapPct > 0).sort((a, b) => b.strength - a.strength).slice(0, top), gapDowns: scored.filter((r) => r.gapPct < 0).sort((a, b) => b.strength - a.strength).slice(0, top), considered: ok.length, total: rows.length };
}
module.exports = { fromNse, fromKite, rank, row };
