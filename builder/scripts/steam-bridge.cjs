'use strict';
const assert = require('node:assert/strict');
const { createSteamBridge } = require('../templates/steam-main.cjs');
const handlers = new Map();
const events = [];
const sent = [];
let pumpTick = null;
let leftLobby = '';
const members = [
  { id: '76561198000000001', name: 'Host' },
  { id: '76561198000000002', name: 'Guest' }
];
const fakeApi = {
  LobbyType: { Private: 0, FriendsOnly: 1, Public: 2 },
  steam: { initEx: () => ({ ok: true }), shutdown: () => { events.push('shutdown'); } },
  update: () => events.splice(0, events.length),
  user: { getSteamId: () => '76561198000000001' },
  friends: { getPersonaName: () => 'Host', activateGameOverlayInviteDialog: id => events.push(['invite', id]) },
  matchmaking: {
    async createLobby() { return { result: 1, lobbyId: '109775241234567890' }; },
    async joinLobby(id) { return { lobbyId: id, response: 1 }; },
    async requestLobbyList() { return { lobbiesMatching: 1 }; },
    getLobbyByIndex() { return '109775241234567890'; },
    getLobbyData(_id, key) { return ({ 'plume.game': 'plumecore2d', 'plume.room': 'test_room', 'plume.name': 'Test Game', 'plume.visibility': 'friends' })[key] || ''; },
    getLobbyMemberLimit() { return 4; },
    getNumLobbyMembers() { return members.length; },
    getLobbyMemberByIndex(_id, index) { return members[index]?.id || null; },
    getLobbyMemberData(_id, id, key) { return key === 'name' ? members.find(member => member.id === id)?.name || '' : ''; },
    setLobbyData() { return true; },
    setLobbyMemberData() { return true; },
    setLobbyJoinable() { return true; },
    leaveLobby(id) { leftLobby = id; }
  },
  networking: { messages: {
    sendMessageToUser(id, buffer, flags, channel) { sent.push({ id, text: buffer.toString(), flags, channel }); return 1; },
    receiveMessagesOnChannel() { return []; },
    acceptSessionWithUser(id) { events.push(['accept', id]); return true; },
    closeSessionWithUser() { return true; }
  } }
};
const webContents = { isDestroyed: () => false, send: (channel, data) => events.push({ channel, data }) };
const win = { webContents, isDestroyed: () => false };
const ipcMain = {
  handle(name, fn) { handlers.set('handle:' + name, fn); },
  on(name, fn) { handlers.set('on:' + name, fn); }
};
const app = { on() {}, getPath: () => require('node:os').tmpdir() };
const bridge = createSteamBridge({
  app, ipcMain, getWindow: () => win, appId: 480, platform: 'win32',
  loadSteamApi: async () => fakeApi,
  setIntervalFn: fn => { pumpTick = fn; return 1; },
  clearIntervalFn() {}
});
(async () => {
  const initial = await bridge.initialize();
  assert.equal(initial.initialized, true);
  assert.equal(initial.steamId, '76561198000000001');
  const created = await bridge.createLobby({ roomName: 'test_room', playerName: 'Host', maxPlayers: 4, visibility: 'friends' });
  assert.equal(created.lobbyId, '109775241234567890');
  assert.equal(created.players, 2);
  assert.ok([...handlers.keys()].includes('handle:plume-steam:create-lobby'));
  assert.ok([...handlers.keys()].includes('on:plume-steam:broadcast'));
  bridge.broadcast({ kind: 'event', name: 'round.start', data: { round: 1 } }, true);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].id, '76561198000000002');
  assert.equal(sent[0].flags, 8);
  assert.equal(JSON.parse(sent[0].text).payload.name, 'round.start');
  assert.equal((await bridge.listLobbies({ roomName: 'test_room' })).length, 1);
  assert.equal(bridge.openInviteDialog(), true);
  assert.equal(events.some(event => Array.isArray(event) && event[0] === 'invite'), true);
  events.push({ type: 'networking-messages-session-request', steamIdRemote: '76561198000000002' });
  pumpTick();
  assert.equal(events.some(event => Array.isArray(event) && event[0] === 'accept'), true);
  await bridge.leaveLobby();
  assert.equal(leftLobby, '109775241234567890');
  assert.equal(bridge.getStatus().connected, false);
  bridge.close();
  assert.equal(bridge.getStatus().initialized, false);
  console.log('PASS: Steamworks bridge init, Lobby lifecycle, invite overlay, member-filtered P2P and teardown.');
})().catch(error => { console.error(error); process.exitCode = 1; });
