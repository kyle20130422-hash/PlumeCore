/* PlumeCore2D 大世界效能管理：Player 中心方形載入區、區域外模擬降頻／卸載／低解析快照。 */
(function (global) {
  'use strict';
  const DEFAULTS = Object.freeze({ enabled: false, playerId: '', size: 2400, mode: 'pause', lowFrequencyHz: 2, snapshotScale: 0.22, blurRadius: 2, showBounds: true });
  const MODES = new Set(['pause', 'low', 'unload', 'blur']);
  let settings = { ...DEFAULTS }, region = null, roomKey = '';
  let currentMembership = new Map(), currentGroups = new Map(), groupStates = new Map(), unloadedGroups = new Map(), snapshots = new Map();
  let simulationScope = null, stats = emptyStats();
  const imageCache = new Map();

  function emptyStats() {
    return { player: '', playerMissing: false, region: null, activeRoots: 0, pausedRoots: 0, lowRoots: 0, unloadedRoots: 0, blurredRoots: 0, activeObjects: 0, offloadedObjects: 0 };
  }
  const clamp = (value, min, max, fallback) => {
    const n = Number(value);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
  };
  const idKey = value => String(value == null ? '' : value);
  const access = () => global.__plumeWorldRuntime || null;
  const getObjects = () => access()?.getObjects?.() || global.__plumeDebug?.getObjects?.() || [];
  const getGlobalPos = object => access()?.getGlobalPos?.(object) || global.getGlobalPos?.(object) || { x: Number(object?.x) || 0, y: Number(object?.y) || 0 };
  const getRoomKey = () => global.RoomSystem?.activeRoomId?.() || 'project';

  function normalize(raw) {
    const source = raw && typeof raw === 'object' ? raw : {};
    return {
      enabled: source.enabled === true,
      playerId: typeof source.playerId === 'string' ? source.playerId : '',
      size: Math.round(clamp(source.size, 128, 200000, DEFAULTS.size)),
      mode: MODES.has(source.mode) ? source.mode : DEFAULTS.mode,
      lowFrequencyHz: clamp(source.lowFrequencyHz, 0.1, 15, DEFAULTS.lowFrequencyHz),
      snapshotScale: clamp(source.snapshotScale, 0.08, 0.5, DEFAULTS.snapshotScale),
      blurRadius: clamp(source.blurRadius, 0, 12, DEFAULTS.blurRadius),
      showBounds: source.showBounds !== false
    };
  }

  function serializableObject(object) {
    const output = {};
    for (const [key, value] of Object.entries(object || {})) {
      if (key.startsWith('_') || key.startsWith('__') || key === 'runtime' || typeof value === 'function') continue;
      if (value instanceof Map || value instanceof Set) continue;
      output[key] = value;
    }
    return output;
  }

  function buildGroups(objects) {
    const list = Array.isArray(objects) ? objects : [];
    const byId = new Map(list.map(object => [idKey(object.id), object]));
    const rootOf = object => {
      let current = object, guard = new Set();
      while (current && current.parentId != null && !guard.has(idKey(current.id))) {
        guard.add(idKey(current.id));
        const parent = byId.get(idKey(current.parentId));
        if (!parent) break;
        current = parent;
      }
      return current || object;
    };
    const groups = new Map(), membership = new Map();
    for (const object of list) {
      const root = rootOf(object), key = idKey(root.id);
      if (!groups.has(key)) groups.set(key, { id: root.id, root, objects: [] });
      groups.get(key).objects.push(object);
      membership.set(idKey(object.id), key);
    }
    return { groups, membership };
  }

  function boundsFor(group) {
    const drawable = group.objects.filter(object => ['rect', 'shape_rect', 'shape_text', 'shape_sprite', 'tilemap', 'particle', 'light_point'].includes(object.nodeType));
    const candidates = drawable.length ? drawable : [group.root];
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    for (const object of candidates) {
      const pos = getGlobalPos(object);
      const x = Number(pos.x) || 0, y = Number(pos.y) || 0;
      const width = Math.max(1, Number(object.width) || 1), height = Math.max(1, Number(object.height) || 1);
      left = Math.min(left, x); top = Math.min(top, y); right = Math.max(right, x + width); bottom = Math.max(bottom, y + height);
    }
    if (!Number.isFinite(left)) return { x: 0, y: 0, width: 1, height: 1 };
    return { x: left, y: top, width: Math.max(1, right - left), height: Math.max(1, bottom - top) };
  }

  function intersects(a, b, padding = 0) {
    if (!a || !b) return false;
    return a.x <= b.x + b.width + padding && a.x + a.width >= b.x - padding &&
      a.y <= b.y + b.height + padding && a.y + a.height >= b.y - padding;
  }

  function choosePlayer(objects) {
    const players = (objects || []).filter(object => object && object.objectType === 'Player' && object.nodeType === 'rect');
    if (settings.playerId) {
      const chosen = players.find(object => idKey(object.id) === settings.playerId);
      if (chosen) return chosen;
    }
    return players[0] || null;
  }

  function makeRegion(player) {
    const pos = getGlobalPos(player);
    const centerX = (Number(pos.x) || 0) + Math.max(0, Number(player.width) || 0) / 2;
    const centerY = (Number(pos.y) || 0) + Math.max(0, Number(player.height) || 0) / 2;
    const half = settings.size / 2;
    return { x: centerX - half, y: centerY - half, width: settings.size, height: settings.size, centerX, centerY, playerId: idKey(player.id) };
  }

  function rehydrateCachedObjects(rawObjects) {
    const runtime = access();
    if (!runtime?.restoreObjects) return false;
    runtime.restoreObjects(rawObjects);
    return true;
  }

  function restoreGroup(key) {
    const cached = unloadedGroups.get(key);
    if (!cached) return false;
    let parsed;
    try { parsed = JSON.parse(cached.data); } catch (_) { return false; }
    if (!Array.isArray(parsed) || !rehydrateCachedObjects(parsed)) return false;
    unloadedGroups.delete(key);
    groupStates.delete(key);
    snapshots.delete(key);
    return true;
  }

  function restoreAll() {
    if (!unloadedGroups.size) return 0;
    let restored = 0;
    for (const key of [...unloadedGroups.keys()]) if (restoreGroup(key)) restored++;
    currentGroups.clear(); currentMembership.clear();
    return restored;
  }

  function unloadGroup(group, bounds) {
    const key = idKey(group.id);
    if (unloadedGroups.has(key)) return false;
    const data = JSON.stringify(group.objects.map(serializableObject));
    unloadedGroups.set(key, { data, bounds, objectCount: group.objects.length, name: group.root?.name || key });
    const ids = new Set(group.objects.map(object => idKey(object.id)));
    const runtime = access();
    if (runtime?.removeObjects) runtime.removeObjects([...ids]);
    else {
      const objects = getObjects();
      for (let i = objects.length - 1; i >= 0; i--) if (ids.has(idKey(objects[i].id))) objects.splice(i, 1);
    }
    groupStates.set(key, { status: 'unloaded', accumulator: 0 });
    snapshots.delete(key);
    return true;
  }

  function resetRuntime() {
    restoreAll();
    region = null; roomKey = '';
    currentMembership.clear(); currentGroups.clear(); groupStates.clear(); snapshots.clear();
    simulationScope = null; stats = emptyStats();
  }

  function setSettings(next) {
    const merged = normalize({ ...settings, ...(next || {}) });
    const changedMode = merged.enabled !== settings.enabled || merged.mode !== settings.mode || merged.playerId !== settings.playerId;
    if (changedMode) resetRuntime();
    settings = merged;
    global.markProjectDirty?.();
    global.renderScene?.();
    return getSettings();
  }

  function update() {
    if (!settings.enabled) {
      if (unloadedGroups.size || groupStates.size) resetRuntime();
      stats = emptyStats();
      return stats;
    }
    const nextRoomKey = getRoomKey();
    if (roomKey && roomKey !== nextRoomKey) resetRuntime();
    roomKey = nextRoomKey;

    let objects = global.RoomSystem?.visibleObjects ? global.RoomSystem.visibleObjects(getObjects()) : getObjects();
    let player = choosePlayer(objects);
    if (!player) {
      const cachedObjectCount = [...unloadedGroups.values()].reduce((sum, item) => sum + item.objectCount, 0);
      restoreAll();
      region = null;
      currentGroups.clear();
      currentMembership.clear();
      groupStates.clear();
      stats = { ...emptyStats(), playerMissing: true, activeObjects: getObjects().length, offloadedObjects: Math.max(0, cachedObjectCount - [...unloadedGroups.values()].reduce((sum, item) => sum + item.objectCount, 0)) };
      return stats;
    }
    region = makeRegion(player);

    let restored = false;
    for (const [key, cached] of [...unloadedGroups.entries()]) {
      if (intersects(cached.bounds, region, settings.size * 0.04)) {
        if (restoreGroup(key)) restored = true;
      }
    }
    if (restored) {
      objects = global.RoomSystem?.visibleObjects ? global.RoomSystem.visibleObjects(getObjects()) : getObjects();
      player = choosePlayer(objects) || player;
      region = makeRegion(player);
    }

    const built = buildGroups(objects);
    currentGroups = built.groups; currentMembership = built.membership;
    const nextStates = new Map(), nextStats = emptyStats();
    nextStats.player = player.name || 'Player';
    nextStats.region = { x: region.x, y: region.y, width: region.width, height: region.height };
    for (const [key, group] of built.groups) {
      const previous = groupStates.get(key) || { accumulator: 0 };
      const bounds = boundsFor(group);
      const isPlayerGroup = group.objects.some(object => idKey(object.id) === idKey(player.id));
      const inside = isPlayerGroup || intersects(bounds, region, previous.status === 'active' ? settings.size * 0.025 : 0);
      let status;
      if (inside) {
        status = 'active'; snapshots.delete(key);
        nextStats.activeRoots++; nextStats.activeObjects += group.objects.length;
      } else if (settings.mode === 'pause') {
        status = 'paused'; snapshots.delete(key); nextStats.pausedRoots++;
      } else if (settings.mode === 'low') {
        status = 'low'; nextStats.lowRoots++;
      } else if (settings.mode === 'blur') {
        status = 'blurred'; nextStats.blurredRoots++;
        if (!snapshots.has(key)) ensureSnapshot(key, group, bounds);
      } else {
        status = 'unloaded'; unloadGroup(group, bounds); nextStats.unloadedRoots++;
        continue;
      }
      nextStates.set(key, { status, accumulator: previous.accumulator || 0, bounds, objectCount: group.objects.length });
    }
    groupStates = nextStates;
    nextStats.offloadedObjects = [...unloadedGroups.values()].reduce((sum, item) => sum + item.objectCount, 0);
    stats = nextStats;
    return stats;
  }

  function rootIdOf(object) {
    const known = currentMembership.get(idKey(object?.id));
    if (known) return known;
    const built = buildGroups(getObjects());
    return built.membership.get(idKey(object?.id)) || idKey(object?.id);
  }

  function filterSimulationObjects(objects) {
    const list = Array.isArray(objects) ? objects : [];
    if (!settings.enabled) return list;
    return list.filter(object => {
      const key = rootIdOf(object);
      if (simulationScope) return simulationScope.has(key);
      return (groupStates.get(key)?.status || 'active') === 'active';
    });
  }

  function withSimulationScope(rootIds, callback) {
    const old = simulationScope;
    simulationScope = new Set((Array.isArray(rootIds) ? rootIds : [rootIds]).map(idKey));
    try { return callback(); } finally { simulationScope = old; }
  }

  function tickLowFrequency(delta, callback) {
    if (!settings.enabled || !['low', 'blur'].includes(settings.mode) || typeof callback !== 'function') return;
    const step = 1 / settings.lowFrequencyHz;
    for (const state of groupStates.values()) {
      if (state.status === 'low' || state.status === 'blurred') state.accumulator = (state.accumulator || 0) + Math.max(0, Number(delta) || 0);
    }
    let safety = 0;
    while (safety++ < 2) {
      const due = [...groupStates.entries()].filter(([, state]) =>
        (state.status === 'low' || state.status === 'blurred') && state.accumulator >= step
      );
      if (!due.length) break;
      const ids = due.map(([key]) => key);
      due.forEach(([, state]) => { state.accumulator -= step; });
      withSimulationScope(ids, () => callback(step, ids));
      for (const [key, state] of due) {
        if (state.status !== 'blurred') continue;
        const group = currentGroups.get(key);
        if (group) {
          const bounds = boundsFor(group);
          ensureSnapshot(key, group, bounds, true);
          state.bounds = bounds;
        }
      }
    }
  }

  function isBlurredObject(object) {
    if (!settings.enabled || settings.mode !== 'blur' || !object) return false;
    const key = rootIdOf(object);
    return groupStates.get(key)?.status === 'blurred' && snapshots.has(key);
  }

  function getImage(source) {
    if (!source || typeof source !== 'string') return null;
    if (imageCache.has(source)) return imageCache.get(source);
    if (typeof global.Image !== 'function') return null;
    const image = new global.Image();
    image.onload = () => { for (const snapshot of snapshots.values()) snapshot.dirty = true; global.renderScene?.(); };
    image.src = source; imageCache.set(source, image);
    return image;
  }

  function drawPrimitive(context, type, x, y, width, height, color) {
    context.fillStyle = color || '#77838d';
    if (type === 'circle') {
      context.beginPath(); context.ellipse(x + width / 2, y + height / 2, width / 2, height / 2, 0, 0, Math.PI * 2); context.fill();
    } else if (type === 'triangle') {
      context.beginPath(); context.moveTo(x + width / 2, y); context.lineTo(x + width, y + height); context.lineTo(x, y + height); context.closePath(); context.fill();
    } else context.fillRect(x, y, width, height);
  }

  function ensureSnapshot(key, group, bounds, force = false) {
    if (typeof global.document?.createElement !== 'function') return null;
    const old = snapshots.get(key);
    if (old && !old.dirty && !force) return old;
    const visual = group.objects.filter(object => object.visible !== false && ['rect', 'shape_rect', 'shape_text', 'shape_sprite', 'tilemap'].includes(object.nodeType));
    if (!visual.length) { snapshots.delete(key); return null; }
    const maxCanvas = 1024;
    const scale = Math.min(settings.snapshotScale, maxCanvas / Math.max(1, bounds.width), maxCanvas / Math.max(1, bounds.height));
    const canvas = global.document.createElement('canvas');
    canvas.width = Math.max(1, Math.ceil(bounds.width * scale)); canvas.height = Math.max(1, Math.ceil(bounds.height * scale));
    const context = canvas.getContext?.('2d');
    if (!context) return null;
    context.setTransform(scale, 0, 0, scale, -bounds.x * scale, -bounds.y * scale);
    context.imageSmoothingEnabled = true;
    for (const object of visual) {
      const pos = getGlobalPos(object), x = Number(pos.x) || 0, y = Number(pos.y) || 0;
      const width = Math.max(1, Number(object.width) || 1), height = Math.max(1, Number(object.height) || 1);
      if (object.nodeType === 'shape_text') {
        context.fillStyle = object.color || '#ffffff';
        context.font = Math.max(8, Number(object.size) || 16) + 'px sans-serif';
        context.textAlign = 'left'; context.textBaseline = 'top'; context.fillText(String(object.text || ''), x, y);
      } else if (object.nodeType === 'shape_sprite') {
        const image = object._imgEl || getImage(object.srcData);
        if (image?.complete && image.naturalWidth > 0) context.drawImage(image, x, y, width, height);
        else drawPrimitive(context, 'rect', x, y, width, height, object.color);
      } else if (object.nodeType === 'tilemap' && object.tilemapData) {
        const data = object.tilemapData, tileWidth = Number(data.tileWidth || data.tileSize) || 24, tileHeight = Number(data.tileHeight || data.tileSize) || 24;
        const palette = Array.isArray(data.palette) ? data.palette : [];
        (data.cells || []).forEach((cell, index) => {
          const item = palette.find(entry => Number(entry.id) === Number(cell));
          if (!item || Number(cell) < 0) return;
          const tx = index % Math.max(1, Number(data.columns) || 1), ty = Math.floor(index / Math.max(1, Number(data.columns) || 1));
          drawPrimitive(context, 'rect', x + tx * tileWidth, y + ty * tileHeight, tileWidth, tileHeight, item.color);
        });
      } else {
        const detail = Array.isArray(object.detailShapes) ? object.detailShapes : [];
        if (detail.length) detail.forEach(shape => {
          const sx = x + (Number(shape.x) || 0), sy = y + (Number(shape.y) || 0);
          const sw = Math.max(1, Number(shape.width) || 1), sh = Math.max(1, Number(shape.height) || 1);
          if (shape.appearanceData) {
            const image = getImage(shape.appearanceData);
            if (image?.complete && image.naturalWidth > 0) { context.drawImage(image, sx, sy, sw, sh); return; }
          }
          drawPrimitive(context, shape.type, sx, sy, sw, sh, shape.color || object.color);
        });
        else {
          const appearance = group.objects.find(item => item.parentId != null && idKey(item.parentId) === idKey(object.id) && item.nodeType === 'appearance' && item.srcData);
          const image = appearance ? getImage(appearance.srcData) : null;
          if (image?.complete && image.naturalWidth > 0) context.drawImage(image, x, y, width, height);
          else drawPrimitive(context, 'rect', x, y, width, height, object.color);
        }
      }
    }
    const result = { canvas, x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height, dirty: false };
    snapshots.set(key, result);
    return result;
  }

  function prepareBlurredSnapshots() {
    if (!settings.enabled || settings.mode !== 'blur') return;
    for (const [key, group] of currentGroups) {
      const snapshot = snapshots.get(key);
      if (groupStates.get(key)?.status === 'blurred' && (!snapshot || snapshot.dirty)) ensureSnapshot(key, group, boundsFor(group), true);
    }
  }

  function renderBlurred(context, cameraX, cameraY) {
    if (!settings.enabled || settings.mode !== 'blur' || !context) return;
    prepareBlurredSnapshots();
    for (const snapshot of snapshots.values()) {
      context.save();
      context.filter = settings.blurRadius > 0 ? 'blur(' + settings.blurRadius + 'px)' : 'none';
      context.drawImage(snapshot.canvas, snapshot.x - cameraX, snapshot.y - cameraY, snapshot.width, snapshot.height);
      context.restore();
    }
  }

  function drawRegionOverlay(context, cameraX, cameraY) {
    if (!settings.enabled || !settings.showBounds || !region || !context) return;
    const x = region.x - cameraX, y = region.y - cameraY;
    context.save();
    context.fillStyle = 'rgba(49, 145, 205, 0.055)'; context.fillRect(x, y, region.width, region.height);
    context.strokeStyle = 'rgba(72, 175, 230, 0.8)'; context.lineWidth = 2; context.setLineDash([12, 8]);
    context.strokeRect(x, y, region.width, region.height); context.setLineDash([]);
    context.fillStyle = 'rgba(110, 205, 255, 0.95)'; context.font = '12px sans-serif';
    context.fillText('大世界載入區域 · ' + settings.size + ' × ' + settings.size, x + 10, y + 20);
    context.restore();
  }

  function getPlayerOptions() {
    const objects = global.RoomSystem?.visibleObjects ? global.RoomSystem.visibleObjects(getObjects()) : getObjects();
    return objects.filter(object => object.objectType === 'Player' && object.nodeType === 'rect').map(object => ({ id: idKey(object.id), name: object.name || 'Player' }));
  }

  function getSettings() { return { ...settings }; }
  function getStatistics() { return JSON.parse(JSON.stringify(stats)); }
  function serialize() { return { ...settings }; }
  function load(raw) { resetRuntime(); settings = normalize(raw); stats = emptyStats(); return getSettings(); }

  global.PlumeWorldStreaming = {
    modes: Object.freeze({ pause: '完全靜止', low: '低頻模擬', unload: '完全卸載並重新生成', blur: '低解析模糊快照' }),
    normalize, getSettings, setSettings, serialize, load, update, resetRuntime,
    filterSimulationObjects, withSimulationScope, tickLowFrequency, isBlurredObject,
    prepareBlurredSnapshots, renderBlurred, drawRegionOverlay, getPlayerOptions,
    getStatistics, getRegion: () => region ? { ...region } : null,
    isInSimulationScope: () => simulationScope !== null,
    getStatus: object => groupStates.get(rootIdOf(object))?.status || (unloadedGroups.has(rootIdOf(object)) ? 'unloaded' : 'active')
  };
})(window);
