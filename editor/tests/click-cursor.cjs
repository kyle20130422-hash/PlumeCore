const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const source = fs.readFileSync(__dirname + '/../js/room-system.js', 'utf8');
const actor = { id: 'player', parentId: null, nodeType: 'rect', objectType: 'Player', roomId: 'a', x: 2, y: 3, width: 20, height: 20, vx: 8, vy: -4, isGrounded: true, _prevJumpPressed: true };
const child = { id: 'player-child', parentId: 'player', nodeType: 'wasd', roomId: 'a' };
const context = {
  console, Date, Set, Map, Math, document: { getElementById: () => null },
  gameObjects: [actor, child], events: [],
  findObject(id) { return context.gameObjects.find(item => String(item.id) === String(id)) || null; },
  getChildren(id) { return context.gameObjects.filter(item => String(item.parentId) === String(id)); },
  getGlobalPos(obj) { const room = context.RoomSystem.getRoom(obj.roomId); return { x: (Number(obj.x) || 0) + (room?.offsetX || 0), y: Number(obj.y) || 0 }; },
  __plumeOnRoomChanged(previous, next, detail) { context.events.push('camera:' + detail.reason + ':' + next.id); },
  refreshHierarchy() {}, selectGameObject() {}, renderScene() { context.events.push('render'); }, markProjectDirty() {}
};
context.window = context;
vm.createContext(context);
vm.runInContext(source, context, { filename: 'room-system.js' });
context.RoomSystem.load([{ id: 'a', name: 'A', offsetX: 0, offsetY: 0 }, { id: 'b', name: 'B', offsetX: 500, offsetY: 0 }, { id: 'manual', name: 'Manual', offsetX: 1000, offsetY: 0, loaded: false, loadingPolicy: 'manual' }], 'a');
assert.equal(context.RoomSystem.teleportActor(actor, { roomId: 'b', x: 15, y: 25, reason: 'click-teleport' }), true, 'click teleport should enter a loaded destination room');
assert.equal(actor.roomId, 'b'); assert.equal(child.roomId, 'b', 'the full Player hierarchy must move with the Player');
assert.equal(actor.x, 15); assert.equal(actor.y, 25);
assert.equal(actor.vx, 0); assert.equal(actor.vy, 0); assert.equal(actor.isGrounded, false); assert.equal(actor._prevJumpPressed, false);
assert.equal(context.RoomSystem.activeRoomId(), 'b');
assert.ok(context.events.includes('camera:click-teleport:b'), 'room camera sync must run for click teleports');
actor.vx = 42; actor.vy = 12;
assert.equal(context.RoomSystem.teleportActor(actor, { roomId: 'b', x: 30, y: 40, preserveVelocity: true }), true);
assert.equal(actor.vx, 42); assert.equal(actor.vy, 12, 'preserveVelocity must keep existing movement');
const beforeX = actor.x, beforeY = actor.y;
assert.equal(context.RoomSystem.teleportActor(actor, { roomId: 'manual', x: 1, y: 1 }), false, 'manual unloaded rooms must not be entered implicitly');
assert.equal(actor.x, beforeX); assert.equal(actor.y, beforeY);
const core = fs.readFileSync(__dirname + '/../js/core.js', 'utf8');
const components = fs.readFileSync(__dirname + '/../js/component-system.js', 'utf8');
const authoring = fs.readFileSync(__dirname + '/../js/authoring-system.js', 'utf8');
const html = fs.readFileSync(__dirname + '/../index.html', 'utf8');
const platform = fs.readFileSync(__dirname + '/../js/browser-platform.js', 'utf8');
assert.ok(components.includes('click_teleport:'), 'click teleport component must be registered');
assert.ok(components.includes('destinationObjectName') && components.includes('destinationRoomId'), 'click teleport must expose object and room destinations');
assert.ok(authoring.includes("type:'click_teleport'"), 'click teleport must appear in the Add Component dialog');
assert.ok(core.includes('executeClickTeleport(component, obj)'), 'canvas click handling must invoke click teleport components');
assert.ok(core.includes('mouseCursorSettings: normalizeMouseCursorSettings(mouseCursorSettings)'), 'cursor settings must be saved in project JSON');
assert.ok(core.includes('data.mouseCursorSettings'), 'cursor settings must be restored from project JSON');
assert.ok(core.includes('function applyMouseCursorSettings'), 'game runtime must apply the selected cursor');
assert.ok(core.includes('function uploadMouseCursorImage'), 'custom cursor image upload must be supported');
assert.ok(html.includes('id="mouseCursorPanel"') && html.includes('id="mouseCursorHidden"'), 'cursor panel must expose hide and icon settings');
assert.ok(html.includes('id="mouseCursorUpload"'), 'cursor panel must expose custom image upload');
assert.ok(platform.includes('projectLiteral') && platform.includes('dataBootstrap'), 'standalone exports must bootstrap saved project settings');
console.log('PASS: click teleport, cross-room actor hierarchy movement, velocity option, manual-room guard and project mouse cursor settings.');
