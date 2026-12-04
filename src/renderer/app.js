'use strict';

let currentSym = 'RELIANCE';
const canvas = document.getElementById('chart');
const ctx = canvas ? canvas.getContext('2d') : null;

function tickClock() {
  const el = document.getElementById('clock');
  if (el) el.textContent = new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour12: false });
}

function rupee(n) {
  if (n == null || !Number.isFinite(n)) return '–';
  const s = Math.abs(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (n < 0 ? '−₹' : '₹') + s;
}

function sma(values, n) {
  const out = Array(values.length).fill(null);
  let s = 0;
  for (let i = 0; i < values.length; i++) {
    s += values[i];
    if (i >= n) s -= values[i - n];
    if (i >= n - 1) out[i] = s / n;
  }
  return out;
}

function rsi(values, n = 14) {
  if (values.length <= n) return null;
  let g = 0, l = 0;
  for (let i = values.length - n; i < values.length; i++) {
    const d = values[i] - values[i - 1];
    if (d >= 0) g += d; else l -= d;
  }
  g /= n; l /= n;
  return l === 0 ? 100 : 100 - 100 / (1 + g / l);
}

function supertrend(prices, n = 10, mult = 3) {
  if (prices.length < n) return [];
  const atr = [];
  for (let i = 0; i < prices.length; i++) {
    if (i < n) { atr.push(null); continue; }
    let sum = 0;
    for (let j = i - n + 1; j <= i; j++) sum += Math.abs(prices[j] - prices[j - 1]);
    atr.push(sum / n);
  }
  const line = Array(prices.length).fill(null);
  let dir = 1, fu = null, fl = null;
  for (let i = n; i < prices.length; i++) {
    const hl2 = prices[i];
    const bu = hl2 + mult * atr[i];
    const bl = hl2 - mult * atr[i];
    fu = fu == null || bu < fu || prices[i - 1] > fu ? bu : fu;
    fl = fl == null || bl > fl || prices[i - 1] < fl ? bl : fl;
    if (line[i - 1] == null) dir = prices[i] >= hl2 ? 1 : -1;
    else if (dir === 1 && prices[i] < fl) dir = -1;
    else if (dir === -1 && prices[i] > fu) dir = 1;
    line[i] = dir === 1 ? fl : fu;
  }
  return line;
}

function drawChart(points) {
  if (!ctx || !points || points.length < 2) return;
  const w = canvas.width, h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#111';
  ctx.fillRect(0, 0, w, h);
  const prices = points.map(p => p.p);
  const min = Math.min(...prices), max = Math.max(...prices);
  const range = max - min || 1;

  function yOf(p) {
    return h - ((p - min) / range) * (h - 24) - 12;
  }

  ctx.strokeStyle = '#ff2a2a';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  points.forEach((pt, i) => {
    const x = (i / (points.length - 1)) * w;
    const y = yOf(pt.p);
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.stroke();

  if (prices.length >= 20) {
    const sma20 = sma(prices, 20);
    ctx.strokeStyle = '#4caf50';
    ctx.lineWidth = 1;
    ctx.beginPath();
    let started = false;
    sma20.forEach((v, i) => {
      if (v == null) return;
      const x = (i / (prices.length - 1)) * w;
      const y = yOf(v);
      if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }

  if (prices.length >= 15) {
    const st = supertrend(prices, 10, 3);
    ctx.strokeStyle = '#6cf';
    ctx.lineWidth = 1;
    ctx.beginPath();
    let started = false;
    st.forEach((v, i) => {
      if (v == null) return;
      const x = (i / (prices.length - 1)) * w;
      const y = yOf(v);
      if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }

  ctx.fillStyle = '#888';
  ctx.font = '11px system-ui';
  ctx.fillText(max.toFixed(2), 4, 14);
  ctx.fillText(min.toFixed(2), 4, h - 6);
  ctx.fillStyle = '#4caf50';
  ctx.fillText('SMA20', w - 90, 14);
  ctx.fillStyle = '#6cf';
  ctx.fillText('ST', w - 50, 14);

  const r = rsi(prices);
  const indEl = document.getElementById('indLabel');
  if (indEl && r != null) indEl.textContent = `RSI ${r.toFixed(1)}`;
}

function setAiReply(text) {
  const el = document.getElementById('aiReply');
  if (el) el.textContent = text;
}

function fakeDepth(ltp) {
  const bids = [], asks = [];
  for (let i = 1; i <= 5; i++) {
    bids.push({ p: +(ltp - i * 0.05).toFixed(2), q: Math.floor(Math.random() * 5000) + 100 });
    asks.push({ p: +(ltp + i * 0.05).toFixed(2), q: Math.floor(Math.random() * 5000) + 100 });
  }
  return { bids, asks };
}

async function refresh() {
  try {
    const status = await window.jiv.status();
    const statusEl = document.getElementById('status');
    if (statusEl) {
      let s = `${status.mode.toUpperCase()} · ${status.label || status.market}`;
      if (status.killed) s += ' · KILLED';
      if (status.discipline?.locked) s += ' · DISCIPLINE';
      statusEl.textContent = s;
    }
    const pnlEl = document.getElementById('pnl');
    if (pnlEl) {
      pnlEl.textContent = `P&L ${rupee(status.pnl)}`;
      pnlEl.className = 'pnl ' + (status.pnl >= 0 ? 'pos' : 'neg');
    }
    const killBtn = document.getElementById('killBtn');
    if (killBtn) {
      killBtn.textContent = status.killed ? 'RESUME' : 'KILL';
      killBtn.classList.toggle('active', status.killed);
    }
    const modeSel = document.getElementById('modeSelect');
    if (modeSel && modeSel.value !== status.mode) modeSel.value = status.mode;

    const kiteSt = await window.jiv.kiteStatus();
    const kiteEl = document.getElementById('kiteStatus');
    if (kiteEl) kiteEl.textContent = kiteSt.text || kiteSt.state;

    const wl = await window.jiv.watchlist();
    const wlEl = document.getElementById('watchlist');
    if (wlEl) {
      wlEl.innerHTML = wl.map(s =>
        `<div class="row" data-sym="${s.tradingsymbol}">${s.tradingsymbol}<span class="${s.change_pct >= 0 ? 'pos' : 'neg'}">${s.change_pct >= 0 ? '+' : ''}${s.change_pct.toFixed(2)}%</span></div>`
      ).join('');
      wlEl.querySelectorAll('.row').forEach(row => {
        row.onclick = () => selectSymbol(row.dataset.sym);
      });
    }

    const pos = await window.jiv.positions();
    const posEl = document.getElementById('positions');
    if (posEl) {
      if (!pos.length) posEl.innerHTML = '<div class="placeholder">No open positions</div>';
      else posEl.innerHTML = pos.map(p =>
        `<div class="row">${p.tradingsymbol} ${p.quantity > 0 ? 'LONG' : 'SHORT'} ${Math.abs(p.quantity)}<span class="${p.pnl >= 0 ? 'pos' : 'neg'}">${rupee(p.pnl)}</span></div>`
      ).join('');
    }

    const orders = await window.jiv.orders();
    const ordEl = document.getElementById('orders');
    if (ordEl) {
      const open = orders.filter(o => o.status === 'OPEN' || o.status === 'TRIGGER PENDING');
      if (!open.length) ordEl.innerHTML = '<div class="placeholder">No open orders</div>';
      else ordEl.innerHTML = open.map(o =>
        `<div class="row" data-id="${o.order_id}">${o.tradingsymbol} ${o.transaction_type} ${o.quantity} ${o.order_type}<span><button class="cancel" data-id="${o.order_id}">X</button> ${o.status}</span></div>`
      ).join('');
      ordEl.querySelectorAll('.row').forEach(row => {
        row.onclick = () => modifyPrompt(row.dataset.id);
      });
      ordEl.querySelectorAll('.cancel').forEach(btn => {
        btn.onclick = async (e) => {
          e.stopPropagation();
          await window.jiv.cancelOrder(btn.dataset.id);
          refresh();
        };
      });
    }

    const hist = await window.jiv.history(currentSym);
    drawChart(hist);

    const cur = wl.find(s => s.tradingsymbol === currentSym);
    const depthEl = document.getElementById('depth');
    const depthSymEl = document.getElementById('depthSym');
    if (depthSymEl) depthSymEl.textContent = currentSym;
    if (depthEl && cur) {
      const d = fakeDepth(cur.last_price);
      depthEl.innerHTML = d.asks.slice().reverse().map(a =>
        `<div class="row"><span style="color:#ff2a2a">${a.p}</span><span>${a.q}</span></div>`
      ).join('') +
      `<div class="row" style="background:#1a1a1a;font-weight:700"><span>${cur.last_price}</span><span>LTP</span></div>` +
      d.bids.map(b =>
        `<div class="row"><span style="color:#4caf50">${b.p}</span><span>${b.q}</span></div>`
      ).join('');
    }

    const scalps = await window.jiv.scalps();
    const scEl = document.getElementById('scalpList');
    if (scEl) {
      scEl.innerHTML = scalps.slice(-5).reverse().map(s =>
        `<div class="row">${s.symbol} ×${s.qty} ₹${s.profit}<span>${s.state}</span></div>`
      ).join('') || '<div style="color:#888;font-size:11px">No active scalps</div>';
    }
  } catch (e) { console.warn(e); }
}

function selectSymbol(sym) {
  currentSym = sym;
  document.getElementById('sym').value = sym;
  document.getElementById('chartSym').textContent = sym;
  document.getElementById('scSym').value = sym;
}

async function modifyPrompt(id) {
  const price = prompt('New price (leave blank to skip):');
  const qty = prompt('New quantity (leave blank to skip):');
  const patch = {};
  if (price && Number(price) > 0) patch.price = Number(price);
  if (qty && Number(qty) > 0) patch.quantity = Number(qty);
  if (Object.keys(patch).length) {
    await window.jiv.modifyOrder(id, patch);
    refresh();
  }
}

async function place(side) {
  const sym = document.getElementById('sym').value.trim().toUpperCase();
  const qty = Number(document.getElementById('qty').value);
  const type = document.getElementById('otype').value;
  const price = ['LIMIT', 'SL'].includes(type) ? Number(document.getElementById('price').value) : undefined;
  const trigger = ['SL', 'SL-M'].includes(type) ? Number(document.getElementById('trigger').value) : undefined;
  const msg = document.getElementById('orderMsg');
  if (!sym || !(qty > 0)) { msg.textContent = 'Enter symbol and quantity'; return; }
  const order = { exchange: 'NSE', tradingsymbol: sym, transaction_type: side, quantity: qty, order_type: type, product: 'MIS', validity: 'DAY' };
  if (price) order.price = price;
  if (trigger) order.trigger_price = trigger;
  const res = await window.jiv.placeOrder(order);
  msg.textContent = res.ok ? `Order ${res.order_id} ${res.order?.status || 'placed'}` : (res.reason || 'Failed');
  msg.className = 'msg ' + (res.ok ? 'ok' : 'err');
  setTimeout(refresh, 200);
}

async function armScalp() {
  const cfg = {
    symbol: document.getElementById('scSym').value.trim().toUpperCase(),
    qty: Number(document.getElementById('scQty').value) || 10,
    profit: Number(document.getElementById('scProfit').value) || 0.5,
  };
  await window.jiv.addScalp(cfg);
  refresh();
}

async function toggleKill() {
  const status = await window.jiv.status();
  if (status.killed) await window.jiv.resume();
  else await window.jiv.kill('Manual kill');
  refresh();
}

async function onModeChange() {
  const mode = document.getElementById('modeSelect').value;
  const res = await window.jiv.setMode(mode);
  if (!res.ok) {
    document.getElementById('modeSelect').value = 'paper';
    alert(res.error || 'Cannot switch to live');
  }
  refresh();
}

async function saveKiteKeys() {
  const key = document.getElementById('kiteKey').value.trim();
  const secret = document.getElementById('kiteSecret').value.trim();
  if (!key || !secret) { alert('Enter both API key and secret'); return; }
  const res = await window.jiv.setKiteKeys(key, secret);
  if (res.ok) {
    document.getElementById('kiteKey').value = '';
    document.getElementById('kiteSecret').value = '';
    refresh();
  } else {
    alert(res.errs?.join('\n') || 'Failed');
  }
}

async function doKiteLogin() {
  const res = await window.jiv.kiteLogin();
  if (!res.ok) alert(res.error || 'Failed');
  else refresh();
}

async function doSetToken() {
  const token = document.getElementById('reqToken').value.trim();
  if (!token) { alert('Paste the request_token from the redirect URL'); return; }
  const res = await window.jiv.setRequestToken(token);
  if (res.ok) {
    document.getElementById('reqToken').value = '';
    refresh();
  } else alert(res.error || 'Failed');
}

async function saveKey() {
  const provider = document.getElementById('aiProvider').value;
  const key = document.getElementById('aiKey').value.trim();
  if (!key) { setAiReply('Enter a key first'); return; }
  await window.jiv.setAiKey(provider, key);
  document.getElementById('aiKey').value = '';
  setAiReply(`${provider} key saved locally`);
}

async function onAiAnalyze() {
  setAiReply('Analyzing…');
  const provider = document.getElementById('aiProvider').value;
  await window.jiv.setAiProvider(provider);
  const res = await window.jiv.aiAnalyze(currentSym);
  setAiReply(res.ok ? res.text : (res.error || 'AI failed'));
}

async function onAiSuggest() {
  setAiReply('Suggesting scalp…');
  const provider = document.getElementById('aiProvider').value;
  await window.jiv.setAiProvider(provider);
  const res = await window.jiv.aiSuggestScalp(currentSym);
  setAiReply(res.ok ? res.text : (res.error || 'AI failed'));
}

async function doCancelAll() {
  await window.jiv.cancelAll();
  refresh();
}

function init() {
  tickClock();
  setInterval(tickClock, 1000);
  setInterval(refresh, 1500);
  refresh();
  document.getElementById('buyBtn').onclick = () => place('BUY');
  document.getElementById('sellBtn').onclick = () => place('SELL');
  document.getElementById('armScalp').onclick = armScalp;
  document.getElementById('killBtn').onclick = toggleKill;
  document.getElementById('modeSelect').onchange = onModeChange;
  document.getElementById('saveKite').onclick = saveKiteKeys;
  document.getElementById('kiteLogin').onclick = doKiteLogin;
  document.getElementById('setToken').onclick = doSetToken;
  document.getElementById('saveKey').onclick = saveKey;
  document.getElementById('aiAnalyze').onclick = onAiAnalyze;
  document.getElementById('aiSuggest').onclick = onAiSuggest;
  document.getElementById('cancelAll').onclick = doCancelAll;
  if (canvas) {
    const resize = () => {
      const rect = canvas.parentElement.getBoundingClientRect();
      canvas.width = rect.width - 24;
      canvas.height = rect.height - 40;
    };
    resize();
    window.addEventListener('resize', resize);
  }
}

init();
