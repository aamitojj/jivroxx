'use strict';
/**
 * Order preparation: everything that can be checked BEFORE the network hop, so a bad order is caught
 * in microseconds instead of costing a Kite round trip and a rejection.
 * - instrument meta cache (token, tick size, lot size) keyed by EXCHANGE:SYMBOL
 * - tick / lot validation and rounding, market-protection normalisation (Kite rejects 0)
 * - exit-order builder (one position → one closing order)
 * - plain-language explanations for common Kite / RMS rejections
 */
function form(o) { const p = new URLSearchParams(); for (const [k, v] of Object.entries(o || {})) { if (v == null || v === '') continue; p.append(k, typeof v === 'object' ? JSON.stringify(v) : String(v)); } return p.toString(); }

const EPS = 1e-6;
const key = (exchange, sym) => `${String(exchange || 'NSE').toUpperCase()}:${String(sym || '').toUpperCase()}`;

class InstrumentCache {
  constructor() { this.map = new Map(); this.byToken = new Map(); }
  load(list) { this.map.clear(); this.byToken.clear(); for (const i of list || []) this.add(i); return this.map.size; }
  add(i) {
    if (!i || !i.tradingsymbol) return;
    const m = { instrument_token: Number(i.instrument_token) || 0, exchange: i.exchange || 'NSE', tradingsymbol: i.tradingsymbol, tick: Number(i.tick_size) > 0 ? Number(i.tick_size) : 0.05, lot: Number(i.lot_size) > 0 ? Number(i.lot_size) : 1, segment: i.segment || '', type: i.instrument_type || '' };
    this.map.set(key(m.exchange, m.tradingsymbol), m); if (m.instrument_token) this.byToken.set(m.instrument_token, m);
  }
  get(exchange, sym) { return this.map.get(key(exchange, sym)) || null; }
  token(t) { return this.byToken.get(Number(t)) || null; }
  get size() { return this.map.size; }
}

const decimals = (x) => { const s = String(x); const i = s.indexOf('.'); return i < 0 ? 0 : s.length - i - 1; };
/** Round a price to the instrument tick. dir: 'near' | 'up' | 'down'. */
function roundTick(price, tick = 0.05, dir = 'near') {
  const p = Number(price); const t = Number(tick) > 0 ? Number(tick) : 0.05; if (!Number.isFinite(p)) return NaN;
  const n = p / t; const k = dir === 'up' ? Math.ceil(n - EPS) : dir === 'down' ? Math.floor(n + EPS) : Math.round(n);
  return +(k * t).toFixed(Math.max(2, decimals(t)));
}
const onTick = (price, tick) => Math.abs(roundTick(price, tick) - Number(price)) < EPS;

/** Kite: MARKET / SL-M need market_protection (-1 = automatic, 1..100 = %). 0 is rejected since Apr 2026. */
function normProtection(mp) { const n = Number(mp); if (!Number.isFinite(n) || n === -1 || n <= 0) return -1; return Math.min(100, Math.round(n * 100) / 100); }

/**
 * Validate an order against cached instrument meta. Returns { ok, errors[], order } where order is a
 * normalised copy (integer qty, protection set). Never changes the side/qty the user asked for.
 */
function validate(order, meta, { marketProtection = -1 } = {}) {
  const o = { ...order }; const errors = [];
  o.quantity = Number(o.quantity);
  if (!['BUY', 'SELL'].includes(o.transaction_type)) errors.push('Choose Buy or Sell.');
  if (!(o.quantity > 0) || !Number.isInteger(o.quantity)) errors.push('Quantity must be a whole number above 0.');
  if (!['MARKET', 'LIMIT', 'SL', 'SL-M'].includes(o.order_type)) errors.push('Order type must be Market, Limit, SL or SL-M.');
  // without cached instrument meta the tick/lot checks are skipped (Kite still validates) – never guess a tick size
  const tick = meta ? meta.tick : null; const lot = meta ? meta.lot : 1;
  if (lot > 1 && o.quantity % lot) errors.push(`Quantity must be a multiple of the lot size ${lot} (e.g. ${lot}, ${lot * 2}).`);
  if (['LIMIT', 'SL'].includes(o.order_type)) { const p = Number(o.price); if (!(p > 0)) errors.push('Enter a price above 0.'); else if (tick && !onTick(p, tick)) errors.push(`Price must be in steps of ₹${tick} – try ₹${roundTick(p, tick)}.`); } else delete o.price;
  if (['SL', 'SL-M'].includes(o.order_type)) { const tp = Number(o.trigger_price); if (!(tp > 0)) errors.push('Enter a trigger price above 0.'); else if (tick && !onTick(tp, tick)) errors.push(`Trigger price must be in steps of ₹${tick} – try ₹${roundTick(tp, tick)}.`); } else delete o.trigger_price;
  if (o.order_type === 'SL' && Number(o.price) > 0 && Number(o.trigger_price) > 0) {
    if (o.transaction_type === 'BUY' && Number(o.price) < Number(o.trigger_price)) errors.push('For a stop-loss BUY the limit price must be at or above the trigger price.');
    if (o.transaction_type === 'SELL' && Number(o.price) > Number(o.trigger_price)) errors.push('For a stop-loss SELL the limit price must be at or below the trigger price.');
  }
  if (o.order_type === 'MARKET' || o.order_type === 'SL-M') o.market_protection = normProtection(o.market_protection != null ? o.market_protection : marketProtection); else delete o.market_protection;
  return { ok: !errors.length, errors, order: o };
}

/**
 * Closing order for one net position. how: 'market' (MARKET + market protection) or 'limit'
 * (marketable LIMIT at LTP ± limitPct, rounded to tick in the safe direction).
 */
function exitOrder(p, { how = 'market', limitPct = 0.5, marketProtection = -1, tag = 'jivexit', meta = null } = {}) {
  const q = Number(p.quantity); if (!q) return null;
  const side = q > 0 ? 'SELL' : 'BUY';
  const o = { exchange: p.exchange || 'NSE', tradingsymbol: p.tradingsymbol, transaction_type: side, quantity: Math.abs(q), product: p.product, validity: 'DAY', tag };
  const ltp = Number(p.last_price);
  if (how === 'limit' && ltp > 0) {
    const tick = meta ? meta.tick : 0.05; const pct = Math.max(0.05, Math.min(5, Number(limitPct) || 0.5)) / 100;
    o.order_type = 'LIMIT'; o.price = side === 'SELL' ? roundTick(ltp * (1 - pct), tick, 'down') : roundTick(ltp * (1 + pct), tick, 'up');
  } else { o.order_type = 'MARKET'; o.market_protection = normProtection(marketProtection); }
  return o;
}

/** Prebuilt form body (x-www-form-urlencoded) — encoded once, sent as-is. */
function prebuild(order) { return form(order); }

/** Plain-language explanation for a Kite / RMS error message. Keeps the original for the audit. */
const PLAIN = [
  [/static ip|ip (address )?(is )?not (whitelisted|allowed|registered)|unregistered ip/i, 'Zerodha rejected the order because it did not come from your whitelisted static IP. Add this PC\'s static IP in the Kite Connect developer dashboard (Profile → IP Whitelist).'],
  [/too many requests|rate limit|429|maximum allowed order requests/i, 'Too many order requests in a short time (Kite allows 10/second, 400/minute). Wait a second and try again.'],
  [/insufficient (funds|margin)|margin exceeds|margin shortfall|rms:.*margin/i, 'Not enough funds/margin in your Zerodha account for this order.'],
  [/markets? (are|is) closed|market.*not open|outside.*market hours|after market order/i, 'The market is closed for this order right now. Use AMO, or queue it for the open.'],
  [/tick size|multiple of tick/i, 'The price is not in valid steps (tick size) for this instrument.'],
  [/lot size|multiple of.*lot/i, 'The quantity must be a multiple of the lot size.'],
  [/trigger price.*(higher|lower|greater|less)/i, 'The stop-loss trigger is on the wrong side of the current price (BUY stop above LTP, SELL stop below LTP).'],
  [/circuit|price band|outside.*range|lpp/i, 'The price is outside today\'s allowed price band (circuit / limit-price protection).'],
  [/market protection/i, 'Market orders need market protection (Jiv uses automatic protection by default).'],
  [/token|session|403|relogin|re-login/i, 'Your Kite session has expired. Log in to Kite again.'],
  [/maximum.*modif|25 modif/i, 'Kite allows at most 25 modifications per order. Cancel it and place a new one.'],
  [/timed out|timeout|econnreset|enotfound|eai_again|socket hang up|network/i, 'The connection to Zerodha failed. Check the Orders tab before retrying – the order may or may not have reached Zerodha.'],
];
function plainError(msg) { const m = String(msg || ''); for (const [re, txt] of PLAIN) if (re.test(m)) return txt; return m || 'The order was not accepted.'; }

module.exports = { InstrumentCache, roundTick, onTick, normProtection, validate, exitOrder, prebuild, plainError, key };
