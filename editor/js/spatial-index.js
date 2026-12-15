/* PlumeCore uniform-grid 2D spatial index for large scene queries. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.PlumeSpatialIndex = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';
  const EPSILON = 1e-9;
  const finite = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;

  function boundsOf(value) {
    const x = finite(value?.x), y = finite(value?.y);
    const width = finite(value?.width), height = finite(value?.height);
    return {
      left: Math.min(x, x + width),
      right: Math.max(x, x + width),
      top: Math.min(y, y + height),
      bottom: Math.max(y, y + height)
    };
  }
  function intersects(a, b) {
    return a.left <= b.right && a.right >= b.left && a.top <= b.bottom && a.bottom >= b.top;
  }
  function contains(a, point) {
    return point.x >= a.left && point.x <= a.right && point.y >= a.top && point.y <= a.bottom;
  }
  function cellKey(x, y) { return x + ',' + y; }
  function cellsFor(bounds, cellSize, limit) {
    const minX = Math.floor(bounds.left / cellSize);
    const maxX = Math.floor(bounds.right / cellSize);
    const minY = Math.floor(bounds.top / cellSize);
    const maxY = Math.floor(bounds.bottom / cellSize);
    const count = (maxX - minX + 1) * (maxY - minY + 1);
    if (!Number.isSafeInteger(count) || count > limit) return null;
    const keys = [];
    for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) keys.push(cellKey(x, y));
    return keys;
  }

  function create(options = {}) {
    const cellSize = Math.max(8, Math.min(4096, finite(options.cellSize, 128)));
    const maxEntries = Math.max(1, Math.min(500000, Math.round(finite(options.maxEntries, 100000))));
    const maxCellsPerEntry = Math.max(1, Math.min(4096, Math.round(finite(options.maxCellsPerEntry, 1024))));
    const maxQueryCells = Math.max(1, Math.min(16384, Math.round(finite(options.maxQueryCells, 4096))));
    const buckets = new Map();
    const entries = new Map();
    const overflow = new Set();
    let nextOrder = 1;
    let membershipCount = 0;

    function removeFromBuckets(entry) {
      for (const key of entry.cells || []) {
        const bucket = buckets.get(key);
        if (!bucket) continue;
        bucket.delete(entry.id);
        membershipCount = Math.max(0, membershipCount - 1);
        if (!bucket.size) buckets.delete(key);
      }
      if (entry.overflow) overflow.delete(entry.id);
    }
    function addToBuckets(entry) {
      const keys = cellsFor(entry.bounds, cellSize, maxCellsPerEntry);
      entry.cells = keys || [];
      entry.overflow = !keys;
      if (!keys) { overflow.add(entry.id); return; }
      for (const key of keys) {
        let bucket = buckets.get(key);
        if (!bucket) { bucket = new Set(); buckets.set(key, bucket); }
        bucket.add(entry.id);
        membershipCount++;
      }
    }
    function set(id, rawBounds, payload) {
      const key = String(id);
      if (!key || key.length > 256) throw new TypeError('Spatial index ID must be a non-empty string up to 256 characters.');
      const bounds = boundsOf(rawBounds);
      const previous = entries.get(key);
      if (!previous && entries.size >= maxEntries) throw new RangeError('Spatial index entry limit reached.');
      const nextCells = cellsFor(bounds, cellSize, maxCellsPerEntry);
      if (previous) {
        const sameCells = previous.overflow === !nextCells && (previous.overflow ||
          (previous.cells.length === nextCells.length && previous.cells.every((cell, index) => cell === nextCells[index])));
        if (sameCells) {
          previous.bounds = bounds;
          previous.payload = payload;
          return key;
        }
        removeFromBuckets(previous);
        previous.bounds = bounds;
        previous.payload = payload;
        addToBuckets(previous);
        return key;
      }
      const entry = { id: key, bounds, payload, order: nextOrder++, cells: [], overflow: false };
      entries.set(key, entry);
      addToBuckets(entry);
      return key;
    }
    function remove(id) {
      const key = String(id);
      const entry = entries.get(key);
      if (!entry) return false;
      removeFromBuckets(entry);
      entries.delete(key);
      return true;
    }
    function candidateIds(area) {
      const keys = cellsFor(area, cellSize, maxQueryCells);
      if (!keys) return [...entries.keys()];
      const ids = new Set(overflow);
      for (const key of keys) {
        const bucket = buckets.get(key);
        if (bucket) for (const id of bucket) ids.add(id);
      }
      return [...ids];
    }
    function queryEntriesAABB(rawArea, filter) {
      const area = boundsOf(rawArea);
      return candidateIds(area)
        .map(id => entries.get(id))
        .filter(entry => entry && intersects(entry.bounds, area) && (!filter || filter(entry.payload, entry.id, entry.bounds)))
        .sort((a, b) => a.order - b.order);
    }
    function queryAABB(rawArea, filter) {
      return queryEntriesAABB(rawArea, filter).map(entry => entry.payload);
    }
    function queryPoint(point, filter) {
      const x = finite(point?.x), y = finite(point?.y);
      return queryEntriesAABB({ x, y, width: 0, height: 0 }, filter)
        .filter(entry => contains(entry.bounds, { x, y }))
        .map(entry => entry.payload);
    }
    function queryCircle(circle, filter) {
      const x = finite(circle?.x), y = finite(circle?.y), radius = Math.max(0, finite(circle?.radius));
      const area = { x: x - radius, y: y - radius, width: radius * 2, height: radius * 2 };
      return queryEntriesAABB(area, filter).filter(entry => {
        const px = Math.max(entry.bounds.left, Math.min(x, entry.bounds.right));
        const py = Math.max(entry.bounds.top, Math.min(y, entry.bounds.bottom));
        return (px - x) ** 2 + (py - y) ** 2 <= radius ** 2 + EPSILON;
      }).map(entry => entry.payload);
    }
    function rayIntersectsBounds(origin, direction, distance, bounds) {
      let entry = 0, exit = distance;
      const axes = [
        { origin: finite(origin?.x), direction: direction.x, min: bounds.left, max: bounds.right },
        { origin: finite(origin?.y), direction: direction.y, min: bounds.top, max: bounds.bottom }
      ];
      for (const axis of axes) {
        if (Math.abs(axis.direction) < EPSILON) {
          if (axis.origin < axis.min || axis.origin > axis.max) return false;
          continue;
        }
        const first = (axis.min - axis.origin) / axis.direction;
        const second = (axis.max - axis.origin) / axis.direction;
        entry = Math.max(entry, Math.min(first, second));
        exit = Math.min(exit, Math.max(first, second));
        if (entry > exit) return false;
      }
      return exit >= 0 && entry <= distance;
    }
    function queryRay(origin, direction, maxDistance = 1000, filter) {
      const dx = finite(direction?.x), dy = finite(direction?.y);
      const length = Math.hypot(dx, dy);
      if (length < EPSILON) return [];
      const distance = Math.max(0, finite(maxDistance, 1000));
      const normalized = { x: dx / length, y: dy / length };
      const ox = finite(origin?.x), oy = finite(origin?.y);
      const endX = ox + normalized.x * distance;
      const endY = oy + normalized.y * distance;
      const area = {
        x: Math.min(ox, endX), y: Math.min(oy, endY),
        width: Math.abs(endX - ox), height: Math.abs(endY - oy)
      };
      return queryEntriesAABB(area, filter)
        .filter(entry => rayIntersectsBounds(origin, normalized, distance, entry.bounds))
        .map(entry => entry.payload);
    }
    function bulkLoad(items) {
      clear();
      for (const item of Array.isArray(items) ? items : []) {
        if (!item || item.id == null) continue;
        set(item.id, item.bounds || item.aabb || item, item.payload ?? item.object ?? null);
      }
      return stats();
    }
    function clear() {
      buckets.clear();
      entries.clear();
      overflow.clear();
      membershipCount = 0;
      nextOrder = 1;
    }
    function stats() {
      return Object.freeze({
        entries: entries.size,
        buckets: buckets.size,
        overflowEntries: overflow.size,
        memberships: membershipCount,
        averageMemberships: entries.size ? membershipCount / entries.size : 0,
        cellSize
      });
    }
    return Object.freeze({
      set, insert: set, update: set, remove, queryAABB, queryPoint, queryCircle, queryRay,
      bulkLoad, clear, stats,
      get size() { return entries.size; }
    });
  }
  return Object.freeze({ create, boundsOf, intersects, contains });
});
