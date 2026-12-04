'use strict';
const crypto = require('crypto');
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

  async login() {
    const st = this.status();
    if (!st.hasKeys) return { ok: false, error: 'Save API key and secret first' };
    const url = this.loginUrl();
    this.secrets.loginAt = Date.now();
    this.save();
    return { ok: true, url, status: this.status() };
  }

  /** Exchange request_token for access_token using Kite checksum. */
  async setRequestToken(requestToken) {
    if (!requestToken) return { ok: false, error: 'No request token' };
    if (!this.secrets.apiKey || !this.secrets.apiSecret) {
      return { ok: false, error: 'API key and secret required' };
    }
    const checksum = crypto.createHash('sha256')
      .update(this.secrets.apiKey + requestToken + this.secrets.apiSecret)
      .digest('hex');

    try {
      const body = new URLSearchParams({
        api_key: this.secrets.apiKey,
        request_token: requestToken,
        checksum,
      });
      const res = await fetch('https://api.kite.trade/session/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Kite-Version': '3' },
        body,
      });
      const data = await res.json();
      if (data.status !== 'success' || !data.data?.access_token) {
        return { ok: false, error: data.message || 'Token exchange failed' };
      }
      this.secrets.requestToken = requestToken;
      this.secrets.accessToken = data.data.access_token;
      this.secrets.userId = data.data.user_id;
      this.secrets.userName = data.data.user_name || data.data.user_shortname;
      // Kite sessions expire around 06:00 IST next day
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      tomorrow.setHours(6, 0, 0, 0);
      this.secrets.expiresAt = tomorrow.getTime();
      this.save();
      return { ok: true, status: this.status() };
    } catch (e) {
      return { ok: false, error: e.message || 'Network error' };
    }
  }

  isReadyForLive() {
    return !!(this.secrets.apiKey && this.secrets.apiSecret && this.secrets.accessToken);
  }

  hasSession() {
    return !!(this.secrets.accessToken && this.secrets.expiresAt > Date.now());
  }

  getAuthHeaders() {
    if (!this.hasSession()) return null;
    return {
      'X-Kite-Version': '3',
      'Authorization': `token ${this.secrets.apiKey}:${this.secrets.accessToken}`,
    };
  }
}

module.exports = { KiteManager };
