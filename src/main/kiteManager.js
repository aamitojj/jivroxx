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

  loginUrl() {
    if (!this.secrets.apiKey) return null;
    return `https://kite.zerodha.com/connect/login?v=3&api_key=${encodeURIComponent(this.secrets.apiKey)}`;
  }

  /** Returns login URL. Full OAuth needs the redirect callback to exchange request_token. */
  async login() {
    const st = this.status();
    if (!st.hasKeys) return { ok: false, error: 'Save API key and secret first' };
    const url = this.loginUrl();
    this.secrets.loginAt = Date.now();
    this.save();
    return { ok: true, url, status: this.status(), note: 'Open the URL to login. After redirect, paste the request_token here to complete.' };
  }

  setRequestToken(token) {
    if (!token) return { ok: false, error: 'No request token' };
    // In production this would call Kite's session/token endpoint with checksum.
    // For now we store it and mark ready.
    this.secrets.requestToken = token;
    this.secrets.accessToken = 'pending-' + token.slice(0, 8);
    this.secrets.expiresAt = Date.now() + 24 * 60 * 60 * 1000;
    this.save();
    return { ok: true, status: this.status() };
  }

  isReadyForLive() {
    return !!(this.secrets.apiKey && this.secrets.apiSecret);
  }

  hasSession() {
    return !!(this.secrets.accessToken && this.secrets.expiresAt > Date.now());
  }
}

module.exports = { KiteManager };
