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
  const PRESETS = Object.freeze([
    Object.freeze({ id: 'all', label: '全部允許', description: '所有 Layer 配對均可互相碰撞。' }),
    Object.freeze({ id: 'platformer', label: '平台跳躍', description: '玩家、敵人、地形、道具與雙方投射物採用常見平台遊戲規則。' }),
    Object.freeze({ id: 'pve', label: 'PvE', description: '玩家不會被自己的子彈命中；敵方子彈只影響玩家。' }),
    Object.freeze({ id: 'topdown', label: '俯視角', description: '適合俯視角探索、敵人、道具與感應器互動。' }),
    Object.freeze({ id: 'none', label: '全部停用', description: '關閉所有 Layer 配對，包含同圖層碰撞。' })
  ]);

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

  function createMatrix(defaultValue = true) {
    return Object.fromEntries(LAYERS.map(a => [
      a.id, Object.fromEntries(LAYERS.map(b => [b.id, !!defaultValue]))
    ]));
  }

  function normalizeMatrix(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return createMatrix(true);
    const result = createMatrix(true);
    for (let i = 0; i < LAYERS.length; i++) {
      for (let j = i; j < LAYERS.length; j++) {
        const a = LAYERS[i].id, b = LAYERS[j].id;
        const rowA = value[a] && typeof value[a] === 'object' ? value[a] : null;
        const rowB = value[b] && typeof value[b] === 'object' ? value[b] : null;
        const hasAB = !!rowA && Object.prototype.hasOwnProperty.call(rowA, b);
        const hasBA = !!rowB && Object.prototype.hasOwnProperty.call(rowB, a);
        const ab = hasAB ? rowA[b] !== false : true;
        const ba = hasBA ? rowB[a] !== false : ab;
        result[a][b] = result[b][a] = ab && ba;
      }
    }
    return result;
  }

  let collisionMatrix = createMatrix(true);

  function getMatrix() {
    return Object.fromEntries(LAYERS.map(a => [
      a.id, Object.fromEntries(LAYERS.map(b => [b.id, !!collisionMatrix[a.id][b.id]]))
    ]));
  }

  function setMatrix(value) {
    collisionMatrix = normalizeMatrix(value);
    return getMatrix();
  }

  function setPair(layerA, layerB, enabled) {
    const a = normalizeLayer(layerA), b = normalizeLayer(layerB);
    collisionMatrix[a][b] = collisionMatrix[b][a] = !!enabled;
    return getMatrix();
  }

  function applyPreset(presetId) {
    const id = String(presetId || 'all');
    if (id === 'all') return setMatrix(createMatrix(true));
    if (id === 'none') return setMatrix(createMatrix(false));
    const next = createMatrix(false);
    const allow = (a, b) => { next[a][b] = next[b][a] = true; };

    if (id === 'platformer') {
      [
        ['Player', 'Environment'], ['Player', 'Enemy'], ['Player', 'Item'], ['Player', 'Sensor'],
        ['Player', 'EnemyProjectile'], ['Enemy', 'Environment'], ['Enemy', 'Enemy'],
        ['Enemy', 'PlayerProjectile'], ['Enemy', 'Sensor'],
        ['PlayerProjectile', 'Environment'], ['PlayerProjectile', 'Enemy'],
        ['EnemyProjectile', 'Environment'], ['EnemyProjectile', 'Player'],
        ['Item', 'Environment'], ['Sensor', 'Item']
      ].forEach(pair => allow(pair[0], pair[1]));
    } else if (id === 'pve') {
      [
        ['Player', 'Player'], ['Player', 'Environment'], ['Player', 'Enemy'], ['Player', 'Item'],
        ['Player', 'Sensor'], ['Player', 'EnemyProjectile'],
        ['Enemy', 'Enemy'], ['Enemy', 'Environment'], ['Enemy', 'PlayerProjectile'], ['Enemy', 'Sensor'],
        ['PlayerProjectile', 'Environment'], ['PlayerProjectile', 'Enemy'],
        ['EnemyProjectile', 'Environment'], ['EnemyProjectile', 'Player'],
        ['Item', 'Environment'], ['Sensor', 'Item']
      ].forEach(pair => allow(pair[0], pair[1]));
    } else if (id === 'topdown') {
      [
        ['Player', 'Player'], ['Player', 'Environment'], ['Player', 'Enemy'], ['Player', 'Item'],
        ['Player', 'Sensor'], ['Player', 'EnemyProjectile'],
        ['Enemy', 'Enemy'], ['Enemy', 'Environment'], ['Enemy', 'PlayerProjectile'],
        ['Enemy', 'EnemyProjectile'], ['Enemy', 'Item'], ['Enemy', 'Sensor'],
        ['PlayerProjectile', 'Environment'], ['PlayerProjectile', 'Enemy'],
        ['EnemyProjectile', 'Environment'], ['EnemyProjectile', 'Player'],
        ['Item', 'Environment'], ['Sensor', 'Player'], ['Sensor', 'Enemy'], ['Sensor', 'Item']
      ].forEach(pair => allow(pair[0], pair[1]));
    } else {
      throw new Error('未知的碰撞矩陣預設：' + id);
    }
    return setMatrix(next);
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

  function inspectLayers(layerA, layerB, maskA = ALL_MASK, maskB = ALL_MASK) {
    const a = normalizeLayer(layerA), b = normalizeLayer(layerB);
    const allowedByMatrix = !!collisionMatrix[a]?.[b];
    const allowedByMaskA = normalizeMask(maskA).includes(b);
    const allowedByMaskB = normalizeMask(maskB).includes(a);
    const blockedBy = [];
    if (!allowedByMatrix) blockedBy.push('matrix');
    if (!allowedByMaskA) blockedBy.push('maskA');
    if (!allowedByMaskB) blockedBy.push('maskB');
    return { layerA: a, layerB: b, allowedByMatrix, allowedByMaskA, allowedByMaskB,
      allowed: allowedByMatrix && allowedByMaskA && allowedByMaskB, blockedBy };
  }

  function inspectPair(a, b) {
    return inspectLayers(layerOf(a), layerOf(b), maskOf(a), maskOf(b));
  }

  function canCollide(a, b) {
    return inspectPair(a, b).allowed;
  }

  function describe(item) {
    return { layer: layerOf(item), mask: maskOf(item) };
  }

  const api = Object.freeze({
    LAYERS, ALL_MASK, MAP_DEFAULT_LAYER, PRESETS,
    normalizeLayer, normalizeMask, createMatrix, normalizeMatrix,
    getMatrix, setMatrix, setPair, applyPreset, layerOf, maskOf, inspectLayers, inspectPair, canCollide, describe
  });
  root.PlumeCollisionFilter = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
