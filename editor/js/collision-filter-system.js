(function (root) {
  'use strict';
  const LAYERS = Object.freeze([
    Object.freeze({ id: 'Default', label: '預設' }),
    Object.freeze({ id: 'Player', label: '玩家' }),
    Object.freeze({ id: 'Enemy', label: '敵人' }),
    Object.freeze({ id: 'PlayerProjectile', label: '玩家子彈' }),
    Object.freeze({ id: 'EnemyProjectile', label: '敵方子彈' }),
    Object.freeze({ id: 'Environment', label: '環境' }),
    Object.freeze({ id: 'Item', label: '道具' }),
    Object.freeze({ id: 'Sensor', label: '感應器' })
  ]);
  const IDS = new Set(LAYERS.map(item => item.id));
  const ALL_MASK = Object.freeze(LAYERS.map(item => item.id));
  const MAP_DEFAULT_LAYER = 'Environment';

  function normalizeLayer(value, fallback = 'Default') {
    const key = String(value ?? '').trim();
    return IDS.has(key) ? key : (IDS.has(fallback) ? fallback : 'Default');
  }

  function normalizeMask(value) {
    if (value == null || value === '' || value === 'All' || value === '*') return [...ALL_MASK];
    if (typeof value === 'number' && Number.isFinite(value)) {
      return LAYERS.filter((item, index) => (Math.trunc(value) & (1 << index)) !== 0).map(item => item.id);
    }
    const values = Array.isArray(value) ? value : String(value).split(/[;,|]/);
    return [...new Set(values.map(item => String(item).trim()).filter(item => IDS.has(item)))];
  }

  function layerOf(item) {
    if (!item) return 'Default';
    const mapData = item.tilemapData && typeof item.tilemapData === 'object' ? item.tilemapData : null;
    const fallback = item.nodeType === 'tilemap' ? MAP_DEFAULT_LAYER :
      item.nodeType === 'trigger_area' || item.objectType === 'Trigger' ? 'Sensor' : 'Default';
    return normalizeLayer(item.collisionLayer ?? mapData?.collisionLayer, fallback);
  }

  function maskOf(item) {
    if (!item) return [...ALL_MASK];
    const mapData = item.tilemapData && typeof item.tilemapData === 'object' ? item.tilemapData : null;
    const value = item.collisionMask !== undefined ? item.collisionMask : mapData?.collisionMask;
    return normalizeMask(value);
  }

  function canCollide(a, b) {
    const layerA = layerOf(a), layerB = layerOf(b);
    return maskOf(a).includes(layerB) && maskOf(b).includes(layerA);
  }

  function describe(item) {
    return { layer: layerOf(item), mask: maskOf(item) };
  }

  const api = Object.freeze({
    LAYERS, ALL_MASK, MAP_DEFAULT_LAYER,
    normalizeLayer, normalizeMask, layerOf, maskOf, canCollide, describe
  });
  root.PlumeCollisionFilter = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
