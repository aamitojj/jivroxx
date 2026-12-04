'use strict';
/**
 * Quick-scalp backup list planner (v0.13.0 QA round 2).
 *  - YOUR list wins: exactly the symbols you typed, in your order. Nothing is ever auto-added to it. A symbol that is unknown or
 *    already a primary is dropped (with the reason); a symbol that cannot beat the charges at the sized quantity stays in your
 *    order but is flagged – it is skipped at the open with the same reason (see Scalper.nextBackup).
 *  - Auto-ranking is only used when your list is empty and "auto-rank when empty" is on. It never adds a symbol whose
 *    ₹ target cannot beat Zerodha's charges at the quantity it would be sized to (e.g. INFY ≈ ₹1525 at ₹0.50): those are
 *    filtered out and listed with why.
 * Pure: prices/lot/tick come in through lookup(sym), so it is unit-testable without the host.
 */
const S = require('./scalp');
const fo = S.failover;

const uniq = (arr) => [...new Set((arr || []).map((x) => String(x || '').toUpperCase().trim()).filter(Boolean))];
/** Can `profit` per share beat the charges at the quantity this symbol would be sized to inside the slot's risk? */
function viability({ price, tick = 0.05, lot = 1, exchange = 'NSE', side = 'BUY', profit, sl, cushionTicks = 0, riskPerTrade, notional = 0, minQty = 0, capQty = Infinity }) {
  if (!(price > 0)) return { ok: true, unknown: true, why: 'no price yet – checked again at the open' };
  const t = tick > 0 ? tick : 0.05; const slS = S.snapSl(sl, t); const prof = S.snapProfit(profit, t);
  const qty = fo.budgetQty({ budgetLeft: riskPerTrade, sl: Math.round((slS + cushionTicks * t) * 100) / 100, price, notional, lot, capQty });
  if (!(qty > 0)) return { ok: false, qty: 0, why: `not even 1 share fits the ₹${Number(riskPerTrade || 0).toFixed(2)} risk` };
  const be = S.breakEvenQty({ price, profit: prof, exchange, side: side === 'SELL' ? 'SELL' : 'BUY' });
  if (be == null) return { ok: false, qty, why: `₹${prof.toFixed(2)}/share can never beat the charges at ₹${price.toFixed(2)}` };
  if (minQty > 0 && qty < minQty) return { ok: false, qty, be, why: `${qty} shares is below your minimum of ${minQty}` };
  if (qty < be) return { ok: false, qty, be, why: `${qty} shares is below the ${be}-share break-even for ₹${prof.toFixed(2)} after charges` };
  return { ok: true, qty, be };
}
/**
 * @param {object} o
 * @param {string[]} o.own          symbols the user typed (already split)
 * @param {boolean} o.auto          auto-rank allowed when `own` is empty
 * @param {string[]} o.autoCandidates ranked candidates (pre-open board → closing → watchlist)
 * @param {string[]} o.primaries    symbols that are primaries (never a backup)
 * @param {(sym:string)=>object|null} o.lookup  → { exchange, instrument_token, tick, lot, price, why } or null when unknown
 * @param {object} o.sizing         { side, profit, sl, cushionTicks, riskPerTrade, notional, minQty, capQty }
 * @returns {{ list: object[], dropped: {symbol,why,source}[], source: 'yours'|'auto'|'none' }}
 */
function planBackups({ own = [], auto = true, autoCandidates = [], primaries = [], lookup, sizing = {}, max = fo.LIMITS.maxBackups } = {}) {
  const skip = new Set(uniq(primaries)); const mine = uniq(own); const dropped = []; const list = [];
  const source = mine.length ? 'yours' : auto ? 'auto' : 'none';
  const pool = source === 'yours' ? mine : source === 'auto' ? uniq(autoCandidates) : [];
  for (const sym of pool) {
    if (list.length >= max) break;
    if (skip.has(sym)) { if (source === 'yours') dropped.push({ symbol: sym, why: 'already one of your primary symbols', source }); continue; }
    const i = typeof lookup === 'function' ? lookup(sym) : null;
    if (!i) { if (source === 'yours') dropped.push({ symbol: sym, why: 'not in the NSE instrument list', source }); continue; }
    const v = viability({ price: i.price, tick: i.tick, lot: i.lot, exchange: i.exchange || 'NSE', ...sizing });
    if (!v.ok && source === 'auto') { dropped.push({ symbol: sym, why: v.why, source }); continue; }
    list.push({ exchange: i.exchange || 'NSE', tradingsymbol: sym, instrument_token: i.instrument_token || null, tick: i.tick || null, lot: i.lot || 1, why: i.why || (source === 'yours' ? 'your list' : 'watchlist order'), warn: !v.ok ? `will be skipped at the open: ${v.why}` : null });
  }
  return { list, dropped, source };
}
module.exports = { planBackups, viability, uniq };
