const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../js/world-streaming-system.js'), 'utf8');
const objects = [
  { id: 'player', name: '玩家', nodeType: 'rect', objectType: 'Player', x: 0, y: 0, width: 50, height: 50 },
  { id: 'player-wasd', name: '移動組件', nodeType: 'wasd', parentId: 'player' },
  { id: 'near', name: '附近物件', nodeType: 'rect', objectType: 'Object', x: 300, y: 300, width: 30, height: 30 },
  { id: 'near-script', name: '附近腳本', nodeType: 'script', parentId: 'near' },
  { id: 'far', name: '遠方村莊', nodeType: 'rect', objectType: 'Object', x: 3000, y: 3000, width: 400, height: 300 },
  { id: 'far-script', name: '村莊邏輯', nodeType: 'script', parentId: 'far' },
  { id: 'far-two', name: '遠方森林', nodeType: 'rect', objectType: 'Object', x: 5000, y: 5000, width: 500, height: 500 }
];

const makeContext = () => ({
  setTransform() {}, fillRect() {}, save() {}, restore() {}, drawImage() {},
  beginPath() {}, ellipse() {}, fill() {}, moveTo() {}, lineTo() {}, closePath() {},
  strokeRect() {}, setLineDash() {}, fillText() {}
});
const fakeDocument = {
  createElement(tag) {
    if (tag !== 'canvas') throw new Error('Unexpected element: ' + tag);
    return { width: 0, height: 0, getContext: () => makeContext() };
  }
};
const context = {
  console, document: fakeDocument,
  __plumeWorldRuntime: {
    getObjects: () => objects,
    getGlobalPos: object => ({ x: Number(object.x) || 0, y: Number(object.y) || 0 }),
    removeObjects(ids) {
      const removed = new Set(ids.map(String));
      for (let i = objects.length - 1; i >= 0; i--) if (removed.has(String(objects[i].id))) objects.splice(i, 1);
    },
    restoreObjects(rows) {
      const existing = new Set(objects.map(object => String(object.id)));
      for (const row of rows) if (!existing.has(String(row.id))) objects.push({ ...row });
    }
  },
  RoomSystem: { activeRoomId: () => 'room-a', visibleObjects: rows => rows },
  markProjectDirty() {}, renderScene() {}
};
context.window = context;
vm.runInNewContext(source, context, { filename: 'world-streaming-system.js' });
const world = context.PlumeWorldStreaming;

assert.equal(world.normalize({ mode: 'not-a-mode', size: 2 }).mode, 'pause');
assert.equal(world.normalize({ mode: 'not-a-mode', size: 2 }).size, 128);

world.load({ enabled: true, size: 1000, mode: 'pause' });
let stats = world.update();
assert.equal(stats.playerMissing, false);
assert.equal(stats.region.width, 1000);
assert.equal(stats.region.height, 1000);
assert.equal(stats.region.x, -475);
assert.equal(stats.region.y, -475);
assert.equal(world.getStatus(objects.find(object => object.id === 'player')), 'active');
assert.equal(world.getStatus(objects.find(object => object.id === 'far')), 'paused');
let simulated = world.filterSimulationObjects(objects);
assert.ok(simulated.some(object => object.id === 'near-script'), 'In-range child should remain active.');
assert.ok(!simulated.some(object => object.id === 'far-script'), 'Paused group child must be excluded from simulation.');

world.setSettings({ mode: 'low', lowFrequencyHz: 2 });
world.update();
let lowBatches = [];
world.tickLowFrequency(0.49, (step, ids) => lowBatches.push({ step, ids }));
assert.equal(lowBatches.length, 0, 'Low-frequency groups must not tick before their interval.');
world.tickLowFrequency(0.01, (step, ids) => {
  lowBatches.push({ step, ids });
  const scoped = world.filterSimulationObjects(objects);
  assert.ok(scoped.some(object => object.id === 'far-script'));
  assert.ok(!scoped.some(object => object.id === 'near-script'));
});
assert.equal(lowBatches.length, 1);
assert.ok(lowBatches[0].ids.includes('far'));
assert.ok(lowBatches[0].ids.includes('far-two'), 'Off-region roots should share one low-frequency simulation batch.');

world.setSettings({ mode: 'unload' });
stats = world.update();
assert.ok(!objects.some(object => object.id === 'far'), 'Unloaded root should be removed from the active object list.');
assert.ok(!objects.some(object => object.id === 'far-script'), 'Unloaded descendants should be removed with their root.');
assert.ok(stats.offloadedObjects >= 3, 'The unload cache should report serialized objects.');
const player = objects.find(object => object.id === 'player');
player.x = 2900; player.y = 2900;
world.update();
assert.ok(objects.some(object => object.id === 'far'), 'Entering the cached region should restore the object root.');
assert.ok(objects.some(object => object.id === 'far-script'), 'Entering the cached region should restore descendants.');
player.x = 0; player.y = 0;

world.setSettings({ mode: 'blur', lowFrequencyHz: 2, snapshotScale: 0.2, blurRadius: 3 });
world.update();
const far = objects.find(object => object.id === 'far');
assert.equal(world.getStatus(far), 'blurred');
assert.equal(world.isBlurredObject(far), true, 'Blurred objects should be replaced by a low-resolution snapshot.');
let drawCount = 0;
const renderContext = makeContext();
renderContext.drawImage = () => drawCount++;
world.renderBlurred(renderContext, 0, 0);
assert.ok(drawCount >= 1, 'Low-resolution snapshots should be drawn.');
let blurredTicks = 0;
world.tickLowFrequency(0.5, () => blurredTicks++);
assert.equal(blurredTicks, 1, 'Blurred groups should support low-frequency simulation.');

const playerIndex = objects.findIndex(object => object.id === 'player');
objects.splice(playerIndex, 1);
stats = world.update();
assert.equal(stats.playerMissing, true, 'Manager should detect when the selected Player is missing.');
assert.equal(world.getRegion(), null, 'Loading region should be cleared without a Player.');
assert.equal(world.filterSimulationObjects(objects).length, objects.length, 'Missing Player should not leave groups frozen.');

world.setSettings({ enabled: false });
assert.equal(world.getSettings().enabled, false);
assert.equal(world.getRegion(), null);
assert.equal(world.filterSimulationObjects(objects).length, objects.length, 'Disabling world streaming should restore normal simulation visibility.');

console.log('PASS: Player-centred square region, group hierarchy filtering, pause/low-frequency batches, unload-and-restore, low-resolution blur snapshots and clean disable.');
