/* PlumeCore Player Maps v1 — persistent, validated, portable player-created maps. */
(function (global) {
  'use strict';

  const FORMAT = 'PlumeCorePlayerMap';
  const VERSION = 1;
  const STORE_KEY = 'PlumeCore.PlayerMaps.v1';
  const MAX_MAPS = 24;
  const MAX_OBJECTS = 2000;
  const MAX_MAP_BYTES = 4 * 1024 * 1024;
  const MAX_TOTAL_BYTES = 20 * 1024 * 1024;
  const NODE_TYPES = new Set([
    'rect','shape_rect','shape_text','shape_sprite','tilemap',
    'wall_collider','char_collider','box_collider','rigid_body','wasd','gravity','jump','bounce',
    'camera_follow','world_bounds','particle','appearance','light_point',
    'gravity_inversion','life','damage','projectile','skill','timer','random',
    'trigger_area','status_effect','state_machine','object_pool','room_portal','click_teleport','audio',
    'ui_canvas','ui_panel','ui_scroll_view','ui_text','ui_button','ui_timer','ui_health_bar',
    'ui_random_number','ui_progress_bar','ui_checkbox','ui_slider',
    'ui_virtual_joystick','ui_touch_button','key_trigger'
  ]);
  const BLOCKED_KEYS = new Set([
    '__proto__','prototype','constructor','runtime','scriptText','commandText',
    'scriptLifecycle','lowLevelCode','appCode','appKey','onUpdate','onStart','onFixedUpdate','onStop'
  ]);
  const INTERNAL_KEYS = new Set([
    'vx','vy','isGrounded','_prevJumpPressed','_touchingWorld','_touchingWall',
    '_touchingWallNames','_touchingWallContacts','_particles','_wasTriggered',
    '_previousParticleContactSets','_lastEmitTime','_emitStartTime','_wasPressed',
    '_activeUntil','_lastTriggerTime','_imgEl','_videoEl'
  ]);

  function fail(message) { throw new Error(message); }
  function isPlainObject(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto === null) return true;
    // Accept plain objects from another JS realm (JSON files, iframe / VM tests)
    // while still rejecting instances whose prototype is a custom class.
    return Object.getPrototypeOf(proto) === null;
  }
  function text(value, max, fallback = '') {
    const out = String(value == null ? fallback : value).replace(/[\u0000-\u001f\u007f]/g, '').trim();
    return out.slice(0, max) || fallback;
  }
  function makeId() {
    try {
      if (global.crypto?.randomUUID) return global.crypto.randomUUID();
    } catch (_) {}
    return 'map-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);
  }
  function byteLength(value) {
    const str = typeof value === 'string' ? value : JSON.stringify(value);
    if (typeof TextEncoder === 'function') return new TextEncoder().encode(str).length;
    return unescape(encodeURIComponent(str)).length;
  }
  function namespace() {
    return String(global.PlumeSave?.namespace || global.__PC_BROWSER_GAME_META__?.name ||
      global.PlumeProjectMeta?.name || 'PlumeCore Game').slice(0, 160);
  }
  function storageKey() { return STORE_KEY + ':' + encodeURIComponent(namespace()); }
  async function readStore() {
    let raw = null;
    if (global.PlumeCoreBrowserStore?.get) {
      raw = await global.PlumeCoreBrowserStore.get(storageKey());
    } else if (global.PlumeSave?.get) {
      return normalizeStore(global.PlumeSave.get('player-maps-v1', null));
    } else if (global.localStorage) {
      raw = global.localStorage.getItem(storageKey());
    }
    if (!raw) return { version: VERSION, maps: [] };
    try { return normalizeStore(typeof raw === 'string' ? JSON.parse(raw) : raw); }
    catch (_) { return { version: VERSION, maps: [] }; }
  }
  async function writeStore(store) {
    const normalized = normalizeStore(store);
    const serialized = JSON.stringify(normalized);
    const bytes = byteLength(serialized);
    if (bytes > MAX_TOTAL_BYTES) fail('玩家地圖總容量超過 20 MB，請刪除不需要的地圖。');
    if (global.PlumeCoreBrowserStore?.set) {
      await global.PlumeCoreBrowserStore.set(storageKey(), serialized);
    } else if (global.PlumeSave?.set) {
      global.PlumeSave.set('player-maps-v1', normalized);
    } else if (global.localStorage) {
      global.localStorage.setItem(storageKey(), serialized);
    } else {
      fail('此執行環境沒有可用的持久化儲存。');
    }
    return normalized;
  }
  function normalizeStore(raw) {
    const source = isPlainObject(raw) ? raw : {};
    const maps = Array.isArray(source.maps) ? source.maps : [];
    return {
      version: VERSION,
      maps: maps.slice(0, MAX_MAPS).map(normalizeMap).filter(Boolean)
    };
  }

  function cleanValue(value, depth = 0) {
    if (depth > 12) fail('地圖資料的巢狀層級超過限制。');
    if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
    if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
    if (Array.isArray(value)) {
      if (value.length > 10000) fail('地圖陣列資料超過限制。');
      return value.map(item => cleanValue(item, depth + 1));
    }
    if (!isPlainObject(value)) fail('地圖含有不支援的物件資料。');
    const output = Object.create(null);
    const entries = Object.entries(value);
    if (entries.length > 300) fail('單一物件欄位數超過限制。');
    for (const [key, item] of entries) {
      if (BLOCKED_KEYS.has(key) || INTERNAL_KEYS.has(key) || key.startsWith('_') || key.startsWith('__')) continue;
      output[key] = cleanValue(item, depth + 1);
    }
    return output;
  }

  function normalizeNode(raw) {
    if (!isPlainObject(raw)) fail('地圖節點格式錯誤。');
    const nodeType = String(raw.nodeType || '');
    if (!NODE_TYPES.has(nodeType)) fail('地圖含有不允許的節點類型：' + nodeType);
    if (raw.id == null || !(typeof raw.id === 'string' || typeof raw.id === 'number')) fail('地圖節點缺少有效 ID。');
    const id = String(raw.id);
    if (id.length > 128) fail('地圖節點 ID 過長。');
    const parentId = raw.parentId == null ? null : String(raw.parentId);
    if (parentId && parentId.length > 128) fail('地圖父節點 ID 過長。');
    const clean = cleanValue(raw);
    clean.id = id;
    clean.parentId = parentId;
    clean.nodeType = nodeType;
    clean.name = text(raw.name, 120, nodeType);
    clean.x = finite(raw.x, 0);
    clean.y = finite(raw.y, 0);
    clean.width = clamp(raw.width, 0.1, 100000, 40);
    clean.height = clamp(raw.height, 0.1, 100000, 40);
    clean.color = /^#[0-9a-f]{6}$/i.test(String(raw.color || '')) ? raw.color : '#47a3ff';
    clean.roomId = 'player-map-room';
    clean.isGlobal = false;
    return clean;
  }
  function finite(value, fallback) {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
  }
  function clamp(value, min, max, fallback) {
    return Math.max(min, Math.min(max, Number.isFinite(Number(value)) ? Number(value) : fallback));
  }
  function validateGraph(objects) {
    if (!Array.isArray(objects) || !objects.length || objects.length > MAX_OBJECTS) fail('地圖物件數量必須介於 1 到 2000。');
    const ids = new Set();
    for (const object of objects) {
      if (ids.has(object.id)) fail('地圖含有重複節點 ID：' + object.id);
      ids.add(object.id);
    }
    for (const object of objects) {
      if (object.parentId != null && !ids.has(object.parentId)) fail('找不到父節點：' + object.parentId);
      if (object.parentId === object.id) fail('地圖節點不能成為自己的父節點。');
    }
    // A bounded topological pass rejects cycles before the scene is mutated.
    const placed = new Set();
    let remaining = objects.slice();
    while (remaining.length) {
      const ready = remaining.filter(object => object.parentId == null || placed.has(object.parentId));
      if (!ready.length) fail('地圖節點階層含有循環或無法解析的父子關係。');
      ready.forEach(object => placed.add(object.id));
      const readyIds = new Set(ready.map(object => object.id));
      remaining = remaining.filter(object => !readyIds.has(object.id));
    }
    return true;
  }

  function normalizeMap(raw) {
    if (!isPlainObject(raw) || raw.format !== FORMAT || Number(raw.version) !== VERSION) return null;
    try {
      const objects = raw.objects.map(normalizeNode);
      validateGraph(objects);
      const map = {
        format: FORMAT, version: VERSION,
        id: text(raw.id, 80, makeId()),
        name: text(raw.name, 48, '未命名地圖'),
        createdAt: text(raw.createdAt, 40, new Date().toISOString()),
        updatedAt: text(raw.updatedAt, 40, new Date().toISOString()),
        room: normalizeRoom(raw.room),
        objects
      };
      if (byteLength(map) > MAX_MAP_BYTES) return null;
      return map;
    } catch (_) { return null; }
  }
  function normalizeRoom(raw) {
    const source = isPlainObject(raw) ? raw : {};
    return {
      name: text(source.name, 48, '玩家地圖'),
      offsetX: clamp(source.offsetX, -100000, 100000, 0),
      offsetY: clamp(source.offsetY, -100000, 100000, 0),
      simulation: source.simulation === 'low' ? 'low' : 'pause',
      lowFrequencyHz: clamp(source.lowFrequencyHz, 0.1, 30, 2),
      loadingPolicy: source.loadingPolicy === 'manual' ? 'manual' : 'automatic'
    };
  }
  function getProjectData() {
    const host = global.PlumeCoreAIHost;
    if (typeof host?.getProjectData === 'function') return host.getProjectData();
    if (typeof global.__plumeGetProjectData === 'function') return global.__plumeGetProjectData();
    fail('遊戲場景存取介面尚未就緒。');
  }
  function getRoomObjects(project, roomId) {
    const roomIds = new Set((project.objects || [])
      .filter(object => object && !object.isGlobal && String(object.roomId || project.rooms?.[0]?.id || 'room-1') === String(roomId))
      .map(object => String(object.id)));
    // Remove orphaned descendants of global or foreign-room objects.
    const selected = (project.objects || []).filter(object => roomIds.has(String(object.id)));
    const kept = new Set(selected.filter(object => object.parentId == null).map(object => String(object.id)));
    let changed = true;
    while (changed) {
      changed = false;
      for (const object of selected) {
        if (kept.has(String(object.id))) continue;
        if (object.parentId != null && kept.has(String(object.parentId))) {
          kept.add(String(object.id)); changed = true;
        }
      }
    }
    return selected.filter(object => kept.has(String(object.id))).map(normalizeNode);
  }
  function currentRoomId(requested) {
    const rooms = global.RoomSystem;
    const id = requested == null ? rooms?.activeRoomId?.() : String(requested);
    if (!id || !rooms?.getRoom?.(id)) fail('找不到要保存的房間。');
    return String(id);
  }
  function requireRuntime() {
    const playing = typeof global.__plumeIsPlaying === 'function'
      ? global.__plumeIsPlaying() === true
      : global.PlumeCoreAIHost?.getIsPlaying?.() === true;
    if (!playing) fail('玩家地圖功能只能在遊戲執行時使用。');
    if (typeof global.createNewObject !== 'function' || !global.RoomSystem) fail('遊戲場景建立介面尚未就緒。');
  }

  async function list() {
    const store = await readStore();
    return store.maps.map(map => ({
      id: map.id, name: map.name, objectCount: map.objects.length,
      updatedAt: map.updatedAt, createdAt: map.createdAt,
      bytes: byteLength(map)
    })).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  }
  async function save(options = {}) {
    requireRuntime();
    const project = getProjectData();
    const roomId = currentRoomId(options.roomId);
    const room = global.RoomSystem.getRoom(roomId);
    const objects = getRoomObjects(project, roomId);
    if (!objects.length) fail('這個房間沒有可保存的玩家地圖物件。');
    validateGraph(objects);
    const now = new Date().toISOString();
    const map = {
      format: FORMAT, version: VERSION, id: text(options.id, 80, makeId()),
      name: text(options.name, 48, room?.name || '玩家地圖'),
      createdAt: now, updatedAt: now,
      room: normalizeRoom(room), objects
    };
    const bytes = byteLength(map);
    if (bytes > MAX_MAP_BYTES) fail('單張玩家地圖超過 4 MB，請減少物件或素材。');
    const store = await readStore();
    const existing = store.maps.findIndex(item => item.id === map.id);
    if (existing >= 0) map.createdAt = store.maps[existing].createdAt;
    else if (store.maps.length >= MAX_MAPS) fail('最多只能保存 24 張玩家地圖，請先刪除舊地圖。');
    if (existing >= 0) store.maps[existing] = map;
    else store.maps.push(map);
    await writeStore(store);
    return { id: map.id, name: map.name, objectCount: map.objects.length, bytes };
  }
  async function getMap(id) {
    const store = await readStore();
    const map = store.maps.find(item => item.id === String(id));
    if (!map) fail('找不到玩家地圖：' + id);
    return map;
  }
  function loadMapObjects(map) {
    const created = [];
    const idMap = new Map();
    const pending = map.objects.slice();
    try {
      while (pending.length) {
        const ready = pending.filter(item => item.parentId == null || idMap.has(item.parentId));
        if (!ready.length) fail('玩家地圖父子階層無法建立。');
        for (const source of ready) {
          const parentId = source.parentId == null ? null : idMap.get(source.parentId);
          let node;
          if (source.nodeType === 'tilemap') {
            const tilemap = source.tilemapData || {};
            const width = Math.max(1, Number(tilemap.columns) || 20);
            const height = Math.max(1, Number(tilemap.rows) || 14);
            const size = Math.max(1, Number(tilemap.tileWidth || tilemap.tileSize) || 24);
            node = global.PlumeEngineSuite?.createTilemap?.(
              source.name, source.x, source.y, width, height, size
            );
            if (!node) fail('無法建立 Tilemap：' + source.name);
            if (parentId != null) node.parentId = parentId;
          } else {
            node = global.createNewObject(parentId, source.nodeType, source.name,
              source.x, source.y, source.width, source.height, source.color);
          }
          if (!node || node.id == null) fail('無法建立地圖物件：' + source.name);
          const oldId = String(source.id);
          // Keep the engine's native ID type (normally a number) for strict hierarchy lookups.
          idMap.set(oldId, node.id);
          const skip = new Set(['id','parentId','nodeType','roomId','isGlobal','runtime','scriptText','commandText','scriptLifecycle']);
          for (const [key, value] of Object.entries(source)) {
            if (skip.has(key) || BLOCKED_KEYS.has(key) || INTERNAL_KEYS.has(key) || key.startsWith('_') || key.startsWith('__')) continue;
            node[key] = cleanValue(value);
          }
          node.parentId = parentId;
          node.roomId = global.RoomSystem.activeRoomId();
          node.isGlobal = false;
          node.scriptText = '';
          node.commandText = '';
          node.scriptLifecycle = { onStart: '', onFixedUpdate: '', onStop: '' };
          created.push(node);
        }
        const readyIds = new Set(ready.map(item => item.id));
        for (let index = pending.length - 1; index >= 0; index--) if (readyIds.has(pending[index].id)) pending.splice(index, 1);
      }
      global.renderScene?.();
      global.refreshHierarchy?.();
      return created;
    } catch (error) {
      global.__plumeRemoveObjects?.(created.map(node => node.id));
      throw error;
    }
  }
  async function load(id, options = {}) {
    requireRuntime();
    const map = await getMap(id);
    // Revalidate the stored copy immediately before adding it to the live scene.
    const verified = normalizeMap(map);
    if (!verified) fail('玩家地圖資料損毀或格式不支援。');
    const room = global.RoomSystem.addRoom(text(options.roomName, 48, map.name));
    if (!room?.id) fail('無法建立玩家地圖房間。');
    Object.assign(room, verified.room, { id: room.id, name: text(options.roomName, 48, map.name), loaded: true });
    // Re-apply the saved room offset after addRoom() has switched once with its default offset.
    global.RoomSystem.switchRoom?.(room.id);
    try {
      const created = loadMapObjects(verified);
      return { id: verified.id, name: verified.name, roomId: room.id, objectCount: created.length };
    } catch (error) {
      // The loader rolls back any created objects before the empty room is removed.
      global.RoomSystem.removeRoom?.(room.id);
      throw error;
    }
  }
  async function remove(id) {
    const store = await readStore();
    const before = store.maps.length;
    store.maps = store.maps.filter(map => map.id !== String(id));
    if (store.maps.length === before) return false;
    await writeStore(store);
    return true;
  }
  async function exportJSON(id) {
    const map = await getMap(id);
    const serialized = JSON.stringify(map, null, 2);
    if (byteLength(serialized) > MAX_MAP_BYTES) fail('玩家地圖匯出檔超過 4 MB。');
    return serialized;
  }
  async function download(id) {
    const map = await getMap(id);
    if (typeof Blob !== 'function' || !global.URL?.createObjectURL || !global.document) fail('此執行環境不支援下載地圖檔案。');
    const blob = new Blob([JSON.stringify(map, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = global.URL.createObjectURL(blob);
    const anchor = global.document.createElement('a');
    anchor.href = url;
    anchor.download = (map.name.replace(/[\\/:*?"<>|]/g, '_') || 'player-map') + '.plumemap.json';
    anchor.hidden = true;
    global.document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    global.setTimeout(() => global.URL.revokeObjectURL(url), 30000);
    return { id: map.id, name: map.name };
  }
  async function importJSON(input, options = {}) {
    let raw = input;
    if (typeof input === 'string') {
      if (byteLength(input) > MAX_MAP_BYTES) fail('地圖匯入檔超過 4 MB。');
      try { raw = JSON.parse(input); } catch (_) { fail('地圖檔不是有效的 JSON。'); }
    }
    if (!isPlainObject(raw) || raw.format !== FORMAT || Number(raw.version) !== VERSION) {
      fail('地圖檔格式錯誤或版本不支援。');
    }
    if (!Array.isArray(raw.objects)) fail('地圖缺少有效的物件陣列。');
    // Surface precise whitelist and hierarchy errors for user-provided files instead of
    // collapsing every validation failure into the generic unsupported-format message.
    const validatedObjects = raw.objects.map(normalizeNode);
    validateGraph(validatedObjects);
    const map = normalizeMap(raw);
    if (!map) fail('地圖資料超過容量限制或包含不支援欄位。');
    map.id = makeId();
    map.name = text(options.name, 48, map.name);
    map.createdAt = new Date().toISOString();
    map.updatedAt = map.createdAt;
    const store = await readStore();
    if (store.maps.length >= MAX_MAPS) fail('最多只能保存 24 張玩家地圖，請先刪除舊地圖。');
    store.maps.push(map);
    await writeStore(store);
    return { id: map.id, name: map.name, objectCount: map.objects.length };
  }
  async function importFile(file) {
    if (!file || typeof file.text !== 'function') fail('請選擇有效的玩家地圖 JSON 檔。');
    if (Number(file.size) > MAX_MAP_BYTES) fail('地圖匯入檔不可超過 4 MB。');
    return importJSON(await file.text());
  }

  let panel = null;
  let panelStatus = null;
  async function refreshManager() {
    if (!panel) return;
    const listNode = panel.querySelector('[data-pc-map-list]');
    listNode.replaceChildren();
    const maps = await list();
    if (!maps.length) {
      const empty = document.createElement('p');
      empty.className = 'pc-player-map-empty';
      empty.textContent = '尚未保存地圖。可以先保存目前房間。';
      listNode.appendChild(empty);
    }
    for (const map of maps) {
      const row = document.createElement('article');
      row.className = 'pc-player-map-row';
      const info = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = map.name;
      const meta = document.createElement('small');
      meta.textContent = map.objectCount + ' 個物件 · ' + (map.bytes / 1024).toFixed(1) + ' KB';
      info.append(title, meta);
      const actions = document.createElement('div');
      actions.className = 'pc-player-map-actions';
      for (const [label, action] of [['載入','load'],['匯出','export'],['刪除','delete']]) {
        const button = document.createElement('button');
        button.type = 'button'; button.textContent = label; button.dataset.action = action; button.dataset.id = map.id;
        actions.appendChild(button);
      }
      row.append(info, actions);
      listNode.appendChild(row);
    }
  }
  function setStatus(message, error = false) {
    if (!panelStatus) return;
    panelStatus.textContent = String(message || '');
    panelStatus.dataset.state = error ? 'error' : 'ok';
  }
  async function handleManagerClick(event) {
    const button = event.target?.closest?.('[data-action]');
    if (!button) return;
    const action = button.dataset.action, id = button.dataset.id;
    try {
      if (action === 'close') { closeManager(); return; }
      if (action === 'save') {
        const name = panel.querySelector('[data-map-name]')?.value || '';
        const result = await save({ name });
        setStatus('已保存「' + result.name + '」，共 ' + result.objectCount + ' 個物件。');
      } else if (action === 'import') {
        panel.querySelector('[data-map-file]')?.click();
        return;
      } else if (action === 'load') {
        const result = await load(id);
        setStatus('已載入「' + result.name + '」；建立新房間並還原 ' + result.objectCount + ' 個物件。');
      } else if (action === 'export') {
        const result = await download(id);
        setStatus('已匯出「' + result.name + '」地圖檔。');
      } else if (action === 'delete') {
        if (!global.confirm?.('確定刪除此玩家地圖？已載入遊戲中的房間不會被刪除。')) return;
        await remove(id);
        setStatus('已刪除保存的地圖。');
      }
      await refreshManager();
    } catch (error) { setStatus(error.message, true); }
  }
  function openManager() {
    requireRuntime();
    if (!global.document?.body) fail('目前執行環境沒有遊戲畫面。');
    if (!panel) {
      const style = document.createElement('style');
      style.id = 'pc-player-map-style';
      style.textContent = [
        '#pc-player-map-panel{position:fixed;z-index:2147483200;top:50%;left:50%;transform:translate(-50%,-50%);width:min(520px,calc(100vw - 24px));max-height:min(78vh,720px);overflow:auto;padding:16px;background:#101922;border:1px solid #496374;border-radius:12px;color:#e8f2f7;box-shadow:0 24px 80px #0009;font:13px/1.5 system-ui,"Microsoft JhengHei",sans-serif}',
        '#pc-player-map-panel *{box-sizing:border-box}#pc-player-map-panel header{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:12px}',
        '#pc-player-map-panel h2{font-size:16px;margin:0}#pc-player-map-panel button{border:1px solid #466274;border-radius:6px;padding:7px 10px;background:#223745;color:#eaf6fa;font:inherit;cursor:pointer}',
        '#pc-player-map-panel button:hover{background:#315064}#pc-player-map-panel input[type=text]{min-width:0;width:100%;padding:9px;border:1px solid #3f5968;border-radius:6px;background:#0b1218;color:#fff;font:inherit}',
        '#pc-player-map-panel .pc-player-map-tools{display:flex;gap:7px;margin:10px 0}#pc-player-map-panel .pc-player-map-tools button{flex:1}',
        '#pc-player-map-panel .pc-player-map-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px;align-items:center;padding:10px 0;border-top:1px solid #2b3c48}',
        '#pc-player-map-panel .pc-player-map-row strong,#pc-player-map-panel .pc-player-map-row small{display:block;overflow-wrap:anywhere}#pc-player-map-panel .pc-player-map-row small{color:#9db0bc;font-size:11px;margin-top:3px}',
        '#pc-player-map-panel .pc-player-map-actions{display:flex;gap:5px}#pc-player-map-panel .pc-player-map-actions button{padding:6px 8px;font-size:11px}',
        '#pc-player-map-panel .pc-player-map-empty{padding:18px 4px;color:#9db0bc;text-align:center}',
        '#pc-player-map-panel [data-map-status]{margin-top:10px;min-height:20px;color:#97ddc0}#pc-player-map-panel [data-map-status][data-state=error]{color:#ffb5a9}',
        '@media(max-width:480px){#pc-player-map-panel .pc-player-map-row{grid-template-columns:1fr}#pc-player-map-panel .pc-player-map-actions button{flex:1}}'
      ].join('');
      document.head.appendChild(style);
      panel = document.createElement('section');
      panel.id = 'pc-player-map-panel';
      panel.setAttribute('role','dialog');
      panel.setAttribute('aria-modal','true');
      panel.setAttribute('aria-label','玩家地圖管理');
      panel.innerHTML = '<header><h2>玩家地圖管理</h2><button type="button" data-action="close">關閉</button></header>' +
        '<input type="text" maxlength="48" data-map-name placeholder="目前房間保存名稱（選填）">' +
        '<div class="pc-player-map-tools"><button type="button" data-action="save">保存目前房間</button><button type="button" data-action="import">匯入地圖 JSON</button></div>' +
        '<input hidden type="file" accept=".json,.plumemap.json,application/json" data-map-file>' +
        '<div data-pc-map-list></div><div data-map-status role="status"></div>';
      panelStatus = panel.querySelector('[data-map-status]');
      panel.addEventListener('click', handleManagerClick);
      panel.querySelector('[data-map-file]').addEventListener('change', async event => {
        const file = event.target.files?.[0]; event.target.value = '';
        if (!file) return;
        try {
          const result = await importFile(file);
          setStatus('已匯入「' + result.name + '」，請從清單載入。');
          await refreshManager();
        } catch (error) { setStatus(error.message, true); }
      });
      document.body.appendChild(panel);
    }
    panel.hidden = false;
    refreshManager().catch(error => setStatus(error.message, true));
    return true;
  }
  function closeManager() { if (panel) panel.hidden = true; return true; }

  const API = Object.freeze({
    list, save, load, remove, exportJSON, download, importJSON, importFile,
    openManager, closeManager,
    get format() { return FORMAT; },
    get limits() { return Object.freeze({ maxMaps: MAX_MAPS, maxObjects: MAX_OBJECTS, maxMapBytes: MAX_MAP_BYTES }); }
  });
  global.PlumePlayerMaps = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
