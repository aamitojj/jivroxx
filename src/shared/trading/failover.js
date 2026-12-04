'use strict';
/**
 * v0.13 Backup trades (failover) for opening trades: pure helpers used by the Quick scalp engine (shared/trading/scalp.js).
 *
 * A slot = one armed opening trade with a ranked backup list. When the primary fails – a Kite reject (margin / circuit /
 * freeze / price band), no fill within X s, the price running Y ticks past the entry, an early stop-loss, or a pre-open gap
 * that invalidates it – the engine cancels what is left and fires the next backup at once, inside the SAME risk budget:
 *   - per trade: a backup never risks more than the primary's stop (qty × (stop + any cushion));
 *   - slot budget: your 'stop at loss ₹' when set (≥ one primary stop), else one primary stop, minus losses already booked;
 *   - the backup's qty = min(min(budget left, per-trade risk) ÷ its stop, primary notional ÷ its price) – never more money at
 *     risk per trade, never more capital (no price at arm time → never more shares than the primary);
 *   - one active position per slot; a symbol is never used by two slots at the same time;
 *   - at most `maxAttempts` entries per slot (primary included), capped at LIMITS.maxAttempts.
 * Every switch is logged with its reason. Failover places orders by itself, so it is automation under SEBI's retail algo
 * framework (same note as auto-repeat) and every order still passes Jiv's RiskGuard and pacing.
 */
const LIMITS = Object.freeze({ maxAttempts: 5, maxBackups: 8, runTicksMin: 2, runTicksMax: 50, earlySlMaxS: 600, gapMaxPctMax: 10, minQtyMax: 10000, slCushionMax: 20, slGraceMaxMs: 5000 });
const DEFAULTS = Object.freeze({ enabled: true, maxAttempts: 3, runTicks: 6, earlySlS: 60, gapMaxPct: 1.5, minQty: 0, slCushionTicks: 0, slGraceMs: 0 });
const n0 = (x) => (Number.isFinite(Number(x)) ? Number(x) : 0);
const r2 = (x) => Math.round(x * 100) / 100;

/**
 * Kite reject reason → { kind, switchable, plain }. Texts follow Zerodha's postback status_message wording.
 * switchable=false: a backup would fail the same way (session expired, kill switch, market closed, rate limit) – stop instead.
 */
function classify(msg) {
  const m = String(msg || '').trim(); const t = m.toLowerCase();
  if (!m) return { kind: 'unknown', switchable: true, plain: 'Rejected (no reason given)' };
  if (/token|session expired|incorrect `api_key`|access_token|tokenexception/.test(t)) return { kind: 'session', switchable: false, plain: 'Kite session expired – log in again (no backup would work).' };
  if (/kill switch|trading halt|discipline/.test(t)) return { kind: 'halt', switchable: false, plain: 'Trading is halted (kill switch / Discipline Lock).' };
  if (/markets? (are |is )?closed|market.*not open|not.*open yet/.test(t)) return { kind: 'closed', switchable: false, plain: 'Market not open yet.' };
  const mm = m.match(/required margin is\s*(\d[\d,]*(?:\.\d+)?)\s*but available margin is\s*(\d[\d,]*(?:\.\d+)?)/i) || m.match(/margin exceeds,?\s*required:?\s*(\d[\d,]*(?:\.\d+)?),?\s*available:?\s*(\d[\d,]*(?:\.\d+)?)/i);
  if (mm || /insufficient (funds|margin)|margin exceeds|margin shortfall/.test(t)) {
    const need = mm ? n0(mm[1].replace(/,/g, '')) : 0; const have = mm ? n0(mm[2].replace(/,/g, '')) : 0;
    return { kind: 'margin', switchable: true, plain: need ? `Not enough margin (needs ₹${need.toFixed(2)}, ₹${have.toFixed(2)} free).` : 'Not enough margin.' };
  }
  if (/circuit limit|circuit|daily range|price band|dpr/.test(t)) return { kind: 'circuit', switchable: true, plain: /upper/.test(t) ? 'Stock is at/near its upper circuit – order price outside the allowed range.' : /lower/.test(t) ? 'Stock is at/near its lower circuit – order price outside the allowed range.' : 'Order price outside the daily price band (circuit).' };
  if (/freeze/.test(t)) return { kind: 'freeze', switchable: true, plain: 'Quantity above the exchange freeze limit.' };
  if (/asm|gsm|t2t|trade to trade|not allowed for intraday|mis.*(blocked|not allowed)|ban period|is blocked/.test(t)) return { kind: 'blocked', switchable: true, plain: 'Intraday (MIS) not allowed for this stock right now (surveillance / ban).' };
  if (/tick size/.test(t)) return { kind: 'tick', switchable: true, plain: 'Price not on the tick size.' };
  // M7: anchored – "429" only as an HTTP status, never inside a price such as ₹1429.50
  if (/too many requests|rate limit|(^|\b(?:http|status|code|error)\s*:?\s*)429(?![\d.])/.test(t)) return { kind: 'rate', switchable: false, plain: 'Rate limit – the order queue retries it.' };
  if (/rms|rejected/.test(t)) return { kind: 'rms', switchable: true, plain: m.slice(0, 160) };
  return { kind: 'other', switchable: true, plain: m.slice(0, 160) };
}

/** Quantity for a backup inside the slot's budget. Returns 0 when not even one lot fits. */
function budgetQty({ budgetLeft, sl, price, notional, lot = 1, capQty = Infinity }) {
  if (!(sl > 0) || !(price > 0) || !(budgetLeft > 0)) return 0;
  let q = Math.floor(budgetLeft / sl + 1e-9); if (notional > 0) q = Math.min(q, Math.floor(notional / price + 1e-9));
  q = Math.min(q, capQty);
  const L = lot > 1 ? Math.floor(lot) : 1; return Math.max(0, Math.floor(q / L) * L);
}

/**
 * Gap check (pre-open IEP or the first print vs yesterday's close) for a planned direction.
 * Returns { ok, gapPct, why }. Invalid when |gap| > gapMaxPct, or when the gap runs against the trade by more than the stop.
 */
function gapCheck({ side, prevClose, open, sl = 0, gapMaxPct = DEFAULTS.gapMaxPct }) {
  if (!(prevClose > 0) || !(open > 0)) return { ok: true, gapPct: null, why: 'no pre-open price' };
  const g = ((open - prevClose) / prevClose) * 100; const gapPct = r2(g);
  if (Math.abs(g) > gapMaxPct) return { ok: false, gapPct, why: `gap ${gapPct > 0 ? '+' : ''}${gapPct}% is beyond your ${gapMaxPct}% limit` };
  const against = side === 'BUY' ? prevClose - open : side === 'SELL' ? open - prevClose : 0;
  if (sl > 0 && against > sl * 2) return { ok: false, gapPct, why: `opens ₹${r2(against).toFixed(2)} against a ${side} (more than 2× the ₹${sl.toFixed(2)} stop)` };
  return { ok: true, gapPct, why: `gap ${gapPct > 0 ? '+' : ''}${gapPct}% ok` };
}

/** Next backup from a ranked list: skips symbols in use, already tried or failing the gap check. */
function pickNext(backups, { tried = new Set(), inUse = new Set(), check = () => ({ ok: true }) } = {}) {
  const skipped = [];
  for (const b of backups || []) {
    const sym = String(b.tradingsymbol || '').toUpperCase(); if (!sym || tried.has(sym) || inUse.has(sym)) continue;
    const c = check(b); if (c && c.ok === false) { skipped.push({ symbol: sym, why: c.why }); continue; }
    return { backup: b, skipped };
  }
  return { backup: null, skipped };
}
function normCfg(f = {}) {
  const x = { ...DEFAULTS, ...(f || {}) };
  return {
    enabled: x.enabled !== false, maxAttempts: Math.max(1, Math.min(LIMITS.maxAttempts, Math.floor(n0(x.maxAttempts) || DEFAULTS.maxAttempts))),
    runTicks: Math.max(LIMITS.runTicksMin, Math.min(LIMITS.runTicksMax, Math.floor(n0(x.runTicks) || DEFAULTS.runTicks))),
    earlySlS: Math.max(0, Math.min(LIMITS.earlySlMaxS, Math.floor(n0(x.earlySlS)))), gapMaxPct: Math.max(0.1, Math.min(LIMITS.gapMaxPctMax, n0(x.gapMaxPct) || DEFAULTS.gapMaxPct)),
    minQty: Math.max(0, Math.min(LIMITS.minQtyMax, Math.floor(n0(x.minQty)))),
    slCushionTicks: Math.max(0, Math.min(LIMITS.slCushionMax, Math.floor(n0(x.slCushionTicks)))),
    slGraceMs: Math.max(0, Math.min(LIMITS.slGraceMaxMs, Math.floor(n0(x.slGraceMs)))),
  };
}
module.exports = { LIMITS, DEFAULTS, classify, budgetQty, gapCheck, pickNext, normCfg };
