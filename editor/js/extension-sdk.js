/* PlumeCore Extension SDK v1 — explicit capability grants for trusted extensions. */
(function (root, factory) {
  const api = factory(root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.PlumeExtensionSDK = api;
})(typeof window !== 'undefined' ? window : globalThis, function (global) {
  'use strict';

  const API_VERSION = '1.0';
  const MAX_STORAGE_BYTES = 256 * 1024;
  const MAX_EXTENSION_COUNT = 64;
  const PERMISSIONS = new Set([
    'scene.read', 'scene.write', 'events.subscribe', 'events.emit',
    'storage.read', 'storage.write', 'physics.query', 'network.events'
  ]);
  const NODE_TYPES = new Set([
    'rect','shape_rect','shape_text','shape_sprite','tilemap',
    'wall_collider','char_collider','box_collider','wasd','gravity','jump','bounce',
    'camera_follow','world_bounds','particle','appearance','light_point',
    'gravity_inversion','life','damage','projectile','skill','timer','random',
    'trigger_area','status_effect','state_machine','object_pool','room_portal','audio',
    'ui_canvas','ui_panel','ui_scroll_view','ui_text','ui_button','ui_timer','ui_health_bar',
    'ui_random_number','ui_progress_bar','ui_checkbox','ui_slider',
    'ui_virtual_joystick','ui_touch_button','key_trigger'
  ]);
  const MUTABLE_FIELDS = new Set(['name','x','y','width','height','color','visible','enabled']);
  const BLOCKED_KEYS = new Set(['__proto__','prototype','constructor','scriptText','commandText','scriptLifecycle','runtime','lowLevelCode']);
  const registry = new Map();

  function fail(message) { throw new Error(message); }
  function isObject(value) { return !!value && typeof value === 'object' && !Array.isArray(value); }
  function finite(value, fallback = 0) { const number = Number(value); return Number.isFinite(number) ? number : fallback; }
  function clamp(value, min, max, fallback = min) { return Math.max(min, Math.min(max, finite(value, fallback))); }
  function cleanText(value, max = 120) {
    return String(value == null ? '' : value).replace(/[<>\u0000-\u001f\u007f]/g, '').trim().slice(0, max);
  }
  function cloneJSON(value, maxBytes = MAX_STORAGE_BYTES) {
    let serialized;
    try { serialized = JSON.stringify(value); } catch (_) { fail('擴充資料必須是可 JSON 序列化的內容。'); }
    if (typeof serialized !== 'string') fail('擴充資料不是有效 JSON。');
    const bytes = typeof TextEncoder === 'function' ? new TextEncoder().encode(serialized).length : unescape(encodeURIComponent(serialized)).length;
    if (bytes > maxBytes) fail('擴充資料超過容量限制。');
    return JSON.parse(serialized);
  }
  function normalizeManifest(raw) {
    if (!isObject(raw)) fail('擴充套件 Manifest 必須是 JSON 物件。');
    const id = String(raw.id || '').trim();
    if (!/^[a-z0-9][a-z0-9._-]{2,79}$/i.test(id)) fail('擴充 ID 必須是 3～80 個英數字、點、底線或連字號。');
    const version = String(raw.version || '');
    if (!/^\d+\.\d+\.\d+(?:-[0-9a-z.-]+)?$/i.test(version)) fail('擴充版本必須使用 SemVer 格式。');
    const apiVersion = String(raw.apiVersion || API_VERSION);
    if (apiVersion !== API_VERSION) fail('不支援這個 Extension API 版本：' + apiVersion);
    const requested = Array.isArray(raw.permissions) ? [...new Set(raw.permissions.map(String))] : [];
    for (const permission of requested) if (!PERMISSIONS.has(permission)) fail('不支援的擴充權限：' + permission);
    return Object.freeze({
      id,
      name: cleanText(raw.name || id, 80),
      version,
      apiVersion,
      description: cleanText(raw.description || '', 240),
      permissions: Object.freeze(requested)
    });
  }
  function requirePermission(grants, permission) {
    if (!grants.has(permission)) fail('擴充尚未獲得權限：' + permission);
  }
  function getProjectData() {
    if (typeof global.__plumeGetProjectData !== 'function') fail('目前執行環境不支援場景讀取。');
    const data = global.__plumeGetProjectData();
    if (!isObject(data) || !Array.isArray(data.objects)) fail('目前專案資料格式不正確。');
    return data;
  }
  function publicNode(node) {
    return Object.freeze({
      id: String(node.id),
      parentId: node.parentId == null ? null : String(node.parentId),
      nodeType: String(node.nodeType || ''),
      name: cleanText(node.name || '', 120),
      x: finite(node.x), y: finite(node.y),
      width: finite(node.width), height: finite(node.height),
      color: /^#[0-9a-f]{6}$/i.test(String(node.color || '')) ? node.color : '#47a3ff',
      visible: node.visible !== false,
      enabled: node.enabled !== false,
      roomId: node.roomId == null ? null : String(node.roomId)
    });
  }
  function createContext(manifest, grants) {
    const id = manifest.id;
    const context = {
      manifest,
      apiVersion: API_VERSION,
      scene: Object.freeze({
        getSummary() {
          requirePermission(grants, 'scene.read');
          const project = getProjectData();
          return Object.freeze({
            name: cleanText(project.name || '', 120),
            objectCount: project.objects.length,
            roomCount: Array.isArray(project.rooms) ? project.rooms.length : 0
          });
        },
        getNodes(options = {}) {
          requirePermission(grants, 'scene.read');
          const project = getProjectData();
          const query = isObject(options) ? options : {};
          const limit = Math.round(clamp(query.limit, 1, 2000, 500));
          const type = query.nodeType == null ? '' : String(query.nodeType);
          const roomId = query.roomId == null ? '' : String(query.roomId);
          return project.objects
            .filter(node => node && (!type || node.nodeType === type) && (!roomId || String(node.roomId) === roomId))
            .slice(0, limit)
            .map(publicNode);
        },
        createNode(options = {}) {
          requirePermission(grants, 'scene.write');
          if (!isObject(options)) fail('建立節點參數必須是物件。');
          const type = String(options.nodeType || 'rect');
          if (!NODE_TYPES.has(type)) fail('擴充不允許建立這種節點類型：' + type);
          const parentId = options.parentId == null ? null : String(options.parentId);
          if (parentId && !getProjectData().objects.some(node => String(node.id) === parentId)) fail('找不到擴充指定的父節點。');
          const name = cleanText(options.name || type, 120);
          const color = /^#[0-9a-f]{6}$/i.test(String(options.color || '')) ? options.color : '#47a3ff';
          if (typeof global.createNewObject !== 'function') fail('場景建立介面尚未載入。');
          const node = global.createNewObject(
            parentId, type, name,
            clamp(options.x, -100000, 100000, 0),
            clamp(options.y, -100000, 100000, 0),
            clamp(options.width, 0.1, 100000, 40),
            clamp(options.height, 0.1, 100000, 40),
            color
          );
          global.__plumeMarkProjectDirty?.();
          global.renderScene?.();
          return publicNode(node);
        },
        updateNode(nodeId, patch = {}) {
          requirePermission(grants, 'scene.write');
          if (!isObject(patch)) fail('節點更新必須是 JSON 物件。');
          const fields = Object.keys(patch);
          if (!fields.length || fields.length > 16) fail('一次更新需包含 1～16 個欄位。');
          for (const key of fields) if (BLOCKED_KEYS.has(key) || !MUTABLE_FIELDS.has(key)) fail('不允許修改節點欄位：' + key);
          if (typeof global.__plumeFindObject !== 'function') fail('場景節點查詢介面尚未載入。');
          const node = global.__plumeFindObject(String(nodeId));
          if (!node) fail('找不到要更新的節點。');
          for (const [key, value] of Object.entries(patch)) {
            if (['x','y'].includes(key)) node[key] = clamp(value, -100000, 100000, finite(node[key]));
            else if (['width','height'].includes(key)) node[key] = clamp(value, 0.1, 100000, finite(node[key], 40));
            else if (key === 'color') {
              if (!/^#[0-9a-f]{6}$/i.test(String(value))) fail('color 必須是 #RRGGBB。');
              node.color = value;
            } else if (key === 'visible' || key === 'enabled') node[key] = value === true;
            else if (key === 'name') node.name = cleanText(value, 120);
          }
          global.__plumeMarkProjectDirty?.();
          global.renderScene?.();
          global.refreshHierarchy?.();
          return publicNode(node);
        },
        removeNode(nodeId) {
          requirePermission(grants, 'scene.write');
          if (typeof global.__plumeRemoveObjects !== 'function') fail('場景刪除介面尚未載入。');
          const removed = global.__plumeRemoveObjects([String(nodeId)]) > 0;
          if (removed) global.__plumeMarkProjectDirty?.();
          return removed;
        }
      }),
      events: Object.freeze({
        on(eventName, handler) {
          requirePermission(grants, 'events.subscribe');
          if (typeof handler !== 'function') fail('事件監聽器必須是函式。');
          const name = String(eventName || '').trim();
          if (!/^[a-zA-Z0-9_.:-]{1,64}$/.test(name)) fail('事件名稱格式錯誤。');
          if (!global.PlumeEvents?.on) fail('PlumeEvents 尚未載入。');
          const unsubscribe = global.PlumeEvents.on(name, handler);
          const entry = registry.get(id);
          if (entry && typeof unsubscribe === 'function') entry.cleanups.push(unsubscribe);
          return unsubscribe;
        },
        emit(eventName, payload) {
          requirePermission(grants, 'events.emit');
          const name = String(eventName || '').trim();
          if (!/^[a-zA-Z0-9_.:-]{1,64}$/.test(name)) fail('事件名稱格式錯誤。');
          if (!global.PlumeEvents?.emit) fail('PlumeEvents 尚未載入。');
          global.PlumeEvents.emit(name, cloneJSON(payload));
          return true;
        }
      }),
      storage: Object.freeze({
        async get(key, fallback = null) {
          requirePermission(grants, 'storage.read');
          const storeKey = 'PlumeCore.Extension.v1:' + encodeURIComponent(id) + ':' + encodeURIComponent(String(key || '').slice(0, 80));
          const raw = await global.PlumeCoreBrowserStore?.get?.(storeKey);
          if (raw == null) return fallback;
          try { return cloneJSON(typeof raw === 'string' ? JSON.parse(raw) : raw); } catch (_) { return fallback; }
        },
        async set(key, value) {
          requirePermission(grants, 'storage.write');
          const storeKey = 'PlumeCore.Extension.v1:' + encodeURIComponent(id) + ':' + encodeURIComponent(String(key || '').slice(0, 80));
          const safe = cloneJSON(value);
          if (!global.PlumeCoreBrowserStore?.set) fail('擴充資料庫尚未載入。');
          await global.PlumeCoreBrowserStore.set(storeKey, JSON.stringify(safe));
          return safe;
        }
      }),
      physics: Object.freeze({
        overlapPoint(...args) { requirePermission(grants, 'physics.query'); return global.PlumePhysics?.overlapPoint?.(...args) || []; },
        overlapRect(...args) { requirePermission(grants, 'physics.query'); return global.PlumePhysics?.overlapRect?.(...args) || []; },
        overlapCircle(...args) { requirePermission(grants, 'physics.query'); return global.PlumePhysics?.overlapCircle?.(...args) || []; },
        raycast(...args) { requirePermission(grants, 'physics.query'); return global.PlumePhysics?.raycast?.(...args) || null; },
        shapeCast(...args) { requirePermission(grants, 'physics.query'); return global.PlumePhysics?.shapeCast?.(...args) || []; }
      }),
      network: Object.freeze({
        sendEvent(name, data) {
          requirePermission(grants, 'network.events');
          if (!global.PlumeNetwork?.sendEvent) fail('PlumeNetwork 尚未載入或尚未連線。');
          return global.PlumeNetwork.sendEvent(name, cloneJSON(data, 8192));
        }
      })
    };
    return Object.freeze(context);
  }

  function register(rawManifest, activate, grantedPermissions = []) {
    const manifest = normalizeManifest(rawManifest);
    if (typeof activate !== 'function') fail('擴充必須提供 activate(context) 函式。');
    if (registry.size >= MAX_EXTENSION_COUNT) fail('每個工作階段最多註冊 64 個擴充。');
    if (registry.has(manifest.id)) fail('擴充 ID 已註冊：' + manifest.id);
    const granted = new Set(Array.isArray(grantedPermissions) ? grantedPermissions.map(String) : []);
    for (const permission of granted) if (!PERMISSIONS.has(permission)) fail('授予了未知權限：' + permission);
    for (const permission of manifest.permissions) if (!granted.has(permission)) fail('擴充要求的權限尚未授予：' + permission);
    const entry = { manifest, cleanups: [], dispose: null, context: null };
    registry.set(manifest.id, entry);
    try {
      entry.context = createContext(manifest, granted);
      const cleanup = activate(entry.context);
      if (cleanup != null && typeof cleanup !== 'function') fail('activate() 只允許回傳清理函式或 undefined。');
      entry.dispose = typeof cleanup === 'function' ? cleanup : null;
      return Object.freeze({ id: manifest.id, manifest, grantedPermissions: Object.freeze([...granted]), unregister: () => unregister(manifest.id) });
    } catch (error) {
      registry.delete(manifest.id);
      for (const cleanup of entry.cleanups.reverse()) { try { cleanup(); } catch (_) {} }
      throw error;
    }
  }
  function unregister(id) {
    const entry = registry.get(String(id));
    if (!entry) return false;
    registry.delete(String(id));
    if (entry.dispose) { try { entry.dispose(); } catch (error) { global.log?.('Extension cleanup failed: ' + error.message, 'warn'); } }
    for (const cleanup of entry.cleanups.reverse()) { try { cleanup(); } catch (error) { global.log?.('Extension event cleanup failed: ' + error.message, 'warn'); } }
    return true;
  }
  function list() {
    return [...registry.values()].map(entry => Object.freeze({
      id: entry.manifest.id, name: entry.manifest.name, version: entry.manifest.version,
      apiVersion: entry.manifest.apiVersion, permissions: entry.manifest.permissions
    }));
  }
  function unregisterAll() {
    const ids = [...registry.keys()];
    ids.forEach(unregister);
    return ids.length;
  }

  return Object.freeze({
    apiVersion: API_VERSION,
    permissions: Object.freeze([...PERMISSIONS]),
    register, unregister, unregisterAll, list,
    get count() { return registry.size; }
  });
});
