'use strict';
/** Zerodha charges calculator (rates from https://zerodha.com/charges/ as of Oct 2026). All amounts in ₹.
 *  Re-checked 2 Dec 2026 against https://zerodha.com/charges/ (Equity → Intraday): brokerage 0.03% or ₹20 per executed order
 *  (lower), STT 0.025% on the sell side, transaction charges NSE 0.00307% / BSE 0.00375%, GST 18% on brokerage + SEBI +
 *  transaction charges, SEBI ₹10 / crore, stamp duty 0.003% on the buy side – equity_intraday below matches. */
const R = {
  equity_delivery: { brok: () => 0, stt: { buy: 0.001, sell: 0.001 }, txn: { NSE: 0.0000307, BSE: 0.0000375 }, stamp: 0.00015 },
  equity_intraday: { brok: (v) => Math.min(v * 0.0003, 20), stt: { sell: 0.00025 }, txn: { NSE: 0.0000307, BSE: 0.0000375 }, stamp: 0.00003 },
  futures: { brok: (v) => Math.min(v * 0.0003, 20), stt: { sell: 0.0005 }, txn: { NSE: 0.0000183, BSE: 0 }, stamp: 0.00002 },
  options: { brok: () => 20, stt: { sell: 0.0015 }, txn: { NSE: 0.0003553, BSE: 0.000325 }, stamp: 0.00003 },
  currency_futures: { brok: (v) => Math.min(v * 0.0003, 20), stt: {}, txn: { NSE: 0.0000035, BSE: 0.0000045 }, stamp: 0.000001 },
  currency_options: { brok: () => 20, stt: {}, txn: { NSE: 0.000311, BSE: 0.00001 }, stamp: 0.000001 },
  commodity_futures: { brok: (v) => Math.min(v * 0.0003, 20), stt: { sell: 0.0001 }, txn: { MCX: 0.000021 }, stamp: 0.00002 },
  commodity_options: { brok: () => 20, stt: { sell: 0.0005 }, txn: { MCX: 0.000418 }, stamp: 0.00003 },
};
const SEBI = 10 / 1e7; const GST = 0.18; const DP = 15.34;
const round2 = (x) => Math.round(x * 100) / 100;

/**
 * @param {{segment:string, exchange?:string, buy?:number, sell?:number, qty:number, sellCount?:number}} o
 * buy/sell = price per unit (options: premium). Returns full breakdown, net P&L and breakeven points.
 */
function calc(o) {
  const r = R[o.segment]; if (!r) throw new Error('Unknown segment ' + o.segment);
  const ex = (o.exchange || (o.segment.startsWith('commodity') ? 'MCX' : 'NSE')).toUpperCase();
  const qty = Math.abs(Number(o.qty) || 0); const bv = (Number(o.buy) || 0) * qty; const sv = (Number(o.sell) || 0) * qty;
  const brokerage = (bv ? r.brok(bv) : 0) + (sv ? r.brok(sv) : 0);
  const stt = Math.round((r.stt.buy || 0) * bv + (r.stt.sell || 0) * sv);
  const txnRate = r.txn[ex] != null ? r.txn[ex] : Object.values(r.txn)[0];
  const txn = txnRate * (bv + sv);
  const sebi = SEBI * (bv + sv);
  const stamp = Math.round(r.stamp * bv);
  const gst = GST * (brokerage + sebi + txn);
  const dp = o.segment === 'equity_delivery' && sv ? DP * (o.sellCount || 1) : 0;
  const total = brokerage + stt + txn + sebi + stamp + gst + dp;
  const gross = sv && bv ? sv - bv : 0;
  return {
    turnover: round2(bv + sv), brokerage: round2(brokerage), stt: round2(stt), txn: round2(txn), sebi: round2(sebi), stamp: round2(stamp), gst: round2(gst), dp: round2(dp),
    total: round2(total), gross: round2(gross), net: round2(gross - total), pointsToBreakeven: qty ? round2(total / qty) : 0,
  };
}
const SEGMENTS = Object.keys(R);
function segmentFor(exchange, product, instrumentType) {
  const e = String(exchange || '').toUpperCase(); const it = String(instrumentType || '').toUpperCase();
  if (e === 'MCX') return it === 'CE' || it === 'PE' ? 'commodity_options' : 'commodity_futures';
  if (e === 'CDS' || e === 'BCD') return it === 'CE' || it === 'PE' ? 'currency_options' : 'currency_futures';
  if (e === 'NFO' || e === 'BFO') return it === 'CE' || it === 'PE' ? 'options' : 'futures';
  return product === 'CNC' ? 'equity_delivery' : 'equity_intraday';
}
/** Position size so that hitting the stop loses at most riskPct% of capital. */
function positionSize({ capital, riskPct, entry, stop, lot = 1, maxValuePct = 100 }) {
  const risk = (Number(capital) * Number(riskPct)) / 100; const per = Math.abs(Number(entry) - Number(stop));
  if (!(risk > 0) || !(per > 0) || !(entry > 0)) return { qty: 0, risk: 0, value: 0, rr: null };
  let qty = Math.floor(risk / per / lot) * lot;
  const maxQ = Math.floor(((capital * maxValuePct) / 100 / entry) / lot) * lot; qty = Math.max(0, Math.min(qty, maxQ));
  return { qty, riskAmount: round2(qty * per), value: round2(qty * entry), perUnitRisk: round2(per) };
}
module.exports = { calc, SEGMENTS, segmentFor, positionSize, RATES: R };
