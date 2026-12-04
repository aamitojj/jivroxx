'use strict';
/**
 * Automatic Discipline Lock (works INSIDE Jiv only – it cannot toggle Zerodha's account-level kill switch,
 * which has no Kite Connect API; use Console ▸ Account ▸ Kill switch for that).
 *
 * - Daily loss / profit limits, max trades/day and the loss-streak cool-down can be set freely before 09:15 IST.
 *   From 09:15 until the next session they can only be TIGHTENED (lowered), never raised or switched off.
 * - When net MTM (after estimated charges) stays past a limit for `breachMs` (5 s), the lock fires once:
 *   the host cancels open orders, squares off at market (with market protection) and blocks new entries in Jiv
 *   until the next trading session. Exits (square-off) are always allowed.
 * - Profit lock: once day P&L reaches `trailActivate`, a floor trails the peak (giveback %); falling to it locks.
 * - Cool-down after N consecutive losing trades; averaging-down warning; revenge-trade prompt after a loss.
 */
const market = require('./market');
const OPEN_MIN = 9 * 60 + 15;
const DEFAULTS = { maxLoss: 0, maxProfit: 0, maxTrades: 0, coolLosses: 0, coolMin: 15, trailActivate: 0, trailGivebackPct: 30, revengeMin: 10, breachMs: 5000 };
const TIGHT = { maxLoss: 'lower', maxProfit: 'lower', maxTrades: 'lower', coolLosses: 'lower', coolMin: 'higher', trailActivate: 'lower', trailGivebackPct: 'lower', revengeMin: 'higher' };

function isTradingDay(date) { const d = new Date(date + 'T00:00:00Z').getUTCDay(); return d !== 0 && d !== 6 && !market.isHoliday(date); }
/** The session a moment belongs to: before 09:15 on a trading day → that day ("pre-session"); later → that day; non-trading day → next trading day. */
function sessionOf(now) {
  const x = market.ist(now);
  if (isTradingDay(x.date)) return { date: x.date, started: x.min >= OPEN_MIN };
  return { date: nextTradingDay(x.date), started: false };
}
function nextTradingDay(date) { let t = Date.parse(date + 'T00:00:00Z'); for (let i = 0; i < 15; i++) { t += 86400e3; const d = new Date(t).toISOString().slice(0, 10); if (isTradingDay(d)) return d; } return null; }

class Discipline {
  constructor(saved = {}, { now = () => Date.now() } = {}) {
    this.now = now; const s = saved || {};
    this.limits = { ...DEFAULTS, ...(s.limits || {}) }; this.day = s.day || null; this.lock = s.lock || null;
    this.trades = s.trades || 0; this.streak = s.streak || 0; this.coolUntil = s.coolUntil || 0; this.peak = s.peak || 0;
    this.lastLossAt = s.lastLossAt || 0; this.breach = null; this.history = s.history || [];
    this.roll();
  }
  /** New session → unlock, reset counters. A lock always lasts until the NEXT session. */
  roll() {
    const ses = sessionOf(this.now());
    if (this.day !== ses.date) {
      const prev = this.day; this.day = ses.date; this.trades = 0; this.streak = 0; this.coolUntil = 0; this.peak = 0; this.breach = null; this.lastLossAt = 0;
      if (this.lock && this.lock.until && this.lock.until <= ses.date) { this.history.push({ ...this.lock, released: this.now() }); this.history = this.history.slice(-30); this.lock = null; }
      return prev !== null;
    }
    return false;
  }
  frozen() { const ses = sessionOf(this.now()); return ses.started; }
  /** Change limits. Before 09:15 anything goes; afterwards only tighter values. Returns {ok, limits, refused:[...]}. */
  setLimits(patch = {}) {
    this.roll(); const frozen = this.frozen(); const refused = []; const next = { ...this.limits };
    for (const [k, v0] of Object.entries(patch)) {
      if (!(k in DEFAULTS) || k === 'breachMs') continue; const v = Math.max(0, Number(v0) || 0); const cur = this.limits[k];
      if (frozen) {
        const dir = TIGHT[k];
        const tighter = dir === 'lower' ? (cur === 0 ? true : v > 0 && v <= cur) : v >= cur; // switching an OFF (0) limit ON is always allowed
        if (!tighter) { refused.push({ key: k, from: cur, to: v, reason: `${k} can only be tightened after 09:15 – it unlocks at the next session (${nextTradingDay(this.day)}).` }); continue; }
      }
      next[k] = v;
    }
    this.limits = next; if (!frozen) this.limitsSetAt = this.now();
    return { ok: !refused.length, limits: this.limits, refused, frozen };
  }
  /** Feed net MTM (after charges). Returns an action {op:'lock', reason, pnl} once, or null. */
  onPnl(net) {
    this.roll(); if (this.lock) return null; const L = this.limits; const t = this.now();
    if (net > this.peak) this.peak = net;
    let why = null;
    if (L.maxLoss > 0 && net <= -L.maxLoss) why = `Daily loss limit ₹${L.maxLoss} hit (net MTM ₹${net.toFixed(2)})`;
    else if (L.maxProfit > 0 && net >= L.maxProfit) why = `Daily profit target ₹${L.maxProfit} reached (net MTM ₹${net.toFixed(2)}) – locking in the day`;
    else if (L.trailActivate > 0 && this.peak >= L.trailActivate) { const floor = this.peak * (1 - L.trailGivebackPct / 100); if (net <= floor) why = `Profit lock: P&L fell from peak ₹${this.peak.toFixed(0)} to ₹${net.toFixed(2)} (floor ₹${floor.toFixed(0)})`; }
    if (!why) { this.breach = null; return null; }
    if (!this.breach) { this.breach = { since: t, why }; return null; }
    if (t - this.breach.since < L.breachMs) return null;
    this.lock = { reason: why, at: t, pnl: net, until: nextTradingDay(this.day) }; this.breach = null;
    return { op: 'lock', reason: why, pnl: net, until: this.lock.until };
  }
  floor() { const L = this.limits; return L.trailActivate > 0 && this.peak >= L.trailActivate ? +(this.peak * (1 - L.trailGivebackPct / 100)).toFixed(2) : null; }
  /** Can a NEW order be placed? exits (reducing a position) are always allowed. */
  canPlace(o, { exit = false } = {}) {
    this.roll(); if (exit) return { ok: true }; const L = this.limits; const t = this.now();
    if (this.lock) return { ok: false, code: 'discipline', reason: `Discipline Lock is ON until the next session (${this.lock.until}): ${this.lock.reason}. Exits are still allowed.` };
    if (this.coolUntil > t) return { ok: false, code: 'cooldown', reason: `Cool-down after ${L.coolLosses} losses in a row – new entries allowed in ${Math.ceil((this.coolUntil - t) / 60000)} min.` };
    if (L.maxTrades > 0 && this.trades >= L.maxTrades) return { ok: false, code: 'maxTrades', reason: `Max ${L.maxTrades} trades/day reached (Discipline).` };
    return { ok: true };
  }
  onEntry() { this.roll(); this.trades++; }
  /** A round-trip closed with this P&L. */
  onTradeClosed(pnl) {
    this.roll(); const L = this.limits;
    if (pnl < 0) { this.streak++; this.lastLossAt = this.now(); if (L.coolLosses > 0 && this.streak >= L.coolLosses) { this.coolUntil = this.now() + L.coolMin * 60000; this.streak = 0; return { op: 'cooldown', until: this.coolUntil }; } } else if (pnl > 0) this.streak = 0;
    return null;
  }
  /** Warnings before an entry: averaging down a loser, revenge trading right after a loss. */
  warnings(o, { position } = {}) {
    const w = []; const p = position;
    if (p && p.quantity) {
      const sameSide = (o.transaction_type === 'BUY' && p.quantity > 0) || (o.transaction_type === 'SELL' && p.quantity < 0);
      const losing = p.last_price != null && (p.quantity > 0 ? p.last_price < p.average_price : p.last_price > p.average_price);
      if (sameSide && losing) w.push({ code: 'averaging', text: `You are adding to a LOSING ${o.tradingsymbol} position (avg ₹${Number(p.average_price).toFixed(2)}, LTP ₹${p.last_price}). Averaging down is how small losses become big ones.` });
    }
    if (this.lastLossAt && this.now() - this.lastLossAt < this.limits.revengeMin * 60000) w.push({ code: 'revenge', text: `Your last trade was a loss ${Math.round((this.now() - this.lastLossAt) / 60000)} min ago. Is this trade planned, or a revenge trade? Tag it to continue.`, needsTag: true });
    return w;
  }
  status() { this.roll(); const t = this.now(); return { limits: this.limits, frozen: this.frozen(), day: this.day, nextSession: nextTradingDay(this.day), lock: this.lock, trades: this.trades, streak: this.streak, coolUntil: this.coolUntil > t ? this.coolUntil : 0, peak: this.peak, floor: this.floor(), breach: this.breach, note: 'Works inside Jiv only – it cannot switch on Zerodha\'s account kill switch (no API). Orders placed in Kite web/app are not blocked.' }; }
  toJSON() { return { limits: this.limits, day: this.day, lock: this.lock, trades: this.trades, streak: this.streak, coolUntil: this.coolUntil, peak: this.peak, lastLossAt: this.lastLossAt, history: this.history }; }
}
/** Net MTM after estimated charges for Kite positions (Kite's pnl excludes charges). */
function netMtm(positions, estCharges) { let g = 0; let c = 0; for (const p of positions || []) { g += Number(p.pnl) || 0; c += estCharges ? estCharges(p) : 0; } return +(g - c).toFixed(2); }
module.exports = { Discipline, DEFAULTS, sessionOf, nextTradingDay, isTradingDay, netMtm };
