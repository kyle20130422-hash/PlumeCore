'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const MAX_MESSAGE_BYTES = 8192;
const CHANNEL = 0;
function cleanText(value, maxLength, fallback) {
  return String(value || fallback || '').replace(/[<>\x00-\x1f]/g, '').trim().slice(0, maxLength) || fallback || '';
}
function validSteamId(value) {
  const id = String(value || '');
  return /^\d{1,20}$/.test(id) ? id : '';
}
function validAppId(value) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 && id <= 4294967295 ? id : 0;
}

function createSteamBridge(options) {
  const opts = options || {};
  const app = opts.app;
  const ipcMain = opts.ipcMain;
  const platform = opts.platform || process.platform;
  const getWindow = typeof opts.getWindow === 'function' ? opts.getWindow : () => null;
  const loadSteamApi = opts.loadSteamApi || (() => import('@node-3d/steam-api'));
  const setIntervalFn = opts.setIntervalFn || setInterval;
  const clearIntervalFn = opts.clearIntervalFn || clearInterval;
  const appId = validAppId(opts.appId);
  let api = null;
  let localSteamId = '';
  let currentLobbyId = '';
  let roomName = '';
  let lobbyVisibility = 'friends';
  let members = [];
  let pumpTimer = null;
  let memberSyncAt = 0;
  let initialized = false;
  let closed = false;
  let lastError = '';

  function getCurrentWindow() {
    const win = getWindow();
    return win && !win.isDestroyed?.() ? win : null;
  }
  function send(channel, payload) {
    const win = getCurrentWindow();
    if (!win || win.webContents?.isDestroyed?.()) return false;
    win.webContents.send(channel, payload);
    return true;
  }
  function assertTrustedSender(event) {
    const win = getCurrentWindow();
    if (!win || event?.sender !== win.webContents) throw new Error('拒絕非遊戲視窗的 Steam IPC 請求。');
  }
  function getStatus() {
    return {
      initialized,
      connected: !!(initialized && currentLobbyId),
      appId,
      steamId: localSteamId,
      lobbyId: currentLobbyId,
      roomName,
      players: members.length,
      members: members.map(member => ({ ...member })),
      visibility: lobbyVisibility,
      error: lastError
    };
  }
  function publishMembers() {
    send('steam:members', { lobbyId: currentLobbyId, members: members.map(member => ({ ...member })) });
    send('steam:status', getStatus());
  }
  function readMemberList() {
    if (!api || !currentLobbyId) return [];
    const count = Math.max(0, Math.min(16, Number(api.matchmaking.getNumLobbyMembers(currentLobbyId)) || 0));
    const result = [];
    for (let index = 0; index < count; index++) {
      const id = validSteamId(api.matchmaking.getLobbyMemberByIndex(currentLobbyId, index));
      if (!id) continue;
      const storedName = api.matchmaking.getLobbyMemberData(currentLobbyId, id, 'name');
      let name = cleanText(storedName, 24, '');
      if (!name && api.friends?.getFriendPersonaName) {
        try { name = cleanText(api.friends.getFriendPersonaName(id), 24, ''); } catch (_) {}
      }
      result.push({ id, name: name || 'Steam 玩家', color: '#47c7a4' });
    }
    return result;
  }
  function refreshMembers(force) {
    if (!currentLobbyId || !api) return;
    const next = readMemberList();
    const oldSignature = members.map(member => member.id + ':' + member.name).join('|');
    const nextSignature = next.map(member => member.id + ':' + member.name).join('|');
    members = next;
    if (force || oldSignature !== nextSignature) publishMembers();
  }
  function handleSteamEvent(event) {
    if (!event || typeof event.type !== 'string') return;
    if (event.type === 'networking-messages-session-request') {
      const peer = validSteamId(event.steamIdRemote);
      if (peer && members.some(member => member.id === peer)) {
        try { api.networking.messages.acceptSessionWithUser(peer); } catch (_) {}
      }
      return;
    }
    if (event.type === 'lobby-chat-update' && String(event.lobbyId) === currentLobbyId) {
      refreshMembers(true);
      return;
    }
    if (event.type === 'lobby-invite' || event.type === 'lobby-join-requested' || event.type === 'networking-messages-session-failed') {
      send('steam:event', event);
    }
  }
  function readIncomingMessages() {
    if (!api || !currentLobbyId) return;
    const incoming = api.networking.messages.receiveMessagesOnChannel(CHANNEL, 64) || [];
    for (const message of incoming) {
      const from = validSteamId(message?.steamIdRemote);
      if (!from || !members.some(member => member.id === from)) continue;
      const data = message.data;
      if (!data || data.length > MAX_MESSAGE_BYTES) continue;
      try {
        const envelope = JSON.parse(data.toString('utf8'));
        if (!envelope || envelope.version !== 1 || !envelope.payload || typeof envelope.payload !== 'object') continue;
        send('steam:message', { from, payload: envelope.payload });
      } catch (_) {}
    }
  }
  function pump() {
    if (!api || closed) return;
    try {
      const events = api.update() || [];
      for (const event of events) handleSteamEvent(event);
      readIncomingMessages();
      const now = Date.now();
      if (currentLobbyId && now - memberSyncAt >= 1000) {
        memberSyncAt = now;
        refreshMembers(false);
      }
    } catch (error) {
      lastError = String(error?.message || error);
      send('steam:status', getStatus());
    }
  }
  function registerIpc() {
    ipcMain.handle('plume-steam:status', event => { assertTrustedSender(event); return getStatus(); });
    ipcMain.handle('plume-steam:create-lobby', async (event, rawOptions) => { assertTrustedSender(event); return createLobby(rawOptions); });
    ipcMain.handle('plume-steam:join-lobby', async (event, lobbyId, options) => { assertTrustedSender(event); return joinLobby(lobbyId, options); });
    ipcMain.handle('plume-steam:leave-lobby', event => { assertTrustedSender(event); return leaveLobby(); });
    ipcMain.handle('plume-steam:list-lobbies', async (event, rawOptions) => { assertTrustedSender(event); return listLobbies(rawOptions); });
    ipcMain.handle('plume-steam:invite', event => { assertTrustedSender(event); return openInviteDialog(); });
    ipcMain.on('plume-steam:broadcast', (event, payload, reliable) => {
      try { assertTrustedSender(event); broadcast(payload, reliable === true); }
      catch (error) { lastError = String(error?.message || error); send('steam:status', getStatus()); }
    });
  }
  async function initialize() {
    if (initialized) return getStatus();
    if (closed) throw new Error('Steam 連線模組已關閉。');
    if (platform !== 'win32') throw new Error('目前 Steamworks 原生整合只支援 Windows x64 桌面遊戲。');
    if (!appId) throw new Error('Steam App ID 無效。請在 PlumeCore「網路多人」設定正確的 Steam App ID。');
    registerIpc();
    try {
      api = await loadSteamApi();
      const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'PlumeCore-Steam-'));
      const oldCwd = process.cwd();
      let result;
      try {
        fs.writeFileSync(path.join(tempDir, 'steam_appid.txt'), String(appId), 'utf8');
        process.chdir(tempDir);
        result = api.steam.initEx();
      } finally {
        process.chdir(oldCwd);
        try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch (_) {}
      }
      if (!result?.ok) {
        const detail = result?.errorMessage || 'Steamworks 初始化失敗。';
        throw new Error('Steamworks 初始化失敗：' + detail + '。請確認 Steam 用戶端正在執行、App ID 可用，且 steam_api64.dll 放在遊戲 EXE 旁。');
      }
      localSteamId = validSteamId(api.user.getSteamId());
      if (!localSteamId) throw new Error('Steamworks 已初始化，但無法取得目前使用者的 Steam ID。');
      initialized = true;
      if (!pumpTimer) pumpTimer = setIntervalFn(pump, 16);
      app?.on?.('before-quit', close);
      lastError = '';
      send('steam:status', getStatus());
      return getStatus();
    } catch (error) {
      api = null;
      initialized = false;
      throw error;
    }
  }
  async function createLobby(rawOptions) {
    if (!initialized) throw new Error('Steamworks 尚未初始化。');
    if (currentLobbyId) await leaveLobby();
    const input = rawOptions && typeof rawOptions === 'object' ? rawOptions : {};
    const nextRoomName = cleanText(input.roomName, 48, 'plume_room');
    const playerName = cleanText(input.playerName, 24, 'Steam 玩家');
    const maxPlayers = Math.max(2, Math.min(16, Math.round(Number(input.maxPlayers) || 4)));
    const visibility = ['public', 'private', 'friends'].includes(input.visibility) ? input.visibility : 'friends';
    const lobbyType = visibility === 'public' ? api.LobbyType.Public : visibility === 'private' ? api.LobbyType.Private : api.LobbyType.FriendsOnly;
    const created = await api.matchmaking.createLobby(lobbyType, maxPlayers);
    const lobbyId = validSteamId(created?.lobbyId);
    if (!lobbyId) throw new Error('Steam Lobby 建立失敗，Steam 結果碼：' + String(created?.result ?? 'unknown'));
    currentLobbyId = lobbyId;
    roomName = nextRoomName;
    lobbyVisibility = visibility;
    api.matchmaking.setLobbyData(lobbyId, 'plume.game', 'plumecore2d');
    api.matchmaking.setLobbyData(lobbyId, 'plume.version', '1');
    api.matchmaking.setLobbyData(lobbyId, 'plume.room', roomName);
    api.matchmaking.setLobbyData(lobbyId, 'plume.name', cleanText(input.gameName, 64, 'PlumeCore 遊戲'));
    api.matchmaking.setLobbyData(lobbyId, 'plume.visibility', visibility);
    api.matchmaking.setLobbyJoinable(lobbyId, true);
    api.matchmaking.setLobbyMemberData(lobbyId, 'name', playerName);
    refreshMembers(true);
    lastError = '';
    return getStatus();
  }
  async function joinLobby(value, rawOptions) {
    if (!initialized) throw new Error('Steamworks 尚未初始化。');
    const lobbyId = validSteamId(value);
    if (!lobbyId) throw new Error('Steam Lobby ID 格式錯誤。');
    if (currentLobbyId === lobbyId) return getStatus();
    if (currentLobbyId) await leaveLobby();
    const joined = await api.matchmaking.joinLobby(lobbyId);
    const joinedId = validSteamId(joined?.lobbyId);
    if (!joinedId) throw new Error('加入 Steam Lobby 失敗。');
    const gameTag = api.matchmaking.getLobbyData(joinedId, 'plume.game');
    if (gameTag && gameTag !== 'plumecore2d') {
      api.matchmaking.leaveLobby(joinedId);
      throw new Error('這個 Steam Lobby 不是 PlumeCore2D 遊戲房間。');
    }
    currentLobbyId = joinedId;
    roomName = cleanText(api.matchmaking.getLobbyData(joinedId, 'plume.room'), 48, 'plume_room');
    const visibility = api.matchmaking.getLobbyData(joinedId, 'plume.visibility');
    lobbyVisibility = ['public', 'private', 'friends'].includes(visibility) ? visibility : 'friends';
    const input = rawOptions && typeof rawOptions === 'object' ? rawOptions : {};
    api.matchmaking.setLobbyMemberData(joinedId, 'name', cleanText(input.playerName, 24, 'Steam 玩家'));
    refreshMembers(true);
    lastError = '';
    return getStatus();
  }
  async function listLobbies(rawOptions) {
    if (!initialized) throw new Error('Steamworks 尚未初始化。');
    const input = rawOptions && typeof rawOptions === 'object' ? rawOptions : {};
    const wantedRoom = cleanText(input.roomName, 48, 'plume_room');
    const found = await api.matchmaking.requestLobbyList();
    const count = Math.max(0, Math.min(100, Number(found?.lobbiesMatching) || 0));
    const result = [];
    for (let index = 0; index < count; index++) {
      const id = validSteamId(api.matchmaking.getLobbyByIndex(index));
      if (!id) continue;
      if (api.matchmaking.getLobbyData(id, 'plume.game') !== 'plumecore2d') continue;
      if (api.matchmaking.getLobbyData(id, 'plume.room') !== wantedRoom) continue;
      const playerCount = Math.max(0, Number(api.matchmaking.getNumLobbyMembers(id)) || 0);
      const limit = Math.max(0, Number(api.matchmaking.getLobbyMemberLimit(id)) || 0);
      if (limit > 0 && playerCount >= limit) continue;
      result.push({ lobbyId: id, roomName: wantedRoom,
        gameName: cleanText(api.matchmaking.getLobbyData(id, 'plume.name'), 64, 'PlumeCore 遊戲'),
        players: playerCount, maxPlayers: limit });
    }
    return result;
  }
  async function leaveLobby() {
    if (!initialized || !currentLobbyId) return getStatus();
    const lobbyId = currentLobbyId;
    const peers = members.map(member => member.id).filter(id => id && id !== localSteamId);
    currentLobbyId = '';
    members = [];
    for (const peer of peers) {
      try { api.networking.messages.closeSessionWithUser(peer); } catch (_) {}
    }
    try { api.matchmaking.leaveLobby(lobbyId); } catch (_) {}
    publishMembers();
    return getStatus();
  }
  function openInviteDialog() {
    if (!initialized || !currentLobbyId) throw new Error('請先建立或加入 Steam 房間，再邀請好友。');
    api.friends.activateGameOverlayInviteDialog(currentLobbyId);
    return true;
  }
  function broadcast(payload, reliable) {
    if (!initialized || !currentLobbyId) throw new Error('尚未加入 Steam 房間。');
    const buffer = Buffer.from(JSON.stringify({ version: 1, payload }), 'utf8');
    if (buffer.length > MAX_MESSAGE_BYTES) throw new Error('Steam P2P 訊息不可超過 8 KB。');
    const flags = reliable ? 8 : 0;
    for (const member of members) {
      if (!member.id || member.id === localSteamId) continue;
      api.networking.messages.sendMessageToUser(member.id, buffer, flags, CHANNEL);
    }
    return true;
  }
  function close() {
    if (closed) return;
    closed = true;
    if (pumpTimer) clearIntervalFn(pumpTimer);
    pumpTimer = null;
    if (currentLobbyId && api) {
      try { api.matchmaking.leaveLobby(currentLobbyId); } catch (_) {}
      currentLobbyId = '';
    }
    members = [];
    if (api && initialized) {
      try { api.steam.shutdown(); } catch (_) {}
    }
    initialized = false;
    api = null;
  }
  return Object.freeze({ initialize, getStatus, createLobby, joinLobby, leaveLobby, listLobbies, openInviteDialog, broadcast, pump, close });
}
module.exports = { createSteamBridge };
