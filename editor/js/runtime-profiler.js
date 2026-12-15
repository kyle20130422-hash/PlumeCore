/* PlumeCore runtime profiler primitives for bounded rolling performance telemetry. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.PlumeRuntimeProfiler = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';
  const clamp = (value, min, max, fallback) => {
    const number = Number(value);
    return Number.isFinite(number) ? Math.max(min, Math.min(max, number)) : fallback;
  };
  const clock = () => {
    if (typeof performance !== 'undefined' && typeof performance.now === 'function') return performance.now();
    return Date.now();
  };

  function create(options = {}) {
    const windowSize = Math.round(clamp(options.windowSize, 8, 600, 120));
    let budgetMs = clamp(options.budgetMs, 1, 1000, 1000 / 60);
    const now = typeof options.now === 'function' ? options.now : clock;
    const scopes = new Map();
    const frames = [];
    let currentFrame = null;
    let enabled = options.enabled !== false;
    let totalFrames = 0;
    let overBudgetFrames = 0;

    function sampleStats(values) {
      if (!values.length) return { count: 0, averageMs: 0, p50Ms: 0, p95Ms: 0, maxMs: 0, lastMs: 0 };
      const sorted = values.slice().sort((a, b) => a - b);
      const sum = sorted.reduce((total, item) => total + item, 0);
      const percentile = p => sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * p) - 1))];
      return {
        count: values.length,
        averageMs: sum / values.length,
        p50Ms: percentile(0.5),
        p95Ms: percentile(0.95),
        maxMs: sorted[sorted.length - 1],
        lastMs: values[values.length - 1]
      };
    }
    function appendRolling(list, value) {
      list.push(value);
      if (list.length > windowSize) list.splice(0, list.length - windowSize);
    }
    function record(name, durationMs, metadata) {
      if (!enabled) return 0;
      const key = String(name || '').trim().slice(0, 80);
      if (!key) throw new TypeError('Profiler sample name must be a non-empty string.');
      const duration = clamp(durationMs, 0, 600000, 0);
      let scope = scopes.get(key);
      if (!scope) { scope = { values: [], total: 0 }; scopes.set(key, scope); }
      appendRolling(scope.values, duration);
      scope.total++;
      if (currentFrame) {
        currentFrame.scopes[key] = (currentFrame.scopes[key] || 0) + duration;
      }
      return duration;
    }
    function beginFrame(timestamp = now()) {
      if (!enabled) return null;
      if (currentFrame) endFrame(timestamp);
      currentFrame = {
        startedAt: Number.isFinite(Number(timestamp)) ? Number(timestamp) : now(),
        scopes: Object.create(null),
        totalMs: 0,
        overBudget: false
      };
      return currentFrame.startedAt;
    }
    function endFrame(timestamp = now()) {
      if (!currentFrame) return null;
      const endedAt = Number.isFinite(Number(timestamp)) ? Number(timestamp) : now();
      const duration = Math.max(0, endedAt - currentFrame.startedAt);
      currentFrame.totalMs = duration;
      currentFrame.overBudget = duration > budgetMs;
      appendRolling(frames, {
        durationMs: duration,
        overBudget: currentFrame.overBudget,
        scopes: { ...currentFrame.scopes }
      });
      totalFrames++;
      if (currentFrame.overBudget) overBudgetFrames++;
      const result = Object.freeze({
        durationMs: duration,
        budgetMs,
        overBudget: currentFrame.overBudget,
        scopes: Object.freeze({ ...currentFrame.scopes })
      });
      currentFrame = null;
      return result;
    }
    function measure(name, callback, metadata) {
      if (typeof callback !== 'function') throw new TypeError('Profiler measure requires a callback.');
      if (!enabled) return callback();
      const start = now();
      try { return callback(); }
      finally { record(name, Math.max(0, now() - start), metadata); }
    }
    async function measureAsync(name, callback, metadata) {
      if (typeof callback !== 'function') throw new TypeError('Profiler measureAsync requires a callback.');
      if (!enabled) return callback();
      const start = now();
      try { return await callback(); }
      finally { record(name, Math.max(0, now() - start), metadata); }
    }
    function scopeSnapshot() {
      const result = Object.create(null);
      for (const [name, scope] of scopes) result[name] = Object.freeze({ ...sampleStats(scope.values), totalSamples: scope.total });
      return Object.freeze(result);
    }
    function snapshot() {
      const frameValues = frames.map(frame => frame.durationMs);
      return Object.freeze({
        enabled,
        budgetMs,
        frames: Object.freeze({
          ...sampleStats(frameValues),
          totalFrames,
          overBudgetFrames,
          overBudgetRate: totalFrames ? overBudgetFrames / totalFrames : 0
        }),
        scopes: scopeSnapshot(),
        recentFrames: Object.freeze(frames.map(frame => Object.freeze({
          durationMs: frame.durationMs,
          overBudget: frame.overBudget,
          scopes: Object.freeze({ ...frame.scopes })
        })))
      });
    }
    function reset() {
      scopes.clear();
      frames.length = 0;
      currentFrame = null;
      totalFrames = 0;
      overBudgetFrames = 0;
      return true;
    }
    function setBudget(value) {
      budgetMs = clamp(value, 1, 1000, budgetMs);
      return budgetMs;
    }
    function setEnabled(value) {
      enabled = value === true;
      if (!enabled) currentFrame = null;
      return enabled;
    }
    return Object.freeze({
      beginFrame, endFrame, record, measure, measureAsync, snapshot, reset,
      setBudget, setEnabled,
      get enabled() { return enabled; },
      get budgetMs() { return budgetMs; }
    });
  }

  return Object.freeze({ create });
});
