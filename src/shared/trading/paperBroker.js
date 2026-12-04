'use strict';
/** Paper (simulated) broker driven by live ticks. Same order params as Kite. Includes Zerodha charges in P&L. */
const charges = require('./charges');
const key = (o) => `${o.exchange}:${o.tradingsymbol}`;
/** Kite's order_timestamp shape: "YYYY-MM-DD HH:MM:SS" in IST. */
function kiteTs(ms) {
  const t = new Date((Number(ms) || Date.now()) + 5.5 * 3600e3).toISOString();
  return t.slice(0, 10) + ' ' + t.slice(11, 19);
}


class PaperBroker {
  constructor({ now = () => Date.now(), slippageTicks = 0, faults = null } = {}) { this.now = now; this.slip = slippageTicks; this.faults = faults; /* v0.13 QA only: (order) → null | { reject } | { slowFillMs } */ this.seq = 0; this.ordersById = new Map(); this.trades = []; this.pos = new Map(); this.ltp = new Map(); this.book = new Map(); }
  setTick(sym, tick) { this.ltp.set(sym, tick.last_price); if (tick.depth) this.book.set(sym, tick.depth); }
  bestPrice(sym, side) {
    const b = this.book.get(sym); const l = this.ltp.get(sym);
    if (b) { const lv = side === 'BUY' ? b.sell : b.buy; const e = lv && lv.find((x) => x.price > 0 && x.quantity > 0); if (e) return e.price; }
    return l;
  }
  place(o) {
    const id = 'PAPER' + String(++this.seq).padStart(6, '0'); const sym = key(o);
    const at = this.now(); const ord = { order_id: id, ...o, status: 'OPEN', placed_at: at, ts: at, order_timestamp: kiteTs(at), filled_quantity: 0, average_price: 0, paper: true };
    if (!(o.quantity > 0)) { ord.status = 'REJECTED'; ord.status_message = 'Bad quantity'; }
    const f = this.faults && ord.status === 'OPEN' ? this.faults({ ...o, ltp: this.ltp.get(sym) }) : null;
    if (f && f.reject) { ord.status = 'REJECTED'; ord.status_message = f.reject; } else if (f && f.slowFillMs) ord.slowUntil = this.now() + f.slowFillMs;
    this.ordersById.set(id, ord);
    if (ord.status === 'OPEN') {
      if (o.order_type === 'SL' || o.order_type === 'SL-M') ord.status = 'TRIGGER PENDING';
      this.tryFill(ord, sym);
    }
    return { order_id: id, order: { ...ord } };
  }
  tryFill(ord, sym) {
    const ltp = this.ltp.get(sym); if (ltp == null) return null;
    if (ord.slowUntil && this.now() < ord.slowUntil) return null;
    const buy = ord.transaction_type === 'BUY';
    if (ord.status === 'TRIGGER PENDING') {
      const trig = Number(ord.trigger_price); if (!(buy ? ltp >= trig : ltp <= trig)) return null;
      ord.status = 'OPEN'; ord.order_type_effective = ord.order_type === 'SL-M' ? 'MARKET' : 'LIMIT';
    }
    const type = ord.order_type_effective || ord.order_type; const best = this.bestPrice(sym, ord.transaction_type);
    let px = null;
    if (type === 'MARKET') px = best;
    else if (type === 'LIMIT') { const lim = Number(ord.price); if (buy ? best <= lim : best >= lim) px = buy ? Math.min(best, lim) : Math.max(best, lim); }
    if (px == null) return null;
    return this.fill(ord, px);
  }
  fill(ord, px) {
    ord.status = 'COMPLETE'; ord.filled_quantity = ord.quantity; ord.average_price = px; ord.filled_at = this.now(); ord.exchange_update_timestamp = kiteTs(ord.filled_at);
    const seg = charges.segmentFor(ord.exchange, ord.product, ord.instrument_type);
    const ch = charges.calc({ segment: seg, exchange: ord.exchange, [ord.transaction_type === 'BUY' ? 'buy' : 'sell']: px, qty: ord.quantity }).total;
    const tr = { order_id: ord.order_id, exchange: ord.exchange, tradingsymbol: ord.tradingsymbol, transaction_type: ord.transaction_type, quantity: ord.quantity, price: px, product: ord.product, charges: ch, ts: ord.filled_at, tag: ord.tag };
    this.trades.push(tr);
    const k = key(ord); const p = this.pos.get(k) || { exchange: ord.exchange, tradingsymbol: ord.tradingsymbol, product: ord.product, quantity: 0, average_price: 0, realised: 0, charges: 0, buy_value: 0, sell_value: 0 };
    const q = ord.transaction_type === 'BUY' ? ord.quantity : -ord.quantity;
    if (p.quantity === 0 || Math.sign(p.quantity) === Math.sign(q)) { p.average_price = (p.average_price * Math.abs(p.quantity) + px * Math.abs(q)) / (Math.abs(p.quantity) + Math.abs(q)); p.quantity += q; }
    else {
      const closing = Math.min(Math.abs(q), Math.abs(p.quantity)); p.realised += closing * (px - p.average_price) * Math.sign(p.quantity);
      p.quantity += q; if (p.quantity === 0) p.average_price = 0; else if (Math.sign(p.quantity) === Math.sign(q)) p.average_price = px;
    }
    p.charges += ch; if (q > 0) p.buy_value += px * ord.quantity; else p.sell_value += px * ord.quantity;
    this.pos.set(k, p);
    return tr;
  }
  /** Feed a tick; returns fills that happened. */
  onTick(sym, tick) {
    this.setTick(sym, tick); const fills = [];
    for (const o of this.ordersById.values()) if ((o.status === 'OPEN' || o.status === 'TRIGGER PENDING') && key(o) === sym) { const f = this.tryFill(o, sym); if (f) fills.push(f); }
    return fills;
  }
  /** Modify an open paper order (trigger/price/qty/order_type). Re-tries a fill at once. */
  modify(id, patch = {}) {
    const o = this.ordersById.get(id); if (!o || !['OPEN', 'TRIGGER PENDING'].includes(o.status)) return { ok: false, reason: 'Order is not open.' };
    for (const k of ['trigger_price', 'price', 'quantity', 'order_type']) if (patch[k] != null) o[k] = patch[k];
    if (patch.order_type === 'MARKET') { o.order_type_effective = 'MARKET'; if (o.status === 'TRIGGER PENDING') o.status = 'OPEN'; }
    o.modified = (o.modified || 0) + 1; const f = this.tryFill(o, key(o));
    return { ok: true, order: { ...o }, fill: f || null };
  }
  cancel(id) { const o = this.ordersById.get(id); if (!o || !['OPEN', 'TRIGGER PENDING'].includes(o.status)) return false; o.status = 'CANCELLED'; return true; }
  openOrders() { return [...this.ordersById.values()].filter((o) => o.status === 'OPEN' || o.status === 'TRIGGER PENDING'); }
  orders() { return [...this.ordersById.values()].map((o) => ({ ...o })); }
  positions() {
    return [...this.pos.values()].map((p) => {
      const l = this.ltp.get(`${p.exchange}:${p.tradingsymbol}`); const unreal = p.quantity && l != null ? p.quantity * (l - p.average_price) : 0;
      return { ...p, last_price: l, unrealised: +unreal.toFixed(2), pnl: +(p.realised + unreal - p.charges).toFixed(2) };
    });
  }
  dayPnl() { return +this.positions().reduce((s, p) => s + p.pnl, 0).toFixed(2); }
  reset() { this.ordersById.clear(); this.trades = []; this.pos.clear(); }
  toJSON() { return { seq: this.seq, orders: this.orders(), trades: this.trades, pos: [...this.pos.values()] }; }
  load(d) { if (!d) return; this.seq = d.seq || 0; for (const o of d.orders || []) this.ordersById.set(o.order_id, o); this.trades = d.trades || []; for (const p of d.pos || []) this.pos.set(`${p.exchange}:${p.tradingsymbol}`, p); }
}
module.exports = { PaperBroker };
