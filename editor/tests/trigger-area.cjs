const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(__dirname + '/../js/component-system.js', 'utf8');
const contactSource = fs.readFileSync(__dirname + '/../js/contact-event-system.js', 'utf8');
const collisionSource = fs.readFileSync(__dirname + '/../js/collision-filter-system.js', 'utf8');
const bounds = polygon => ({
  left: Math.min(...polygon.map(point => point.x)),
  top: Math.min(...polygon.map(point => point.y)),
  right: Math.max(...polygon.map(point => point.x)),
  bottom: Math.max(...polygon.map(point => point.y))
});
const geometry = {
  sat(a, b) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length < 3 || b.length < 3) return null;
    const A = bounds(a), B = bounds(b);
    if (A.left >= B.right || A.right <= B.left || A.top >= B.bottom || A.bottom <= B.top) return null;
    return { axis: { x: 1, y: 0 }, depth: 1 };
  }
};
const trigger = {
  id: 'trigger-main', parentId: null, nodeType: 'rect', objectType: 'Trigger',
  x: 0, y: 0, width: 100, height: 100,
  polygon: [{x:0,y:0},{x:30,y:0},{x:30,y:30},{x:0,y:30}]
};
const player = {
  id: 'player-main', parentId: null, nodeType: 'rect', objectType: 'Player',
  x: 35, y: 5, width: 15, height: 15,
  polygon: [{x:35,y:5},{x:50,y:5},{x:50,y:20},{x:35,y:20}]
};
const areaComponent = {
  id: 'trigger-area', parentId: trigger.id, nodeType: 'trigger_area',
  triggerMode: 'enter', eventName: 'PlayerEntered', enabled: true
};
const context = {
  console, Math, Date, Map, Set, Number, String, Array, Object, JSON,
  gameObjects: [trigger, player, areaComponent],
  RoomSystem: { visibleObjects: list => list },
  PlumeInput: { isKeyPressed: () => false },
  PlumeCommands: { evaluateTrigger: () => false },
  PlumeShapeGeometry: geometry,
  findObject(id) { return context.gameObjects.find(item => String(item.id) === String(id)) || null; },
  getChildren(id) { return context.gameObjects.filter(item => String(item.parentId) === String(id)); },
  getGlobalPos(obj) { return { x: Number(obj.x) || 0, y: Number(obj.y) || 0 }; },
  getCollisionPolygon(obj) { return obj.polygon || []; }
};
context.window = context;
vm.createContext(context);
vm.runInContext(collisionSource, context, { filename: 'collision-filter-system.js' });
vm.runInContext(contactSource, context, { filename: 'contact-event-system.js' });
vm.runInContext(source, context, { filename: 'component-system.js' });
const tick = () => {
  context.PlumeContactEvents.beginStep();
  context.PlumeContactEvents.beginContacts('trigger-test');
  context.PlumeComponentSystem.tick(1 / 60);
  return context.PlumeContactEvents.endContacts();
};

tick();
if (context.PlumeComponentEvents.has('PlayerEntered')) {
  throw new Error('Trigger used the parent rectangle instead of its edited collision range.');
}
player.polygon = [{x:20,y:5},{x:35,y:5},{x:35,y:20},{x:20,y:20}];
player.collisionLayer = 'Player';
player.collisionMask = ['Default'];
tick();
if (areaComponent.lastTriggered === true) throw new Error('Trigger Area must respect the player collision mask.');
player.collisionMask = ['Sensor'];
const enteredContacts = tick();
if (!enteredContacts.entered.some(item => item.source === 'trigger_area' && item.aId === trigger.id && item.bId === player.id)) {
  throw new Error('Trigger Area must register its sensor pair in the unified contact event system.');
}
if (!context.PlumeComponentEvents.has('PlayerEntered') || areaComponent.lastTriggered !== true) {
  throw new Error('Entering the edited Trigger collision range did not fire its event.');
}
tick();
if (context.PlumeComponentEvents.has('PlayerEntered')) {
  throw new Error('Enter mode fired repeatedly while the player remained inside the Trigger.');
}
areaComponent.triggerMode = 'exit';
player.polygon = [{x:60,y:5},{x:75,y:5},{x:75,y:20},{x:60,y:20}];
const exitedContacts = tick();
if (!exitedContacts.exited.some(item => item.source === 'trigger_area' && item.channelId === areaComponent.id)) {
  throw new Error('Leaving Trigger Area must emit a unified ContactExit event.');
}
if (!context.PlumeComponentEvents.has('PlayerEntered') || areaComponent.lastTriggered !== true) {
  throw new Error('Leaving the Trigger collision range did not fire the configured exit event.');
}
console.log('PASS: trigger_area uses the editable collision polygon and supports enter/exit edge events.');
