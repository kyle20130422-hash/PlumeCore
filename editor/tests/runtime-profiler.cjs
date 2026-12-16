const assert = require('node:assert/strict');
const Profiler = require('../js/runtime-profiler.js');

let now = 0;
const profiler = Profiler.create({ windowSize: 8, budgetMs: 16.67, now: () => now });
assert.equal(profiler.enabled, true);
assert.equal(profiler.budgetMs, 16.67);

profiler.beginFrame();
now += 3;
profiler.record('physics', 3);
now += 5;
profiler.record('render', 5);
now += 2;
const frameA = profiler.endFrame();
assert.equal(frameA.durationMs, 10);
assert.equal(frameA.overBudget, false);
assert.equal(frameA.scopes.physics, 3);
assert.equal(frameA.scopes.render, 5);

now += 20;
profiler.beginFrame();
now += 20;
profiler.record('physics', 8);
const frameB = profiler.endFrame();
assert.equal(frameB.durationMs, 20);
assert.equal(frameB.overBudget, true);

assert.equal(profiler.snapshot().frames.count, 2);
assert.equal(profiler.snapshot().frames.totalFrames, 2);
assert.equal(profiler.snapshot().frames.overBudgetFrames, 1);
assert.equal(profiler.snapshot().frames.overBudgetRate, 0.5);
assert.equal(profiler.snapshot().scopes.physics.totalSamples, 2);
assert.equal(profiler.snapshot().scopes.physics.averageMs, 5.5);
assert.equal(profiler.snapshot().scopes.physics.p95Ms, 8);

const syncValue = profiler.measure('custom', () => {
  now += 4;
  return 'ok';
});
assert.equal(syncValue, 'ok');
assert.equal(profiler.snapshot().scopes.custom.lastMs, 4);

(async () => {
  const asyncValue = await profiler.measureAsync('async', async () => {
    now += 7;
    return 42;
  });
  assert.equal(asyncValue, 42);
  assert.equal(profiler.snapshot().scopes.async.lastMs, 7);

  profiler.setBudget(12);
  assert.equal(profiler.budgetMs, 12);
  profiler.setEnabled(false);
  assert.equal(profiler.measure('disabled', () => 9), 9);
  assert.equal(profiler.snapshot().scopes.disabled, undefined);
  profiler.setEnabled(true);
  profiler.record('many', 1);
  for (let i = 0; i < 12; i++) profiler.beginFrame(now + i);
  profiler.endFrame(now + 20);
  assert.ok(profiler.snapshot().frames.count <= 8, 'rolling frame history must remain bounded');
  assert.equal(profiler.reset(), true);
  assert.equal(profiler.snapshot().frames.totalFrames, 0);
  assert.deepEqual(Object.keys(profiler.snapshot().scopes), []);
  assert.throws(() => profiler.record('', 1), /non-empty/);
  console.log('PASS: bounded frame profiler, scope samples, percentiles, budget rates, async/sync measurement and enable/reset controls.');
})().catch(error => {
  process.stderr.write(String(error.stack || error));
  process.exitCode = 1;
});
