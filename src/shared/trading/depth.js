'use strict';
/**
 * Order-book (market depth) analytics on Kite's 5-level depth + total buy/sell quantity.
 * NOTE: Kite Connect gives only 5 aggregated levels per side (no individual orders, no participant IDs).
 */
const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
const valid = (lv) => (lv || []).filter((e) => e && e.price > 0 && e.quantity > 0);

function analyse(tick, opts = {}) {
  const wallMult = opts.wallMult || 3; const wallMinQty = opts.wallMinQty || 0;
  const bids = valid(tick.depth && tick.depth.buy); const asks = valid(tick.depth && tick.depth.sell);
  const bidQty = sum(bids, (e) => e.quantity); const askQty = sum(asks, (e) => e.quantity);
  const bestBid = bids[0] ? bids[0].price : null; const bestAsk = asks[0] ? asks[0].price : null;
  const spread = bestBid != null && bestAsk != null ? +(bestAsk - bestBid).toFixed(4) : null;
  const mid = spread != null ? (bestAsk + bestBid) / 2 : null;
  const tbq = tick.total_buy_quantity || 0; const tsq = tick.total_sell_quantity || 0;
  const all = [...bids, ...asks]; const avgLvl = all.length ? sum(all, (e) => e.quantity) / all.length : 0;
  const walls = [];
  for (const [side, lv] of [['bid', bids], ['ask', asks]]) for (const e of lv) if (e.quantity >= Math.max(wallMinQty, avgLvl * wallMult)) walls.push({ side, price: e.price, quantity: e.quantity, orders: e.orders });
  return {
    bestBid, bestAsk, spread, mid,
    spreadPct: spread != null && mid ? (spread / mid) * 100 : null,
    bidQty5: bidQty, askQty5: askQty,
    imbalance5: askQty ? bidQty / askQty : (bidQty ? Infinity : null), // >1 = more bids
    imbalanceNorm: bidQty + askQty ? (bidQty - askQty) / (bidQty + askQty) : 0, // -1..1
    buySellRatio: tsq ? tbq / tsq : (tbq ? Infinity : null),
    totalBuyQty: tbq, totalSellQty: tsq,
    walls,
    microprice: bestBid != null && bestAsk != null && bids[0].quantity + asks[0].quantity ? (bestBid * asks[0].quantity + bestAsk * bids[0].quantity) / (bids[0].quantity + asks[0].quantity) : null,
  };
}

/** Does the book have a wall (qty >= minQty) on `side` within `tolPct` % (or exact) of price? */
function hasWall(tick, side, minQty, price, tolPct = 0.1) {
  const lv = valid(side === 'bid' || side === 'buy' ? tick.depth && tick.depth.buy : tick.depth && tick.depth.sell);
  return lv.some((e) => e.quantity >= minQty && (price == null || price === '' || Math.abs(e.price - price) <= Math.max(0.0001, (Math.abs(price) * tolPct) / 100)));
}

/**
 * Per-instrument flow tracker: volume per interval (from cumulative volume), spike ratio vs average,
 * and buy-vs-sell volume delta (tick rule: trade at/above ask or uptick = buy, at/below bid or downtick = sell).
 */
class FlowTracker {
  constructor({ bucketMs = 60000, lookback = 20 } = {}) { this.bucketMs = bucketMs; this.lookback = lookback; this.s = new Map(); }
  update(t, now = t.recv_ts || Date.now()) {
    let x = this.s.get(t.instrument_token);
    if (!x) { x = { lastVol: t.volume_traded, lastPx: t.last_price, buckets: [], cur: { start: now, vol: 0 }, buyVol: 0, sellVol: 0, prevBook: null }; this.s.set(t.instrument_token, x); }
    const dv = t.volume_traded != null && x.lastVol != null ? Math.max(0, t.volume_traded - x.lastVol) : 0;
    if (dv) {
      const bb = t.depth && t.depth.buy && t.depth.buy[0] && t.depth.buy[0].price; const ba = t.depth && t.depth.sell && t.depth.sell[0] && t.depth.sell[0].price;
      let side = 0;
      if (ba && t.last_price >= ba) side = 1; else if (bb && t.last_price <= bb) side = -1; else if (t.last_price > x.lastPx) side = 1; else if (t.last_price < x.lastPx) side = -1;
      if (side > 0) x.buyVol += dv; else if (side < 0) x.sellVol += dv;
    }
    if (now - x.cur.start >= this.bucketMs) { x.buckets.push(x.cur.vol); if (x.buckets.length > this.lookback) x.buckets.shift(); x.cur = { start: now, vol: 0 }; }
    x.cur.vol += dv; x.lastVol = t.volume_traded; x.lastPx = t.last_price;
    const prev = x.prevBook; x.prevBook = t.depth || null;
    const avg = x.buckets.length ? x.buckets.reduce((a, b) => a + b, 0) / x.buckets.length : null;
    return { intervalVol: x.cur.vol, avgVol: avg, spike: avg ? x.cur.vol / avg : null, buyVol: x.buyVol, sellVol: x.sellVol, delta: x.buyVol - x.sellVol, prevDepth: prev };
  }
  get(token) { return this.s.get(token); }
}

module.exports = { analyse, hasWall, FlowTracker };
