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
  kill: (reason) => ipcRenderer.invoke('trading:kill', reason),
  resume: () => ipcRenderer.invoke('trading:resume'),
  scalps: () => ipcRenderer.invoke('scalp:list'),
  addScalp: (cfg) => ipcRenderer.invoke('scalp:add', cfg),

  aiProviders: () => ipcRenderer.invoke('ai:providers'),
  setAiProvider: (p) => ipcRenderer.invoke('ai:setProvider', p),
  setAiKey: (provider, key) => ipcRenderer.invoke('ai:setKey', provider, key),
  aiAsk: (prompt, opts) => ipcRenderer.invoke('ai:ask', prompt, opts),
  aiAnalyze: (sym) => ipcRenderer.invoke('ai:analyze', sym),
  aiSuggestScalp: (sym) => ipcRenderer.invoke('ai:suggestScalp', sym),
  aiHistory: () => ipcRenderer.invoke('ai:history'),
});
