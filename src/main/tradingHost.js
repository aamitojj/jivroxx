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
    this.seedPrices();
  }

  seedPrices() {
    for (const s of this.watchlist) {
      this.broker.setTick(`${s.exchange}:${s.tradingsymbol}`, { last_price: s.last_price });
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

  placeOrder(order) {
    const check = this.risk.check(order, { ltp: this.broker.ltp.get(`${order.exchange}:${order.tradingsymbol}`) });
    if (!check.ok) return { ok: false, reason: check.reason, code: check.code };
    const res = this.broker.place(order);
    this.risk.record(order);
    return { ok: true, ...res };
  }

  cancelOrder(id) {
    const ok = this.broker.cancel(id);
    return { ok };
  }

  // Simulate a tick for demo
  simulateTick(sym, price) {
    const full = `${sym.includes(':') ? sym : 'NSE:' + sym}`;
    const fills = this.broker.onTick(full, { last_price: price });
    return fills;
  }
}

module.exports = { TradingHost };
