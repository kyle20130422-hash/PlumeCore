const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(__dirname + '/../js/room-system.js', 'utf8');
const rooms = [
  { id: 'room-a', name: 'A', offsetX: 0, offsetY: 0 },
  { id: 'room-b', name: 'B', offsetX: 600, offsetY: 0 }
];
const actor = { id: 'player', parentId: null, nodeType: 'rect', roomId: 'room-a', x: 5, y: 5, width: 20, height: 20 };
const movement = { id: 'player-wasd', parentId: 'player', nodeType: 'wasd' };
const doorA = { id: 'door-a', parentId: null, nodeType: 'rect', roomId: 'room-a', x: 0, y: 0, width: 50, height: 50 };
const portalA = { id: 'portal-a', parentId: 'door-a', nodeType: 'room_portal', roomId: 'room-a', targetRoomId: 'room-b', transitionType: 'portal', destinationX: 10, destinationY: 10 };
const doorB = { id: 'door-b', parentId: null, nodeType: 'rect', roomId: 'room-b', x: 10, y: 10, width: 50, height: 50 };
const portalB = { id: 'portal-b', parentId: 'door-b', nodeType: 'room_portal', roomId: 'room-b', targetRoomId: 'room-a', transitionType: 'portal', destinationX: 5, destinationY: 5 };
const context = {
  console, Date, Set, Map, Math,
  document: { getElementById: () => null },
  gameObjects: [actor, movement, doorA, portalA, doorB, portalB],
  findObject(id) { return context.gameObjects.find(item => String(item.id) === String(id)) || null; },
  getChildren(id) { return context.gameObjects.filter(item => String(item.parentId) === String(id)); },
  getGlobalPos(obj) {
    let x = obj.x, y = obj.y, current = obj, guard = 0;
    while (current.parentId && guard++ < 20) { current = context.findObject(current.parentId); if (!current) break; x += current.x; y += current.y; }
    const room = context.RoomSystem.getRoom(obj.roomId);
    return { x: x + (room?.offsetX || 0), y: y + (room?.offsetY || 0) };
  },
  refreshHierarchy() {}, selectGameObject() {}, renderScene() {}, markProjectDirty() {}
};
context.window = context;
vm.createContext(context);
vm.runInContext(source, context, { filename: 'room-system.js' });
context.RoomSystem.load(rooms, 'room-a');
context.RoomSystem.checkPortals();
if (context.RoomSystem.activeRoomId() !== 'room-b') throw new Error('Player did not enter target room.');
if (actor.roomId !== 'room-b' || actor.x !== 10 || actor.y !== 10) throw new Error('Player room assignment or destination coordinates were not applied.');
context.RoomSystem.checkPortals();
if (context.RoomSystem.activeRoomId() !== 'room-b' || actor.roomId !== 'room-b') throw new Error('Player immediately bounced back through an overlapping return portal.');
actor.x = 100; actor.y = 100;
context.RoomSystem.checkPortals();
if (context.RoomSystem.activeRoomId() !== 'room-b') throw new Error('Leaving the portal trigger unexpectedly changed rooms.');
actor.x = 15; actor.y = 15;
context.RoomSystem.checkPortals();
if (context.RoomSystem.activeRoomId() !== 'room-a') throw new Error('Return portal did not work after the player exited its destination trigger.');
console.log('PASS: Room portal transitions, destination room assignment, paired-portal exit lock and return transition.');
