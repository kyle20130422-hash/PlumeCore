const fs=require('node:fs');
const assert=require('node:assert/strict');
const root=__dirname+'/..';
const core=fs.readFileSync(root+'/js/core.js','utf8');
const suite=fs.readFileSync(root+'/js/engine-suite.js','utf8');
const html=fs.readFileSync(root+'/index.html','utf8');
const contactEvents=require(root+'/js/particle-contact-events.js');
const geometry=require(root+'/js/shape-geometry.js');

assert.ok(core.includes("document.getElementById('propParticleTrigger').value = obj.particleTrigger ?? 'W';"),'Particle Inspector must preserve an intentionally empty trigger when reopening the emitter.');
assert.ok(core.includes("obj.particleTrigger = document.getElementById('propParticleTrigger').value;"),'Particle Inspector must save an empty trigger rather than silently restoring W.');
assert.ok(core.includes("if (trig.trigger.type === 'none')") && core.includes('isActive = true;'),'A continuous emitter without a trigger must activate automatically.');
assert.ok(html.includes('持續模式下留空</strong>：遊戲開始後一直噴射'),'Particle Inspector must explain always-on emission.');
assert.ok(html.includes('placeholder="留空＝自動持續噴射"'),'Particle trigger input must make the empty-trigger option discoverable.');
console.log('PASS: particle continuous mode with a persistent empty trigger and always-on emission.');

const floorEnter = contactEvents.diff(new Map([['floor-id','Floor']]), new Set());
assert.deepEqual([...floorEnter.entered], ['floor-id'], 'First floor contact must be an enter event.');
const stayingOnFloor = contactEvents.diff(new Map([['floor-id','Floor']]), floorEnter.current);
assert.deepEqual([...stayingOnFloor.entered], [], 'Staying on the same floor must not emit another burst.');
const enterWallWhileGrounded = contactEvents.diff(new Map([['floor-id','Floor'],['wall-id','Wall']]), stayingOnFloor.current);
assert.deepEqual([...enterWallWhileGrounded.entered], ['wall-id'], 'Entering a wall while still touching the floor must emit.');
const leaveWall = contactEvents.diff(new Map([['floor-id','Floor']]), enterWallWhileGrounded.current);
assert.deepEqual([...leaveWall.entered], [], 'Leaving one contact while another remains must not create an enter event.');
const hitWallAgain = contactEvents.diff(new Map([['floor-id','Floor'],['wall-id','Wall']]), leaveWall.current);
assert.deepEqual([...hitWallAgain.entered], ['wall-id'], 'Re-entering the same wall after leaving must emit again.');
assert.ok(core.includes('window.PlumeContactEvents?.getTransitionsFor(parent.id'), 'Particle triggers must consume the shared engine contact transitions.');
assert.ok(core.includes('window.PlumeParticleContactEvents.diff(contacts.keys(), previous);'),'Legacy runtime fallback must preserve per-collider contact identity.');
assert.ok(core.includes('window.PlumeShapeGeometry?.bounds(polygon);'),'Collision broadphase must use the actual SAT polygon bounds, including custom shapes outside the parent rectangle.');
assert.ok(core.includes('const polygon = getCollisionPolygon(entry.obj, { solidOnly: true });'),'Collision broadphase must derive its bounds from the solid collision polygon.');
assert.ok(core.includes('if (trig.entered) spawnParticles(obj);'),'Burst mode must spawn only on the contact-enter event.');
assert.ok(!core.includes('_triggerReleaseTime'),'Burst contact events must not use a held-state release timer.');
assert.ok(core.includes(`A.obj._touchingWallContacts.set(String(B.obj.id), String(B.obj.name || ''));`), 'Regular wall colliders must retain contact identity.');
assert.ok(suite.includes(`object._touchingWallContacts.set(String(map.id), String(map.name || 'Tilemap') + ' Tilemap');`), 'Tilemap collisions must retain contact identity.');
assert.ok(core.includes("worldSides.add('bottom')") && core.includes("worldSides.add('right')"), 'World boundary contacts must use stable side identities.');
assert.ok(html.includes('js/particle-contact-events.js') && html.indexOf('js/particle-contact-events.js') < html.indexOf('js/core.js'),'Contact event helper must load before the main runtime.');
console.log('PASS: burst particles emit on each new collider contact, including wall entry while grounded.');

const rect = (x,y,width,height) => [
  {x,y},{x:x+width,y},{x:x+width,y:y+height},{x,y:y+height}
];
const floor = rect(0,10,30,10);
assert.equal(geometry.sat(rect(0,0,10,10), floor), null, 'The default SAT query must preserve strict overlap semantics.');
const exactTouch = geometry.sat(rect(0,0,10,10), floor, {contactTolerance:0.25});
assert.ok(exactTouch && exactTouch.depth === 0, 'Physical contact tolerance must keep exact edge contact alive.');
const slightGap = geometry.sat(rect(0,-0.15,10,10), floor, {contactTolerance:0.25});
assert.ok(slightGap && slightGap.depth === 0, 'Sub-pixel separation jitter must remain the same contact.');
assert.equal(geometry.sat(rect(0,-0.3,10,10), floor, {contactTolerance:0.25}), null, 'A true separation beyond the contact tolerance must end the contact.');

let contactState = new Set();
for (const y of [0,-0.1,0.1,-0.15]) {
  const hit = geometry.sat(rect(0,y,10,10), floor, {contactTolerance:0.25});
  const transition = contactEvents.diff(hit ? new Map([['floor-id','Floor']]) : new Map(), contactState);
  if (contactState.size === 0) assert.deepEqual([...transition.entered], ['floor-id'], 'Initial physical touch must emit one contact-enter event.');
  else assert.deepEqual([...transition.entered], [], 'Small contact-position jitter must not emit repeated bursts.');
  contactState = transition.current;
}
contactState = contactEvents.diff(new Map(), contactState).current;
const reenteredFloor = contactEvents.diff(new Map([['floor-id','Floor']]), contactState);
assert.deepEqual([...reenteredFloor.entered], ['floor-id'], 'A genuine separation followed by re-contact must emit again.');
assert.ok(core.includes('contactTolerance: COLLISION_CONTACT_TOLERANCE'), 'Main physics SAT must use contact tolerance.');
assert.ok(core.includes('polygonBounds.x - COLLISION_CONTACT_TOLERANCE'), 'Broadphase bounds must include the contact tolerance margin.');
assert.ok(suite.includes('CONTACT_TOLERANCE = 0.25') && suite.includes('overlapX < -CONTACT_TOLERANCE'), 'Tilemap contacts must use the same stable edge-contact tolerance.');
console.log('PASS: burst contacts remain latched through sub-pixel solver jitter and re-arm after real separation.');
