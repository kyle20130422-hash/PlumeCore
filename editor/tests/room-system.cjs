const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(__dirname + '/../js/room-system.js', 'utf8');
const rooms = [
  { id: 'room-a', name: 'A', offsetX: 0, offsetY: 0 },
  { id: 'room-b', name: 'B', offsetX: 600, offsetY: 0 },
  { id: 'room-c', name: 'C', offsetX: 1200, offsetY: 0 }
];
const actor = { id: 'player', parentId: null, nodeType: 'rect', roomId: 'room-a', x: 5, y: 5, width: 20, height: 20, vx: 180, vy: -40, isGrounded: true, _prevJumpPressed: true };
const rig = { id: 'player-rig', parentId: 'player', nodeType: 'rect', roomId: 'room-a' };
const movement = { id: 'player-wasd', parentId: 'player-rig', nodeType: 'wasd', roomId: 'room-a' };
const doorA = { id: 'door-a', parentId: null, nodeType: 'rect', roomId: 'room-a', x: 0, y: 0, width: 50, height: 50 };
const portalA = { id: 'portal-a', parentId: 'door-a', nodeType: 'room_portal', roomId: 'room-a', targetRoomId: 'room-b', transitionType: 'portal', destinationX: 10, destinationY: 10 };
const doorB = { id: 'door-b', parentId: null, nodeType: 'rect', roomId: 'room-b', x: 10, y: 10, width: 50, height: 50 };
const portalB = { id: 'portal-b', parentId: 'door-b', nodeType: 'room_portal', roomId: 'room-b', targetRoomId: 'room-a', transitionType: 'portal', destinationX: 5, destinationY: 5 };
const worldC = { id: 'world-c', parentId: null, nodeType: 'rect', roomId: 'room-c', x: 10, y: 20, width: 300, height: 200 };
const worldBoundsC = { id: 'world-bounds-c', parentId: 'world-c', nodeType: 'world_bounds', roomId: 'room-c' };
const context = {
  console, Date, Set, Map, Math, document: { getElementById: () => null },
  gameObjects: [actor, rig, movement, doorA, portalA, doorB, portalB, worldC, worldBoundsC],
  events: [],
  findObject(id) { return context.gameObjects.find(item => String(item.id) === String(id)) || null; },
  getChildren(id) { return context.gameObjects.filter(item => String(item.parentId) === String(id)); },
  getGlobalPos(obj) {
    let x = Number(obj.x) || 0, y = Number(obj.y) || 0, current = obj, guard = 0;
    while (current.parentId && guard++ < 20) {
      current = context.findObject(current.parentId);
      if (!current) break;
      x += Number(current.x) || 0; y += Number(current.y) || 0;
    }
    const room = context.RoomSystem.getRoom(obj.roomId);
    return { x: x + (obj.isGlobal ? 0 : (room?.offsetX || 0)), y: y + (obj.isGlobal ? 0 : (room?.offsetY || 0)) };
  },
  __plumeOnRoomChanged(previous, next, detail) {
    context.events.push('camera:' + detail.reason + ':' + next.id);
    if (context.PlumeCore3D && next.mode === '3d') {
      context.PlumeCore3D.scene = next.threeDScene
        ? JSON.parse(JSON.stringify(next.threeDScene))
        : { room: next.id, objects: [] };
    }
  },
  refreshHierarchy() { context.events.push('hierarchy'); }, selectGameObject() {},
  renderScene() { context.events.push('render'); }, markProjectDirty() {}
};
context.window = context;
vm.createContext(context);
vm.runInContext(source, context, { filename: 'room-system.js' });
context.RoomSystem.load(rooms, 'room-a');
let scopedRoom = null;
context.RoomSystem.withRoom('room-b', () => { scopedRoom = context.RoomSystem.effectiveRoomId(); });
if (scopedRoom !== 'room-b' || context.RoomSystem.effectiveRoomId() !== 'room-a') throw new Error('Inactive room scope did not restore its effective room ID.');
// Starting inside a portal must not trigger. The actor must leave and re-enter.
context.RoomSystem.checkPortals();
if (context.RoomSystem.activeRoomId() !== 'room-a') throw new Error('Portal fired without a fresh contact entry.');
context.RoomSystem.checkPortals();
if (context.RoomSystem.activeRoomId() !== 'room-a') throw new Error('Portal repeatedly fired while actor remained inside.');
actor.x = 100; actor.y = 100; context.RoomSystem.checkPortals();
if (context.RoomSystem.activeRoomId() !== 'room-a') throw new Error('Leaving a portal activated it unexpectedly.');
actor.x = 5; actor.y = 5; context.RoomSystem.checkPortals();
if (context.RoomSystem.activeRoomId() !== 'room-b') throw new Error('Entering a portal after leaving did not teleport.');
if (actor.roomId !== 'room-b' || rig.roomId !== 'room-b' || movement.roomId !== 'room-b') throw new Error('Nested actor hierarchy was not reassigned.');
if (actor.x !== 10 || actor.y !== 10) throw new Error('Destination coordinates were not applied.');
if (actor.vx !== 0 || actor.vy !== 0 || actor.isGrounded || actor._prevJumpPressed) throw new Error('Portal did not clear stale movement state.');
if (!context.events.includes('camera:portal:room-b')) throw new Error('Room-change camera callback did not receive portal transition.');
if (context.events.indexOf('camera:portal:room-b') > context.events.indexOf('render')) throw new Error('New room rendered before camera synchronization.');
context.RoomSystem.checkPortals();
if (context.RoomSystem.activeRoomId() !== 'room-b' || actor.roomId !== 'room-b') throw new Error('Player immediately bounced through paired portal.');
actor.x = 100; actor.y = 100; context.RoomSystem.checkPortals();
if (context.RoomSystem.activeRoomId() !== 'room-b') throw new Error('Leaving portal unexpectedly changed rooms.');
actor.x = 15; actor.y = 15; context.RoomSystem.checkPortals();
if (context.RoomSystem.activeRoomId() !== 'room-a' || actor.roomId !== 'room-a') throw new Error('Return portal did not work after exiting and re-entering.');
if (actor.x !== 5 || actor.y !== 5) throw new Error('Return coordinates were not applied.');
context.RoomSystem.checkPortals();
if (context.RoomSystem.activeRoomId() !== 'room-a') throw new Error('Return portal did not retain exit lock.');
portalA.preserveVelocity = true;
actor.x = 100; actor.y = 100; context.RoomSystem.checkPortals();
actor.x = 15; actor.y = 15; actor.vx = 72; actor.vy = 18; context.RoomSystem.checkPortals();
if (context.RoomSystem.activeRoomId() !== 'room-b' || actor.vx !== 72 || actor.vy !== 18) throw new Error('preserveVelocity did not retain motion.');
actor.x = 611; actor.y = 21; context.RoomSystem.checkPortals();
if (context.RoomSystem.activeRoomId() !== 'room-c' || actor.roomId !== 'room-c') throw new Error('Seamless transition did not enter nested destination world.');
if (actor.x !== 11 || actor.y !== 21) throw new Error('Seamless transition changed actor global position.');
context.RoomSystem.load(rooms, 'room-b');
actor.roomId = 'room-b'; rig.roomId = 'room-b'; movement.roomId = 'room-b'; actor.x = 15; actor.y = 15;
context.RoomSystem.checkPortals();
if (context.RoomSystem.activeRoomId() !== 'room-b') throw new Error('Project load triggered a portal from an initial overlap.');
actor.x = 100; actor.y = 100; context.RoomSystem.checkPortals();
actor.x = 15; actor.y = 15; context.RoomSystem.checkPortals();
if (context.RoomSystem.activeRoomId() !== 'room-a') throw new Error('Portal state after project load was not re-armed by exit and re-entry.');

const overlapRooms = [
  { id: 'overlap-a', name: 'Overlap A', offsetX: 0, offsetY: 0 },
  { id: 'overlap-b', name: 'Overlap B', offsetX: 0, offsetY: 0 }
];
const overlapWorldA = { id: 'overlap-world-a', parentId: null, nodeType: 'rect', roomId: 'overlap-a', x: 0, y: 0, width: 100, height: 100 };
const overlapBoundsA = { id: 'overlap-bounds-a', parentId: 'overlap-world-a', nodeType: 'world_bounds', roomId: 'overlap-a' };
const overlapWorldB = { id: 'overlap-world-b', parentId: null, nodeType: 'rect', roomId: 'overlap-b', x: 50, y: 0, width: 100, height: 100 };
const overlapBoundsB = { id: 'overlap-bounds-b', parentId: 'overlap-world-b', nodeType: 'world_bounds', roomId: 'overlap-b' };
context.gameObjects = [actor, rig, movement, overlapWorldA, overlapBoundsA, overlapWorldB, overlapBoundsB];
actor.roomId = 'overlap-a'; rig.roomId = 'overlap-a'; movement.roomId = 'overlap-a'; actor.x = 60; actor.y = 20;
context.RoomSystem.load(overlapRooms, 'overlap-a');
context.RoomSystem.checkPortals();
context.RoomSystem.checkPortals();
if (context.RoomSystem.activeRoomId() !== 'overlap-a') throw new Error('Overlapping world bounds caused a spontaneous room switch.');
actor.x = 110; context.RoomSystem.checkPortals();
if (context.RoomSystem.activeRoomId() !== 'overlap-b' || actor.roomId !== 'overlap-b') throw new Error('Actor did not transition after leaving the active room bounds.');

// Global objects may be limited to a checked subset of rooms; child objects inherit the same scope.
const globalRoot = { id: 'global-root', parentId: null, nodeType: 'rect', roomId: 'room-a', isGlobal: false };
const globalChild = { id: 'global-child', parentId: 'global-root', nodeType: 'wall_collider', roomId: 'room-a', isGlobal: false };
context.gameObjects = [globalRoot, globalChild];
context.RoomSystem.load(rooms, 'room-a');
context.RoomSystem.setObjectGlobal(globalRoot, true);
if (!globalRoot.isGlobal || !globalChild.isGlobal || globalRoot.globalRoomIds !== null) throw new Error('Enabling global state did not propagate to the object tree.');
context.RoomSystem.setObjectGlobalRooms(globalRoot, ['room-a', 'room-c']);
if (JSON.stringify(globalRoot.globalRoomIds) !== JSON.stringify(['room-a', 'room-c']) || JSON.stringify(globalChild.globalRoomIds) !== JSON.stringify(['room-a', 'room-c'])) throw new Error('Global room selection did not propagate to descendants.');
if (!context.RoomSystem.visible(globalRoot)) throw new Error('Global object should be visible in an assigned active room.');
context.RoomSystem.switchRoom('room-b');
if (context.RoomSystem.visible(globalRoot)) throw new Error('Global object appeared in a room that was not selected.');
context.RoomSystem.switchRoom('room-c');
if (!context.RoomSystem.visible(globalRoot)) throw new Error('Global object was hidden from a selected room.');
let scopedVisible = false;
context.RoomSystem.withRoom('room-b', () => { scopedVisible = context.RoomSystem.visible(globalRoot); }, true);
if (scopedVisible) throw new Error('Global object leaked into an inactive room outside its selected room list.');
context.RoomSystem.withRoom('room-c', () => { scopedVisible = context.RoomSystem.visible(globalRoot); }, true);
if (!scopedVisible) throw new Error('Global object was omitted from its assigned inactive room scope.');
const inherited = { id: 'new-global-child', parentId: null };
context.RoomSystem.applyNewObject(inherited, globalRoot.id);
if (!inherited.isGlobal || JSON.stringify(inherited.globalRoomIds) !== JSON.stringify(['room-a', 'room-c'])) throw new Error('New children did not inherit global room visibility settings.');

// Room workspace mode is stored independently and every 3D room retains its own scene.
context.PlumeCore3D = {
  scene: { room: 'none' },
  serialize() { return JSON.parse(JSON.stringify(this.scene)); }
};
context.RoomSystem.load(rooms, 'room-a', '2d');
if (context.RoomSystem.getRoom('room-a').mode !== '2d') throw new Error('Legacy rooms should default to 2D unless the project metadata says otherwise.');
context.RoomSystem.setRoomMode('room-a', '3d');
context.PlumeCore3D.scene = { room: 'room-a', objects: ['cube-a'] };
context.RoomSystem.switchRoom('room-b');
if (context.RoomSystem.getRoom('room-a').threeDScene?.room !== 'room-a') throw new Error('Leaving a 3D room did not save its scene.');
context.RoomSystem.setRoomMode('room-b', '3d');
context.PlumeCore3D.scene = { room: 'room-b', objects: ['sphere-b'] };
context.RoomSystem.switchRoom('room-c');
if (context.RoomSystem.getRoom('room-b').threeDScene?.room !== 'room-b') throw new Error('Each 3D room must save its own scene before switching.');
context.RoomSystem.switchRoom('room-a');
if (context.RoomSystem.getRoom('room-a').threeDScene?.objects?.[0] !== 'cube-a') throw new Error('Switching back to a 3D room must retain its scene data.');
const serializedRooms = context.RoomSystem.serialize();
if (!serializedRooms.some(item => item.id === 'room-a' && item.mode === '3d' && item.threeDScene?.room === 'room-a')) throw new Error('3D room mode and scene must be serialized.');
const doomedRoot = { id: 'doomed-root', parentId: null, nodeType: 'rect', roomId: 'room-a' };
const doomedChild = { id: 'doomed-child', parentId: 'doomed-root', nodeType: 'wall_collider', roomId: 'room-a' };
const scopedGlobal = { id: 'shared-global', parentId: null, nodeType: 'rect', roomId: 'room-a', isGlobal: true, globalRoomIds: ['room-a', 'room-c'] };
context.gameObjects = [doomedRoot, doomedChild, scopedGlobal];
context.__plumeRemoveObjects = ids => {
  const remove = new Set(ids.map(String)); let changed = true;
  while (changed) { changed = false; for (const item of context.gameObjects) if (item.parentId != null && remove.has(String(item.parentId)) && !remove.has(String(item.id))) { remove.add(String(item.id)); changed = true; } }
  context.gameObjects = context.gameObjects.filter(item => !remove.has(String(item.id)));
};
if (!context.RoomSystem.removeRoom('room-a')) throw new Error('Room deletion should succeed when another room remains.');
if (context.RoomSystem.getRoom('room-a')) throw new Error('Deleted room settings and its 3D scene should be permanently removed.');
if (context.gameObjects.some(item => item.id === 'doomed-root' || item.id === 'doomed-child')) throw new Error('Room deletion must also remove the room 2D objects and their children.');
if (scopedGlobal.globalRoomIds.includes('room-a') || !scopedGlobal.globalRoomIds.includes('room-c')) throw new Error('Deleting a room must remove it from global object room scopes without deleting the global object.');
if (context.RoomSystem.getRooms().length !== 2) throw new Error('Room deletion must retain all other rooms.');

console.log('PASS: portals, per-room 2D/3D modes, independent 3D scenes, permanent room deletion and global visibility.');
