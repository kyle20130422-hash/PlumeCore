/* PlumeCore 2D contact solver: normal response and surface traction. */
(function (root) {
  'use strict';
  const clamp = (value, min, max, fallback = 0) => {
    const number = Number(value);
    return Math.max(min, Math.min(max, Number.isFinite(number) ? number : fallback));
  };
  const vector = value => ({
    x: Number.isFinite(Number(value?.x)) ? Number(value.x) : 0,
    y: Number.isFinite(Number(value?.y)) ? Number(value.y) : 0
  });
  function normalizeFriction(value, fallback = 0.6) { return clamp(value, 0, 2.5, fallback); }
  function combineFriction(a, b) { return Math.sqrt(normalizeFriction(a) * normalizeFriction(b)); }
  function resolveContactVelocity(bodyA, bodyB, rawNormal, options = {}) {
    if (!bodyA || !bodyB) return { resolved: false, normalImpulse: 0, tangentImpulse: 0, friction: 0 };
    const length = Math.hypot(Number(rawNormal?.x) || 0, Number(rawNormal?.y) || 0);
    if (length < 1e-8) return { resolved: false, normalImpulse: 0, tangentImpulse: 0, friction: 0 };
    const nx = rawNormal.x / length, ny = rawNormal.y / length;
    const dynamicA = options.dynamicA !== false, dynamicB = options.dynamicB !== false;
    const massA = clamp(options.massA, 0.01, 1000000, 1), massB = clamp(options.massB, 0.01, 1000000, 1);
    const invA = dynamicA ? 1 / massA : 0, invB = dynamicB ? 1 / massB : 0, invSum = invA + invB;
    if (invSum <= 0) return { resolved: false, normalImpulse: 0, tangentImpulse: 0, friction: 0 };
    const tangent = { x: -ny, y: nx };
    let rvx = (Number(bodyB.vx) || 0) - (Number(bodyA.vx) || 0);
    let rvy = (Number(bodyB.vy) || 0) - (Number(bodyA.vy) || 0);
    const normalSpeed = rvx * nx + rvy * ny, restitution = clamp(options.restitution, 0, 1, 0);
    let normalImpulse = 0;
    if (normalSpeed < 0) {
      normalImpulse = -(1 + restitution) * normalSpeed / invSum;
      if (invA) { bodyA.vx = (Number(bodyA.vx) || 0) - normalImpulse * invA * nx; bodyA.vy = (Number(bodyA.vy) || 0) - normalImpulse * invA * ny; }
      if (invB) { bodyB.vx = (Number(bodyB.vx) || 0) + normalImpulse * invB * nx; bodyB.vy = (Number(bodyB.vy) || 0) + normalImpulse * invB * ny; }
    }
    rvx = (Number(bodyB.vx) || 0) - (Number(bodyA.vx) || 0);
    rvy = (Number(bodyB.vy) || 0) - (Number(bodyA.vy) || 0);
    const tangentSpeed = rvx * tangent.x + rvy * tangent.y;
    const intentA = vector(options.intentA), intentB = vector(options.intentB);
    const desiredRelativeTangent = (intentB.x - intentA.x) * tangent.x + (intentB.y - intentA.y) * tangent.y;
    const requiredTangentImpulse = -(tangentSpeed - desiredRelativeTangent) / invSum;
    const gravityA = dynamicA ? vector(options.gravityA) : { x: 0, y: 0 };
    const gravityB = dynamicB ? vector(options.gravityB) : { x: 0, y: 0 };
    const relativeGravity = { x: gravityB.x - gravityA.x, y: gravityB.y - gravityA.y };
    const effectiveMass = 1 / invSum;
    const supportImpulse = effectiveMass * Math.max(0, -(relativeGravity.x * nx + relativeGravity.y * ny)) * clamp(options.delta, 0, 0.25, 1 / 60);
    const friction = combineFriction(options.frictionA, options.frictionB);
    const maxFrictionImpulse = friction * (normalImpulse + supportImpulse);
    const tangentImpulse = clamp(requiredTangentImpulse, -maxFrictionImpulse, maxFrictionImpulse, 0);
    if (invA) { bodyA.vx = (Number(bodyA.vx) || 0) - tangentImpulse * invA * tangent.x; bodyA.vy = (Number(bodyA.vy) || 0) - tangentImpulse * invA * tangent.y; }
    if (invB) { bodyB.vx = (Number(bodyB.vx) || 0) + tangentImpulse * invB * tangent.x; bodyB.vy = (Number(bodyB.vy) || 0) + tangentImpulse * invB * tangent.y; }
    return { resolved: true, normalImpulse, tangentImpulse, supportImpulse, friction, normal: { x: nx, y: ny }, tangent };
  }
  const api = Object.freeze({ normalizeFriction, combineFriction, resolveContactVelocity });
  root.PlumeContactPhysics = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
