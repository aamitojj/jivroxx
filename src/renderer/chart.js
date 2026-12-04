'use strict';
const indicators = require('../shared/trading/indicators');

function drawChart(canvas, points, { showSma = true, showSuper = true } = {}) {
  if (!canvas || !points || points.length < 2) return;
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#111';
  ctx.fillRect(0, 0, w, h);

  const prices = points.map(p => p.p);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const range = max - min || 1;

  function yOf(p) {
    return h - ((p - min) / range) * (h - 24) - 12;
  }

  // Price line
  ctx.strokeStyle = '#ff2a2a';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  points.forEach((pt, i) => {
    const x = (i / (points.length - 1)) * w;
    const y = yOf(pt.p);
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.stroke();

  // SMA 20
  if (showSma && prices.length >= 20) {
    const sma = indicators.sma(prices, 20);
    ctx.strokeStyle = '#4caf50';
    ctx.lineWidth = 1;
    ctx.beginPath();
    let started = false;
    sma.forEach((v, i) => {
      if (v == null) return;
      const x = (i / (prices.length - 1)) * w;
      const y = yOf(v);
      if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }

  // Supertrend (simplified on close prices)
  if (showSuper && prices.length >= 15) {
    const candles = points.map(p => ({ time: p.t, open: p.p, high: p.p, low: p.p, close: p.p, volume: 1 }));
    const st = indicators.supertrend(candles, 10, 3);
    ctx.strokeStyle = '#6cf';
    ctx.lineWidth = 1;
    ctx.beginPath();
    let started = false;
    st.line.forEach((v, i) => {
      if (v == null) return;
      const x = (i / (prices.length - 1)) * w;
      const y = yOf(v);
      if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }

  // Labels
  ctx.fillStyle = '#888';
  ctx.font = '11px system-ui';
  ctx.fillText(max.toFixed(2), 4, 14);
  ctx.fillText(min.toFixed(2), 4, h - 6);
  ctx.fillStyle = '#4caf50';
  ctx.fillText('SMA20', w - 50, 14);
  ctx.fillStyle = '#6cf';
  ctx.fillText('ST', w - 50, 28);
}

module.exports = { drawChart };
