'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('activation', { submit: (code) => ipcRenderer.invoke('activation:submit', code) });
