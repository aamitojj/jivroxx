'use strict';
// v0.12 QA round 2 (#5): one price format everywhere – "₹1,599.10" (Indian grouping, always 2 decimals, '–' when unknown).
// src/renderer/trading/ui.js has the same function as J.rupee / J.inr (renderer scripts cannot require); a test keeps them identical.
function inr(x, d = 2) { const v = Number(x); if (x == null || x === '' || !Number.isFinite(v)) return '–'; return v.toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d }); }
function rupee(x, d = 2) { const s = inr(x, d); if (s === '–') return s; return (s.startsWith('-') ? '−₹' + s.slice(1) : '₹' + s); }
/** Format an order/event time in IST. Accepts epoch ms, Date, ISO, or Kite's "YYYY-MM-DD HH:MM:SS" (IST, no zone). */
function orderTime(o) {
  const raw = o && typeof o === 'object' && !(o instanceof Date) ? (o.order_timestamp || o.exchange_update_timestamp || o.exchange_timestamp || o.placed_at || o.filled_at || o.ts) : o;
  if (raw == null || raw === '') return '–';
  if (raw instanceof Date) return Number.isFinite(raw.getTime()) ? raw.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', hour12: false }) : '–';
  if (typeof raw === 'number') return Number.isFinite(raw) && raw > 0 ? new Date(raw).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', hour12: false }) : '–';
  const t = String(raw).trim(); if (!t) return '–';
  const hasZone = /[zZ]$/.test(t) || /[+-]\d\d:?\d\d$/.test(t) || /T.*[+-]/.test(t);
  const iso = t.includes('T') ? t : t.replace(' ', 'T');
  const ms = Date.parse(hasZone ? iso : iso + '+05:30');
  return Number.isFinite(ms) ? new Date(ms).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', hour12: false }) : t;
}
module.exports = { inr, rupee, orderTime };
