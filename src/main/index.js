'use strict';
const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('path');
const { TradingHost } = require('./tradingHost');
const { AIConnector } = require('./aiConnector');

let win;
const host = new TradingHost();
const ai = new AIConnector();

function createWindow() {
  win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    backgroundColor: '#0a0a0a',
    titleBarStyle: 'hiddenInset',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.loadFile(path.join(__dirname, '../renderer/index.html'));
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

// Trading
ipcMain.handle('app:status', () => host.status());
ipcMain.handle('watchlist:get', () => host.getWatchlist());
ipcMain.handle('positions:get', () => host.getPositions());
ipcMain.handle('orders:get', () => host.getOrders());
ipcMain.handle('trades:get', () => host.getTrades());
ipcMain.handle('chart:history', (_e, sym) => host.getHistory(sym));
ipcMain.handle('order:place', async (_e, order) => host.placeOrder(order));
ipcMain.handle('order:modify', (_e, id, patch) => host.modifyOrder(id, patch));
ipcMain.handle('order:cancel', (_e, id) => host.cancelOrder(id));
ipcMain.handle('order:cancelAll', () => host.cancelAll());
ipcMain.handle('trading:kill', (_e, reason) => host.kill(reason));
ipcMain.handle('trading:resume', () => host.resume());
ipcMain.handle('trading:setMode', (_e, mode) => host.setMode(mode));
ipcMain.handle('scalp:list', () => host.getScalps());
ipcMain.handle('scalp:add', (_e, cfg) => host.addScalp(cfg));

// Kite
ipcMain.handle('kite:status', () => host.kiteStatus());
ipcMain.handle('kite:setKeys', (_e, apiKey, apiSecret) => host.setKiteKeys(apiKey, apiSecret));
ipcMain.handle('kite:login', async () => {
  const res = await host.kiteLogin();
  if (res.ok && res.url) shell.openExternal(res.url);
  return res;
});
ipcMain.handle('kite:setRequestToken', async (_e, token) => host.kiteSetRequestToken(token));

// AI
ipcMain.handle('ai:providers', () => ai.listProviders());
ipcMain.handle('ai:setProvider', (_e, p) => ai.setProvider(p));
ipcMain.handle('ai:setKey', (_e, provider, key) => ai.setKey(provider, key));
ipcMain.handle('ai:ask', (_e, prompt, opts) => ai.ask(prompt, opts));
ipcMain.handle('ai:analyze', (_e, sym) => {
  const wl = host.getWatchlist().find(s => s.tradingsymbol === sym);
  return ai.analyzeSymbol(sym, wl?.last_price || 0, wl?.change_pct || 0);
});
ipcMain.handle('ai:suggestScalp', (_e, sym) => {
  const wl = host.getWatchlist().find(s => s.tradingsymbol === sym);
  return ai.suggestScalp(sym, wl?.last_price || 0);
});
ipcMain.handle('ai:history', () => ai.getHistory());
