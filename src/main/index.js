'use strict';
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const { TradingHost } = require('./tradingHost');

let win;
const host = new TradingHost();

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

ipcMain.handle('app:status', () => host.status());
ipcMain.handle('watchlist:get', () => host.getWatchlist());
ipcMain.handle('positions:get', () => host.getPositions());
ipcMain.handle('orders:get', () => host.getOrders());
ipcMain.handle('chart:history', (_e, sym) => host.getHistory(sym));
ipcMain.handle('order:place', (_e, order) => host.placeOrder(order));
ipcMain.handle('order:cancel', (_e, id) => host.cancelOrder(id));
ipcMain.handle('scalp:list', () => host.getScalps());
ipcMain.handle('scalp:add', (_e, cfg) => host.addScalp(cfg));
