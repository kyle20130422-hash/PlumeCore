const assert = require('node:assert/strict');
const Physics = require('../js/physics-advanced.js');

const horizontal = Physics.sweepAABB(
  { x: 0, y: 0, width: 10, height: 10 },
  { x: 100, y: 0 },
  { x: 40, y: -5, width: 10, height: 20 }
);
assert.ok(horizontal);
assert.equal(horizontal.hit, true);
assert.equal(horizontal.time, 0.3);
assert.deepEqual(horizontal.normal, { x: -1, y: 0 });
assert.equal(horizontal.startedOverlapping, false);

const vertical = Physics.sweepAABB(
  { x: 0, y: 0, width: 10, height: 10 },
  { x: 0, y: 100 },
  { x: -5, y: 50, width: 20, height: 10 }
);
assert.equal(vertical.time, 0.4);
assert.deepEqual(vertical.normal, { x: 0, y: -1 });

assert.equal(Physics.sweepAABB(
  { x: 0, y: 0, width: 10, height: 10 },
  { x: 100, y: 0 },
  { x: 40, y: 20, width: 10, height: 10 }
), null, 'swept boxes must not hit when their orthogonal ranges do not overlap');

const overlapping = Physics.sweepAABB(
  { x: 0, y: 0, width: 20, height: 20 },
  { x: 1, y: 0 },
  { x: 15, y: 0, width: 10, height: 20 }
);
assert.equal(overlapping.time, 0);
assert.equal(overlapping.startedOverlapping, true);
assert.ok(overlapping.penetration > 0);

const bodyA = { id: 'a', x: 0, y: 0, vx: 0, vy: 0, mass: 1 };
const bodyB = { id: 'b', x: 30, y: 0, vx: 0, vy: 0, mass: 1 };
const distance = Physics.solveDistanceJoint(bodyA, bodyB, { length: 10, stiffness: 1, damping: 0 });
assert.ok(distance.error > 0);
assert.equal(bodyA.x, 10);
assert.equal(bodyB.x, 20);
assert.ok(Math.abs(bodyB.x - bodyA.x - 10) < 1e-6);

const springA = { id: 'spring-a', x: 0, y: 0, vx: 0, vy: 0, mass: 1 };
const springB = { id: 'spring-b', x: 20, y: 0, vx: 0, vy: 0, mass: 1 };
const spring = Physics.solveSpringJoint(springA, springB, { restLength: 10, stiffness: 20, damping: 0, delta: 0.1 });
assert.ok(spring.force < 0);
assert.ok(springA.vx > 0);
assert.ok(springB.vx < 0);

const fixed = { x: 0, y: 0, vx: 0, vy: 0, isStatic: true };
const mobile = { x: 20, y: 0, vx: 0, vy: 0, mass: 1 };
const fixedResult = Physics.solveDistanceJoint(fixed, mobile, { length: 10, stiffness: 1 });
assert.equal(fixedResult.resolved, true);
assert.equal(fixed.x, 0);
assert.equal(mobile.x, 10);

const solverA = { id: 'solver-a', x: 0, y: 0, vx: 0, vy: 0, mass: 1 };
const solverB = { id: 'solver-b', x: 30, y: 0, vx: 0, vy: 0, mass: 1 };
const solver = Physics.createConstraintSolver({ iterations: 5 });
const jointId = solver.add({ type: 'distance', bodyA: solverA, bodyB: solverB, length: 15, stiffness: 1, damping: 0 });
assert.equal(solver.count, 1);
assert.equal(solver.solve(1 / 60, 5).length, 1);
assert.ok(Math.abs(solverB.x - solverA.x - 15) < 1e-5);
assert.equal(solver.remove(jointId), true);
assert.equal(solver.count, 0);
assert.throws(() => solver.add({ type: 'hinge', bodyA: solverA, bodyB: solverB }), /distance or spring/);

const correctionA = { x: 0, y: 0 };
const correctionB = { x: 0, y: 0 };
const correction = Physics.correctPenetration(correctionA, correctionB, { x: -1, y: 0 }, 5, { percent: 1, slop: 0 });
assert.equal(correction.resolved, true);
assert.ok(correctionA.x > 0);
assert.ok(correctionB.x < 0);
console.log('PASS: swept AABB time of impact, overlap correction, distance/spring constraints, static bodies and iterative constraint solver.');
