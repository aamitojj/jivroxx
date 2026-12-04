'use strict';
/**
 * Zerodha Kite Connect "Connect" section helpers (pure, shared by main + tests).
 * - validateKeys(): checks the user's API key/secret and builds the secrets patch (main process only stores it, encrypted).
 * - status(): the ONLY view of the stored secrets that ever goes to a renderer – never the secret or the access token.
 * - explain(): plain-language messages for Kite / network errors.
 */
const REDIRECT_URL = 'http://127.0.0.1:5010/kite/callback';
const DEV_URL = 'https://developers.kite.trade/';
const KEEP = '__keep__';
const KEY_RE = /^[a-z0-9]{6,40}$/i;
const SECRET_RE = /^[a-z0-9]{10,64}$/i;

const GUIDE = [
  'Sign up at developers.kite.trade with your Zerodha login and create a "Kite Connect" app (paid plan for live data and orders).',
  `Set the app's Redirect URL to ${REDIRECT_URL} (copy it from here).`,
  'Register your static public IP for the app (SEBI rule for API orders) – use "Get my public IP" below.',
  'Copy the API key and API secret from the app page, paste them here, click "Save keys" and then "Connect / Login with Kite" (once a day – sessions end at ~06:00 IST).',
];

function mask(k) { k = String(k || ''); return k ? (k.length <= 5 ? k[0] + '…' : k.slice(0, 3) + '…' + k.slice(-2)) : null; }

/** @returns {{ ok: boolean, errs: string[], patch: object|null }} */
function validateKeys(input, existing = {}) {
  const errs = []; const inKey = String((input && input.apiKey) || '').trim(); const inSec = String((input && input.apiSecret) || '').trim();
  const key = inKey || existing.apiKey || '';
  if (!key) errs.push('Enter your API key (from your app page on developers.kite.trade).');
  else if (!KEY_RE.test(key)) errs.push('API key looks wrong – it is a short code of letters and digits (6–40 characters), no spaces.');
  const keepSec = !inSec || inSec === KEEP;
  if (keepSec && !existing.apiSecret) errs.push('Enter your API secret too (shown next to the API key on the app page).');
  if (!keepSec && !SECRET_RE.test(inSec)) errs.push('API secret looks wrong – it is letters and digits (10–64 characters), no spaces.');
  if (!keepSec && inSec === key) errs.push('The API secret must be different from the API key.');
  if (errs.length) return { ok: false, errs, patch: null };
  const patch = { apiKey: key }; if (!keepSec) patch.apiSecret = inSec;
  if (existing.apiKey !== key || patch.apiSecret) Object.assign(patch, { accessToken: null, expiresAt: null, expiredAt: null });
  return { ok: true, errs, patch };
}

const fmtIst = (t) => { try { return new Date(t).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }); } catch { return new Date(t).toISOString(); } };

/** Safe public status. `sec` = decrypted secrets (main only). Never includes apiSecret / accessToken. */
function status(sec, now) {
  const s = sec || {}; const hasKeys = !!(s.apiKey && s.apiSecret); const t = now == null ? Date.now() : now;
  const loggedIn = hasKeys && !!(s.accessToken && s.expiresAt > t);
  const expired = hasKeys && !loggedIn && !!((s.accessToken && s.expiresAt && s.expiresAt <= t) || s.expiredAt);
  const name = s.userName || s.userId || 'you';
  const state = loggedIn ? 'connected' : expired ? 'expired' : hasKeys ? 'keys' : 'none';
  const text = { none: 'Not set – add your Kite Connect API key and secret.', keys: 'Keys saved – click "Connect / Login with Kite".', connected: `Connected as ${name} until ~06:00 IST (${fmtIst(s.expiresAt)}).`, expired: 'Session expired – click "Connect / Login with Kite" again (Kite logins end daily at ~06:00 IST).' }[state];
  return { state, text, hasKeys, apiKeyHint: mask(s.apiKey), hasSecret: !!s.apiSecret, loggedIn, userName: s.userName || null, userId: s.userId || null, expiresAt: loggedIn ? s.expiresAt : null, loginAt: s.loginAt || null, redirectUrl: REDIRECT_URL, devUrl: DEV_URL };
}

/** Plain-language error for the Test / Login buttons. */
function explain(e) {
  const m = String((e && e.message) || e || ''); const type = (e && e.type) || ''; const st = e && e.status;
  if (/not logged in|login first/i.test(m)) return 'Not connected yet – click "Connect / Login with Kite" first.';
  if (e && e.tokenExpired || type === 'TokenException' || st === 403) return 'Your Kite session has expired or was logged out – click "Connect / Login with Kite" again.';
  if (/\bip\b|whitelist|static ip/i.test(m)) return 'Kite refused this computer\'s IP – register your current public IP as the static IP of your app in the Kite developer console.';
  if (/api_key|api key|checksum|invalid.*(key|secret)/i.test(m) || type === 'InputException') return 'Kite did not accept the API key/secret – re-copy both from developers.kite.trade and save again.';
  if (type === 'PermissionException') return 'Your Kite Connect app is not allowed to do this (check the app\'s plan/subscription).';
  if (/ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT|timed out|network/i.test(m) || type === 'NetworkException') return 'Could not reach Kite – check your internet connection and try again.';
  return 'Kite error: ' + m.slice(0, 200);
}

function parseIp(text) {
  let v = String(text || '').trim(); try { const j = JSON.parse(v); v = String(j.ip || j.query || '').trim(); } catch { /* plain text */ }
  if (/^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/.test(v)) return v;
  if (/^[0-9a-f:]{3,45}$/i.test(v) && v.includes(':')) return v;
  return null;
}

function summary(profile, margins) {
  const p = profile || {}; const eq = (margins && (margins.equity || margins)) || {}; const a = eq.available || {};
  const avail = Number(a.live_balance ?? a.cash ?? eq.net); return { userName: p.user_name || p.user_shortname || null, userId: p.user_id || null, broker: p.broker || 'ZERODHA', available: Number.isFinite(avail) ? Math.round(avail * 100) / 100 : null };
}

module.exports = { REDIRECT_URL, DEV_URL, GUIDE, KEEP, mask, validateKeys, status, explain, parseIp, summary };
