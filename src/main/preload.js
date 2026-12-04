'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('jiv', {
  status: () => ipcRenderer.invoke('app:status'),
  watchlist: () => ipcRenderer.invoke('watchlist:get'),
  positions: () => ipcRenderer.invoke('positions:get'),
  orders: () => ipcRenderer.invoke('orders:get'),
  trades: () => ipcRenderer.invoke('trades:get'),
  history: (sym) => ipcRenderer.invoke('chart:history', sym),
  placeOrder: (order) => ipcRenderer.invoke('order:place', order),
  modifyOrder: (id, patch) => ipcRenderer.invoke('order:modify', id, patch),
  cancelOrder: (id) => ipcRenderer.invoke('order:cancel', id),
  cancelAll: () => ipcRenderer.invoke('order:cancelAll'),
  kill: (reason) => ipcRenderer.invoke('trading:kill', reason),
  resume: () => ipcRenderer.invoke('trading:resume'),
  setMode: (mode) => ipcRenderer.invoke('trading:setMode', mode),
  scalps: () => ipcRenderer.invoke('scalp:list'),
  addScalp: (cfg) => ipcRenderer.invoke('scalp:add', cfg),

  kiteStatus: () => ipcRenderer.invoke('kite:status'),
  setKiteKeys: (apiKey, apiSecret) => ipcRenderer.invoke('kite:setKeys', apiKey, apiSecret),
  kiteLogin: () => ipcRenderer.invoke('kite:login'),
  setRequestToken: (token) => ipcRenderer.invoke('kite:setRequestToken', token),

  aiProviders: () => ipcRenderer.invoke('ai:providers'),
  setAiProvider: (p) => ipcRenderer.invoke('ai:setProvider', p),
  setAiKey: (provider, key) => ipcRenderer.invoke('ai:setKey', provider, key),
  aiAsk: (prompt, opts) => ipcRenderer.invoke('ai:ask', prompt, opts),
  aiAnalyze: (sym) => ipcRenderer.invoke('ai:analyze', sym),
  aiSuggestScalp: (sym) => ipcRenderer.invoke('ai:suggestScalp', sym),
  aiHistory: () => ipcRenderer.invoke('ai:history'),
});
