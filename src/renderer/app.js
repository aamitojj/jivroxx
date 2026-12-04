'use strict';

function tickClock() {
  const el = document.getElementById('clock');
  if (!el) return;
  const now = new Date();
  el.textContent = now.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour12: false });
}

async function init() {
  tickClock();
  setInterval(tickClock, 1000);

  try {
    const status = await window.jiv.status();
    const statusEl = document.getElementById('status');
    if (statusEl) {
      statusEl.textContent = `${status.mode.toUpperCase()} · MARKET ${status.market.toUpperCase()}`;
    }
  } catch (e) {
    console.warn('status failed', e);
  }
}

init();
