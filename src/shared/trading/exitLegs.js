'use strict';
// v0.12 QA round 2 (#2): ONE source of truth for a position's stop-loss / target orders. The Positions row, the −/+ nudges and
// "SL → cost" all pick the same order (the newest open one) and the row lists every extra one, so the toast and the row can
// never disagree again.
const OPEN = ['OPEN', 'TRIGGER PENDING', 'AMO REQ RECEIVED'];
const isOpen = (o) => OPEN.includes(String(o.status || '').toUpperCase());
const tsOf = (o) => { const t = Date.parse(o.order_timestamp || o.exchange_timestamp || '') || Number(o.placed_at) || Number(o.ts) || 0; return t; };
const newestFirst = (a, b) => tsOf(b) - tsOf(a) || String(b.order_id).localeCompare(String(a.order_id), undefined, { numeric: true });
const keyOf = (o) => `${o.exchange || 'NSE'}:${o.tradingsymbol}:${o.product}:${o.transaction_type}`;

/** Open exit orders of one position side: { sl: [newest…], target: [newest…] }. */
function exitOrdersFor(orders, { exchange = 'NSE', tradingsymbol, product, exitSide }) {
  const mine = (orders || []).filter((o) => isOpen(o) && o.tradingsymbol === tradingsymbol && (o.exchange || 'NSE') === exchange && (!product || o.product === product) && o.transaction_type === exitSide);
  return { sl: mine.filter((o) => ['SL', 'SL-M'].includes(o.order_type)).sort(newestFirst), target: mine.filter((o) => o.order_type === 'LIMIT').sort(newestFirst) };
}
/** Map 'EX:SYM:PRODUCT:EXITSIDE' → { sl, slId, slCount, slAll, target, targetId, targetCount, targetAll } (sl/target = newest open order). */
function legsMap(orders, overrides = new Map(), now = Date.now()) {
  const groups = new Map();
  for (const o of orders || []) { if (!isOpen(o)) continue; const k = keyOf(o); (groups.get(k) || groups.set(k, []).get(k)).push(o); }
  const val = (o, f) => { const ov = overrides.get(String(o.order_id)); return ov && ov.until > now && ov.field === f ? ov.value : Number(o[f]); };
  const out = {};
  for (const [k, list] of groups) {
    const sl = list.filter((o) => ['SL', 'SL-M'].includes(o.order_type)).sort(newestFirst); const tg = list.filter((o) => o.order_type === 'LIMIT').sort(newestFirst);
    const e = {};
    if (sl.length) Object.assign(e, { sl: val(sl[0], 'trigger_price'), slId: String(sl[0].order_id), slCount: sl.length, slAll: sl.map((o) => ({ id: String(o.order_id), price: val(o, 'trigger_price'), qty: Number(o.quantity) })) });
    if (tg.length) Object.assign(e, { target: val(tg[0], 'price'), targetId: String(tg[0].order_id), targetCount: tg.length, targetAll: tg.map((o) => ({ id: String(o.order_id), price: val(o, 'price'), qty: Number(o.quantity) })) });
    out[k] = e;
  }
  return out;
}
module.exports = { exitOrdersFor, legsMap, isOpen, OPEN };
