'use strict';
const { PaperBroker } = require('../shared/trading/paperBroker');
const { RiskGuard } = require('../shared/trading/riskGuard');
const { Discipline } = require('../shared/trading/discipline');
const market = require('../shared/trading/market');
const { KiteManager } = require('./kiteManager');

class TradingHost {
  constructor() {
    this.mode = 'paper';
    this.broker = new PaperBroker();
    this.risk = new RiskGuard({ maxOrderValue: 100000, maxQty: 1000, maxOrdersPerDay: 200, maxDailyLoss: 10000 });
    this.discipline = new Discipline();
    this.kite = new KiteManager();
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
      if (this.mode !== 'paper') return;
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

  setMode(mode) {
    if (mode === 'live' && !this.kite.isReadyForLive()) {
      return { ok: false, error: 'Connect to Kite first (save keys + set request token)' };
    }
    this.mode = mode === 'live' ? 'live' : 'paper';
    return { ok: true, mode: this.mode };
  }

  status() {
    const st = market.status();
    const disc = this.discipline.status();
    const kiteSt = this.kite.status();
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
      kite: kiteSt,
    };
  }

  getWatchlist() { return this.watchlist; }
  getPositions() { return this.broker.positions(); }
  getOrders() { return this.broker.orders(); }
  getTrades() { return this.broker.trades || []; }

  getHistory(sym) {
    const key = sym.includes(':') ? sym : `NSE:${sym}`;
    return this.history.get(key) || [];
  }

  async placeLiveOrder(order) {
    const headers = this.kite.getAuthHeaders();
    if (!headers) return { ok: false, reason: 'Not connected to Kite' };
    try {
      const body = new URLSearchParams({
        exchange: order.exchange,
        tradingsymbol: order.tradingsymbol,
        transaction_type: order.transaction_type,
        quantity: String(order.quantity),
        order_type: order.order_type,
        product: order.product || 'MIS',
        validity: order.validity || 'DAY',
      });
      if (order.price) body.set('price', String(order.price));
      if (order.trigger_price) body.set('trigger_price', String(order.trigger_price));
      if (order.tag) body.set('tag', order.tag);

      const res = await fetch('https://api.kite.trade/orders/regular', {
        method: 'POST',
        headers,
        body,
      });
      const data = await res.json();
      if (data.status !== 'success') {
        return { ok: false, reason: data.message || 'Kite order failed' };
      }
      return { ok: true, order_id: data.data?.order_id, mode: 'live' };
    } catch (e) {
      return { ok: false, reason: e.message || 'Network error' };
    }
  }

  placeOrder(order) {
    if (this.mode === 'live') {
      if (!this.kite.hasSession()) {
        return { ok: false, reason: 'Kite session expired or not connected' };
      }
      // Live path is async; return a promise-like marker for the UI
      return this.placeLiveOrder(order);
    }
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
    return { ok: true, ...res, mode: 'paper' };
  }

  modifyOrder(id, patch) {
    if (this.mode === 'live') return { ok: false, reason: 'Modify not yet wired for live' };
    return this.broker.modify(id, patch);
  }

  cancelOrder(id) {
    if (this.mode === 'live') return { ok: false, reason: 'Cancel not yet wired for live' };
    return { ok: this.broker.cancel(id) };
  }

  cancelAll() {
    if (this.mode === 'live') return { ok: false, reason: 'Cancel all not yet wired for live' };
    const open = this.broker.openOrders();
    let n = 0;
    for (const o of open) if (this.broker.cancel(o.order_id)) n++;
    return { ok: true, cancelled: n };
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

  kiteStatus() { return this.kite.status(); }
  setKiteKeys(apiKey, apiSecret) { return this.kite.setKeys(apiKey, apiSecret); }
  async kiteLogin() { return this.kite.login(); }
  async kiteSetRequestToken(token) { return this.kite.setRequestToken(token); }
}

module.exports = { TradingHost };
