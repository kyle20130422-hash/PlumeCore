const assert = require('node:assert/strict');
const Physics = require('../js/contact-physics.js');
assert.equal(Physics.normalizeFriction(-1), 0);
assert.equal(Physics.normalizeFriction(5), 2.5);
assert.equal(Physics.combineFriction(2.5, 0.4), 1);
const rootTwo = Math.SQRT1_2;
function runSlope(frictionGround) {
  const actor = { vx: 200, vy: 700 / 60 };
  const ramp = { vx: 0, vy: 0 };
  const result = Physics.resolveContactVelocity(actor, ramp, { x: rootTwo, y: rootTwo }, {
    dynamicA: true, dynamicB: false, massA: 1,
    frictionA: 0.6, frictionB: frictionGround,
    gravityA: { x: 0, y: 700 }, gravityB: { x: 0, y: 0 },
    intentA: { x: 200, y: 0 }, intentB: { x: 0, y: 0 }, delta: 1 / 60
  });
  return { actor, result };
}
const slippery = runSlope(0), grippy = runSlope(2.5);
const tangent = { x: -rootTwo, y: rootTwo };
const targetTangent = -200 * tangent.x;
const relativeTangent = body => -body.vx * tangent.x - body.vy * tangent.y;
const slipperyError = Math.abs(relativeTangent(slippery.actor) - targetTangent);
const grippyError = Math.abs(relativeTangent(grippy.actor) - targetTangent);
assert.ok(grippy.result.tangentImpulse !== 0, 'high collider friction must apply a real tangential contact impulse');
assert.ok(grippyError < 0.01, 'high surface friction should cancel downhill gravity slip while preserving uphill movement');
assert.ok(slipperyError > grippyError + 1, 'low-friction slopes should slip more than high-friction slopes');
assert.ok(grippy.actor.vx > 0 && grippy.actor.vy < 0, 'a high-grip 45-degree slope must retain uphill movement');
console.log('PASS: collider surface friction, combined friction, 45-degree slope grip and uphill WASD traction.');
