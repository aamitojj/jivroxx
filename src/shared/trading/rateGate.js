'use strict';
/**
 * Order-rate gate for Kite order endpoints (place / modify / cancel share one budget).
 * A token bucket implemented as a sliding-window log, so the cap holds for ANY rolling second
 * (therefore also for every calendar second, which is how SEBI/NSE count TOPS):
 *   ≤ perSec in any 1000 ms window   (Jiv hard cap 8 < Kite/SEBI 10 orders/second)
 *   ≤ perMin in any 60 000 ms window (Jiv hard cap 300 < Kite 400/minute)
 * take() resolves when a slot is free (FIFO); it never drops or retries anything by itself.
 */
const HARD = { perSec: 8, perMin: 300 };

class RateGate {
  constructor({ perSec = HARD.perSec, perMin = HARD.perMin, now = () => Date.now(), sleep } = {}) {
    this.now = now; this.sleep = sleep || ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.set({ perSec, perMin }); this.log = []; this.queue = Promise.resolve(); this.waiting = 0;
  }
  set({ perSec, perMin } = {}) {
    if (perSec != null) this.perSec = Math.max(1, Math.min(HARD.perSec, Math.floor(Number(perSec)) || 1));
    if (perMin != null) this.perMin = Math.max(1, Math.min(HARD.perMin, Math.floor(Number(perMin)) || 1));
    return { perSec: this.perSec, perMin: this.perMin };
  }
  prune(t) { while (this.log.length && t - this.log[0] >= 60000) this.log.shift(); }
  /** ms to wait before the next slot is free (0 = now). */
  waitMs(t = this.now()) {
    this.prune(t); let w = 0;
    const inSec = this.log.filter((x) => t - x < 1000);
    if (inSec.length >= this.perSec) w = Math.max(w, inSec[inSec.length - this.perSec] + 1000 - t);
    if (this.log.length >= this.perMin) w = Math.max(w, this.log[this.log.length - this.perMin] + 60000 - t);
    return Math.max(0, Math.ceil(w));
  }
  /** Take a slot now if one is free. */
  tryTake() { const t = this.now(); if (this.waitMs(t) > 0) return false; this.log.push(t); return true; }
  /** Record an op that bypassed the gate (keeps the shared budget honest). */
  note() { this.log.push(this.now()); }
  /** Wait for a slot (FIFO) and take it. Resolves with the ms waited. */
  take() {
    const start = this.now(); this.waiting++;
    const p = this.queue.then(async () => {
      for (;;) { const w = this.waitMs(); if (w <= 0) break; await this.sleep(w); }
      this.log.push(this.now()); this.waiting--; return this.now() - start;
    });
    this.queue = p.catch(() => {}); return p;
  }
  /** Run fn as soon as the gate allows. */
  async run(fn) { await this.take(); return fn(); }
  /** Run all fns in parallel, each starting as soon as the gate gives it a slot. */
  all(fns) { return Promise.all(fns.map((fn) => this.run(fn))); }
  status() { const t = this.now(); this.prune(t); return { perSec: this.perSec, perMin: this.perMin, lastSec: this.log.filter((x) => t - x < 1000).length, lastMin: this.log.length, waiting: this.waiting }; }
}
module.exports = { RateGate, HARD };
