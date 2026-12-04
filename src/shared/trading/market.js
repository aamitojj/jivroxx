'use strict';
/** Indian market calendar & session status (IST). Source: NSE circular CMTR71775 (2026 holidays), NSE pre-open & CAS pages. */
const HOLIDAYS_2026 = {
  '2026-01-26': 'Republic Day', '2026-03-03': 'Holi', '2026-03-26': 'Shri Ram Navami', '2026-03-31': 'Shri Mahavir Jayanti',
  '2026-04-03': 'Good Friday', '2026-04-14': 'Dr. Baba Saheb Ambedkar Jayanti', '2026-05-01': 'Maharashtra Day', '2026-05-28': 'Bakri Id',
  '2026-06-26': 'Muharram', '2026-09-14': 'Ganesh Chaturthi', '2026-10-02': 'Mahatma Gandhi Jayanti', '2026-10-20': 'Dussehra',
  '2026-11-10': 'Diwali-Balipratipada', '2026-11-24': 'Prakash Gurpurb Sri Guru Nanak Dev', '2026-12-25': 'Christmas',
};
const SPECIAL_SESSIONS = { '2026-11-08': 'Muhurat trading (timings per NSE circular)' };
const IST = 5.5 * 3600e3;
/** Wall-clock HH:MM:SS in IST (for the QA simulated-open caption). */
function clockIst(ms) { const t = new Date(Number(ms) + IST).toISOString(); return t.slice(11, 19); }

function ist(now = Date.now()) {
  const d = new Date((now instanceof Date ? now.getTime() : now) + IST);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), dow: d.getUTCDay(), min: d.getUTCHours() * 60 + d.getUTCMinutes(), sec: d.getUTCSeconds(), date: d.toISOString().slice(0, 10) };
}
const hm = (h, m) => h * 60 + m;
const SESSIONS = {
  equity: [['pre-open', hm(9, 0), hm(9, 15)], ['open', hm(9, 15), hm(15, 30)], ['closing', hm(15, 30), hm(15, 40)], ['post-close', hm(15, 50), hm(16, 0)]],
  fo: [['open', hm(9, 15), hm(15, 30)]],
  cds: [['open', hm(9, 0), hm(17, 0)]],
  mcx: [['open', hm(9, 0), hm(23, 30)]],
};
function kindOf(exchange) { const e = String(exchange || 'NSE').toUpperCase(); if (e === 'NFO' || e === 'BFO') return 'fo'; if (e === 'CDS' || e === 'BCD') return 'cds'; if (e === 'MCX') return 'mcx'; return 'equity'; }

function isHoliday(date, extra = {}) { return HOLIDAYS_2026[date] || extra[date] || null; }

// QA only (unpackaged build + local mock Kite + JIV_QA_MARKET_OPEN=1, switched on by the trading host): treat the market as open.
let qaOpen = false; let qaClosed = false;
function setQaMarketOpen(on) { qaOpen = !!on; if (qaOpen) { qaClosed = false; qaSim = null; } return qaOpen; }
// QA only (JIV_QA_MARKET_CLOSED=1, same gates): treat NSE/BSE/NFO as closed for the next session (AMO window open) so the
// 09:15 queue and the "waits for entry fill" rows can be tested at any hour.
function setQaMarketClosed(on) { qaClosed = !!on; if (qaClosed) { qaOpen = false; qaSim = null; } return qaClosed; }
// v0.13 QA only (JIV_QA_OPEN_IN / JIV_QA_OPEN_AT, same gates as above): a simulated opening. From setQaOpenAt() until
// `openAt` NSE is in its pre-open session and a virtual 09:00→09:15 clock runs over that span (order entry → price
// discovery → buffer, scaled), so the pre-open board, the 09:08–09:14 auto-adjust and the 09:15:00 queue can be tested at
// any hour. After openAt the market is open.
let qaSim = null; // { openAt, startAt }
function setQaOpenAt(openAt, startAt = Date.now()) { qaSim = Number(openAt) > 0 ? { openAt: Number(openAt), startAt: Math.min(Number(startAt), Number(openAt) - 1000) } : null; if (qaSim) { qaOpen = false; qaClosed = false; } return qaSim; }
/**
 * Pre-open clock: { phase: 'order-entry' 09:00–09:08 | 'discovery' 09:08–09:12 | 'buffer' 09:12–09:15 | 'open' | null,
 * msToOpen, vmin (virtual minute of the day), sim }. NSE: order entry with a random close in the last minute, then the
 * equilibrium price (IEP) is discovered and orders matched, then a buffer until the normal market opens at 09:15.
 */
function preopenClock(now = Date.now()) {
  if (qaSim) {
    const { openAt, startAt } = qaSim; const openAtClock = clockIst(openAt);
    if (now >= openAt) return { phase: 'open', msToOpen: 0, vmin: hm(9, 15), vclock: '09:15:00', sim: true, openAt, startAt, openAtClock };
    const f = Math.max(0, (now - startAt) / (openAt - startAt)); const vsec = hm(9, 0) * 60 + f * 15 * 60; const vmin = vsec / 60;
    const phase = vmin < hm(9, 8) ? 'order-entry' : vmin < hm(9, 12) ? 'discovery' : 'buffer';
    return { phase, msToOpen: openAt - now, vmin, vclock: fmt(Math.floor(vmin)) + ':' + String(Math.floor(vsec % 60)).padStart(2, '0'), sim: true, openAt, startAt, openAtClock };
  }
  const t = ist(now); const m = t.min + t.sec / 60; const st = status(now, 'NSE');
  if (st.session === 'pre-open') { const msTo = (hm(9, 15) - m) * 60e3; return { phase: m < hm(9, 8) ? 'order-entry' : m < hm(9, 12) ? 'discovery' : 'buffer', msToOpen: Math.round(msTo), vmin: m, vclock: fmt(t.min) + ':' + String(t.sec).padStart(2, '0'), sim: false }; }
  return { phase: st.session === 'open' ? 'open' : null, msToOpen: msToOpen(now), vmin: m, sim: false };
}
/** {session:'open'|'pre-open'|'closing'|'post-close'|'closed'|'holiday'|'weekend', canTrade, label} */
function status(now = Date.now(), exchange = 'NSE', extraHolidays = {}) {
  const t = ist(now); const kind = kindOf(exchange);
  if (qaSim && kind !== 'mcx') return now >= qaSim.openAt ? { session: 'open', canTrade: true, label: 'Market open (QA simulated open)', date: t.date, qa: true } : { session: 'pre-open', canTrade: true, label: 'Pre-open session (QA simulated, opens in ' + Math.ceil((qaSim.openAt - now) / 1000) + ' s)', date: t.date, qa: true };
  if (qaOpen) return { session: 'open', canTrade: true, label: 'Market open (QA override)', date: t.date, qa: true };
  if (qaClosed && kind !== 'mcx') return { session: 'closed', canTrade: false, label: 'Market closed (QA override)', date: t.date, qa: true };
  const hol = kind === 'mcx' ? null : isHoliday(t.date, extraHolidays); // MCX keeps an evening session on many holidays
  if (t.dow === 0 || t.dow === 6) return { session: 'weekend', canTrade: false, label: SPECIAL_SESSIONS[t.date] ? `Weekend – ${SPECIAL_SESSIONS[t.date]}` : 'Weekend – market closed', date: t.date };
  if (hol) return { session: 'holiday', canTrade: false, label: `Holiday: ${hol}`, date: t.date };
  for (const [name, a, b] of SESSIONS[kind]) if (t.min >= a && t.min < b) return { session: name, canTrade: name === 'open' || name === 'pre-open', label: name === 'open' ? 'Market open' : name === 'pre-open' ? 'Pre-open session (09:00–09:15)' : name === 'closing' ? 'Closing session' : 'Post-close session', date: t.date };
  return { session: 'closed', canTrade: false, label: t.min < SESSIONS[kind][0][1] ? 'Market not open yet' : 'Market closed', date: t.date };
}

/** Next 06:00 IST after `from` (Kite access_token expiry). */
function nextKiteExpiry(from = Date.now()) {
  const t = from + IST; const day = Math.floor(t / 86400e3) * 86400e3; let exp = day + 6 * 3600e3;
  if (exp <= t) exp += 86400e3;
  return exp - IST;
}

/**
 * Zerodha AMO windows (support.zerodha.com "What is AMO & its timings", Oct 2026):
 * Equity 16:00–08:58 · F&O 15:45–09:11 · CDS 17:00–08:59 · MCX 23:30–08:58 (Mar–Nov) / 23:55–08:58 (Nov–Mar).
 * No AMO place/modify/cancel 01:00–05:30. Equity MARKET/LIMIT AMOs reach the exchange at 09:00; SL/SL-M/IOC at 09:15; F&O 09:15.
 */
const AMO = { equity: [hm(16, 0), hm(8, 58)], fo: [hm(15, 45), hm(9, 11)], cds: [hm(17, 0), hm(8, 59)] };
function amoWindow(now = Date.now(), exchange = 'NSE', { orderType = 'LIMIT', validity = 'DAY' } = {}) {
  const t = ist(now); const kind = kindOf(exchange);
  if (qaClosed && kind !== 'mcx') { const late = kind === 'fo' || (kind === 'equity' && (/^SL/.test(orderType) || validity === 'IOC')); return { canPlace: true, qa: true, sendsAt: late ? '09:15' : '09:00', note: (late ? 'Sent to the exchange at 09:15' : 'Sent to the exchange at 09:00') + ' (QA: market-closed override).' }; }
  let win = AMO[kind];
  if (kind === 'mcx') win = [t.m >= 3 && t.m <= 10 ? hm(23, 30) : hm(23, 55), hm(8, 58)];
  if (t.min >= hm(1, 0) && t.min < hm(5, 30)) return { canPlace: false, reason: 'AMOs cannot be placed 01:00–05:30 (Zerodha maintenance).' };
  const inWin = t.min >= win[0] || t.min < win[1];
  const closedDay = t.dow === 0 || t.dow === 6 || (kind !== 'mcx' && isHoliday(t.date));
  if (!inWin && !closedDay) return { canPlace: false, reason: `AMO window for ${exchange} is ${fmt(win[0])}–${fmt(win[1])}.` };
  const late = kind === 'fo' || (kind === 'equity' && (/^SL/.test(orderType) || validity === 'IOC'));
  return { canPlace: true, sendsAt: late ? '09:15' : '09:00', note: late ? 'Sent to the exchange at 09:15 (normal market).' : 'Sent to the exchange at 09:00 (joins the pre-open auction).' };
}
function fmt(m) { return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; }
/** Which Kite variety to use right now: 'regular' during sessions, 'amo' in the AMO window, null if neither. */
function varietyNow(now = Date.now(), exchange = 'NSE', o = {}) {
  const st = status(now, exchange); if (st.canTrade) return { variety: 'regular', status: st };
  const a = amoWindow(now, exchange, o); return a.canPlace ? { variety: 'amo', status: st, amo: a } : { variety: null, status: st, reason: a.reason };
}
/** ms until next 09:15 IST open on a trading day (for countdowns). */
function msToOpen(now = Date.now(), exchange = 'NSE', at = hm(9, 15)) {
  if (qaOpen) return 0;
  if (qaSim) return Math.max(0, qaSim.openAt - now);
  for (let d = qaClosed ? 1 : 0; d < 10; d++) {
    const dayStart = Math.floor((now + IST) / 86400e3) * 86400e3 + d * 86400e3; const open = dayStart + at * 60e3 - IST;
    const t = ist(open); if (open <= now || t.dow === 0 || t.dow === 6 || (kindOf(exchange) !== 'mcx' && isHoliday(t.date))) continue;
    return open - now;
  }
  return null;
}

function qaState() { return { open: qaOpen, closed: qaClosed, openAt: qaSim ? qaSim.openAt : null }; }
module.exports = { setQaOpenAt, preopenClock, setQaMarketClosed, qaState, setQaMarketOpen, amoWindow, varietyNow, msToOpen, HOLIDAYS_2026, SPECIAL_SESSIONS, ist, status, isHoliday, nextKiteExpiry, kindOf, clockIst };
