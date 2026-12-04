'use strict';

function tickClock() {
  const el = document.getElementById('clock');
  if (el) el.textContent = new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour12: false });
}

function rupee(n) {
  if (n == null || !Number.isFinite(n)) return '–';
  const s = Math.abs(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (n < 0 ? '−₹' : '₹') + s;
}

async function refresh() {
  try {
    const status = await window.jiv.status();
    const statusEl = document.getElementById('status');
    if (statusEl) statusEl.textContent = `${status.mode.toUpperCase()} · ${status.label || status.market}`;
    const pnlEl = document.getElementById('pnl');
    if (pnlEl) {
      pnlEl.textContent = `P&L ${rupee(status.pnl)}`;
      pnlEl.className = 'pnl ' + (status.pnl >= 0 ? 'pos' : 'neg');
    }

    const wl = await window.jiv.watchlist();
    const wlEl = document.getElementById('watchlist');
    if (wlEl) {
      wlEl.innerHTML = wl.map(s =>
        `<div class="row" data-sym="${s.tradingsymbol}">${s.tradingsymbol}<span>${s.change_pct >= 0 ? '+' : ''}${s.change_pct.toFixed(2)}%</span></div>`
      ).join('');
      wlEl.querySelectorAll('.row').forEach(row => {
        row.onclick = () => {
          document.getElementById('sym').value = row.dataset.sym;
          document.getElementById('chartSym').textContent = row.dataset.sym;
        };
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
  } catch (e) { console.warn(e); }
}

async function place(side) {
  const sym = document.getElementById('sym').value.trim().toUpperCase();
  const qty = Number(document.getElementById('qty').value);
  const type = document.getElementById('otype').value;
  const price = type === 'LIMIT' ? Number(document.getElementById('price').value) : undefined;
  const msg = document.getElementById('orderMsg');
  if (!sym || !(qty > 0)) { msg.textContent = 'Enter symbol and quantity'; return; }
  const order = { exchange: 'NSE', tradingsymbol: sym, transaction_type: side, quantity: qty, order_type: type, product: 'MIS', validity: 'DAY' };
  if (price) order.price = price;
  const res = await window.jiv.placeOrder(order);
  msg.textContent = res.ok ? `Order ${res.order_id} ${res.order?.status || 'placed'}` : (res.reason || 'Failed');
  msg.className = 'msg ' + (res.ok ? 'ok' : 'err');
  setTimeout(refresh, 200);
}

function init() {
  tickClock();
  setInterval(tickClock, 1000);
  setInterval(refresh, 2000);
  refresh();
  document.getElementById('buyBtn').onclick = () => place('BUY');
  document.getElementById('sellBtn').onclick = () => place('SELL');
}

init();
