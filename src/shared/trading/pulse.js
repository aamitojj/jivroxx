'use strict';
/**
 * Market Pulse: sector strength / rotation (from NSE allIndices), FII/DII cash flows (NSE fiidiiTradeReact),
 * one-line "why is it moving", and a bar-replay simulator (practice only – never touches the broker).
 */
const URLS = { allIndices: 'https://www.nseindia.com/api/allIndices', fiidii: 'https://www.nseindia.com/api/fiidiiTradeReact' };
const SECTORS = ['NIFTY BANK', 'NIFTY IT', 'NIFTY AUTO', 'NIFTY PHARMA', 'NIFTY FMCG', 'NIFTY METAL', 'NIFTY REALTY', 'NIFTY ENERGY', 'NIFTY PSU BANK', 'NIFTY PRIVATE BANK', 'NIFTY MEDIA', 'NIFTY FINANCIAL SERVICES', 'NIFTY OIL & GAS', 'NIFTY CONSUMER DURABLES', 'NIFTY HEALTHCARE INDEX', 'NIFTY CHEMICALS', 'NIFTY INDIA DEFENCE', 'NIFTY CAPITAL MARKETS', 'NIFTY SMALLCAP 250', 'NIFTY MIDCAP 150'];
const num = (x) => { const v = Number(String(x == null ? '' : x).replace(/[,\s]/g, '')); return Number.isFinite(v) ? v : null; };
const pctFrom = (last, ago) => (last != null && ago ? +(((last - ago) / ago) * 100).toFixed(2) : null);
function quadrant(rs, mom) { if (rs == null || mom == null) return 'unknown'; if (rs >= 0 && mom >= 0) return 'leading'; if (rs >= 0) return 'weakening'; if (mom < 0) return 'lagging'; return 'improving'; }
/** allIndices JSON → {nifty, sectors:[{name, last, d1, w1, m1, rs, mom, quadrant, adv, dec}]} sorted by d1 */
function sectors(j, names = SECTORS) {
  const rows = (j && j.data) || []; const by = new Map(rows.map((r) => [String(r.index || r.indexSymbol).toUpperCase(), r]));
  const f = (r) => { const last = num(r.last); return { last, d1: num(r.percentChange), w1: pctFrom(last, num(r.oneWeekAgoVal)), m1: num(r.perChange30d) != null ? num(r.perChange30d) : pctFrom(last, num(r.oneMonthAgoVal)), adv: num(r.advances), dec: num(r.declines) }; };
  const n = by.get('NIFTY 50') ? f(by.get('NIFTY 50')) : null; const out = [];
  for (const nm of names) { const r = by.get(nm); if (!r) continue; const x = f(r); const rs = n && x.m1 != null && n.m1 != null ? +(x.m1 - n.m1).toFixed(2) : null; const mom = n && x.w1 != null && n.w1 != null ? +(x.w1 - n.w1).toFixed(2) : null; out.push({ name: nm.replace(/^NIFTY /, ''), index: nm, ...x, rs, mom, quadrant: quadrant(rs, mom) }); }
  return { nifty: n, sectors: out.sort((a, b) => (b.d1 || 0) - (a.d1 || 0)) };
}
/** fiidiiTradeReact → {date, fii:{buy,sell,net}, dii:{…}, text} (₹ crore) */
function flows(j) {
  const rows = Array.isArray(j) ? j : (j && j.data) || []; const o = { date: null, fii: null, dii: null };
  for (const r of rows) { const c = String(r.category || ''); const v = { buy: num(r.buyValue), sell: num(r.sellValue), net: num(r.netValue) }; if (/FII|FPI/i.test(c)) o.fii = v; else if (/DII/i.test(c)) o.dii = v; o.date = o.date || r.date || null; }
  const s = (x) => (x && x.net != null ? `${x.net >= 0 ? '+' : '-'}\u20b9${Math.abs(Math.round(x.net)).toLocaleString('en-IN')} Cr` : 'n/a');
  o.text = `FII/FPI ${s(o.fii)} · DII ${s(o.dii)}${o.date ? ` (${o.date}, provisional cash market)` : ''}`;
  return o;
}
/** One line: why is this stock moving? d = {symbol, chgPct, volRatio, sector:{name,d1}, niftyD1, items:[radar/news items today]} */
function whyMoving(d) {
  const ch = d.chgPct; if (ch == null) return 'No price data yet.'; const dir = ch >= 0 ? 'up' : 'down'; const mag = `${dir} ${Math.abs(ch).toFixed(1)}%`;
  const items = (d.items || []).filter((i) => i.official !== false);
  const pickCat = (...c) => items.find((i) => c.includes(i.radarCat || i.kind) || c.includes(i.category));
  const hit = pickCat('results') || pickCat('deal') || pickCat('insider', 'sast') || pickCat('order_win', 'merger', 'fund_raising', 'regulatory', 'buyback', 'bonus', 'split', 'dividend', 'credit_rating') || items[0];
  if (hit) return `${d.symbol} ${mag}: likely “${String(hit.title).slice(0, 110)}” (${hit.source || 'filing'}).`;
  if (d.sector && d.sector.d1 != null && Math.sign(d.sector.d1) === Math.sign(ch) && Math.abs(ch - d.sector.d1) <= Math.max(1, Math.abs(d.sector.d1))) return `${d.symbol} ${mag}: moving with its sector (${d.sector.name} ${d.sector.d1 >= 0 ? '+' : ''}${d.sector.d1.toFixed(1)}%).`;
  if (d.niftyD1 != null && Math.abs(ch - d.niftyD1) < 0.6) return `${d.symbol} ${mag}: in line with the market (NIFTY ${d.niftyD1 >= 0 ? '+' : ''}${d.niftyD1.toFixed(1)}%).`;
  if ((d.volRatio || 0) >= 2) return `${d.symbol} ${mag} on ${d.volRatio.toFixed(1)}× normal volume with no exchange filing found – be careful of tips/rumours.`;
  return `${d.symbol} ${mag}: no filing or sector move found – stock-specific flow.`;
}
/** deterministic demo pulse */
function demoIndices(seed = 1) {
  const names = ['NIFTY 50', ...SECTORS.slice(0, 14)]; const data = names.map((nm, i) => { const d1 = +((Math.sin((i + 1) * 1.7 + seed) * 2.2)).toFixed(2); const last = 10000 + i * 1500; const w = Math.sin((i + 2) * 0.9 + seed) * 3; const m = Math.cos((i + 1) * 1.3 + seed) * 6; return { index: nm, last, percentChange: nm === 'NIFTY 50' ? 0.42 : d1, oneWeekAgoVal: +(last / (1 + w / 100)).toFixed(2), perChange30d: nm === 'NIFTY 50' ? 1.1 : +m.toFixed(2), advances: 5 + (i % 7), declines: 3 + (i % 5) }; });
  return { data };
}
const demoFlows = () => [{ category: 'DII **', date: '13-Oct-2026', buyValue: '14,210.55', sellValue: '11,032.10', netValue: '3,178.45' }, { category: 'FII/FPI *', date: '13-Oct-2026', buyValue: '12,980.20', sellValue: '15,104.75', netValue: '-2,124.55' }];

/** Bar replay – practice on past candles with simulated (paper) fills. Never sends anything to a broker. */
class Replay {
  constructor(candles, { start = 50, qtyCap = 100000 } = {}) { this.c = (candles || []).slice(); this.i = Math.min(Math.max(1, start), Math.max(1, this.c.length - 1)); this.orders = []; this.trades = []; this.pos = 0; this.avg = 0; this.realised = 0; this.qtyCap = qtyCap; this.seq = 0; }
  get bar() { return this.c[this.i]; }
  visible() { return this.c.slice(0, this.i + 1); }
  done() { return this.i >= this.c.length - 1; }
  place({ side, qty, type = 'MARKET', price, trigger }) {
    qty = Math.floor(Number(qty)); if (!(qty > 0) || qty > this.qtyCap) throw new Error('Bad quantity'); if (!['BUY', 'SELL'].includes(side)) throw new Error('Bad side');
    if (type === 'LIMIT' && !(price > 0)) throw new Error('Limit price needed'); if (type === 'SL-M' && !(trigger > 0)) throw new Error('Trigger needed');
    const o = { id: 'R' + ++this.seq, side, qty, type, price: price || null, trigger: trigger || null, status: 'OPEN', at: this.i }; this.orders.push(o); return o;
  }
  cancel(id) { const o = this.orders.find((x) => x.id === id && x.status === 'OPEN'); if (o) o.status = 'CANCELLED'; return !!o; }
  fill(o, px) {
    const sgn = o.side === 'BUY' ? 1 : -1; const q = sgn * o.qty; let pnl = 0;
    if (this.pos === 0 || Math.sign(this.pos) === sgn) { this.avg = (this.avg * Math.abs(this.pos) + px * o.qty) / (Math.abs(this.pos) + o.qty); this.pos += q; }
    else { const close = Math.min(Math.abs(this.pos), o.qty); pnl = close * (px - this.avg) * Math.sign(this.pos); this.realised += pnl; const rest = o.qty - close; this.pos += q; if (rest > 0) this.avg = px; else if (this.pos === 0) this.avg = 0; }
    o.status = 'COMPLETE'; o.fill = +px.toFixed(2); o.filledAt = this.i; this.trades.push({ id: o.id, side: o.side, qty: o.qty, price: o.fill, bar: this.i, t: this.c[this.i].t || this.c[this.i].ts || null, pnl: +pnl.toFixed(2) });
  }
  /** advance n bars; orders fill on the next bar's OHLC */
  step(n = 1) {
    for (let k = 0; k < n && !this.done(); k++) {
      this.i++; const b = this.c[this.i];
      for (const o of this.orders.filter((x) => x.status === 'OPEN')) {
        if (o.type === 'MARKET') this.fill(o, b.o);
        else if (o.type === 'LIMIT') { if (o.side === 'BUY' && b.l <= o.price) this.fill(o, Math.min(b.o, o.price)); else if (o.side === 'SELL' && b.h >= o.price) this.fill(o, Math.max(b.o, o.price)); }
        else if (o.type === 'SL-M') { if (o.side === 'BUY' && b.h >= o.trigger) this.fill(o, Math.max(b.o, o.trigger)); else if (o.side === 'SELL' && b.l <= o.trigger) this.fill(o, Math.min(b.o, o.trigger)); }
      }
    }
    return this.state();
  }
  state() { const b = this.bar || {}; const unreal = this.pos ? (b.c - this.avg) * this.pos : 0; return { i: this.i, total: this.c.length, bar: b, pos: this.pos, avg: +this.avg.toFixed(2), realised: +this.realised.toFixed(2), unrealised: +unreal.toFixed(2), orders: this.orders.slice(-20), trades: this.trades.slice(-50), done: this.done() }; }
}
module.exports = { URLS, SECTORS, sectors, flows, quadrant, whyMoving, demoIndices, demoFlows, Replay };
