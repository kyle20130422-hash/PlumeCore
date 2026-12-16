const assert=require('node:assert/strict');
const Physics=require('../js/physics-query.js');
const objects=[
 {id:'near',nodeType:'rect',x:10,y:10,width:20,height:20,visible:true},
 {id:'far',nodeType:'shape_rect',x:100,y:10,width:20,height:20,visible:true},
 {id:'hidden',nodeType:'rect',x:12,y:12,width:8,height:8,visible:false},
 {id:'trigger',nodeType:'rect',objectType:'Trigger',x:10,y:10,width:5,height:5,visible:true}
];
const query=Physics.createSceneQuery({getObjects:()=>objects,getGlobalPos:o=>({x:o.x,y:o.y})});
const Spatial = require('../js/spatial-index.js');
const spatialIndex = Spatial.create({ cellSize: 32 });
const indexedQuery = Physics.createSceneQuery({ getObjects: () => objects, getGlobalPos: o => ({ x: o.x, y: o.y }), spatialIndex });
assert.equal(indexedQuery.spatialIndexEnabled, true);
assert.equal(indexedQuery.refreshSpatialIndex().entries, objects.length);
assert.deepEqual(indexedQuery.overlapPoint({ x: 15, y: 15 }).map(o => o.id), ['near','trigger']);
assert.deepEqual(indexedQuery.overlapRect({ x: 90, y: 0, width: 40, height: 40 }).map(o => o.id), ['far']);
assert.deepEqual(indexedQuery.shapeCast({ x: 0, y: 10, width: 5, height: 5 }, { x: 40, y: 0 }).map(hit => hit.object.id), ['near','trigger']);
objects[0].x = 300;
indexedQuery.updateSpatialIndexObject(objects[0]);
assert.deepEqual(indexedQuery.overlapPoint({ x: 15, y: 15 }).map(o => o.id), ['trigger']);
assert.equal(indexedQuery.removeSpatialIndexObject('near'), true);

objects[0].x = 10; // Restore the non-indexed query fixture after the indexed update checks.

assert.deepEqual(query.overlapPoint({x:15,y:15}).map(o=>o.id),['near','trigger']);
assert.deepEqual(query.overlapPoint({x:15,y:15},{includeInvisible:true}).map(o=>o.id),['near','hidden','trigger']);
assert.deepEqual(query.overlapPoint({x:15,y:15},{includeTriggers:false}).map(o=>o.id),['near']);
assert.deepEqual(query.overlapRect({x:18,y:18,width:4,height:4}).map(o=>o.id),['near']);
assert.deepEqual(query.overlapCircle({x:0,y:0,radius:15}).map(o=>o.id),['near','trigger']);
const shapeCast=query.shapeCast({x:0,y:10,width:5,height:5},{x:100,y:0});
assert.equal(shapeCast[0].object.id,'near');
assert.equal(shapeCast[0].time,0.05);
assert.deepEqual(shapeCast[0].normal,{x:-1,y:0});
assert.equal(query.shapeCast({x:0,y:40,width:5,height:5},{x:100,y:0}).length,0);
const hit=query.raycast({x:0,y:20},{x:1,y:0},200);
assert.equal(hit.object.id,'near');
assert.equal(hit.distance,10);
assert.deepEqual(hit.normal,{x:-1,y:0});
assert.equal(query.raycast({x:0,y:50},{x:1,y:0},50),null);
assert.equal(query.raycast({x:0,y:0},{x:0,y:0},50),null);
assert.equal(Physics.rayAabb({x:15,y:15},{x:1,y:0},Physics.normalizeRect({x:10,y:10,width:20,height:20})).distance,0);
console.log('PASS: 2D Physics overlapPoint/Rect/Circle, visibility/trigger filters and deterministic raycast results.');
