'use strict';
const { contextBridge, ipcRenderer, webUtils } = require('electron');

function subscribe(channel, callback) {
  if (typeof callback !== 'function') return () => {};
  const listener = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld('plumeBuilder', Object.freeze({
  initialize: () => ipcRenderer.invoke('builder:init'),
  selectGame: () => ipcRenderer.invoke('game:select'),
  registerDroppedGame: filePath => ipcRenderer.invoke('game:drop', filePath),
  selectIcon: () => ipcRenderer.invoke('icon:select'),
  selectSteamDll: () => ipcRenderer.invoke('steam-dll:select'),
  selectOutput: () => ipcRenderer.invoke('output:select'),
  openOutput: () => ipcRenderer.invoke('output:open'),
  buildGame: options => ipcRenderer.invoke('build:game', options),
  getPathForFile: file => webUtils.getPathForFile(file),
  onLog: callback => subscribe('build:log', callback),
  onDone: callback => subscribe('build:done', callback),
  onError: callback => subscribe('build:error', callback)
}));
