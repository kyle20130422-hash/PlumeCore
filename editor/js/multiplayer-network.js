/* PlumeCore Multiplayer — Colyseus 0.18 client bridge. */
(global => {
  'use strict';

  const SDK_VERSION = '0.18.10';
  const DEFAULTS = {
    enabled: false,
    autoConnect: false,
    serverUrl: 'http://localhost:2567',
    roomName: 'plume_room',
    playerName: 'Player',
    syncRate: 20
  };
  let settings = normalizeSettings({});
  let client = null;
  let room = null;
  let sdkPromise = null;
  let syncTimer = 0;
  let autoWatchTimer = 0;
  let lastSent = null;
  let status = { connected: false, connecting: false, message: '尚未連線', roomId: '', sessionId: '', players: 0, error: '' };
  const remotePlayers = new Map();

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

  function normalizeSettings(raw) {
    const source = raw && typeof raw === 'object' ? raw : {};
    let serverUrl = DEFAULTS.serverUrl;
    try { serverUrl = normalizeServerUrl(source.serverUrl || DEFAULTS.serverUrl); } catch (_) {}
    return {
      enabled: source.enabled === true,
      autoConnect: source.autoConnect === true,
      serverUrl,
      roomName: String(source.roomName || DEFAULTS.roomName).trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) || DEFAULTS.roomName,
      playerName: String(source.playerName || DEFAULTS.playerName).trim().replace(/[<>\u0000-\u001f]/g, '').slice(0, 24) || DEFAULTS.playerName,
      syncRate: Math.round(clamp(source.syncRate, 5, 30, DEFAULTS.syncRate))
    };
  }

  function publishStatus(message, error) {
    if (message) status.message = String(message);
    status.error = error ? String(error.message || error) : '';
    if (typeof global.dispatchEvent === 'function' && typeof global.CustomEvent === 'function') {
      global.dispatchEvent(new global.CustomEvent('plumecore:network-status', { detail: getStatus() }));
    }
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
    try { players = room?.state?.players?.size || 0; } catch (_) {}
    return Object.assign({}, status, {
      connected: !!room && status.connected,
      roomId: room?.roomId || status.roomId || '',
      sessionId: room?.sessionId || status.sessionId || '',
      players
    });
  }

  function getSettings() { return Object.assign({}, settings); }

  function updateSettings(raw) {
    const merged = Object.assign({}, settings, raw || {});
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
    if (!room || !sessionId || sessionId === room.sessionId || !playerState) return null;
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

  function attachRoom(nextRoom, sdk) {
    room = nextRoom;
    remotePlayers.clear();
    lastSent = null;
    const callbacks = sdk.Callbacks.get(room);
    callbacks.onAdd('players', (player, sessionId) => {
      if (String(sessionId) === String(room.sessionId)) return;
      const sync = () => updateRemotePlayer(sessionId, player);
      sync();
      for (const field of ['x', 'y', 'name', 'color']) {
        try { callbacks.listen(player, field, sync); } catch (_) {}
      }
    });
    callbacks.onRemove('players', (_player, sessionId) => removeRemotePlayer(sessionId));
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
      setStatus({ connected: false, connecting: false, roomId: '', sessionId: '', players: 0 }, '已離開房間（' + code + '）。');
    });
    setStatus({ connected: true, connecting: false, roomId: room.roomId, sessionId: room.sessionId, error: '' }, '已連線到房間：' + room.roomId);
    startSync();
    return room;
  }

  function connectOptions() {
    const player = getLocalPlayer();
    return {
      name: settings.playerName,
      color: safeColor(player?.color || '#47c7a4')
    };
  }

  async function joinOrCreate() {
    if (room) return room;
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
    if (room) await leave();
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
    const current = room;
    stopSync();
    clearRemotePlayers();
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

  function startSync() {
    stopSync();
    const interval = Math.max(33, Math.round(1000 / settings.syncRate));
    syncTimer = global.setInterval(() => {
      if (!room) return;
      const player = getLocalPlayer();
      if (!player) return;
      const position = global.getGlobalPos ? global.getGlobalPos(player) : { x: player.x, y: player.y };
      const x = clamp(position?.x, -100000, 100000, 0);
      const y = clamp(position?.y, -100000, 100000, 0);
      if (lastSent && Math.abs(lastSent.x - x) < 0.35 && Math.abs(lastSent.y - y) < 0.35) return;
      lastSent = { x, y };
      try { room.send('move', { x, y }); } catch (error) { setStatus({ error }, '玩家位置傳送失敗。', error); }
    }, interval);
  }

  function stopSync() {
    if (syncTimer) global.clearInterval(syncTimer);
    syncTimer = 0;
    lastSent = null;
  }

  function sendEvent(name, data) {
    if (!room) throw new Error('尚未加入多人房間。');
    const eventName = String(name || '').trim();
    if (!/^[a-zA-Z0-9_.:-]{1,64}$/.test(eventName)) throw new Error('網路事件名稱只允許 1～64 個英數字與 _ . : -。');
    let encoded;
    try { encoded = JSON.stringify(data === undefined ? null : data); } catch (_) { throw new Error('網路事件資料必須是可 JSON 序列化的內容。'); }
    if (encoded.length > 8192) throw new Error('網路事件資料不可超過 8 KB。');
    room.send('plume:event', { name: eventName, data: data === undefined ? null : data });
    return true;
  }

  function startAutoWatch() {
    if (autoWatchTimer || typeof global.setInterval !== 'function') return;
    autoWatchTimer = global.setInterval(() => {
      if (!settings.enabled || !settings.autoConnect || room || status.connecting) return;
      const gameMode = !!(global.document?.body?.classList?.contains('game-mode') || global.__PC_BROWSER_GAME_DATA__);
      if (gameMode) joinOrCreate().catch(() => {});
    }, 500);
  }

  const API = Object.freeze({
    sdkVersion: SDK_VERSION,
    normalizeSettings,
    normalizeServerUrl,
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
    onPlayStart() {
      if (settings.enabled && settings.autoConnect && !room && !status.connecting) joinOrCreate().catch(() => {});
    },
    onPlayStop() {
      if (room) leave().catch(error => publishStatus('停止遊戲時離開多人房間失敗。', error));
    }
  });

  global.PlumeNetwork = API;
  startAutoWatch();
})(window);
