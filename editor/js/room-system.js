/* PlumeCore 房間系統：同時支援門／傳送與相鄰房間模型、手動與自動載入策略 */
(function (global) {
  'use strict';
  let rooms = [{ id: 'room-1', name: '主房間', offsetX: 0, offsetY: 0, simulation: 'pause', lowFrequencyHz: 2, loadingPolicy: 'automatic', loaded: true, lifecycle: 'active', accumulator: 0 }];
  let currentId = 'room-1';
  let runtimeScopeId = null;
  let includeGlobalInScope = true;
  let inactiveTickDepth = 0;
  // Prevent a newly teleported actor from immediately activating an overlapping
  // return portal at the destination. The lock clears as soon as it leaves portals.
  const portalExitLocks = new Set();
  function isInactiveTick() { return inactiveTickDepth > 0; }
  function markDirty() { if (typeof markProjectDirty === 'function') markProjectDirty(); }

  function activeRoomId() { return currentId; }
  function getRooms() { return rooms; }
  function getCurrentRoom() { return rooms.find(r => r.id === currentId) || rooms[0]; }
  function getRoom(id) { return rooms.find(r => r.id === id) || null; }
  function ensureRoom(id) {
    if (!getRoom(id)) rooms.push({ id: id || `room-${rooms.length + 1}`, name: `房間 ${rooms.length + 1}`, offsetX: 0, offsetY: 0, simulation: 'pause', lowFrequencyHz: 2, loadingPolicy: 'automatic', loaded: true, lifecycle: 'inactive', accumulator: 0 });
    return getRoom(id);
  }
  function load(nextRooms, active) {
    if (Array.isArray(nextRooms) && nextRooms.length) {
      rooms = nextRooms.map((r, i) => ({
        id: String(r.id || `room-${i + 1}`), name: String(r.name || `房間 ${i + 1}`),
        offsetX: Number(r.offsetX) || 0, offsetY: Number(r.offsetY) || 0,
        simulation: r.simulation === 'low' ? 'low' : 'pause', lowFrequencyHz: Math.max(0.1, Number(r.lowFrequencyHz) || 2),
        loadingPolicy: r.loadingPolicy === 'manual' ? 'manual' : 'automatic', loaded: r.loaded !== false,
        lifecycle: 'inactive', accumulator: 0
      }));
    } else {
      rooms = [{ id: 'room-1', name: '主房間', offsetX: 0, offsetY: 0, simulation: 'pause', lowFrequencyHz: 2, loadingPolicy: 'automatic', loaded: true, lifecycle: 'inactive', accumulator: 0 }];
    }
    currentId = rooms.some(r => r.id === active) ? active : rooms[0].id;
    rooms.forEach(r => r.lifecycle = r.id === currentId ? 'active' : (r.loaded ? 'loaded-inactive' : 'unloaded'));
  }
  function serialize() {
    return rooms.map(({ id, name, offsetX, offsetY, simulation, lowFrequencyHz, loadingPolicy, loaded }) => ({ id, name, offsetX, offsetY, simulation, lowFrequencyHz, loadingPolicy, loaded }));
  }
  function applyNewObject(obj, parentId) {
    const parent = parentId != null && typeof findObject === 'function' ? findObject(parentId) : null;
    obj.roomId = parent ? (parent.roomId || currentId) : currentId;
    if (parent && parent.isGlobal) obj.isGlobal = true;
  }
  function visible(obj) {
    if (runtimeScopeId) return obj.isGlobal ? includeGlobalInScope : (obj.roomId || rooms[0].id) === runtimeScopeId;
    return !!obj.isGlobal || (obj.roomId || rooms[0].id) === currentId;
  }
  function visibleObjects(list) { return (list || []).filter(visible); }
  function getOffset(roomId) {
    const r = getRoom(roomId || currentId);
    return r ? { x: r.offsetX || 0, y: r.offsetY || 0 } : { x: 0, y: 0 };
  }
  function switchRoom(id) {
    const next = getRoom(id);
    if (!next) return false;
    const prev = getCurrentRoom();
    if (prev) prev.lifecycle = prev.loaded ? 'loaded-inactive' : 'unloaded';
    currentId = id;
    next.loaded = true; next.lifecycle = 'active';
    if (typeof refreshHierarchy === 'function') refreshHierarchy();
    if (typeof selectGameObject === 'function') selectGameObject(null);
    if (typeof renderScene === 'function') renderScene();
    syncSelector();
    markDirty();
    return true;
  }
  function addRoom(name) {
    const id = `room-${Date.now()}-${rooms.length + 1}`;
    const last = rooms[rooms.length - 1];
    const room = { id, name: (name || `房間 ${rooms.length + 1}`).trim(), offsetX: last ? last.offsetX + 600 : 0, offsetY: last ? last.offsetY : 0, simulation: 'pause', lowFrequencyHz: 2, loadingPolicy: 'automatic', loaded: true, lifecycle: 'inactive', accumulator: 0 };
    rooms.push(room);
    switchRoom(id);
    markDirty();
    if (typeof log === 'function') log(`已新增「${room.name}」；座標偏移已向右排列。`, 'sys');
    return room;
  }
  function syncSelector() {
    const select = document.getElementById('roomSelect');
    if (!select) return;
    const value = currentId;
    select.innerHTML = '';
    rooms.forEach(r => {
      const option = document.createElement('option'); option.value = r.id; option.textContent = r.name;
      select.appendChild(option);
    });
    select.value = value;
  }
  function promptAddRoom() {
    const name = prompt('新房間名稱：', `房間 ${rooms.length + 1}`);
    if (name && name.trim()) addRoom(name);
  }
  function editCurrentRoom() {
    const r = getCurrentRoom(); if (!r) return;
    const simulation = prompt('非活動房間模擬方式：輸入 pause（完全暫停）或 low（低頻模擬）', r.simulation);
    if (simulation && ['pause', 'low'].includes(simulation.trim())) r.simulation = simulation.trim();
    const rate = prompt('低頻模擬每秒更新次數（Hz）：', String(r.lowFrequencyHz));
    if (rate && Number.isFinite(Number(rate)) && Number(rate) > 0) r.lowFrequencyHz = Number(rate);
    const policy = prompt('載入方式：automatic（自動）或 manual（手動）', r.loadingPolicy);
    if (policy && ['automatic', 'manual'].includes(policy.trim())) r.loadingPolicy = policy.trim();
    syncSelector();
    markDirty();
  }
  function withRoom(id, fn, includeGlobalObjects = false) {
    const oldId = runtimeScopeId, oldGlobal = includeGlobalInScope;
    runtimeScopeId = id; includeGlobalInScope = includeGlobalObjects;
    try { inactiveTickDepth++; return fn(); } finally { inactiveTickDepth = Math.max(0, inactiveTickDepth - 1); runtimeScopeId = oldId; includeGlobalInScope = oldGlobal; }
  }
  function tickInactiveRooms(delta, callback) {
    for (const room of rooms) {
      if (room.id === currentId || room.simulation !== 'low' || !room.loaded) continue;
      room.accumulator = (room.accumulator || 0) + delta;
      const step = 1 / Math.max(0.1, room.lowFrequencyHz || 2);
      let safety = 0;
      while (room.accumulator >= step && safety++ < 4) {
        room.accumulator -= step;
        withRoom(room.id, () => callback(room.id, step), false);
      }
    }
  }
  function setObjectGlobal(obj, value) {
    if (!obj) return;
    const next = !!value;
    obj.isGlobal = next;
    if (typeof getChildren === 'function') {
      const stack = [...getChildren(obj.id)];
      while (stack.length) { const child = stack.pop(); child.isGlobal = next; stack.push(...getChildren(child.id)); }
    }
    markDirty();
  }
  function reassignObjectTree(obj, roomId) {
    if (!obj) return;
    const stack = [obj];
    while (stack.length) {
      const current = stack.pop(); current.roomId = roomId;
      if (typeof getChildren === 'function') stack.push(...getChildren(current.id));
    }
    markDirty();
  }
  function roomWorldRect(room) {
    if (!Array.isArray(gameObjects)) return null;
    for (const bounds of gameObjects) {
      if (bounds.nodeType !== 'world_bounds' || (bounds.roomId || rooms[0].id) !== room.id) continue;
      const parent = findObject(bounds.parentId);
      if (!parent) continue;
      return { x: (room.offsetX || 0) + parent.x, y: (room.offsetY || 0) + parent.y, width: parent.width, height: parent.height };
    }
    return null;
  }
  function checkSeamlessTransitions(actors) {
    for (const actor of actors) {
      const globalPos = getGlobalPos(actor);
      const centerX = globalPos.x + actor.width / 2;
      const centerY = globalPos.y + actor.height / 2;
      const actorRoomId = actor.roomId || currentId;
      for (const candidate of rooms) {
        if (candidate.id === actorRoomId) continue;
        if (!candidate.loaded && candidate.loadingPolicy === 'manual') continue;
        const rect = roomWorldRect(candidate);
        if (!rect) continue;
        if (centerX >= rect.x && centerX <= rect.x + rect.width && centerY >= rect.y && centerY <= rect.y + rect.height) {
          candidate.loaded = true;
          reassignObjectTree(actor, candidate.id);
          actor.x = globalPos.x - (candidate.offsetX || 0);
          actor.y = globalPos.y - (candidate.offsetY || 0);
          switchRoom(candidate.id);
          if (typeof log === 'function') log(`已無縫進入「${candidate.name}」。`, 'sys');
          return true;
        }
      }
    }
    return false;
  }
  function unloadRoom(id) {
    const room = getRoom(id);
    if (!room || room.id === currentId) return false;
    room.loaded = false;
    room.lifecycle = 'unloaded';
    markDirty();
    return true;
  }
  function loadRoom(id) {
    const room = getRoom(id);
    if (!room) return false;
    room.loaded = true;
    room.lifecycle = room.id === currentId ? 'active' : 'loaded-inactive';
    markDirty();
    return true;
  }

  function hasMovementComponent(root) {
    const stack = [root], visited = new Set();
    while (stack.length) {
      const node = stack.pop();
      if (!node || visited.has(String(node.id))) continue;
      visited.add(String(node.id));
      if (['wasd', 'gravity', 'bounce'].includes(node.nodeType)) return true;
      if (typeof getChildren === 'function') stack.push(...getChildren(node.id));
    }
    return false;
  }
  function checkPortals() {
    // 非作用中房間的低頻模擬不得把玩家或物件切換到另一個作用中房間。
    if (isInactiveTick()) return;
    if (!Array.isArray(gameObjects)) return;
    const roots = visibleObjects(gameObjects).filter(o => !o.__runtimeGenerated && o.parentId == null && hasMovementComponent(o));
    const portals = visibleObjects(gameObjects).filter(o => o.nodeType === 'room_portal' && o.parentId != null);
    const portalRects = portals.map(portal => {
      const parent = findObject(portal.parentId);
      if (!parent) return null;
      const p = typeof getGlobalPos === 'function' ? getGlobalPos(parent) : parent;
      return { portal, parent, x: p.x, y: p.y, width: Number(parent.width) || 0, height: Number(parent.height) || 0 };
    }).filter(Boolean);
    for (const actor of roots) {
      if (portalExitLocks.has(String(actor.id))) {
        const a = typeof getGlobalPos === 'function' ? getGlobalPos(actor) : actor;
        const stillInsidePortal = portalRects.some(rect =>
          a.x < rect.x + rect.width && a.x + actor.width > rect.x &&
          a.y < rect.y + rect.height && a.y + actor.height > rect.y
        );
        if (stillInsidePortal) continue;
        portalExitLocks.delete(String(actor.id));
      }
      for (const rect of portalRects) {
        const { portal, parent } = rect;
        if (!portal.targetRoomId || actor.id === parent.id) continue;
        const a = typeof getGlobalPos === 'function' ? getGlobalPos(actor) : actor;
        if (a.x < rect.x + rect.width && a.x + actor.width > rect.x && a.y < rect.y + rect.height && a.y + actor.height > rect.y) {
          if (portal.transitionType === 'portal') {
            const destinationRoom = getRoom(portal.targetRoomId);
            if (!destinationRoom || (!destinationRoom.loaded && destinationRoom.loadingPolicy === 'manual')) continue;
            destinationRoom.loaded = true;
            reassignObjectTree(actor, portal.targetRoomId);
            actor.x = Number(portal.destinationX) || 0;
            actor.y = Number(portal.destinationY) || 0;
            portalExitLocks.add(String(actor.id));
            switchRoom(portal.targetRoomId);
            return;
          }
        }
      }
    }
    checkSeamlessTransitions(roots);
  }

  global.RoomSystem = {
    activeRoomId, getRooms, getCurrentRoom, getRoom, load, serialize, applyNewObject,
    visible, visibleObjects, getOffset, switchRoom, addRoom, promptAddRoom, editCurrentRoom,
    syncSelector, withRoom, tickInactiveRooms, isInactiveTick, setObjectGlobal, reassignObjectTree, checkPortals, loadRoom, unloadRoom
  };
  global.addRoom = promptAddRoom;
  global.editCurrentRoom = editCurrentRoom;
})(window);
