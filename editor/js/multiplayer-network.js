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
    showLobbyUI: false,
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
      setStatus({ connected: false, connecting: false, roomId: '', sessionId: '', players: 0 }, '已離開房間（' + code + '）。');
    });
    setStatus({ connected: true, connecting: false, roomId: room.roomId, sessionId: room.sessionId, error: '' }, '已連線到房間：' + room.roomId);
    startSync();
    return room;
  }

  function connectOptions() {
    const player = getLocalPlayer();
    return {
      name: runtimePlayerName || settings.playerName,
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
      if (settings.autoConnect && !room && !status.connecting) joinOrCreate().catch(() => {});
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
    openLobbyUI: installLobbyUI,
    closeLobbyUI() { if (lobbyRoot) lobbyRoot.hidden = true; },
    onPlayStart() {
      if (settings.enabled && settings.showLobbyUI) installLobbyUI();
      if (settings.enabled && settings.autoConnect && !room && !status.connecting) joinOrCreate().catch(() => {});
    },
    onPlayStop() {
      if (lobbyRoot) lobbyRoot.hidden = true;
      runtimePlayerName = '';
      if (room) leave().catch(error => publishStatus('停止遊戲時離開多人房間失敗。', error));
    }
  });

  global.PlumeNetwork = API;
  startAutoWatch();
})(window);
