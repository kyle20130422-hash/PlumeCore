/* PlumeCore Multiplayer — Colyseus 0.18 client bridge. */
(global => {
  'use strict';

  const SDK_VERSION = '0.18.10';
  const SUPABASE_SDK_VERSION = '2.120.0';
  const DEFAULTS = {
    enabled: false,
    autoConnect: false,
    provider: 'colyseus',
    serverUrl: 'http://localhost:2567',
    roomName: 'plume_room',
    supabaseUrl: '',
    supabaseKey: '',
    supabaseChannelAccess: 'public',
    steamAppId: 0,
    steamMaxPlayers: 4,
    steamLobbyVisibility: 'friends',
    playerName: 'Player',
    showLobbyUI: false,
    syncRate: 20
  };
  let settings = normalizeSettings({});
  let client = null;
  let room = null;
  let sdkPromise = null;
  let supabaseSdkPromise = null;
  let supabaseClient = null;
  let supabaseChannel = null;
  let supabaseSessionId = '';
  let supabaseRoomId = '';
  let steamLobbyId = '';
  let steamSessionId = '';
  let steamMembers = [];
  let steamBridgeBound = false;
  let syncTimer = 0;
  let autoWatchTimer = 0;
  let lastSent = null;
  let serverAuthoritative = false;
  let inputSequence = 0;
  let status = { connected: false, connecting: false, message: '尚未連線', roomId: '', sessionId: '', players: 0, error: '' };
  const remotePlayers = new Map();
  let lobbyRoot = null;
  let lobbyStyle = null;
  let runtimePlayerName = '';

  function clamp(value, min, max, fallback) {
    const number = Number(value);
    return Number.isFinite(number) ? Math.max(min, Math.min(max, number)) : fallback;
  }

  function normalizeServerUrl(value) {
    let raw = String(value || DEFAULTS.serverUrl).trim();
    if (!raw) raw = DEFAULTS.serverUrl;
    raw = raw.replace(/^ws:\/\//i, 'http://').replace(/^wss:\/\//i, 'https://');
    let parsed;
    try { parsed = new URL(raw); } catch (_) { throw new Error('伺服器網址格式錯誤，請使用 http:// 或 https://。'); }
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) {
      throw new Error('伺服器網址只允許 http:// 或 https://，不可包含帳號密碼。');
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  }

  function normalizeSupabaseUrl(value) {
    const raw = String(value || '').trim();
    if (!raw) return '';
    let parsed;
    try { parsed = new URL(raw); } catch (_) { throw new Error('Supabase Project URL 格式錯誤。'); }
    const localHttp = parsed.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(parsed.hostname);
    if ((!['https:', 'http:'].includes(parsed.protocol)) || (parsed.protocol !== 'https:' && !localHttp) || parsed.username || parsed.password || parsed.pathname !== '/' || parsed.search || parsed.hash) {
      throw new Error('Supabase Project URL 必須是 HTTPS 專案根網址（本機 localhost 可使用 HTTP）。');
    }
    return parsed.origin;
  }

  function normalizeSupabaseKey(value) {
    const key = String(value || '').trim();
    if (!key) return '';
    if (key.length > 512 || /^sb_secret_/i.test(key)) throw new Error('不可使用 Supabase Secret／Service Role Key；請使用 Publishable Key 或舊版 anon key。');
    const parts = key.split('.');
    if (parts.length === 3) {
      try {
        const payload = JSON.parse(global.atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
        if (payload && payload.role === 'service_role') throw new Error('不可將 Service Role Key 放入玩家端遊戲。');
      } catch (error) {
        if (/不可將 Service Role Key/.test(String(error.message || error))) throw error;
      }
    }
    return key;
  }

  function normalizeSettings(raw) {
    const source = raw && typeof raw === 'object' ? raw : {};
    let serverUrl = DEFAULTS.serverUrl;
    try { serverUrl = normalizeServerUrl(source.serverUrl || DEFAULTS.serverUrl); } catch (_) {}
    let supabaseUrl = '';
    try { supabaseUrl = normalizeSupabaseUrl(source.supabaseUrl || ''); } catch (_) {}
    let supabaseKey = '';
    try { supabaseKey = normalizeSupabaseKey(source.supabaseKey || ''); } catch (_) {}
    return {
      enabled: source.enabled === true,
      provider: ['colyseus', 'supabase', 'steam'].includes(source.provider) ? source.provider : 'colyseus',
      autoConnect: source.autoConnect === true,
      serverUrl,
      roomName: String(source.roomName || DEFAULTS.roomName).trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) || DEFAULTS.roomName,
      supabaseUrl,
      supabaseKey,
      supabaseChannelAccess: source.supabaseChannelAccess === 'private' ? 'private' : 'public',
      steamAppId: Math.max(0, Math.min(4294967295, Math.floor(Number(source.steamAppId) || 0))),
      steamMaxPlayers: Math.round(clamp(source.steamMaxPlayers, 2, 16, DEFAULTS.steamMaxPlayers)),
      steamLobbyVisibility: ['public', 'private', 'friends'].includes(source.steamLobbyVisibility) ? source.steamLobbyVisibility : 'friends',
      playerName: String(source.playerName || DEFAULTS.playerName).trim().replace(/[<>\u0000-\u001f]/g, '').slice(0, 24) || DEFAULTS.playerName,
      showLobbyUI: source.showLobbyUI === true,
      syncRate: Math.round(clamp(source.syncRate, 5, 30, DEFAULTS.syncRate))
    };
  }

  function publishStatus(message, error) {
    if (message) status.message = String(message);
    status.error = error ? String(error.message || error) : '';
    if (typeof global.dispatchEvent === 'function' && typeof global.CustomEvent === 'function') {
      global.dispatchEvent(new global.CustomEvent('plumecore:network-status', { detail: getStatus() }));
    }
    refreshLobbyUI();
    if (error && typeof global.log === 'function') global.log('[多人連線] ' + status.error, 'error');
    else if (message && typeof global.log === 'function') global.log('[多人連線] ' + status.message, 'info');
  }

  function setStatus(patch, message, error) {
    status = Object.assign({}, status, patch || {});
    publishStatus(message, error);
    return getStatus();
  }

  function getStatus() {
    let players = 0;
    try {
      if (room) players = room.state?.players?.size || 0;
      else if (supabaseChannel) {
        const presence = supabaseChannel.presenceState?.() || {};
        players = Object.values(presence).reduce((sum, members) => sum + (Array.isArray(members) ? members.length : 0), 0);
      }
    } catch (_) {}
    return Object.assign({}, status, {
      connected: !!(room || supabaseChannel || steamLobbyId) && status.connected,
      roomId: room?.roomId || supabaseRoomId || steamLobbyId || status.roomId || '',
      sessionId: room?.sessionId || supabaseSessionId || steamSessionId || status.sessionId || '',
      players: steamLobbyId ? Math.max(players, steamMembers.length) : players,
      provider: settings.provider,
      authoritative: serverAuthoritative
    });
  }

  function getSettings() { return Object.assign({}, settings); }

  function updateSettings(raw) {
    const patch = raw && typeof raw === 'object' ? raw : {};
    if ((room || supabaseChannel || steamLobbyId) && patch.provider && patch.provider !== settings.provider) {
      throw new Error('請先離開目前房間，再切換連線方式。');
    }
    if ((room || supabaseChannel) && Object.prototype.hasOwnProperty.call(patch, 'supabaseChannelAccess') && patch.supabaseChannelAccess !== settings.supabaseChannelAccess) {
      throw new Error('請先離開目前房間，再切換 Supabase 頻道存取模式。');
    }
    if (Object.prototype.hasOwnProperty.call(patch, 'supabaseUrl')) normalizeSupabaseUrl(patch.supabaseUrl);
    if (Object.prototype.hasOwnProperty.call(patch, 'supabaseKey')) normalizeSupabaseKey(patch.supabaseKey);
    const merged = Object.assign({}, settings, patch);
    settings = normalizeSettings(merged);
    if (typeof global.markProjectDirty === 'function') global.markProjectDirty();
    publishStatus('多人連線設定已更新。');
    return getSettings();
  }

  function serialize() {
    return { version: 1, settings: getSettings() };
  }

  function load(raw) {
    const data = raw && typeof raw === 'object' ? raw : {};
    settings = normalizeSettings(data.settings || data);
    if (settings.enabled && settings.autoConnect) startAutoWatch();
    return getSettings();
  }

  function ensureSDK() {
    if (global.Colyseus?.Client && global.Colyseus?.Callbacks) return Promise.resolve(global.Colyseus);
    if (sdkPromise) return sdkPromise;
    if (typeof document === 'undefined') return Promise.reject(new Error('目前環境無法載入 Colyseus SDK。'));
    sdkPromise = new Promise((resolve, reject) => {
      const existing = document.querySelector('script[data-plume-colyseus-sdk]');
      const script = existing || document.createElement('script');
      const done = () => {
        if (global.Colyseus?.Client && global.Colyseus?.Callbacks) resolve(global.Colyseus);
        else reject(new Error('Colyseus SDK 載入完成，但 Client API 不存在。'));
      };
      script.addEventListener('load', done, { once: true });
      script.addEventListener('error', () => reject(new Error('無法載入 Colyseus SDK。請確認網路或 CDN 是否可連線。')), { once: true });
      if (!existing) {
        script.src = 'https://unpkg.com/@colyseus/sdk@' + SDK_VERSION + '/dist/colyseus.js';
        script.async = true;
        script.dataset.plumeColyseusSdk = 'true';
        document.head.appendChild(script);
      }
    }).catch(error => {
      sdkPromise = null;
      throw error;
    });
    return sdkPromise;
  }

  function ensureSupabaseSDK() {
    if (global.supabase?.createClient) return Promise.resolve(global.supabase);
    if (supabaseSdkPromise) return supabaseSdkPromise;
    if (typeof document === 'undefined') return Promise.reject(new Error('目前環境無法載入 Supabase SDK。'));
    supabaseSdkPromise = new Promise((resolve, reject) => {
      const existing = document.querySelector('script[data-plume-supabase-sdk]');
      const script = existing || document.createElement('script');
      const done = () => {
        if (global.supabase?.createClient) resolve(global.supabase);
        else reject(new Error('Supabase SDK 載入完成，但 createClient API 不存在。'));
      };
      script.addEventListener('load', done, { once: true });
      script.addEventListener('error', () => reject(new Error('無法載入 Supabase SDK。請確認網路或 CDN 是否可連線。')), { once: true });
      if (!existing) {
        script.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@' + SUPABASE_SDK_VERSION;
        script.async = true;
        script.dataset.plumeSupabaseSdk = 'true';
        document.head.appendChild(script);
      }
    }).catch(error => {
      supabaseSdkPromise = null;
      throw error;
    });
    return supabaseSdkPromise;
  }

  async function ensureSupabasePrivateSession() {
    if (!supabaseClient?.auth?.getSession || !supabaseClient?.auth?.signInAnonymously) {
      throw new Error('目前 Supabase SDK 未提供 Auth API，無法加入私人頻道。');
    }
    let result = await supabaseClient.auth.getSession();
    if (result?.error) throw result.error;
    let session = result?.data?.session || null;
    if (!session) {
      publishStatus('正在建立 Supabase 匿名玩家身分…');
      result = await supabaseClient.auth.signInAnonymously();
      if (result?.error) {
        throw new Error('Supabase 匿名登入失敗。請至 Supabase Dashboard → Authentication → Providers 啟用 Anonymous Sign-Ins。' + (result.error.message ? ' ' + result.error.message : ''));
      }
      session = result?.data?.session || null;
    }
    if (!session?.access_token) {
      throw new Error('Supabase Auth 沒有回傳有效的玩家 Session。請確認 Anonymous Sign-Ins 已啟用。');
    }
    if (typeof supabaseClient.realtime?.setAuth === 'function') {
      await supabaseClient.realtime.setAuth(session.access_token);
    } else {
      throw new Error('目前 Supabase SDK 未提供 Realtime setAuth，無法將 Auth JWT 套用到私人頻道。');
    }
    return session;
  }

  function getSceneObjects() {
    try { return global.__plumeWorldRuntime?.getObjects?.() || []; } catch (_) { return []; }
  }

  function getLocalPlayer() {
    const objects = getSceneObjects();
    return objects.find(object => object && !object.__runtimeGenerated && object.objectType === 'Player')
      || objects.find(object => object && !object.__runtimeGenerated && String(object.name || '').trim().toLowerCase() === 'player')
      || null;
  }

  function safeColor(value) {
    const color = String(value || '#47c7a4');
    return /^#[0-9a-f]{6}$/i.test(color) ? color : '#47c7a4';
  }

  function updateRemotePlayer(sessionId, playerState) {
    if ((!room && !supabaseChannel && !steamLobbyId) || !sessionId || sessionId === (room?.sessionId || supabaseSessionId || steamSessionId) || !playerState) return null;
    const key = String(sessionId);
    let object = remotePlayers.get(key);
    if (!object) {
      object = {
        id: 'plume-network-' + key,
        name: '網路玩家 ' + String(playerState.name || key).slice(0, 24),
        nodeType: 'rect',
        objectType: 'NetworkPlayer',
        x: 0, y: 0, width: 32, height: 32,
        color: safeColor(playerState.color),
        visible: true,
        isGlobal: true,
        parentId: null,
        __runtimeGenerated: true,
        vx: 0, vy: 0,
        scriptText: '',
        commandText: ''
      };
      getSceneObjects().push(object);
      remotePlayers.set(key, object);
    }
    object.name = '網路玩家 ' + String(playerState.name || key).slice(0, 24);
    object.x = clamp(playerState.x, -100000, 100000, 0);
    object.y = clamp(playerState.y, -100000, 100000, 0);
    object.color = safeColor(playerState.color);
    return object;
  }

  function removeRemotePlayer(sessionId) {
    const key = String(sessionId || '');
    const object = remotePlayers.get(key);
    if (!object) return false;
    const objects = getSceneObjects();
    const index = objects.indexOf(object);
    if (index >= 0) objects.splice(index, 1);
    remotePlayers.delete(key);
    return true;
  }

  function clearRemotePlayers() {
    for (const key of [...remotePlayers.keys()]) removeRemotePlayer(key);
  }

  function emitNetworkEvent(name, data, from) {
    const eventName = String(name || '').slice(0, 64);
    const eventData = { name: eventName, data, from: String(from || '') };
    if (global.PlumeEvents?.emit) {
      global.PlumeEvents.emit('NetworkEvent', eventData);
      global.PlumeEvents.emit(eventName, eventData);
    }
  }
  function handleSteamMessage(packet) {
    if (!steamLobbyId || !packet || typeof packet !== 'object') return;
    const from = String(packet.from || '');
    if (!from || from === steamSessionId || !steamMembers.some(member => member.id === from)) return;
    const payload = packet.payload;
    if (!payload || typeof payload !== 'object') return;
    if (payload.kind === 'move' && payload.player) {
      updateRemotePlayer(from, payload.player);
      refreshLobbyUI();
    } else if (payload.kind === 'event' && typeof payload.name === 'string') {
      emitNetworkEvent(payload.name, payload.data, from);
    }
  }
  function handleSteamMembers(data) {
    if (!steamLobbyId || !data || String(data.lobbyId || '') !== steamLobbyId) return;
    const next = Array.isArray(data.members) ? data.members : [];
    const live = new Set();
    for (const member of next) {
      const id = String(member?.id || '');
      if (!id || id === steamSessionId) continue;
      live.add(id);
      updateRemotePlayer(id, {
        name: member.name || 'Steam 玩家',
        color: safeColor(member.color),
        x: remotePlayers.get(id)?.x || 0,
        y: remotePlayers.get(id)?.y || 0
      });
    }
    for (const id of [...remotePlayers.keys()]) {
      if (id !== steamSessionId && !live.has(id)) removeRemotePlayer(id);
    }
    steamMembers = next.map(member => ({
      id: String(member?.id || ''),
      name: String(member?.name || 'Steam 玩家').slice(0, 24),
      color: safeColor(member?.color)
    })).filter(member => member.id);
    setStatus({ players: steamMembers.length }, 'Steam 房間成員已更新。');
  }
  function handleSteamEvent(event) {
    if (!event || typeof event !== 'object') return;
    if ((event.type === 'lobby-invite' || event.type === 'lobby-join-requested') && event.lobbyId && settings.provider === 'steam') {
      joinSteamLobby(String(event.lobbyId)).catch(error => setStatus({ connecting: false }, '接受 Steam 好友邀請失敗。', error));
    } else if (event.type === 'networking-messages-session-failed') {
      setStatus({ error: 'Steam P2P 工作階段連線失敗。' }, 'Steam 好友連線發生問題。');
    }
  }
  function bindSteamBridge() {
    if (steamBridgeBound || !global.PlumeSteam) return !!global.PlumeSteam;
    steamBridgeBound = true;
    global.PlumeSteam.onMessage?.(handleSteamMessage);
    global.PlumeSteam.onMembers?.(handleSteamMembers);
    global.PlumeSteam.onEvent?.(handleSteamEvent);
    global.PlumeSteam.onStatus?.(nativeStatus => {
      if (settings.provider === 'steam' && nativeStatus?.error) setStatus({ error: nativeStatus.error }, 'Steamworks 狀態錯誤。');
    });
    global.PlumeSteam.getStatus?.().then(nativeStatus => {
      if (!nativeStatus?.connected || !nativeStatus.lobbyId || settings.provider !== 'steam') return;
      steamLobbyId = String(nativeStatus.lobbyId);
      steamSessionId = String(nativeStatus.steamId || '');
      steamMembers = Array.isArray(nativeStatus.members) ? nativeStatus.members : [];
      handleSteamMembers({ lobbyId: steamLobbyId, members: steamMembers });
      setStatus({ connected: true, connecting: false, roomId: steamLobbyId, sessionId: steamSessionId, players: steamMembers.length, error: '' }, '已恢復 Steam 房間：' + steamLobbyId);
    }).catch(error => setStatus({ error }, '取得 Steam 狀態失敗。', error));
    return true;
  }
  function requireSteamBridge() {
    if (!global.PlumeSteam) throw new Error('Steamworks 僅能在 PlumeCore Builder 封裝、且已加入 Steam 原生模組的 Windows EXE 中使用；瀏覽器預覽及 HTML/ZIP 無法載入 Steamworks。');
    bindSteamBridge();
    return global.PlumeSteam;
  }
  async function joinSteamLobby(lobbyId) {
    const bridge = requireSteamBridge();
    const id = String(lobbyId || '').trim();
    if (!/^\d{1,20}$/.test(id)) throw new Error('Steam Lobby ID 格式錯誤。');
    if (room || supabaseChannel || (steamLobbyId && steamLobbyId !== id)) await leave();
    setStatus({ connecting: true, error: '' }, '正在加入 Steam 好友房間…');
    const joined = await bridge.joinLobby(id, { playerName: runtimePlayerName || settings.playerName });
    steamLobbyId = String(joined.lobbyId || id);
    steamSessionId = String(joined.steamId || '');
    steamMembers = Array.isArray(joined.members) ? joined.members : [];
    handleSteamMembers({ lobbyId: steamLobbyId, members: steamMembers });
    setStatus({ connected: true, connecting: false, roomId: steamLobbyId, sessionId: steamSessionId, players: steamMembers.length, error: '' }, '已加入 Steam 房間。');
    startSync();
    return joined;
  }
  async function createSteamLobby() {
    const bridge = requireSteamBridge();
    if (room || supabaseChannel || steamLobbyId) await leave();
    setStatus({ connecting: true, error: '' }, '正在建立 Steam Lobby…');
    const created = await bridge.createLobby({
      roomName: settings.roomName,
      playerName: runtimePlayerName || settings.playerName,
      maxPlayers: settings.steamMaxPlayers,
      visibility: settings.steamLobbyVisibility,
      gameName: global.PlumeProjectMeta?.name || 'PlumeCore 遊戲'
    });
    steamLobbyId = String(created.lobbyId || '');
    steamSessionId = String(created.steamId || '');
    steamMembers = Array.isArray(created.members) ? created.members : [];
    if (!steamLobbyId) throw new Error('Steamworks 沒有回傳有效的 Lobby ID。');
    handleSteamMembers({ lobbyId: steamLobbyId, members: steamMembers });
    setStatus({ connected: true, connecting: false, roomId: steamLobbyId, sessionId: steamSessionId, players: steamMembers.length, error: '' }, 'Steam 房間已建立。');
    startSync();
    return created;
  }
  async function joinOrCreateSteam() {
    const bridge = requireSteamBridge();
    if (steamLobbyId) return bridge.getStatus();
    if (room || supabaseChannel) await leave();
    setStatus({ connecting: true, error: '' }, '正在搜尋 Steam 房間…');
    const lobbies = await bridge.listLobbies({ roomName: settings.roomName });
    const available = (Array.isArray(lobbies) ? lobbies : []).find(lobby => Number(lobby.players) < Number(lobby.maxPlayers || settings.steamMaxPlayers));
    if (available?.lobbyId) return joinSteamLobby(String(available.lobbyId));
    return createSteamLobby();
  }
  function leaveSteamLobby() {
    const bridge = global.PlumeSteam;
    stopSync();
    clearRemotePlayers();
    steamLobbyId = '';
    steamSessionId = '';
    steamMembers = [];
    if (!bridge) return Promise.resolve(setStatus({ connected: false, connecting: false, roomId: '', sessionId: '', players: 0 }, '已離開 Steam 房間。'));
    return Promise.resolve(bridge.leaveLobby()).finally(() => {
      setStatus({ connected: false, connecting: false, roomId: '', sessionId: '', players: 0, error: '' }, '已離開 Steam 房間。');
    });
  }


  function attachRoom(nextRoom, sdk) {
    room = nextRoom;
    remotePlayers.clear();
    lastSent = null;
    inputSequence = 0;
    serverAuthoritative = room?.state?.authoritative === true;
    setLocalAuthorityMode(serverAuthoritative);
    const callbacks = sdk.Callbacks.get(room);
    if (typeof room.onStateChange === 'function') room.onStateChange(() => applyAuthoritativeLocalPlayer());
    callbacks.onAdd('players', (player, sessionId) => {
      if (String(sessionId) === String(room.sessionId)) return;
      const sync = () => { updateRemotePlayer(sessionId, player); refreshLobbyUI(); };
      sync();
      for (const field of ['x', 'y', 'name', 'color']) {
        try { callbacks.listen(player, field, sync); } catch (_) {}
      }
    });
    callbacks.onRemove('players', (_player, sessionId) => { removeRemotePlayer(sessionId); refreshLobbyUI(); });
    room.onMessage('plume:event', payload => {
      if (!payload || typeof payload.name !== 'string') return;
      const name = payload.name.slice(0, 64);
      const eventData = { name, data: payload.data, from: String(payload.from || '') };
      if (global.PlumeEvents?.emit) global.PlumeEvents.emit('NetworkEvent', eventData);
      if (global.PlumeEvents?.emit) global.PlumeEvents.emit(name, eventData);
    });
    room.onError((code, message) => {
      setStatus({ error: String(message || '房間發生錯誤。') }, '房間錯誤（' + code + '）');
    });
    room.onLeave(code => {
      if (room !== nextRoom) return;
      stopSync();
      clearRemotePlayers();
      room = null;
      client = null;
      serverAuthoritative = false;
      setLocalAuthorityMode(false);
      setStatus({ connected: false, connecting: false, roomId: '', sessionId: '', players: 0 }, '已離開房間（' + code + '）。');
    });
    setStatus({ connected: true, connecting: false, roomId: room.roomId, sessionId: room.sessionId, error: '' }, '已連線到房間：' + room.roomId);
    startSync();
    return room;
  }

  function connectOptions() {
    const player = getLocalPlayer();
    const position = player
      ? (global.getGlobalPos ? global.getGlobalPos(player) : { x: player.x, y: player.y })
      : { x: 0, y: 0 };
    return {
      name: runtimePlayerName || settings.playerName,
      color: safeColor(player?.color || '#47c7a4'),
      x: clamp(position?.x, -100000, 100000, 0),
      y: clamp(position?.y, -100000, 100000, 0)
    };
  }

  function createRoomCode() {
    if (!global.crypto?.getRandomValues) throw new Error('建立 Supabase 房間需要安全亂數，請在 HTTPS 或 localhost 環境執行。');
    const bytes = new Uint8Array(12);
    global.crypto.getRandomValues(bytes);
    return Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('').toUpperCase();
  }

  function supabasePlayerSnapshot() {
    const player = getLocalPlayer();
    const position = player
      ? (global.getGlobalPos ? global.getGlobalPos(player) : { x: player.x, y: player.y })
      : { x: 0, y: 0 };
    return {
      id: supabaseSessionId,
      name: runtimePlayerName || settings.playerName,
      color: safeColor(player?.color || '#47c7a4'),
      x: clamp(position?.x, -100000, 100000, 0),
      y: clamp(position?.y, -100000, 100000, 0)
    };
  }

  function updateSupabasePresence() {
    if (!supabaseChannel) return;
    const stateMap = supabaseChannel.presenceState?.() || {};
    const seen = new Set();
    for (const members of Object.values(stateMap)) {
      if (!Array.isArray(members)) continue;
      for (const member of members) {
        if (!member || !member.id) continue;
        seen.add(String(member.id));
        if (String(member.id) !== supabaseSessionId) updateRemotePlayer(String(member.id), member);
      }
    }
    for (const key of [...remotePlayers.keys()]) {
      if (!seen.has(key)) removeRemotePlayer(key);
    }
    refreshLobbyUI();
  }

  function receiveSupabaseMessage(raw) {
    const message = raw?.payload || raw || {};
    if (!message || typeof message !== 'object') return;
    if (message.kind === 'sync-request') {
      if (supabaseChannel) sendSupabaseMessage({ kind: 'move', player: supabasePlayerSnapshot() });
      return;
    }
    if (message.kind === 'move' && message.player && message.player.id) {
      updateRemotePlayer(String(message.player.id), message.player);
      refreshLobbyUI();
      return;
    }
    if (message.kind === 'event' && typeof message.name === 'string') {
      const name = message.name.slice(0, 64);
      const eventData = { name, data: message.data, from: String(message.from || '') };
      if (global.PlumeEvents?.emit) global.PlumeEvents.emit('NetworkEvent', eventData);
      if (global.PlumeEvents?.emit) global.PlumeEvents.emit(name, eventData);
    }
  }

  function sendSupabaseMessage(payload) {
    if (!supabaseChannel) throw new Error('尚未加入 Supabase Realtime 房間。');
    const task = supabaseChannel.send({ type: 'broadcast', event: 'plume', payload });
    Promise.resolve(task).then(result => {
      if (result === 'error' || (result && result !== 'ok' && result.status && result.status !== 'ok')) setStatus({ error: String(result.status || result) }, 'Supabase Realtime 訊息傳送失敗。');
    }).catch(error => setStatus({ error }, 'Supabase Realtime 訊息傳送失敗。', error));
    return true;
  }

  async function joinSupabaseRoom(roomCode) {
    const code = String(roomCode || '').trim();
    if (!/^[A-Za-z0-9_-]{4,64}$/.test(code)) throw new Error('Supabase 房間連線碼格式錯誤（4～64 個英數字、底線或連字號）。');
    if (!settings.supabaseUrl || !settings.supabaseKey) throw new Error('請先在引擎工作區填入 Supabase Project URL 與 Publishable Key。');
    if (room || supabaseChannel) await leave();
    setStatus({ connecting: true, error: '' }, '正在載入 Supabase Realtime…');
    let sdk;
    let channel;
    try {
      sdk = await ensureSupabaseSDK();
      const privateChannel = settings.supabaseChannelAccess === 'private';
      supabaseClient = sdk.createClient(settings.supabaseUrl, settings.supabaseKey, {
        auth: { persistSession: privateChannel, autoRefreshToken: privateChannel, detectSessionInUrl: false },
        realtime: { params: { eventsPerSecond: Math.max(10, Math.min(settings.syncRate * 2, 30)) } }
      });
      if (privateChannel) await ensureSupabasePrivateSession();
      supabaseSessionId = createRoomCode();
      supabaseRoomId = code;
      channel = supabaseClient.channel('plume:game:' + code, {
        config: {
          private: settings.supabaseChannelAccess === 'private',
          broadcast: { self: false, ack: false },
          presence: { key: supabaseSessionId }
        }
      });
      channel.on('broadcast', { event: 'plume' }, receiveSupabaseMessage);
      channel.on('presence', { event: 'sync' }, updateSupabasePresence);
      channel.on('presence', { event: 'join' }, updateSupabasePresence);
      channel.on('presence', { event: 'leave' }, updateSupabasePresence);
      supabaseChannel = channel;
      setStatus({ connecting: true }, '正在加入 Supabase 房間…');
      await new Promise((resolve, reject) => {
        let settled = false;
        const timeout = global.setTimeout(() => {
          if (settled) return;
          settled = true;
          reject(new Error('Supabase Realtime 連線逾時。請檢查 Project URL、Key 與 Realtime 設定。'));
        }, 20000);
        channel.subscribe((stateName, error) => {
          if (settled) return;
          if (stateName === 'SUBSCRIBED') {
            settled = true;
            global.clearTimeout(timeout);
            resolve();
          } else if (['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'].includes(stateName)) {
            settled = true;
            global.clearTimeout(timeout);
            reject(error || new Error('Supabase Realtime 頻道狀態：' + stateName));
          }
        });
      });
      const presenceStatus = await channel.track(supabasePlayerSnapshot());
      if (presenceStatus && presenceStatus !== 'ok') throw new Error('Supabase Presence 註冊失敗：' + presenceStatus);
      remotePlayers.clear();
      setStatus({ connected: true, connecting: false, roomId: code, sessionId: supabaseSessionId, error: '' }, '已加入 Supabase Realtime 房間：' + code);
      updateSupabasePresence();
      sendSupabaseMessage({ kind: 'sync-request', from: supabaseSessionId });
      startSync();
      return { roomId: code, sessionId: supabaseSessionId, provider: 'supabase' };
    } catch (error) {
      if (channel && supabaseClient) {
        try { await supabaseClient.removeChannel(channel); } catch (_) {}
      }
      if (supabaseChannel === channel) supabaseChannel = null;
      supabaseClient = null;
      supabaseSessionId = '';
      supabaseRoomId = '';
      clearRemotePlayers();
      setStatus({ connected: false, connecting: false, roomId: '', sessionId: '' }, 'Supabase Realtime 連線失敗。', error);
      throw error;
    }
  }

  async function joinOrCreate() {
    if (room) return room;
    if (supabaseChannel) return { roomId: supabaseRoomId, sessionId: supabaseSessionId, provider: 'supabase' };
    if (steamLobbyId) return global.PlumeSteam?.getStatus?.();
    if (settings.provider === 'steam') return joinOrCreateSteam();
    if (settings.provider === 'supabase') return joinSupabaseRoom('quick-' + settings.roomName);
    let sdk;
    try {
      settings = normalizeSettings(settings);
      setStatus({ connecting: true, error: '' }, '正在載入連線模組…');
      sdk = await ensureSDK();
      client = new sdk.Client(settings.serverUrl);
      setStatus({ connecting: true }, '正在建立或加入房間…');
      const joined = await client.joinOrCreate(settings.roomName, connectOptions());
      return attachRoom(joined, sdk);
    } catch (error) {
      client = null;
      setStatus({ connected: false, connecting: false }, '連線失敗。', error);
      throw error;
    }
  }

  async function createRoom() {
    if (room) return room;
    if (settings.provider === 'steam') return createSteamLobby();
    if (settings.provider === 'supabase') return joinSupabaseRoom(createRoomCode());
    let sdk;
    try {
      settings = normalizeSettings(settings);
      setStatus({ connecting: true, error: '' }, '正在載入連線模組…');
      sdk = await ensureSDK();
      client = new sdk.Client(settings.serverUrl);
      const created = await client.create(settings.roomName, connectOptions());
      return attachRoom(created, sdk);
    } catch (error) {
      client = null;
      setStatus({ connected: false, connecting: false }, '建立房間失敗。', error);
      throw error;
    }
  }

  async function joinById(roomId) {
    const id = String(roomId || '').trim();
    if (!id) throw new Error('請輸入房間 ID。');
    if (settings.provider === 'steam') return joinSteamLobby(id);
    if (settings.provider === 'supabase') return joinSupabaseRoom(id);
    if (room || supabaseChannel || steamLobbyId) await leave();
    let sdk;
    try {
      settings = normalizeSettings(settings);
      setStatus({ connecting: true, error: '' }, '正在連線到房間…');
      sdk = await ensureSDK();
      client = new sdk.Client(settings.serverUrl);
      const joined = await client.joinById(id, connectOptions());
      return attachRoom(joined, sdk);
    } catch (error) {
      client = null;
      setStatus({ connected: false, connecting: false }, '加入房間失敗。', error);
      throw error;
    }
  }

  async function leave() {
    serverAuthoritative = false;
    setLocalAuthorityMode(false);
    if (steamLobbyId) return leaveSteamLobby();
    const current = room;
    const realtimeChannel = supabaseChannel;
    serverAuthoritative = false;
    stopSync();
    clearRemotePlayers();
    if (realtimeChannel) {
      supabaseChannel = null;
      try {
        await realtimeChannel.untrack?.();
        if (supabaseClient) await supabaseClient.removeChannel(realtimeChannel);
      } finally {
        supabaseClient = null;
        supabaseSessionId = '';
        supabaseRoomId = '';
        client = null;
        room = null;
        setStatus({ connected: false, connecting: false, roomId: '', sessionId: '', players: 0 }, '已離開 Supabase Realtime 房間。');
      }
      return getStatus();
    }
    if (!current) {
      room = null;
      client = null;
      return setStatus({ connected: false, connecting: false, roomId: '', sessionId: '', players: 0 }, '目前沒有連線。');
    }
    try { await current.leave(); }
    finally {
      if (room === current) room = null;
      client = null;
      setStatus({ connected: false, connecting: false, roomId: '', sessionId: '', players: 0 }, '已離開多人房間。');
    }
    return getStatus();
  }

  function setLocalAuthorityMode(enabled) {
    const player = getLocalPlayer();
    if (!player) return;
    if (!player.runtime || typeof player.runtime !== 'object') player.runtime = { onUpdate: null, error: null };
    if (enabled) player.runtime.serverAuthoritative = true;
    else delete player.runtime.serverAuthoritative;
  }

  function getLocalMovementInput() {
    const input = global.PlumeInput;
    const isPressed = typeof input?.isPressed === 'function'
      ? input.isPressed.bind(input)
      : typeof input?.isKeyPressed === 'function' ? input.isKeyPressed.bind(input) : null;
    if (!isPressed) return { x: 0, y: 0 };
    const pressed = (...keys) => keys.some(key => isPressed(key));
    let x = (pressed('D', 'ArrowRight') ? 1 : 0) - (pressed('A', 'ArrowLeft') ? 1 : 0);
    let y = (pressed('S', 'ArrowDown') ? 1 : 0) - (pressed('W', 'ArrowUp') ? 1 : 0);
    const magnitude = Math.hypot(x, y);
    if (magnitude > 1) { x /= magnitude; y /= magnitude; }
    return { x, y };
  }

  function applyAuthoritativeLocalPlayer() {
    if (!serverAuthoritative || !room?.state?.players) return;
    const statePlayer = room.state.players.get?.(room.sessionId);
    const localPlayer = getLocalPlayer();
    if (!statePlayer || !localPlayer) return;
    const current = global.getGlobalPos ? global.getGlobalPos(localPlayer) : { x: localPlayer.x, y: localPlayer.y };
    const nextX = clamp(statePlayer.x, -100000, 100000, current.x);
    const nextY = clamp(statePlayer.y, -100000, 100000, current.y);
    // Preserve parent/room coordinate spaces by applying a world-space correction.
    localPlayer.x = Number(localPlayer.x || 0) + nextX - Number(current.x || 0);
    localPlayer.y = Number(localPlayer.y || 0) + nextY - Number(current.y || 0);
  }

  function startSync() {
    stopSync();
    const effectiveRate = settings.provider === 'supabase' ? Math.min(settings.syncRate, 5) : settings.syncRate;
    const interval = Math.max(33, Math.round(1000 / effectiveRate));
    syncTimer = global.setInterval(() => {
      if (!room && !supabaseChannel && !steamLobbyId) return;
      const player = getLocalPlayer();
      if (!player) return;
      try {
        if (room && serverAuthoritative) {
          const axes = getLocalMovementInput();
          inputSequence = (inputSequence + 1) % 2147483647;
          room.send('input', { sequence: inputSequence, x: axes.x, y: axes.y });
          return;
        }
        const position = global.getGlobalPos ? global.getGlobalPos(player) : { x: player.x, y: player.y };
        const x = clamp(position?.x, -100000, 100000, 0);
        const y = clamp(position?.y, -100000, 100000, 0);
        if (lastSent && Math.abs(lastSent.x - x) < 0.35 && Math.abs(lastSent.y - y) < 0.35) return;
        lastSent = { x, y };
        if (room) room.send('move', { x, y });
        else if (supabaseChannel) sendSupabaseMessage({ kind: 'move', player: Object.assign(supabasePlayerSnapshot(), { x, y }) });
        else if (steamLobbyId && global.PlumeSteam) global.PlumeSteam.broadcast({ kind: 'move', player: Object.assign(supabasePlayerSnapshot(), { id: steamSessionId, x, y }) }, false);
      } catch (error) { setStatus({ error }, '玩家同步傳輸失敗。', error); }
    }, interval);
  }

  function stopSync() {
    if (syncTimer) global.clearInterval(syncTimer);
    syncTimer = 0;
    lastSent = null;
  }

  function sendEvent(name, data) {
    if (!room && !supabaseChannel && !steamLobbyId) throw new Error('尚未加入多人房間。');
    const eventName = String(name || '').trim();
    if (!/^[a-zA-Z0-9_.:-]{1,64}$/.test(eventName)) throw new Error('網路事件名稱只允許 1～64 個英數字與 _ . : -。');
    let encoded;
    try { encoded = JSON.stringify(data === undefined ? null : data); } catch (_) { throw new Error('網路事件資料必須是可 JSON 序列化的內容。'); }
    if (encoded.length > 8192) throw new Error('網路事件資料不可超過 8 KB。');
    if (room) room.send('plume:event', { name: eventName, data: data === undefined ? null : data });
    else if (supabaseChannel) sendSupabaseMessage({ kind: 'event', name: eventName, data: data === undefined ? null : data, from: supabaseSessionId });
    else requireSteamBridge().broadcast({ kind: 'event', name: eventName, data: data === undefined ? null : data }, true);
    return true;
  }

  function installLobbyUI() {
    if (!settings.enabled || !settings.showLobbyUI || typeof document === 'undefined' || !document.body) {
      if (lobbyRoot) lobbyRoot.hidden = true;
      return false;
    }
    if (!lobbyStyle) {
      lobbyStyle = document.createElement('style');
      lobbyStyle.id = 'plume-network-lobby-style';
      lobbyStyle.textContent = [
        '#plume-network-lobby{position:fixed;z-index:2147483000;top:14px;right:14px;width:min(310px,calc(100vw - 28px));font:13px/1.45 system-ui,"Microsoft JhengHei",sans-serif;color:#e5f2f6;pointer-events:none}',
        '#plume-network-lobby *{box-sizing:border-box}',
        '#plume-network-lobby .pc-network-card{pointer-events:auto;background:rgba(13,22,29,.96);border:1px solid #48616d;border-radius:9px;box-shadow:0 10px 32px rgba(0,0,0,.35);overflow:hidden;backdrop-filter:blur(8px)}',
        '#plume-network-lobby .pc-network-head{display:flex;align-items:center;justify-content:space-between;padding:10px 12px;background:#192a34;border-bottom:1px solid #344b57}',
        '#plume-network-lobby .pc-network-head strong{font-size:13px;letter-spacing:.3px}',
        '#plume-network-lobby button{border:1px solid #45606d;background:#263b46;color:#e7f5f8;border-radius:5px;padding:7px 9px;font:inherit;cursor:pointer}',
        '#plume-network-lobby button:hover{background:#345360}',
        '#plume-network-lobby button:disabled{opacity:.45;cursor:not-allowed}',
        '#plume-network-lobby .pc-network-body{display:grid;gap:9px;padding:11px}',
        '#plume-network-lobby label{display:grid;gap:5px;color:#aac0ca;font-size:11px}',
        '#plume-network-lobby input{width:100%;min-width:0;padding:8px 9px;border:1px solid #405661;border-radius:5px;background:#101a20;color:#f1f7f9;font:13px system-ui,sans-serif;outline:none}',
        '#plume-network-lobby input:focus{border-color:#62c7dc;box-shadow:0 0 0 2px rgba(98,199,220,.15)}',
        '#plume-network-lobby .pc-network-row{display:flex;gap:7px}',
        '#plume-network-lobby .pc-network-row>*{flex:1;min-width:0}',
        '#plume-network-lobby .pc-network-primary{background:#176a72;border-color:#29939a}',
        '#plume-network-lobby .pc-network-status{padding:8px;border:1px solid #344c58;border-radius:5px;background:#14232b;color:#bbd5de;font-size:11px;overflow-wrap:anywhere}',
        '#plume-network-lobby .pc-network-status[data-state="connected"]{border-color:#2d826a;color:#b6efd8}',
        '#plume-network-lobby .pc-network-status[data-state="error"]{border-color:#925b50;color:#ffd5c9}',
        '#plume-network-lobby .pc-network-foot{display:flex;justify-content:space-between;align-items:center;gap:8px;color:#819ba7;font-size:10px}',
        '#plume-network-lobby.is-collapsed .pc-network-body{display:none}',
        '@media(max-width:520px){#plume-network-lobby{top:8px;right:8px;width:min(290px,calc(100vw - 16px))}}'
      ].join('');
      (document.head || document.body).appendChild(lobbyStyle);
    }
    if (!lobbyRoot) {
      lobbyRoot = document.createElement('div');
      lobbyRoot.id = 'plume-network-lobby';
      lobbyRoot.innerHTML =
        '<section class="pc-network-card" aria-label="多人連線面板">' +
          '<header class="pc-network-head"><strong>多人連線</strong><button type="button" data-plume-network-action="collapse">收合</button></header>' +
          '<div class="pc-network-body">' +
            '<label>玩家名稱<input type="text" data-plume-player-name maxlength="24" autocomplete="nickname"></label>' +
            '<div class="pc-network-row"><button type="button" class="pc-network-primary" data-plume-network-action="create">建立房間</button><button type="button" data-plume-network-action="quick">快速配對</button></div>' +
            (settings.provider === 'steam' ? '<button type="button" class="pc-network-primary" data-plume-network-action="invite">邀請 Steam 好友</button>' : '') +
            '<label>房間連線碼<input type="text" data-plume-room-code maxlength="64" placeholder="輸入房主分享的連線碼" autocomplete="off"></label>' +
            '<div class="pc-network-row"><button type="button" data-plume-network-action="join">加入房間</button><button type="button" data-plume-network-action="copy">複製連線碼</button></div>' +
            '<div class="pc-network-status" data-plume-network-status data-state="idle">尚未連線</div>' +
            '<div class="pc-network-foot"><span data-plume-network-players>玩家數：0</span><button type="button" data-plume-network-action="leave">離開房間</button></div>' +
          '</div>' +
        '</section>';
      lobbyRoot.addEventListener('click', handleLobbyClick);
      lobbyRoot.addEventListener('keydown', event => {
        if (event.key === 'Enter' && event.target?.matches?.('[data-plume-room-code]')) {
          event.preventDefault();
          joinFromLobby();
        }
      });
      document.body.appendChild(lobbyRoot);
    }
    lobbyRoot.hidden = false;
    refreshLobbyUI();
    return true;
  }

  function refreshLobbyUI() {
    if (!lobbyRoot) return;
    if (!settings.enabled || !settings.showLobbyUI) {
      lobbyRoot.hidden = true;
      return;
    }
    const current = getStatus();
    const playerInput = lobbyRoot.querySelector('[data-plume-player-name]');
    const codeInput = lobbyRoot.querySelector('[data-plume-room-code]');
    const statusNode = lobbyRoot.querySelector('[data-plume-network-status]');
    const playersNode = lobbyRoot.querySelector('[data-plume-network-players]');
    if (playerInput && document.activeElement !== playerInput && !playerInput.value) playerInput.value = settings.playerName;
    if (codeInput && current.roomId && document.activeElement !== codeInput) codeInput.value = current.roomId;
    if (statusNode) {
      statusNode.textContent = current.error
        ? (current.message || '連線失敗') + '：' + current.error
        : (current.connected ? '已連線 · ' : current.connecting ? '連線中 · ' : '未連線 · ') + (current.message || '');
      statusNode.dataset.state = current.error ? 'error' : current.connected ? 'connected' : current.connecting ? 'connecting' : 'idle';
    }
    if (playersNode) playersNode.textContent = '房間玩家：' + Number(current.players || 0);
    lobbyRoot.hidden = false;
  }

  function applyLobbyPlayerName() {
    const input = lobbyRoot?.querySelector('[data-plume-player-name]');
    if (input) runtimePlayerName = normalizeSettings({ playerName: input.value }).playerName;
  }

  function joinFromLobby() {
    if (!lobbyRoot) return;
    applyLobbyPlayerName();
    const code = lobbyRoot.querySelector('[data-plume-room-code]')?.value || '';
    joinById(code).catch(error => setStatus({ connecting: false }, '加入房間失敗。', error));
  }

  function handleLobbyClick(event) {
    const button = event.target?.closest?.('[data-plume-network-action]');
    if (!button || button.disabled) return;
    const action = button.dataset.plumeNetworkAction;
    if (action === 'collapse') {
      lobbyRoot.classList.toggle('is-collapsed');
      button.textContent = lobbyRoot.classList.contains('is-collapsed') ? '展開' : '收合';
      return;
    }
    if (action === 'copy') {
      const code = String(getStatus().roomId || lobbyRoot.querySelector('[data-plume-room-code]')?.value || '').trim();
      if (!code) { setStatus({}, '尚無連線碼，請先建立房間。'); return; }
      const clipboard = global.navigator?.clipboard;
      if (clipboard?.writeText) {
        clipboard.writeText(code).then(() => setStatus({}, '已複製房間連線碼。')).catch(() => {
          const field = lobbyRoot.querySelector('[data-plume-room-code]');
          field?.select?.();
          setStatus({}, '已選取連線碼，請手動複製。');
        });
      } else {
        const field = lobbyRoot.querySelector('[data-plume-room-code]');
        field?.select?.();
        setStatus({}, '已選取連線碼，請手動複製。');
      }
      return;
    }
    if (action === 'invite') {
      try { requireSteamBridge().openInviteDialog(); } catch (error) { setStatus({ error }, '開啟 Steam 好友邀請失敗。', error); }
      return;
    }
    if (action === 'leave') {
      leave().catch(error => setStatus({}, '離開房間失敗。', error));
      return;
    }
    applyLobbyPlayerName();
    if (action === 'create') createRoom().catch(error => setStatus({ connecting: false }, '建立房間失敗。', error));
    else if (action === 'join') joinFromLobby();
    else if (action === 'quick') joinOrCreate().catch(error => setStatus({ connecting: false }, '快速配對失敗。', error));
  }

  function startAutoWatch() {
    if (autoWatchTimer || typeof global.setInterval !== 'function') return;
    autoWatchTimer = global.setInterval(() => {
      const gameMode = !!(global.document?.body?.classList?.contains('game-mode') || global.__PC_BROWSER_GAME_DATA__);
      if (!gameMode || !settings.enabled) return;
      if (settings.showLobbyUI && !lobbyRoot) installLobbyUI();
      if (settings.autoConnect && !room && !supabaseChannel && !steamLobbyId && !status.connecting) joinOrCreate().catch(() => {});
    }, 500);
  }

  const API = Object.freeze({
    sdkVersion: SDK_VERSION,
    supabaseSdkVersion: SUPABASE_SDK_VERSION,
    ensureSupabasePrivateSession,
    normalizeSettings,
    normalizeServerUrl,
    normalizeSupabaseUrl,
    normalizeSupabaseKey,
    serialize,
    load,
    getSettings,
    updateSettings,
    getStatus,
    joinOrCreate,
    createRoom,
    joinById,
    leave,
    sendEvent,
    getLocalPlayer,
    getRemotePlayers: () => [...remotePlayers.values()].map(player => ({ id: player.id, name: player.name, x: player.x, y: player.y })),
    openLobbyUI: installLobbyUI,
    closeLobbyUI() { if (lobbyRoot) lobbyRoot.hidden = true; },
    onPlayStart() {
      if (settings.provider === 'steam') bindSteamBridge();
      if (settings.enabled && settings.showLobbyUI) installLobbyUI();
      if (settings.enabled && settings.autoConnect && !room && !supabaseChannel && !steamLobbyId && !status.connecting) joinOrCreate().catch(error => setStatus({ connecting: false }, '自動連線失敗。', error));
    },
    onPlayStop() {
      if (lobbyRoot) lobbyRoot.hidden = true;
      runtimePlayerName = '';
      if (room || supabaseChannel || steamLobbyId) leave().catch(error => publishStatus('停止遊戲時離開多人房間失敗。', error));
    }
  });

  global.PlumeNetwork = API;
  startAutoWatch();
})(window);
