const fs = require('node:fs');
const assert = require('node:assert/strict');
const root = __dirname + '/..';
const core = fs.readFileSync(root + '/js/core.js', 'utf8');
const room = fs.readFileSync(root + '/js/room-system.js', 'utf8');
const components = fs.readFileSync(root + '/js/component-system.js', 'utf8');
const engineSuite = fs.readFileSync(root + '/js/engine-suite.js', 'utf8');
const html = fs.readFileSync(root + '/index.html', 'utf8');

for (const type of ['Object', 'Player', 'Trigger']) {
  assert.ok(html.includes('value="' + type + '"'), 'Inspector must offer the ' + type + ' object definition.');
}
assert.ok(html.includes('js/world-streaming-system.js'), 'Editor must load the large-world streaming manager.');
assert.ok(html.includes('id="mouseCursorPanel"'), 'Mouse cursor settings must be accessible from the viewport toolbar.');
assert.ok(core.includes('worldStreaming: window.PlumeWorldStreaming?.serialize?.() || null'), 'World streaming settings must persist with the project.');
assert.ok(core.includes('mouseCursorSettings: normalizeMouseCursorSettings(mouseCursorSettings)'), 'Mouse cursor settings must persist with the project.');
assert.ok(core.includes('window.PlumeWorldStreaming?.update?.()'), 'The runtime loop must update the Player-centred loading region.');
assert.ok(core.includes("objectType: nodeType === 'rect' ? (String(name).toLowerCase() === 'player' ? 'Player' : 'Object') : undefined"), 'Rectangle main objects must receive a persistent Object/Player definition.');
assert.ok(core.includes('function updateObjectDefinition()'), 'The main-object definition selector must persist changes.');
assert.ok(core.includes('function ensureTriggerDefinition(obj)'), 'Trigger objects must create and enable their trigger-range components.');
assert.ok(components.includes('click_teleport:'), 'Click teleport must be registered as a component.');
assert.ok(core.includes('executeClickTeleport(component, obj)'), 'Click teleport must be triggered by a left click on the parent object.');
assert.ok(core.includes("if (obj.objectType === 'Trigger') ensureTriggerDefinition(obj)"), 'Existing saved Trigger objects must re-create their managed sensor components when selected.');
assert.ok(core.includes("triggerHint.style.display = next === 'Trigger' ? 'block' : 'none'"), 'The Trigger collision-range hint must follow the selected item definition.');
assert.ok(core.includes("options.solidOnly || obj.objectType !== 'Trigger'"), 'Trigger sensor geometry must not replace a Player/Object solid collider when both exist.');

assert.ok(core.includes("collider.isTrigger = true"), 'Trigger collision box must be marked as a sensor.');
assert.ok(core.includes("area.enabled = true"), 'Trigger definition must enable area detection.');
assert.ok(core.includes("obj.objectType === 'Trigger'") && core.includes("obj.runtime?.serverAuthoritative"), 'Trigger objects and server-authoritative local players must be excluded from client-side solid collision resolution.');
assert.ok(core.includes('window.getCollisionPolygon = getCollisionPolygon'), 'Trigger system must be able to query editable collision geometry.');
assert.ok(core.includes('getCollisionPolygon(A.obj, { solidOnly: true })'), 'Solid collision resolution must use only solid colliders.');
assert.ok(components.includes("global.PlumeShapeGeometry.sat(areaPolygon, otherPolygon)"), 'Trigger area detection must use editable collision polygons.');
assert.ok(components.includes("['isTrigger', '僅觸發、不阻擋', 'checkbox']"), 'Collider Inspector must expose sensor/pass-through mode.');
assert.ok(engineSuite.includes("object.objectType === 'Trigger'"), 'Trigger objects must also pass through Tilemap solid collision.');
assert.ok(room.includes('function setObjectGlobalRooms(obj, roomIds)'), 'Global objects must support a selected set of visible rooms.');
assert.ok(room.includes('function teleportActor(actor, destination = {})'), 'RoomSystem must expose a reusable actor teleport API.');
assert.ok(room.includes('obj.globalRoomIds'), 'Room visibility must be filtered by each global object room list.');
assert.ok(html.includes('id="globalRoomScopeGroup" style="display:flex;"'), 'Room-scope settings must remain visible instead of being hidden until global mode is enabled.');
assert.ok(html.includes('id="globalRoomScopeOptions"'), 'Inspector must provide a room checkbox list beneath the global-object toggle.');
assert.ok(html.includes('id="globalRoomScopeHint"'), 'Inspector must explain how to enable room-scope controls.');
assert.ok(core.includes("group.style.display = 'flex';"), 'Room-scope settings must remain visible for selected objects.');
assert.ok(core.includes('checkbox.disabled = !isGlobal;'), 'Room checkboxes must be visible but disabled until the object is global.');
assert.ok(core.includes('RoomSystem.setObjectGlobalRooms(current, [...next])'), 'Room checkboxes must persist selected room visibility.');
console.log('PASS: Object/Player/Trigger definitions, pass-through collision range and global room restrictions.');
