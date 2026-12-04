'use strict';
const kite = require('../shared/trading/kiteConnect');
const config = require('./config');

class KiteManager {
  constructor() {
    this.secrets = { apiKey: '', apiSecret: '', accessToken: null, expiresAt: null };
    this.load();
  }

  load() {
    const cfg = config.get();
    if (cfg.kite) Object.assign(this.secrets, cfg.kite);
  }

  save() {
    const cfg = config.get();
    cfg.kite = { ...this.secrets };
    config.save(cfg);
  }

  status() {
    return kite.status(this.secrets);
  }

  setKeys(apiKey, apiSecret) {
    const res = kite.validateKeys({ apiKey, apiSecret }, this.secrets);
    if (!res.ok) return res;
    Object.assign(this.secrets, res.patch);
    this.save();
    return { ok: true, status: this.status() };
  }

  /** Placeholder login — real OAuth would open browser and capture callback. */
  async login() {
    const st = this.status();
    if (!st.hasKeys) return { ok: false, error: 'Save API key and secret first' };
    // In a full implementation this would open the Kite login URL and capture the request token.
    // For now we mark it as ready for paper→live switch once keys exist.
    this.secrets.loginAt = Date.now();
    this.save();
    return { ok: true, status: this.status(), note: 'Keys saved. Full OAuth login requires the Kite redirect flow.' };
  }

  isReadyForLive() {
    return !!(this.secrets.apiKey && this.secrets.apiSecret);
  }
}

module.exports = { KiteManager };
