const assert = require('node:assert/strict');
const Spatial = require('../js/spatial-index.js');

const index = Spatial.create({ cellSize: 64, maxEntries: 1000 });
assert.equal(index.size, 0);
const payloadA = { id: 'a' }, payloadB = { id: 'b' }, payloadC = { id: 'c' }, payloadD = { id: 'd' };
index.insert('a', { x: 0, y: 0, width: 20, height: 20 }, payloadA);
index.insert('b', { x: 60, y: 0, width: 40, height: 20 }, payloadB);
index.insert('c', { x: 500, y: 500, width: 20, height: 20 }, payloadC);
index.insert('d', { x: -1000, y: -1000, width: 4000, height: 4000 }, payloadD);

assert.deepEqual(index.queryAABB({ x: 10, y: 10, width: 5, height: 5 }).map(item => item.id), ['a','d']);
assert.deepEqual(index.queryPoint({ x: 5, y: 5 }).map(item => item.id), ['a','d']);
assert.deepEqual(index.queryPoint({ x: 25, y: 25 }).map(item => item.id), ['d']);
assert.deepEqual(index.queryCircle({ x: 30, y: 10, radius: 12 }).map(item => item.id), ['a','d']);
assert.deepEqual(index.queryCircle({ x: 300, y: 300, radius: 1 }).map(item => item.id), ['d']);
assert.deepEqual(index.queryAABB({ x: 0, y: 0, width: 100, height: 100 }, item => item.id !== 'b').map(item => item.id), ['a','d']);
assert.deepEqual(index.queryRay({ x: 0, y: 10 }, { x: 1, y: 0 }, 100).map(item => item.id), ['a','b','d']);

assert.equal(index.update('a', { x: 1000, y: 1000, width: 10, height: 10 }, payloadA), 'a');
assert.deepEqual(index.queryPoint({ x: 5, y: 5 }).map(item => item.id), ['d']);
assert.deepEqual(index.queryPoint({ x: 1005, y: 1005 }).map(item => item.id), ['a','d']);
assert.equal(index.remove('b'), true);
assert.equal(index.remove('b'), false);
assert.equal(index.size, 3);

const overflow = Spatial.create({ cellSize: 8, maxCellsPerEntry: 4 });
overflow.set('huge', { x: -100, y: -100, width: 1000, height: 1000 }, 'huge');
overflow.set('small', { x: 10, y: 10, width: 2, height: 2 }, 'small');
assert.equal(overflow.stats().overflowEntries, 1);
assert.deepEqual(overflow.queryPoint({ x: 10, y: 10 }).sort(), ['huge','small']);

const fallback = Spatial.create({ cellSize: 8, maxQueryCells: 1 });
fallback.set('left', { x: -1000, y: -1000, width: 2, height: 2 }, 'left');
fallback.set('right', { x: 1000, y: 1000, width: 2, height: 2 }, 'right');
assert.deepEqual(fallback.queryAABB({ x: -2000, y: -2000, width: 4000, height: 4000 }), ['left','right']);

const bulk = Spatial.create({ cellSize: 128 });
const stats = bulk.bulkLoad([
  { id: 'one', bounds: { x: 1, y: 2, width: 4, height: 5 }, payload: 1 },
  { id: 'two', bounds: { x: 200, y: 300, width: 4, height: 5 }, object: 2 }
]);
assert.equal(stats.entries, 2);
assert.deepEqual(bulk.queryAABB({ x: 0, y: 0, width: 20, height: 20 }), [1]);
bulk.clear();
assert.equal(bulk.size, 0);
assert.equal(bulk.stats().buckets, 0);

assert.throws(() => index.set('', { x: 0, y: 0, width: 1, height: 1 }, null), /ID/);
console.log('PASS: uniform-grid spatial index, updates, overflow fallback, broad queries, point/circle/ray filtering and bulk loading.');
