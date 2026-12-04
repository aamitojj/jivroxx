'use strict';
const { PaperBroker } = require('../shared/trading/paperBroker');
const { RiskGuard } = require('../shared/trading/riskGuard');
const { Discipline } = require('../shared/trading/discipline');
const market = require('../shared/trading/market');

class TradingHost {
  constructor() {
    this.mode = 'paper';
    this.broker = new PaperBroker();
    this.risk = new RiskGuard({ maxOrderValue: 100000, maxQty: 1000, maxOrdersPerDay: 200, maxDailyLoss: 10000 });
    this.discipline = new Discipline();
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
        const delta = (Math.random() - 0.5) * last * 0.0006;
        s.last_price = +(last + delta).toFixed(2);
        if (!s.base) s.base = last;
        s.change_pct = +((s.last_price - s.base) / s.base * 100).toFixed(2);
        this.broker.onTick(key, { last_price: s.last_price });
        const h = this.history.get(key) || [];
        h.push({ t: Date.now(), p: s.last_price });
        if (h.length > 300) h.shift();
        this.history.set(key, h);
      }
      this.updateDiscipline();
      this.tickScalps();
    }, 1200);
  }

  updateDiscipline() {
    const pnl = this.broker.dayPnl();
    const action = this.discipline.onPnl(pnl);
    if (action && action.op === 'lock') {
      this.risk.kill('Discipline Lock: ' + action.reason);
    }
  }

  tickScalps() {
    for (const s of this.scalps) {
      const key = `NSE:${s.symbol}`;
      const ltp = this.broker.ltp.get(key);
      if (!ltp) continue;

      if (s.state === 'armed') {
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
          s.target = +(s.entryPrice + s.profit).toFixed(2);
          s.stop = +(s.entryPrice - s.profit).toFixed(2);
        } else {
          s.state = 'blocked';
          s.error = res.reason;
        }
        continue;
      }

      if (s.state === 'inTrade' && s.entryPrice) {
        const hitTarget = ltp >= s.target;
        const hitStop = ltp <= s.stop;
        if (hitTarget || hitStop) {
          const exitOrder = {
            exchange: 'NSE',
            tradingsymbol: s.symbol,
            transaction_type: 'SELL',
            quantity: s.qty,
            order_type: 'MARKET',
            product: 'MIS',
            validity: 'DAY',
            tag: s.id + '-exit',
          };
          const res = this.placeOrder(exitOrder);
          if (res.ok) {
            const exitPx = res.order?.average_price || ltp;
            s.exitPrice = exitPx;
            s.net = +((exitPx - s.entryPrice) * s.qty).toFixed(2);
            s.state = hitTarget ? 'target' : 'stop';
            s.closedAt = Date.now();
          }
        }
      }
    }
  }

  status() {
    const st = market.status();
    const disc = this.discipline.status();
    return {
      mode: this.mode,
      market: st.session,
      canTrade: st.canTrade && !this.risk.killed && !disc.lock,
      label: st.label,
      pnl: this.broker.dayPnl(),
      killed: this.risk.killed,
      discipline: {
        locked: !!disc.lock,
        reason: disc.lock?.reason || null,
        trades: disc.trades,
        coolUntil: disc.coolUntil,
      },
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
    const isExit = order.tag && String(order.tag).includes('-exit');
    if (!isExit) {
      const disc = this.discipline.canPlace(order);
      if (!disc.ok) return { ok: false, reason: disc.reason, code: disc.code };
    }
    const ltp = this.broker.ltp.get(`${order.exchange}:${order.tradingsymbol}`);
    const risk = this.risk.check(order, { ltp, exit: isExit });
    if (!risk.ok) return { ok: false, reason: risk.reason, code: risk.code };
    const res = this.broker.place(order);
    this.risk.record(order);
    if (!isExit) this.discipline.onEntry();
    return { ok: true, ...res };
  }

  cancelOrder(id) {
    return { ok: this.broker.cancel(id) };
  }

  kill(reason) {
    this.risk.kill(reason || 'Manual kill switch');
    return this.status();
  }

  resume() {
    this.risk.resume();
    return this.status();
  }

  getScalps() { return this.scalps; }

  addScalp(cfg) {
    const id = 'sc' + Date.now().toString(36);
    const s = {
      id,
      symbol: cfg.symbol,
      qty: cfg.qty || 10,
      profit: cfg.profit || 0.5,
      state: 'armed',
      net: 0,
      createdAt: Date.now(),
    };
    this.scalps.push(s);
    return s;
  }
}

module.exports = { TradingHost };
