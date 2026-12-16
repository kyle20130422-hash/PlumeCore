/* PlumeCore advanced 2D physics primitives: swept AABB and linear constraints. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.PlumePhysicsAdvanced = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';
  const EPSILON = 1e-9;
  const finite = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
  const clamp = (value, min, max, fallback) => Math.max(min, Math.min(max, Number.isFinite(Number(value)) ? Number(value) : fallback));

  function rect(value) {
    const x = finite(value?.x), y = finite(value?.y);
    const width = finite(value?.width), height = finite(value?.height);
    return {
      left: Math.min(x, x + width), right: Math.max(x, x + width),
      top: Math.min(y, y + height), bottom: Math.max(y, y + height),
      x, y, width, height
    };
  }
  function intersects(a, b) {
    return a.left < b.right - EPSILON && a.right > b.left + EPSILON &&
      a.top < b.bottom - EPSILON && a.bottom > b.top + EPSILON;
  }
  function overlapNormal(a, b) {
    const overlapX = Math.min(a.right - b.left, b.right - a.left);
    const overlapY = Math.min(a.bottom - b.top, b.bottom - a.top);
    const acx = (a.left + a.right) / 2, bcx = (b.left + b.right) / 2;
    const acy = (a.top + a.bottom) / 2, bcy = (b.top + b.bottom) / 2;
    if (overlapX < overlapY) return { normal: { x: acx < bcx ? -1 : 1, y: 0 }, penetration: Math.max(0, overlapX) };
    return { normal: { x: 0, y: acy < bcy ? -1 : 1 }, penetration: Math.max(0, overlapY) };
  }
  function sweepAABB(movingRect, displacement, targetRect) {
    const a = rect(movingRect), b = rect(targetRect);
    const dx = finite(displacement?.x), dy = finite(displacement?.y);
    if (intersects(a, b)) {
      const overlap = overlapNormal(a, b);
      return { hit: true, time: 0, normal: overlap.normal, penetration: overlap.penetration, startedOverlapping: true };
    }
    if (Math.abs(dx) < EPSILON && Math.abs(dy) < EPSILON) return null;

    let xEntry = -Infinity, xExit = Infinity, yEntry = -Infinity, yExit = Infinity;
    let xNormal = { x: 0, y: 0 }, yNormal = { x: 0, y: 0 };
    if (Math.abs(dx) < EPSILON) {
      if (a.right <= b.left || a.left >= b.right) return null;
    } else {
      const t1 = (b.left - a.right) / dx;
      const t2 = (b.right - a.left) / dx;
      xEntry = Math.min(t1, t2);
      xExit = Math.max(t1, t2);
      xNormal = t1 < t2 ? { x: -1, y: 0 } : { x: 1, y: 0 };
    }
    if (Math.abs(dy) < EPSILON) {
      if (a.bottom <= b.top || a.top >= b.bottom) return null;
    } else {
      const t1 = (b.top - a.bottom) / dy;
      const t2 = (b.bottom - a.top) / dy;
      yEntry = Math.min(t1, t2);
      yExit = Math.max(t1, t2);
      yNormal = t1 < t2 ? { x: 0, y: -1 } : { x: 0, y: 1 };
    }
    const entry = Math.max(xEntry, yEntry);
    const exit = Math.min(xExit, yExit);
    if (entry > exit || exit < 0 || entry < 0 || entry > 1) return null;
    const normal = xEntry > yEntry ? xNormal : yNormal;
    return { hit: true, time: clamp(entry, 0, 1, 0), normal, penetration: 0, startedOverlapping: false };
  }

  function inverseMass(body, override) {
    if (override != null) return clamp(override, 0, 1e6, 0);
    if (!body || body.isStatic === true || body.bodyType === 'static' || body.type === 'static') return 0;
    if (Number.isFinite(Number(body.invMass))) return Math.max(0, Number(body.invMass));
    const mass = finite(body.mass, 1);
    return mass > EPSILON ? 1 / mass : 0;
  }
  function anchorPoint(body, anchor) {
    return { x: finite(body?.x) + finite(anchor?.x), y: finite(body?.y) + finite(anchor?.y) };
  }
  function getPair(bodyA, bodyB, options) {
    const invA = inverseMass(bodyA, options.invMassA);
    const invB = inverseMass(bodyB, options.invMassB);
    return { invA, invB, sum: invA + invB };
  }
  function applyPosition(body, x, y) {
    if (!body) return;
    body.x = finite(body.x) + x;
    body.y = finite(body.y) + y;
  }
  function applyVelocity(body, x, y) {
    if (!body) return;
    body.vx = finite(body.vx) + x;
    body.vy = finite(body.vy) + y;
  }

  function correctPenetration(bodyA, bodyB, normal, penetration, options = {}) {
    const pair = getPair(bodyA, bodyB, options);
    if (pair.sum <= EPSILON) return { resolved: false, correction: 0 };
    const nLength = Math.hypot(finite(normal?.x), finite(normal?.y));
    if (nLength < EPSILON) return { resolved: false, correction: 0 };
    const nx = normal.x / nLength, ny = normal.y / nLength;
    const slop = clamp(options.slop, 0, 10, 0.01);
    const percent = clamp(options.percent, 0, 1, 0.8);
    const correction = Math.max(0, finite(penetration) - slop) * percent / pair.sum;
    if (pair.invA) applyPosition(bodyA, -nx * correction * pair.invA, -ny * correction * pair.invA);
    if (pair.invB) applyPosition(bodyB, nx * correction * pair.invB, ny * correction * pair.invB);
    return { resolved: correction > 0, correction, normal: { x: nx, y: ny } };
  }

  function solveDistanceJoint(bodyA, bodyB, options = {}) {
    if (!bodyA || !bodyB) return { resolved: false, distance: 0, error: 0 };
    const pair = getPair(bodyA, bodyB, options);
    if (pair.sum <= EPSILON) return { resolved: false, distance: 0, error: 0 };
    const pointA = anchorPoint(bodyA, options.anchorA);
    const pointB = anchorPoint(bodyB, options.anchorB);
    const dx = pointB.x - pointA.x, dy = pointB.y - pointA.y;
    const distance = Math.hypot(dx, dy);
    if (distance < EPSILON) return { resolved: false, distance, error: -Math.max(0, finite(options.length)) };
    const nx = dx / distance, ny = dy / distance;
    const target = Math.max(0, finite(options.length, distance));
    const error = distance - target;
    const stiffness = clamp(options.stiffness, 0, 1, 0.8);
    const correction = error * stiffness;
    if (pair.invA) applyPosition(bodyA, nx * correction * pair.invA / pair.sum, ny * correction * pair.invA / pair.sum);
    if (pair.invB) applyPosition(bodyB, -nx * correction * pair.invB / pair.sum, -ny * correction * pair.invB / pair.sum);

    const relativeSpeed = (finite(bodyB.vx) - finite(bodyA.vx)) * nx + (finite(bodyB.vy) - finite(bodyA.vy)) * ny;
    const damping = clamp(options.damping, 0, 1, 0.1);
    const impulse = -relativeSpeed * damping / pair.sum;
    if (pair.invA) applyVelocity(bodyA, -nx * impulse * pair.invA, -ny * impulse * pair.invA);
    if (pair.invB) applyVelocity(bodyB, nx * impulse * pair.invB, ny * impulse * pair.invB);
    return { resolved: true, distance, targetLength: target, error, correction: Math.abs(correction), dampingImpulse: impulse, normal: { x: nx, y: ny } };
  }

  function solveSpringJoint(bodyA, bodyB, options = {}) {
    if (!bodyA || !bodyB) return { resolved: false, force: 0, distance: 0 };
    const pair = getPair(bodyA, bodyB, options);
    if (pair.sum <= EPSILON) return { resolved: false, force: 0, distance: 0 };
    const pointA = anchorPoint(bodyA, options.anchorA);
    const pointB = anchorPoint(bodyB, options.anchorB);
    const dx = pointB.x - pointA.x, dy = pointB.y - pointA.y;
    const distance = Math.hypot(dx, dy);
    if (distance < EPSILON) return { resolved: false, force: 0, distance };
    const nx = dx / distance, ny = dy / distance;
    const restLength = Math.max(0, finite(options.restLength, distance));
    const relativeSpeed = (finite(bodyB.vx) - finite(bodyA.vx)) * nx + (finite(bodyB.vy) - finite(bodyA.vy)) * ny;
    const stiffness = clamp(options.stiffness, 0, 1000000, 40);
    const damping = clamp(options.damping, 0, 1000000, 4);
    const delta = clamp(options.delta, 0, 0.1, 1 / 60);
    const force = -(stiffness * (distance - restLength) + damping * relativeSpeed);
    const impulse = force * delta;
    if (pair.invA) applyVelocity(bodyA, -nx * impulse * pair.invA, -ny * impulse * pair.invA);
    if (pair.invB) applyVelocity(bodyB, nx * impulse * pair.invB, ny * impulse * pair.invB);
    return { resolved: true, force, impulse, distance, restLength, relativeSpeed };
  }

  function createConstraintSolver(options = {}) {
    let joints = [];
    function add(joint) {
      if (!joint || !['distance', 'spring'].includes(joint.type)) throw new TypeError('Joint type must be distance or spring.');
      if (!joint.bodyA || !joint.bodyB || joint.bodyA === joint.bodyB) throw new TypeError('Joint requires two different bodies.');
      const entry = { id: String(joint.id || ('joint-' + (joints.length + 1))), ...joint };
      joints.push(entry);
      return entry.id;
    }
    function remove(id) {
      const before = joints.length;
      joints = joints.filter(joint => joint.id !== String(id));
      return before !== joints.length;
    }
    function solve(delta = 1 / 60, iterations = 4) {
      const count = Math.round(clamp(iterations, 1, 32, options.iterations || 4));
      const step = clamp(delta, 0, 0.1, 1 / 60);
      const results = [];
      for (let iteration = 0; iteration < count; iteration++) {
        for (const joint of joints) {
          const result = joint.type === 'distance'
            ? solveDistanceJoint(joint.bodyA, joint.bodyB, { ...joint, delta: step })
            : solveSpringJoint(joint.bodyA, joint.bodyB, { ...joint, delta: step });
          if (iteration === count - 1) results.push({ id: joint.id, type: joint.type, ...result });
        }
      }
      return results;
    }
    return Object.freeze({
      add, remove, solve,
      clear() { joints = []; },
      get count() { return joints.length; },
      list() { return joints.map(({ bodyA, bodyB, ...joint }) => ({ ...joint, bodyA: bodyA?.id ?? null, bodyB: bodyB?.id ?? null })); }
    });
  }

  return Object.freeze({
    sweepAABB, correctPenetration, solveDistanceJoint, solveSpringJoint, createConstraintSolver
  });
});
