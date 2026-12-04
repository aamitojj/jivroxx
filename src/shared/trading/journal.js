'use strict';
/** Trade journal: entries + CSV export (RFC 4180 quoting, formula-injection safe). */
const COLS = ['date', 'mode', 'exchange', 'tradingsymbol', 'side', 'quantity', 'price', 'product', 'order_type', 'source', 'order_id', 'status', 'pnl', 'charges', 'notes', 'tags'];
function cell(v) {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function toCsv(entries) { return [COLS.join(','), ...entries.map((e) => COLS.map((c) => cell(c === 'date' ? new Date(e.ts || Date.now()).toISOString() : e[c])).join(','))].join('\r\n') + '\r\n'; }
function stats(entries) {
  const closed = entries.filter((e) => typeof e.pnl === 'number');
  const wins = closed.filter((e) => e.pnl > 0); const losses = closed.filter((e) => e.pnl < 0);
  const sum = (a) => a.reduce((s, e) => s + e.pnl, 0);
  return { trades: closed.length, winRate: closed.length ? +((wins.length / closed.length) * 100).toFixed(1) : 0, net: +sum(closed).toFixed(2), avgWin: wins.length ? +(sum(wins) / wins.length).toFixed(2) : 0, avgLoss: losses.length ? +(sum(losses) / losses.length).toFixed(2) : 0 };
}
module.exports = { toCsv, stats, COLS };
