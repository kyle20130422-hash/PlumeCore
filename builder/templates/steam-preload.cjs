'use strict';
const { contextBridge, ipcRenderer } = require('electron');
function subscribe(channel, callback) {
  if (typeof callback !== 'function') return () => {};
  const listener = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}
contextBridge.exposeInMainWorld('PlumeSteam', Object.freeze({
  getStatus: () => ipcRenderer.invoke('plume-steam:status'),
  createLobby: options => ipcRenderer.invoke('plume-steam:create-lobby', options),
  joinLobby: (lobbyId, options) => ipcRenderer.invoke('plume-steam:join-lobby', String(lobbyId || ''), options || {}),
  leaveLobby: () => ipcRenderer.invoke('plume-steam:leave-lobby'),
  listLobbies: options => ipcRenderer.invoke('plume-steam:list-lobbies', options),
  openInviteDialog: () => ipcRenderer.invoke('plume-steam:invite'),
  broadcast: (payload, reliable) => ipcRenderer.send('plume-steam:broadcast', payload, reliable === true),
  onMessage: callback => subscribe('steam:message', callback),
  onMembers: callback => subscribe('steam:members', callback),
  onEvent: callback => subscribe('steam:event', callback),
  onStatus: callback => subscribe('steam:status', callback)
}));
