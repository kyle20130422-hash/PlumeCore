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
  const portalExitLocks = new Map();
  const portalTouchState = new Map();
  const lastActorCenters = new Map();
  const finite = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
  function overlaps(a, b) {
    return a.width > 0 && a.height > 0 && b.width > 0 && b.height > 0 &&
      a.x < b.x + b.width && a.x + a.width > b.x &&
      a.y < b.y + b.height && a.y + a.height > b.y;
  }
  function containsPoint(rect, point) {
    return !!rect && point.x >= rect.x && point.x <= rect.x + rect.width &&
      point.y >= rect.y && point.y <= rect.y + rect.height;
  }
  function actorCenter(actor) {
    const pos = typeof getGlobalPos === 'function' ? getGlobalPos(actor) : actor;
    return { x: finite(pos.x) + Math.max(0, finite(actor.width)) / 2, y: finite(pos.y) + Math.max(0, finite(actor.height)) / 2 };
  }
  function movedSince(previous, current) {
    return !!previous && (Math.abs(current.x - previous.x) > 0.01 || Math.abs(current.y - previous.y) > 0.01);
  }
  function isInactiveTick() { return inactiveTickDepth > 0; }
  function markDirty() { if (typeof markProjectDirty === 'function') markProjectDirty(); }

  function activeRoomId() { return currentId; }
  function effectiveRoomId() { return runtimeScopeId || currentId; }
  function getRooms() { return rooms; }
  function getCurrentRoom() { return rooms.find(r => r.id === currentId) || rooms[0]; }
  function getRoom(id) { return rooms.find(r => r.id === id) || null; }
  function ensureRoom(id) {
    if (!getRoom(id)) rooms.push({ id: id || `room-${rooms.length + 1}`, name: `房間 ${rooms.length + 1}`, offsetX: 0, offsetY: 0, simulation: 'pause', lowFrequencyHz: 2, loadingPolicy: 'automatic', loaded: true, lifecycle: 'inactive', accumulator: 0 });
    return getRoom(id);
  }
  function load(nextRooms, active) {
    portalExitLocks.clear();
    portalTouchState.clear();
    lastActorCenters.clear();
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
    if (parent && parent.isGlobal) {
      obj.isGlobal = true;
      obj.globalRoomIds = Array.isArray(parent.globalRoomIds) ? [...parent.globalRoomIds] : null;
    }
  }
  function visible(obj) {
    const roomId = runtimeScopeId || currentId;
    if (obj.isGlobal) {
      const allowedRooms = Array.isArray(obj.globalRoomIds) ? obj.globalRoomIds : null;
      if (allowedRooms && !allowedRooms.includes(roomId)) return false;
      return !runtimeScopeId || includeGlobalInScope;
    }
    return (obj.roomId || rooms[0].id) === roomId;
  }
  function visibleObjects(list) { return (list || []).filter(visible); }
  function getOffset(roomId) {
    const r = getRoom(roomId || currentId);
    return r ? { x: r.offsetX || 0, y: r.offsetY || 0 } : { x: 0, y: 0 };
  }
  function switchRoom(id, transition = {}) {
    const next = getRoom(id);
    if (!next) return false;
    const prev = getCurrentRoom();
    if (prev) prev.lifecycle = prev.loaded ? 'loaded-inactive' : 'unloaded';
    currentId = id;
    next.loaded = true; next.lifecycle = 'active';
    const detail = transition && typeof transition === 'object'
      ? transition
      : { reason: typeof transition === 'string' ? transition : 'manual' };
    // Synchronize camera before rendering to avoid showing the new room through the old room's viewport.
    if (typeof global.__plumeOnRoomChanged === 'function') {
      try { global.__plumeOnRoomChanged(prev, next, detail); }
      catch (error) { global.console?.warn?.('房間切換鏡頭同步失敗：', error); }
    }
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
    if (next && !Array.isArray(obj.globalRoomIds)) obj.globalRoomIds = null;
    const roomIds = Array.isArray(obj.globalRoomIds) ? [...obj.globalRoomIds] : null;
    const stack = [obj], visited = new Set();
    while (stack.length) {
      const current = stack.pop();
      if (!current || visited.has(String(current.id))) continue;
      visited.add(String(current.id));
      current.isGlobal = next;
      if (next) current.globalRoomIds = roomIds ? [...roomIds] : null;
      if (typeof getChildren === 'function') stack.push(...getChildren(current.id));
    }
    markDirty();
  }
  function setObjectGlobalRooms(obj, roomIds) {
    if (!obj) return;
    const valid = [...new Set((Array.isArray(roomIds) ? roomIds : []).map(String))]
      .filter(id => !!getRoom(id));
    const stack = [obj], visited = new Set();
    while (stack.length) {
      const current = stack.pop();
      if (!current || visited.has(String(current.id))) continue;
      visited.add(String(current.id));
      current.isGlobal = true;
      current.globalRoomIds = [...valid];
      if (typeof getChildren === 'function') stack.push(...getChildren(current.id));
    }
    markDirty();
  }
  function reassignObjectTree(obj, roomId) {
    if (!obj) return;
    const stack = [obj], visited = new Set();
    while (stack.length) {
      const current = stack.pop();
      if (!current || visited.has(String(current.id))) continue;
      visited.add(String(current.id));
      current.roomId = roomId;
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
      const pos = typeof getGlobalPos === 'function'
        ? getGlobalPos(parent)
        : { x: (room.offsetX || 0) + finite(parent.x), y: (room.offsetY || 0) + finite(parent.y) };
      return { x: pos.x, y: pos.y, width: Math.max(0, finite(parent.width)), height: Math.max(0, finite(parent.height)) };
    }
    return null;
  }
  function checkSeamlessTransitions(actors) {
    const currentRoomRect = roomWorldRect(getCurrentRoom());
    for (const actor of actors) {
      const actorId = String(actor.id);
      const globalPos = typeof getGlobalPos === 'function' ? getGlobalPos(actor) : actor;
      const center = actorCenter(actor);
      const previousCenter = lastActorCenters.get(actorId);
      const actorRoomId = actor.roomId || currentId;
      if (!previousCenter) {
        lastActorCenters.set(actorId, center);
        continue;
      }
      const hasMoved = movedSince(previousCenter, center);
      for (const candidate of rooms) {
        if (candidate.id === actorRoomId || candidate.id === currentId) continue;
        if (!candidate.loaded && candidate.loadingPolicy === 'manual') continue;
        const rect = roomWorldRect(candidate);
        if (!rect || !containsPoint(rect, center) || !hasMoved) continue;
        if (currentRoomRect) {
          if (containsPoint(currentRoomRect, center)) continue;
        } else if (containsPoint(rect, previousCenter)) {
          continue;
        }
        candidate.loaded = true;
        reassignObjectTree(actor, candidate.id);
        actor.x = globalPos.x - (candidate.offsetX || 0);
        actor.y = globalPos.y - (candidate.offsetY || 0);
        lastActorCenters.set(actorId, actorCenter(actor));
        switchRoom(candidate.id, { reason: 'seamless', actor });
        if (typeof log === 'function') log(`已無縫進入「${candidate.name}」。`, 'sys');
        return true;
      }
      lastActorCenters.set(actorId, center);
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
  function removeRoom(id) {
    const room = getRoom(id);
    if (!room || rooms.length <= 1) return false;
    const occupied = Array.isArray(gameObjects) && gameObjects.some(object =>
      String(object.roomId || rooms[0].id) === String(room.id)
    );
    if (occupied) return false;
    if (room.id === currentId) {
      const fallback = rooms.find(item => item.id !== room.id);
      if (!fallback) return false;
      currentId = fallback.id;
      fallback.loaded = true;
      fallback.lifecycle = 'active';
    }
    rooms = rooms.filter(item => item.id !== room.id);
    syncSelector();
    markDirty();
    return true;
  }

  function teleportActor(actor, destination = {}) {
    if (!actor || !Array.isArray(gameObjects)) return false;
    const roomId = String(destination.roomId || actor.roomId || currentId);
    const nextRoom = getRoom(roomId);
    if (!nextRoom || (!nextRoom.loaded && nextRoom.loadingPolicy === 'manual')) return false;
    nextRoom.loaded = true;
    reassignObjectTree(actor, roomId);
    actor.x = finite(destination.x, finite(actor.x));
    actor.y = finite(destination.y, finite(actor.y));
    if (destination.preserveVelocity !== true) {
      actor.vx = 0; actor.vy = 0;
      actor.isGrounded = false; actor._prevJumpPressed = false;
      actor._touchingWorld = false; actor._touchingWall = false;
      actor._touchingWallNames?.clear?.();
    }
    const actorId = String(actor.id);
    portalExitLocks.set(actorId, roomId);
    portalTouchState.delete(actorId);
    lastActorCenters.set(actorId, actorCenter(actor));
    if (roomId !== currentId) switchRoom(roomId, { reason: destination.reason || 'teleport', actor });
    else {
      if (typeof renderScene === 'function') renderScene();
      syncSelector();
    }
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
    if (isInactiveTick() || !Array.isArray(gameObjects)) return false;
    const roots = visibleObjects(gameObjects).filter(o => !o.__runtimeGenerated && o.parentId == null && hasMovementComponent(o));
    const liveActorIds = new Set(roots.map(actor => String(actor.id)));
    for (const id of new Set([...portalExitLocks.keys(), ...portalTouchState.keys(), ...lastActorCenters.keys()])) {
      if (!liveActorIds.has(id)) {
        portalExitLocks.delete(id);
        portalTouchState.delete(id);
        lastActorCenters.delete(id);
      }
    }
    const portals = visibleObjects(gameObjects).filter(o => o.nodeType === 'room_portal' && o.parentId != null);
    const portalRects = portals.map(portal => {
      const parent = findObject(portal.parentId);
      if (!parent) return null;
      const portalRoomId = portal.roomId || rooms[0].id;
      const parentRoomId = parent.roomId || rooms[0].id;
      if (!portal.isGlobal && !parent.isGlobal && portalRoomId !== parentRoomId) return null;
      const p = typeof getGlobalPos === 'function' ? getGlobalPos(parent) : parent;
      return { portal, parent, x: finite(p.x), y: finite(p.y), width: Math.max(0, finite(parent.width)), height: Math.max(0, finite(parent.height)) };
    }).filter(rect => rect && rect.width > 0 && rect.height > 0);
    for (const actor of roots) {
      const actorId = String(actor.id);
      const actorPos = typeof getGlobalPos === 'function' ? getGlobalPos(actor) : actor;
      const actorRect = { x: finite(actorPos.x), y: finite(actorPos.y), width: Math.max(0, finite(actor.width)), height: Math.max(0, finite(actor.height)) };
      const currentContacts = new Set(portalRects
        .filter(rect => actor.id !== rect.parent.id && overlaps(actorRect, rect))
        .map(rect => String(rect.portal.id)));
      const previousContacts = portalTouchState.get(actorId);
      if (!previousContacts) {
        portalTouchState.set(actorId, currentContacts);
        lastActorCenters.set(actorId, actorCenter(actor));
        continue;
      }
      if (portalExitLocks.has(actorId)) {
        if (currentContacts.size > 0) {
          portalTouchState.set(actorId, currentContacts);
          continue;
        }
        portalExitLocks.delete(actorId);
      }
      const enteredRect = portalRects.find(rect =>
        currentContacts.has(String(rect.portal.id)) && !previousContacts.has(String(rect.portal.id))
      );
      portalTouchState.set(actorId, currentContacts);
      if (enteredRect) {
        const { portal } = enteredRect;
        if (!portal.targetRoomId || (portal.transitionType && portal.transitionType !== 'portal')) continue;
        const destinationId = String(portal.targetRoomId);
        const destinationRoom = getRoom(destinationId);
        if (!destinationRoom || (!destinationRoom.loaded && destinationRoom.loadingPolicy === 'manual')) continue;
        destinationRoom.loaded = true;
        reassignObjectTree(actor, destinationId);
        actor.x = finite(portal.destinationX, 0);
        actor.y = finite(portal.destinationY, 0);
        if (portal.preserveVelocity !== true) {
          actor.vx = 0; actor.vy = 0; actor.isGrounded = false; actor._prevJumpPressed = false;
          actor._touchingWorld = false; actor._touchingWall = false;
          actor._touchingWallNames?.clear?.();
        }
        portalExitLocks.set(actorId, destinationId);
        lastActorCenters.set(actorId, actorCenter(actor));
        switchRoom(destinationId, { reason: 'portal', actor });
        return true;
      }
    }
    return checkSeamlessTransitions(roots);
  }

  global.RoomSystem = {
    activeRoomId, effectiveRoomId, getRooms, getCurrentRoom, getRoom, load, serialize, applyNewObject,
    visible, visibleObjects, getOffset, switchRoom, addRoom, promptAddRoom, editCurrentRoom,
    syncSelector, withRoom, tickInactiveRooms, isInactiveTick, setObjectGlobal, setObjectGlobalRooms, reassignObjectTree, checkPortals, teleportActor, loadRoom, unloadRoom, removeRoom
  };
  global.addRoom = promptAddRoom;
  global.editCurrentRoom = editCurrentRoom;
})(window);
