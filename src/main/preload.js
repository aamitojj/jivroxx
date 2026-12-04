'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('jiv', {
  status: () => ipcRenderer.invoke('app:status'),
  watchlist: () => ipcRenderer.invoke('watchlist:get'),
  positions: () => ipcRenderer.invoke('positions:get'),
  orders: () => ipcRenderer.invoke('orders:get'),
  history: (sym) => ipcRenderer.invoke('chart:history', sym),
  placeOrder: (order) => ipcRenderer.invoke('order:place', order),
  cancelOrder: (id) => ipcRenderer.invoke('order:cancel', id),
  scalps: () => ipcRenderer.invoke('scalp:list'),
  addScalp: (cfg) => ipcRenderer.invoke('scalp:add', cfg),
});
