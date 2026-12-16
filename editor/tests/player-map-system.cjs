const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(__dirname + '/../js/player-map-system.js', 'utf8');
new vm.Script(source, { filename: 'player-map-system.js' });

const stored = new Map();
const rooms = [
  { id: 'room-1', name: '主房間', offsetX: 0, offsetY: 0, simulation: 'pause', lowFrequencyHz: 2, loadingPolicy: 'automatic' },
  { id: 'room-2', name: '別的房間', offsetX: 600, offsetY: 0, simulation: 'low', lowFrequencyHz: 4, loadingPolicy: 'manual' }
];
let activeRoom = 'room-1';
let nextId = 100;
const created = [];
let removed = [];
const project = {
  name: 'Map test',
  rooms: rooms.map(room => ({ ...room })),
  objects: [
    { id: 'floor', parentId: null, nodeType: 'rect', name: '地板', x: 0, y: 200, width: 500, height: 32, color: '#777777', roomId: 'room-1', appCode: 'run()', appKey: 'dangerous-key', scriptText: 'globalThis.bad=true', commandText: '/unsafe' },
    { id: 'collider', parentId: 'floor', nodeType: 'wall_collider', name: '碰撞箱', x: 0, y: 0, width: 500, height: 32, color: '#777777', roomId: 'room-1', friction: 0.8, scriptLifecycle: { onStart: 'bad()' } },
    { id: 'global-parent', parentId: null, nodeType: 'rect', name: '全域物件', x: 0, y: 0, width: 20, height: 20, roomId: 'room-1', isGlobal: true },
    { id: 'global-child', parentId: 'global-parent', nodeType: 'shape_text', name: '全域子物件', x: 0, y: 0, width: 20, height: 20, roomId: 'room-1' },
    { id: 'foreign', parentId: null, nodeType: 'rect', name: '別房間', x: 1, y: 2, width: 10, height: 10, roomId: 'room-2' }
  ]
};
const window = {
  __plumeIsPlaying: () => true,
  PlumeCoreAIHost: {
    getIsPlaying: () => true,
    getProjectData: () => JSON.parse(JSON.stringify(project))
  },
  PlumeSave: { namespace: 'map-test' },
  PlumeCoreBrowserStore: {
    async get(key) { return stored.get(key) ?? null; },
    async set(key, value) { stored.set(key, value); }
  },
  RoomSystem: {
    activeRoomId: () => activeRoom,
    getRoom: id => rooms.find(room => room.id === id) || null,
    addRoom(name) {
      const room = { id: 'room-' + (rooms.length + 1), name, offsetX: 1200, offsetY: 0, simulation: 'pause', lowFrequencyHz: 2, loadingPolicy: 'automatic' };
      rooms.push(room);
      activeRoom = room.id;
      return room;
    },
    removeRoom(id) {
      if (rooms.length <= 1 || id === activeRoom) return false;
      const index = rooms.findIndex(room => room.id === id);
      if (index < 0) return false;
      rooms.splice(index, 1);
      return true;
    }
  },
  createNewObject(parentId, nodeType, name, x, y, width, height, color) {
    const parent = parentId == null ? null : created.find(node => String(node.id) === String(parentId));
    if (parentId != null && !parent) throw new Error('parent missing');
    const node = { id: nextId++, parentId, nodeType, name, x, y, width, height, color, roomId: parent?.roomId || activeRoom };
    created.push(node);
    return node;
  },
  PlumeEngineSuite: {
    createTilemap(name, x, y, columns, rows, tileSize) {
      const node = window.createNewObject(null, 'tilemap', name, x, y, columns * tileSize, rows * tileSize, '#4f9b62');
      node.tilemapData = { columns, rows, tileWidth: tileSize, cells: [] };
      return node;
    }
  },
  __plumeRemoveObjects(ids) {
    const set = new Set(ids.map(String));
    removed.push(...ids);
    for (let index = created.length - 1; index >= 0; index--) if (set.has(String(created[index].id))) created.splice(index, 1);
  },
  renderScene() {},
  refreshHierarchy() {}
};
const context = { window, Object, Array, String, Number, Map, Set, JSON, Error, Date, Math, RegExp, TextEncoder };
vm.createContext(context);
vm.runInContext(source, context, { filename: 'player-map-system.js' });
const maps = window.PlumePlayerMaps;

(async () => {
  assert.ok(maps);
  assert.equal(maps.format, 'PlumeCorePlayerMap');
  const saved = await maps.save({ name: '第一張玩家地圖' });
  assert.equal(saved.objectCount, 2, 'only the selected room and its complete non-global trees are stored');
  assert.ok(saved.bytes > 0);
  const all = await maps.list();
  assert.equal(all.length, 1);
  assert.equal(all[0].name, '第一張玩家地圖');

  const exported = await maps.exportJSON(saved.id);
  const exportedData = JSON.parse(exported);
  assert.equal(exportedData.objects.length, 2);
  assert.equal('scriptText' in exportedData.objects[0], false, 'player map exports must not carry arbitrary node scripts');
  assert.equal('commandText' in exportedData.objects[0], false, 'player map exports must not carry arbitrary command text');
  assert.equal('appCode' in exportedData.objects[0], false, 'player map exports must not carry executable appearance code');
  assert.equal('appKey' in exportedData.objects[0], false, 'player map exports must not carry appearance command keys');

  const imported = await maps.importJSON(exported, { name: '分享地圖副本' });
  assert.notEqual(imported.id, saved.id);
  assert.equal((await maps.list()).length, 2);

  const loaded = await maps.load(saved.id, { roomName: '載入的玩家地圖' });
  assert.equal(loaded.objectCount, 2);
  assert.equal(activeRoom, loaded.roomId);
  const root = created.find(node => node.name === '地板');
  const child = created.find(node => node.name === '碰撞箱');
  assert.ok(root && child);
  assert.equal(child.parentId, root.id, 'parent IDs must be remapped to new runtime IDs');
  assert.equal(root.roomId, loaded.roomId);
  assert.equal(child.roomId, loaded.roomId);
  assert.equal(root.scriptText, '', 'untrusted script text must not be restored');
  assert.equal(child.friction, 0.8);
  const rigidImported = await maps.importJSON({ ...exportedData, objects: [...exportedData.objects, { id: 'rigid', parentId: 'floor', nodeType: 'rigid_body', name: '剛體', x: 0, y: 0, width: 20, height: 20 }] });
  assert.equal(rigidImported.objectCount, 3, 'existing rigid body component types must be importable');
  await maps.remove(rigidImported.id);

  await maps.remove(imported.id);
  assert.equal((await maps.list()).length, 1);
  assert.equal(await maps.remove('missing-map'), false);

  const badType = JSON.parse(exported);
  badType.objects[0].nodeType = 'arbitrary_script';
  await assert.rejects(() => maps.importJSON(badType), /格式錯誤|不允許/);

  const cycle = JSON.parse(exported);
  cycle.objects[0].parentId = cycle.objects[1].id;
  cycle.objects[1].parentId = cycle.objects[0].id;
  await assert.rejects(() => maps.importJSON(cycle), /循環|階層|父節點/);

  const oversized = JSON.parse(exported);
  oversized.objects[0].huge = 'x'.repeat(4 * 1024 * 1024 + 100);
  await assert.rejects(() => maps.importJSON(oversized), /4 MB|限制/);

  window.__plumeIsPlaying = () => false;
  await assert.rejects(() => maps.save({ name: '不允許' }), /執行時/);
  process.stdout.write('PASS: player map persistence, room filtering, script stripping, remapped hierarchy, import/export and validation.\\n');
})().catch(error => {
  process.stderr.write(String(error.stack || error));
  process.exitCode = 1;
});
