'use strict';
/**
 * Pre-trade risk checks for EVERY order (paper and live): kill switch, daily-loss halt, max order value/qty,
 * max orders/day, allowed symbols, market hours, duplicate-order guard, and a rate limiter kept well under
 * SEBI's 10 orders/sec TOPS and Kite's 10/s · 400/min · 5000/day limits.
 */
const market = require('./market');
const HARD = { maxOps: 8, maxPerMin: 300, maxPerDay: 4000 }; // never exceed regardless of settings
const DEFAULTS = { maxOrderValue: 25000, maxQty: 100, maxOrdersPerDay: 20, maxDailyLoss: 2000, allowedSymbols: [], marketHoursOnly: true, dupWindowMs: 3000, maxOps: 3, maxPerMin: 60, exitMaxOps: 8 };

class RiskGuard {
  constructor(limits = {}, { now = () => Date.now() } = {}) { this.now = now; this.setLimits(limits); this.killed = false; this.halted = null; this.day = null; this.count = 0; this.recent = []; this.sigs = new Map(); }
  setLimits(l) {
    const x = { ...DEFAULTS, ...(this.limits || {}), ...(l || {}) };
    x.maxOps = Math.max(1, Math.min(HARD.maxOps, Number(x.maxOps) || 1));
    x.exitMaxOps = Math.max(1, Math.min(HARD.maxOps, Number(x.exitMaxOps) || 1));
    x.maxPerMin = Math.max(1, Math.min(HARD.maxPerMin, Number(x.maxPerMin) || 1));
    x.maxOrdersPerDay = Math.max(0, Math.min(HARD.maxPerDay, Number(x.maxOrdersPerDay) || 0));
    x.allowedSymbols = (Array.isArray(x.allowedSymbols) ? x.allowedSymbols : String(x.allowedSymbols || '').split(/[\s,]+/)).map((s) => String(s).trim().toUpperCase()).filter(Boolean);
    this.limits = x; return x;
  }
  rollDay() { const d = market.ist(this.now()).date; if (d !== this.day) { this.day = d; this.count = 0; if (this.halted && this.halted.kind === 'loss') this.halted = null; } }
  kill(reason = 'Kill switch') { this.killed = true; this.halted = { kind: 'kill', reason, at: this.now() }; }
  resume() { this.killed = false; this.halted = null; }
  /** Call with the current day P&L (realised + MTM). Halts when the loss limit is breached. */
  updatePnl(pnl) { this.rollDay(); if (this.limits.maxDailyLoss > 0 && pnl <= -Math.abs(this.limits.maxDailyLoss) && !this.halted) { this.halted = { kind: 'loss', reason: `Daily loss limit ₹${this.limits.maxDailyLoss} reached (P&L ₹${pnl.toFixed(2)})`, at: this.now() }; return true; } return false; }
  sig(o) { return [o.exchange, o.tradingsymbol, o.transaction_type, o.quantity, o.order_type, o.price || 0, o.trigger_price || 0].join('|'); }
  /** Returns {ok:true} or {ok:false, reason, code}. Does not record. `exit` orders (closing / protecting a position: target, stop, flatten) skip daily-count & value limits and pass the kill switch (it blocks new risk, never the way out) but not rate limits; they are paced at exitMaxOps (≤ HARD 8/s) instead of maxOps. */
  check(o, { ltp, exit = false, allowAfterHours = false } = {}) {
    this.rollDay(); const L = this.limits; const t = this.now();
    if (this.killed && !exit) return { ok: false, code: 'killed', reason: 'Kill switch is ON. Resume trading first.' };
    if (this.halted && !exit) return { ok: false, code: 'halted', reason: this.halted.reason };
    if (this.pre) { const r = this.pre(o, { exit }); if (r && r.ok === false) return r; } // Discipline Lock hook
    const qty = Number(o.quantity); if (!(qty > 0) || !Number.isInteger(qty)) return { ok: false, code: 'qty', reason: 'Quantity must be a positive whole number.' };
    if (!['BUY', 'SELL'].includes(o.transaction_type)) return { ok: false, code: 'side', reason: 'Side must be BUY or SELL.' };
    if (!exit && L.allowedSymbols.length && !L.allowedSymbols.includes(String(o.tradingsymbol).toUpperCase())) return { ok: false, code: 'symbol', reason: `${o.tradingsymbol} is not in your allowed-symbols list.` };
    if (!exit && qty > L.maxQty) return { ok: false, code: 'maxQty', reason: `Quantity ${qty} exceeds your max ${L.maxQty}.` };
    const px = Number(o.price) || Number(o.trigger_price) || Number(ltp) || 0;
    if (!px && o.order_type === 'MARKET') return { ok: false, code: 'noPrice', reason: 'No live price yet – cannot check order value.' };
    if (!exit && px * qty > L.maxOrderValue) return { ok: false, code: 'maxValue', reason: `Order value ₹${(px * qty).toFixed(0)} exceeds your max ₹${L.maxOrderValue}.` };
    if (!exit && this.count >= L.maxOrdersPerDay) return { ok: false, code: 'maxOrders', reason: `Max ${L.maxOrdersPerDay} orders/day reached.` };
    if (L.marketHoursOnly && !allowAfterHours) { const st = market.status(t, o.exchange); if (!st.canTrade) return { ok: false, code: 'hours', reason: `${st.label} – orders blocked (market-hours check is on).` }; }
    const s = this.sig(o); const last = this.sigs.get(s);
    if (last && t - last < L.dupWindowMs) return { ok: false, code: 'duplicate', reason: `Duplicate order blocked (same order ${Math.round((t - last) / 100) / 10}s ago).` };
    this.recent = this.recent.filter((x) => t - x < 60000);
    const lastSec = this.recent.filter((x) => t - x < 1000).length; const cap = exit ? L.exitMaxOps : L.maxOps;
    if (lastSec >= HARD.maxOps || lastSec >= cap) return { ok: false, code: 'rate', reason: `Rate limit: max ${Math.min(cap, HARD.maxOps)} ${exit ? 'exit ' : ''}orders/second.` };
    if (this.recent.length >= L.maxPerMin) return { ok: false, code: 'rate', reason: `Rate limit: max ${L.maxPerMin} orders/minute.` };
    return { ok: true };
  }
  /** Shared ops/second budget for modifies & cancels (same ≤maxOps/s as orders; protective ops use exitMaxOps; never above HARD.maxOps). */
  rateOk({ exit = false } = {}) { const t = this.now(); this.recent = this.recent.filter((x) => t - x < 60000); const n = this.recent.filter((x) => t - x < 1000).length; return n < HARD.maxOps && n < (exit ? this.limits.exitMaxOps : this.limits.maxOps) && this.recent.length < this.limits.maxPerMin; }
  recordOp() { this.recent.push(this.now()); }
  record(o) { const t = this.now(); this.rollDay(); this.count++; this.recent.push(t); this.sigs.set(this.sig(o), t); if (this.sigs.size > 500) this.sigs.delete(this.sigs.keys().next().value); }
  status() { this.rollDay(); return { killed: this.killed, halted: this.halted, ordersToday: this.count, limits: this.limits }; }
}
module.exports = { RiskGuard, DEFAULTS, HARD };
