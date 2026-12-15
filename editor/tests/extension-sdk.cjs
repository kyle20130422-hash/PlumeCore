const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(__dirname + '/../js/extension-sdk.js', 'utf8');
new vm.Script(source, { filename: 'extension-sdk.js' });

const objects = [
  { id: 'player', parentId: null, nodeType: 'rect', name: 'Player', x: 10, y: 20, width: 30, height: 40, color: '#47a3ff', scriptText: 'secret()', commandText: '/secret', roomId: 'room-1' }
];
const stored = new Map();
const handlers = new Map();
const events = [];
const networkSent = [];
let dirtyCount = 0;
let nextId = 1;
const window = {
  __plumeGetProjectData: () => ({ name: 'Extension test', objects: objects.map(node => ({ ...node })), rooms: [{ id: 'room-1' }] }),
  __plumeFindObject: id => objects.find(node => String(node.id) === String(id)) || null,
  __plumeMarkProjectDirty: () => { dirtyCount++; },
  createNewObject(parentId, nodeType, name, x, y, width, height, color) {
    const node = { id: 'new-' + nextId++, parentId, nodeType, name, x, y, width, height, color, visible: true, enabled: true, roomId: 'room-1' };
    objects.push(node);
    return node;
  },
  __plumeRemoveObjects(ids) {
    const set = new Set(ids.map(String));
    for (let index = objects.length - 1; index >= 0; index--) if (set.has(String(objects[index].id))) objects.splice(index, 1);
    return ids.length;
  },
  PlumeEvents: {
    on(name, callback) {
      if (!handlers.has(name)) handlers.set(name, new Set());
      handlers.get(name).add(callback);
      return () => handlers.get(name)?.delete(callback);
    },
    emit(name, payload) {
      events.push({ name, payload });
      for (const callback of handlers.get(name) || []) callback(payload);
    }
  },
  PlumeCoreBrowserStore: {
    async get(key) { return stored.get(key) ?? null; },
    async set(key, value) { stored.set(key, value); }
  },
  PlumePhysics: {
    overlapPoint: () => [{ id: 'player' }],
    overlapRect: () => [],
    overlapCircle: () => [],
    raycast: () => ({ object: { id: 'player' }, distance: 4 }),
    shapeCast: () => [{ object: { id: 'player' }, time: 0.2 }]
  },
  PlumeNetwork: { sendEvent(name, data) { networkSent.push({ name, data }); return true; } },
  renderScene() {},
  refreshHierarchy() {}
};
const context = {
  window, globalThis: window,
  module: { exports: {} },
  Object, Array, String, Number, Map, Set, RegExp, Error, JSON, Math, TextEncoder,
  unescape, encodeURIComponent, decodeURIComponent
};
vm.createContext(context);
vm.runInContext(source, context, { filename: 'extension-sdk.js' });
const sdk = window.PlumeExtensionSDK;

(async () => {
  assert.ok(sdk);
  assert.equal(sdk.apiVersion, '1.0');
  assert.ok(sdk.permissions.includes('scene.read'));
  assert.throws(() => sdk.register({ id: 'bad id', version: '1.0.0' }, () => {}), /ID/);
  assert.throws(() => sdk.register({ id: 'test.bad', version: '1.0.0', permissions: ['filesystem'] }, () => {}), /不支援的擴充權限/);
  assert.throws(() => sdk.register({ id: 'test.denied', version: '1.0.0', permissions: ['scene.write'] }, () => {}), /尚未授予/);

  let api = null;
  let cleanupCount = 0;
  const registration = sdk.register({
    id: 'community.map-tools',
    name: 'Map Tools',
    version: '1.2.0',
    apiVersion: '1.0',
    description: 'A trusted map helper extension',
    permissions: ['scene.read','scene.write','events.subscribe','events.emit','storage.read','storage.write','physics.query','network.events']
  }, extension => {
    api = extension;
    const unsubscribe = extension.events.on('MapSaved', value => { events.push({ name: 'callback', payload: value }); });
    return () => { cleanupCount++; unsubscribe(); };
  }, ['scene.read','scene.write','events.subscribe','events.emit','storage.read','storage.write','physics.query','network.events']);

  assert.equal(registration.id, 'community.map-tools');
  assert.equal(sdk.count, 1);
  assert.equal(api.scene.getSummary().name, 'Extension test');
  assert.equal(api.scene.getNodes()[0].id, 'player');
  assert.equal('scriptText' in api.scene.getNodes()[0], false, 'scene reads must not expose script text');
  assert.equal('commandText' in api.scene.getNodes()[0], false, 'scene reads must not expose command text');

  const created = api.scene.createNode({ nodeType: 'rect', name: '<Safe Node>', x: 12, y: 24, width: 20, height: 22, color: '#00ff88' });
  assert.equal(created.name, 'Safe Node');
  assert.equal(created.nodeType, 'rect');
  assert.throws(() => api.scene.createNode({ nodeType: 'arbitrary_script' }), /不允許/);
  assert.throws(() => api.scene.updateNode(created.id, { scriptText: 'alert(1)' }), /不允許修改/);
  const updated = api.scene.updateNode(created.id, { x: 80, visible: false });
  assert.equal(updated.x, 80);
  assert.equal(updated.visible, false);
  assert.ok(dirtyCount > 0);
  assert.equal(api.scene.removeNode(created.id), true);

  api.events.emit('MapSaved', { id: 'map-1' });
  assert.equal(events.at(-1).name, 'callback');
  await api.storage.set('recent', { mapId: 'map-1' });
  assert.equal((await api.storage.get('recent')).mapId, 'map-1');
  assert.deepEqual(Array.from(api.physics.overlapPoint({ x: 0, y: 0 })).map(item => item.id), ['player']);
  assert.equal(api.physics.raycast({ x: 0, y: 0 }, { x: 1, y: 0 }, 100).distance, 4);
  assert.equal(api.physics.shapeCast({ x: 0, y: 0, width: 10, height: 10 }, { x: 100, y: 0 })[0].time, 0.2);
  assert.equal(api.network.sendEvent('MapSaved', { id: 'map-1' }), true);
  assert.equal(networkSent[0].name, 'MapSaved');

  assert.equal(sdk.unregister('community.map-tools'), true);
  assert.equal(cleanupCount, 1);
  assert.equal(sdk.count, 0);
  assert.equal(handlers.get('MapSaved').size, 0, 'registered event listeners must be removed on unregister');
  assert.equal(sdk.unregister('community.map-tools'), false);

  let readOnly = null;
  sdk.register({ id: 'readonly.demo', version: '1.0.0', permissions: ['scene.read'] }, extension => { readOnly = extension; }, ['scene.read']);
  assert.throws(() => readOnly.scene.createNode({ nodeType: 'rect' }), /尚未獲得權限/);
  assert.throws(() => readOnly.network.sendEvent('x', {}), /尚未獲得權限/);
  sdk.unregisterAll();

  process.stdout.write('PASS: extension manifest validation, explicit capability grants, safe scene APIs, events, isolated storage, physics and network permissions.\\n');
})().catch(error => {
  process.stderr.write(String(error.stack || error));
  process.exitCode = 1;
});
