'use strict';
const { PaperBroker } = require('../shared/trading/paperBroker');
const { RiskGuard } = require('../shared/trading/riskGuard');
const market = require('../shared/trading/market');

class TradingHost {
  constructor() {
    this.mode = 'paper';
    this.broker = new PaperBroker();
    this.risk = new RiskGuard({ maxOrderValue: 100000, maxQty: 1000, maxOrdersPerDay: 100, maxDailyLoss: 10000 });
    this.watchlist = [
      { exchange: 'NSE', tradingsymbol: 'NIFTY 50', last_price: 24500, change_pct: 0.12 },
      { exchange: 'NSE', tradingsymbol: 'BANKNIFTY', last_price: 51200, change_pct: -0.08 },
      { exchange: 'NSE', tradingsymbol: 'RELIANCE', last_price: 1425.5, change_pct: 0.34 },
      { exchange: 'NSE', tradingsymbol: 'INFY', last_price: 1850.2, change_pct: -0.15 },
      { exchange: 'NSE', tradingsymbol: 'TCS', last_price: 4120, change_pct: 0.22 },
    ];
    this.history = new Map();
    this.scalps = [];
    this.seedPrices();
    this.startSim();
  }

  seedPrices() {
    for (const s of this.watchlist) {
      const key = `${s.exchange}:${s.tradingsymbol}`;
      this.broker.setTick(key, { last_price: s.last_price });
      this.history.set(key, [{ t: Date.now(), p: s.last_price }]);
    }
  }

  startSim() {
    setInterval(() => {
      for (const s of this.watchlist) {
        const key = `${s.exchange}:${s.tradingsymbol}`;
        const last = s.last_price;
        const delta = (Math.random() - 0.5) * last * 0.0008;
        s.last_price = +(last + delta).toFixed(2);
        s.change_pct = +((s.last_price - (s.base || last)) / (s.base || last) * 100).toFixed(2);
        if (!s.base) s.base = last;
        this.broker.onTick(key, { last_price: s.last_price });
        const h = this.history.get(key) || [];
        h.push({ t: Date.now(), p: s.last_price });
        if (h.length > 200) h.shift();
        this.history.set(key, h);
      }
      this.tickScalps();
    }, 1500);
  }

  tickScalps() {
    for (const s of this.scalps) {
      if (s.state !== 'armed') continue;
      const key = `NSE:${s.symbol}`;
      const ltp = this.broker.ltp.get(key);
      if (!ltp) continue;
      // Simple: place entry if armed
      const order = {
        exchange: 'NSE',
        tradingsymbol: s.symbol,
        transaction_type: 'BUY',
        quantity: s.qty,
        order_type: 'MARKET',
        product: 'MIS',
        validity: 'DAY',
        tag: s.id,
      };
      const res = this.placeOrder(order);
      if (res.ok) {
        s.state = 'inTrade';
        s.entryId = res.order_id;
        s.entryPrice = res.order?.average_price || ltp;
      } else {
        s.state = 'failed';
        s.error = res.reason;
      }
    }
  }

  status() {
    const st = market.status();
    return {
      mode: this.mode,
      market: st.session,
      canTrade: st.canTrade,
      label: st.label,
      pnl: this.broker.dayPnl(),
      killed: this.risk.killed,
    };
  }

  getWatchlist() { return this.watchlist; }
  getPositions() { return this.broker.positions(); }
  getOrders() { return this.broker.orders(); }

  getHistory(sym) {
    const key = sym.includes(':') ? sym : `NSE:${sym}`;
    return this.history.get(key) || [];
  }

  placeOrder(order) {
    const ltp = this.broker.ltp.get(`${order.exchange}:${order.tradingsymbol}`);
    const check = this.risk.check(order, { ltp });
    if (!check.ok) return { ok: false, reason: check.reason, code: check.code };
    const res = this.broker.place(order);
    this.risk.record(order);
    return { ok: true, ...res };
  }

  cancelOrder(id) {
    return { ok: this.broker.cancel(id) };
  }

  getScalps() { return this.scalps; }

  addScalp(cfg) {
    const id = 'sc' + Date.now().toString(36);
    const s = { id, symbol: cfg.symbol, qty: cfg.qty || 10, profit: cfg.profit || 0.5, state: 'armed', net: 0, rounds: 0, createdAt: Date.now() };
    this.scalps.push(s);
    return s;
  }
}

module.exports = { TradingHost };
