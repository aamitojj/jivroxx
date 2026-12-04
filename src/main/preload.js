'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('jiv', {
  status: () => ipcRenderer.invoke('app:status'),
});
