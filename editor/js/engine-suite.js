/* PlumeCore2D v12.1 — Engine Suite: assets, tilemaps, keyframe animation, audio, rigid bodies, layers, events and diagnostics. */
(function (global) {
  'use strict';

  const MAX_ASSETS = 100;
  const MAX_ASSET_BYTES = 20 * 1024 * 1024;
  const MAX_TOTAL_ASSET_BYTES = 80 * 1024 * 1024;
  const TILE_LIMIT = 256;
  const DEFAULT_PALETTE = [
    { id: 0, name: '草地', color: '#4f9b62', solid: false },
    { id: 1, name: '泥土', color: '#946b4b', solid: true },
    { id: 2, name: '石牆', color: '#77838d', solid: true },
    { id: 3, name: '水面', color: '#3486b8', solid: false },
    { id: 4, name: '沙地', color: '#c9b477', solid: false },
    { id: 5, name: '熔岩', color: '#d75d35', solid: true },
    { id: 6, name: '木板', color: '#a87949', solid: true },
    { id: 7, name: '裝飾', color: '#a78bfa', solid: false }
  ];
  let runtimeProfiler = null;
  function getRuntimeProfiler() {
    if (!runtimeProfiler && global.PlumeRuntimeProfiler?.create) {
      runtimeProfiler = global.PlumeRuntimeProfiler.create({ windowSize: 120, budgetMs: 1000 / 60 });
      global.PlumeEngineProfiler = runtimeProfiler;
    }
    return runtimeProfiler;
  }
  const state = {
    assets: [],
    animations: [],
    animationMachines: [],
    prefabs: [],
    settings: { physics: { gravityX: 0, gravityY: 700, maxVelocity: 1400, collisionMatrix: global.PlumeCollisionFilter?.getMatrix?.() || null }, audio: { master: 1, music: 0.75, sfx: 1 }, debug: { overlay: false, collisions: false, grid: false } },
    activeAnimations: new Map(),
    players: new Map(),
    musicPlayer: null,
    busVolumes: { master: 1, music: 0.75, sfx: 1 },
    events: new Map(),
    stats: { fps: 0, frameMs: 0, frameP95Ms: 0, overBudgetRate: 0, overBudgetFrames: 0, objects: 0, tilemaps: 0, particles: 0, contacts: 0, collisionCandidates: 0, collisionTests: 0, droppedSimulationTime: 0, drawCalls: 0, accumulator: 0, frames: 0, lastSample: 0 },
    ui: { root: null, tab: 'assets', tilemapId: null, brush: 0, erase: false, painting: false, previewFrame: 0, previewLast: 0, previewImages: new Map(), previewTransform: null, collisionPreview: { objectA: '', objectB: '', layerA: 'Player', layerB: 'Enemy', maskA: ['Default','Player','Enemy','PlayerProjectile','EnemyProjectile','Environment','Item','Sensor'], maskB: ['Default','Player','Enemy','PlayerProjectile','EnemyProjectile','Environment','Item','Sensor'] } },
    installed: false
  };

  const clamp = (value, min, max, fallback) => {
    const n = Number(value);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
  };
  const uid = prefix => String(prefix || 'pc') + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 9);
  const safeClone = value => JSON.parse(JSON.stringify(value));
  const selectedId = () => global.getSelectedObjectId ? global.getSelectedObjectId() : null;
  const selectedObject = () => global.__plumeDebug?.findObject?.(selectedId()) || null;
  const getObjects = () => global.__plumeDebug?.getObjects?.() || [];
  const dirty = () => { global.markProjectDirty?.(); global.refreshHierarchy?.(); global.renderScene?.(); };

  function normalizeTilemapObject(object, source) {
    const raw = source || object.tilemapData || {};
    const columns = Math.round(clamp(raw.columns, 1, TILE_LIMIT, 20));
    const rows = Math.round(clamp(raw.rows, 1, TILE_LIMIT, 14));
    const legacyTileSize = clamp(raw.tileSize, 4, 256, 24);
    const tileWidth = clamp(raw.tileWidth, 4, 4096, legacyTileSize);
    const tileHeight = clamp(raw.tileHeight, 4, 4096, legacyTileSize);
    const tileSize = clamp(raw.tileSize, 4, 256, (tileWidth + tileHeight) / 2);
    const palette = (Array.isArray(raw.palette) && raw.palette.length ? raw.palette : DEFAULT_PALETTE).slice(0, 32).map((item, index) => ({
      id: Number.isInteger(Number(item.id)) ? Number(item.id) : index,
      name: String(item.name || ('圖塊 ' + index)).slice(0, 40),
      color: /^#[0-9a-f]{6}$/i.test(String(item.color || '')) ? item.color : '#77838d',
      solid: item.solid !== false
    }));
    const rawCells = Array.isArray(raw.cells) ? raw.cells : [];
    const cells = Array.from({ length: columns * rows }, (_, index) => {
      const value = Number(rawCells[index]);
      return Number.isInteger(value) && value >= 0 && palette.some(p => p.id === value) ? value : -1;
    });
    object.tilemapData = {
      columns, rows, tileSize, tileWidth, tileHeight, palette, cells,
      backgroundTargetId: raw.backgroundTargetId == null ? '' : String(raw.backgroundTargetId),
      showGrid: raw.showGrid !== false, collisionEnabled: raw.collisionEnabled !== false,
      collisionLayer: global.PlumeCollisionFilter?.normalizeLayer(raw.collisionLayer, 'Environment') || String(raw.collisionLayer || 'Environment'),
      collisionMask: global.PlumeCollisionFilter?.normalizeMask(raw.collisionMask) || (Array.isArray(raw.collisionMask) ? raw.collisionMask.slice() : ['Default','Player','Enemy','PlayerProjectile','EnemyProjectile','Environment','Item','Sensor'])
    };
    object.width = columns * tileWidth;
    object.height = rows * tileHeight;
    object.renderLayer = Number.isFinite(Number(object.renderLayer)) ? Number(object.renderLayer) : -100;
    return object.tilemapData;
  }

  function createTilemap(name, x, y, columns, rows, tileSize) {
    if (typeof global.createNewObject !== 'function') throw new Error('場景建立介面尚未就緒。');
    const object = global.createNewObject(null, 'tilemap', name || 'Tilemap', Number(x) || 80, Number(y) || 80, 480, 336, '#4f9b62');
    normalizeTilemapObject(object, { columns: columns || 20, rows: rows || 14, tileSize: tileSize || 24, palette: DEFAULT_PALETTE, cells: [] });
    dirty();
    return object;
  }

  function getTilemapObjects(objects) {
    return (objects || getObjects()).filter(object => object && object.nodeType === 'tilemap' && object.visible !== false && object.tilemapData);
  }


  function backgroundNameMatch(name) {
    return /背景|底圖|底图|background|(^|[\s_-])bg([\s_-]|$)/i.test(String(name || ''));
  }

  function getBackgroundImageData(object, objects) {
    if (!object) return '';
    if (object.nodeType === 'shape_sprite' && typeof object.srcData === 'string' && object.srcData) return object.srcData;
    const detail = Array.isArray(object.detailShapes) ? object.detailShapes.find(shape => typeof shape.appearanceData === 'string' && shape.appearanceData) : null;
    if (detail) return detail.appearanceData;
    const all = objects || getObjects();
    const appearance = all.find(item => item && item.nodeType === 'appearance' && String(item.parentId) === String(object.id) && item.srcType !== 'video' && typeof item.srcData === 'string' && item.srcData);
    return appearance ? appearance.srcData : '';
  }

  function getBackgroundCandidates(objects) {
    const all = objects || getObjects();
    const visualTypes = ['rect', 'shape_rect', 'shape_sprite'];
    return all.filter(object => object && object.id != null && object.visible !== false && visualTypes.includes(object.nodeType))
      .map(object => {
        const position = global.getGlobalPos ? global.getGlobalPos(object) : { x: Number(object.x) || 0, y: Number(object.y) || 0 };
        return {
          id: String(object.id),
          name: String(object.name || '未命名背景'),
          object,
          x: Number(position.x) || 0,
          y: Number(position.y) || 0,
          width: Math.max(0, Number(object.width) || 0),
          height: Math.max(0, Number(object.height) || 0),
          imageData: getBackgroundImageData(object, all),
          color: object.color || '#202a36',
          namedBackground: backgroundNameMatch(object.name)
        };
      })
      .filter(item => item.width > 0 && item.height > 0 && (item.imageData || item.namedBackground));
  }

  function findBackgroundForTilemap(tilemap, preferredId, objects) {
    const candidates = getBackgroundCandidates(objects);
    const wantedId = String(preferredId || tilemap?.tilemapData?.backgroundTargetId || '');
    const wanted = candidates.find(item => item.id === wantedId);
    if (wanted) return wanted;
    const selected = selectedObject();
    if (selected && String(selected.id) !== String(tilemap?.id)) {
      const selectedCandidate = candidates.find(item => item.id === String(selected.id));
      if (selectedCandidate) return selectedCandidate;
    }
    candidates.sort((a, b) => {
      if (a.namedBackground !== b.namedBackground) return a.namedBackground ? -1 : 1;
      return (b.width * b.height) - (a.width * a.height);
    });
    return candidates[0] || null;
  }

  function findTilemapGridFit(width, height, preferredTileSize) {
    const w = Number(width), h = Number(height);
    if (!Number.isFinite(w) || !Number.isFinite(h) || w < 4 || h < 4) return null;
    const preferred = clamp(preferredTileSize, 4, 256, 24);
    let best = null;
    let bestScore = Infinity;
    for (let columns = 1; columns <= TILE_LIMIT; columns++) {
      const tileWidth = w / columns;
      if (tileWidth < 4 || tileWidth > 4096) continue;
      const centerRows = h / tileWidth;
      const firstRow = Math.max(1, Math.floor(centerRows) - 2);
      const lastRow = Math.min(TILE_LIMIT, Math.ceil(centerRows) + 2);
      for (let rows = firstRow; rows <= lastRow; rows++) {
        const tileHeight = h / rows;
        if (tileHeight < 4 || tileHeight > 4096) continue;
        const aspectError = Math.abs(Math.log(tileWidth / tileHeight));
        const sizeError = Math.abs(Math.log((Math.sqrt(tileWidth * tileHeight)) / preferred));
        const score = aspectError * 25 + sizeError * 2;
        if (score < bestScore) {
          bestScore = score;
          best = { columns, rows, tileWidth, tileHeight, tileSize: clamp((tileWidth + tileHeight) / 2, 4, 256, preferred) };
        }
      }
    }
    return best;
  }

  function resizeTilemapCells(old, columns, rows) {
    const next = new Array(columns * rows).fill(-1);
    if (!old || !old.cells || !old.columns || !old.rows) return next;
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < columns; col++) {
        const oldCol = Math.min(old.columns - 1, Math.floor((col + 0.5) * old.columns / columns));
        const oldRow = Math.min(old.rows - 1, Math.floor((row + 0.5) * old.rows / rows));
        next[row * columns + col] = old.cells[oldRow * old.columns + oldCol] ?? -1;
      }
    }
    return next;
  }

  function setGlobalObjectPosition(object, x, y, objects) {
    const all = objects || getObjects();
    const parent = object.parentId == null ? null : all.find(item => String(item.id) === String(object.parentId));
    const parentPosition = parent && global.getGlobalPos ? global.getGlobalPos(parent) : { x: 0, y: 0 };
    object.x = Number(x) - (Number(parentPosition.x) || 0);
    object.y = Number(y) - (Number(parentPosition.y) || 0);
  }

  function fitTilemapToBackground(tilemap, background) {
    if (!tilemap || tilemap.nodeType !== 'tilemap' || !background) return null;
    const target = background.object ? background : (() => {
      const all = getObjects();
      const position = global.getGlobalPos ? global.getGlobalPos(background) : { x: Number(background.x) || 0, y: Number(background.y) || 0 };
      return {
        id: String(background.id), name: String(background.name || '背景'),
        object: background, x: Number(position.x) || 0, y: Number(position.y) || 0,
        width: Number(background.width) || 0, height: Number(background.height) || 0,
        imageData: getBackgroundImageData(background, all), color: background.color || '#202a36'
      };
    })();
    if (!(target.width >= 4 && target.height >= 4)) return null;
    const old = normalizeTilemapObject(tilemap);
    const fit = findTilemapGridFit(target.width, target.height, old.tileSize);
    if (!fit) return null;
    const cells = resizeTilemapCells(old, fit.columns, fit.rows);
    tilemap.tilemapData = Object.assign({}, old, fit, {
      cells,
      backgroundTargetId: String(target.id)
    });
    setGlobalObjectPosition(tilemap, target.x, target.y);
    normalizeTilemapObject(tilemap);
    return {
      backgroundId: String(target.id),
      x: target.x, y: target.y,
      width: tilemap.width, height: tilemap.height,
      columns: fit.columns, rows: fit.rows,
      tileWidth: fit.tileWidth, tileHeight: fit.tileHeight
    };
  }

  function getBackgroundPreviewImage(background) {
    if (!background || !background.imageData || typeof Image !== 'function') return null;
    let cached = state.ui.previewImages.get(background.id);
    if (!cached || cached.src !== background.imageData) {
      const image = new Image();
      cached = { src: background.imageData, image };
      image.onload = () => {
        if (state.ui.tab === 'tilemap' && state.ui.root && !state.ui.root.hidden) drawTilemapEditor();
      };
      image.src = background.imageData;
      state.ui.previewImages.set(background.id, cached);
    }
    return cached.image.complete && cached.image.naturalWidth > 0 ? cached.image : null;
  }

  function renderTilemaps(ctx, objects, cameraX, cameraY, editorMode) {
    const maps = getTilemapObjects(objects).sort((a, b) => Number(a.renderLayer || -100) - Number(b.renderLayer || -100));
    state.stats.tilemaps = maps.length;
    for (const map of maps) {
      const data = normalizeTilemapObject(map);
      const position = global.getGlobalPos ? global.getGlobalPos(map) : { x: map.x || 0, y: map.y || 0 };
      const sx = position.x - cameraX, sy = position.y - cameraY;
      for (let row = 0; row < data.rows; row++) {
        for (let col = 0; col < data.columns; col++) {
          const tileId = data.cells[row * data.columns + col];
          if (tileId < 0) continue;
          const tile = data.palette.find(p => p.id === tileId);
          if (!tile) continue;
          const x = sx + col * data.tileWidth, y = sy + row * data.tileHeight;
          ctx.fillStyle = tile.color;
          ctx.fillRect(x, y, data.tileWidth, data.tileHeight);
          if (editorMode && data.showGrid) {
            ctx.strokeStyle = 'rgba(8,15,20,.25)';
            ctx.lineWidth = 1;
            ctx.strokeRect(x, y, data.tileWidth, data.tileHeight);
          }
        }
      }
      if (editorMode) {
        ctx.save();
        ctx.strokeStyle = 'rgba(122,206,227,.8)';
        ctx.lineWidth = 1;
        ctx.setLineDash([5, 4]);
        ctx.strokeRect(sx, sy, data.columns * data.tileWidth, data.rows * data.tileHeight);
        ctx.setLineDash([]);
        ctx.fillStyle = '#b9eaf2';
        ctx.font = '11px Consolas';
        ctx.fillText(map.name + ' · ' + data.columns + '×' + data.rows + ' · ' + data.tileWidth.toFixed(1) + '×' + data.tileHeight.toFixed(1) + 'px', sx + 4, sy - 5);
        ctx.restore();
      }
    }
  }

  function tileSolid(tilemap, tileId) {
    const tile = tilemap.palette.find(item => item.id === tileId);
    return !!(tile && tile.solid);
  }

  function resolveTilemapCollisions(objects, allObjects) {
    const CONTACT_TOLERANCE = 0.25;
    const source = Array.isArray(allObjects) ? allObjects : getObjects();
    const list = Array.isArray(objects) ? objects : [];
    const maps = getTilemapObjects(source).map(map => {
      const data = normalizeTilemapObject(map);
      const position = global.getGlobalPos ? global.getGlobalPos(map) : { x: map.x || 0, y: map.y || 0 };
      const solidIds = new Set(data.palette.filter(tile => tile.solid).map(tile => tile.id));
      return { map, data, x: position.x, y: position.y, solidIds };
    }).filter(entry => entry.data.collisionEnabled && entry.data.columns > 0 && entry.data.rows > 0);
    if (!maps.length) { state.stats.contacts = 0; return 0; }
    const childrenByParent = new Map();
    for (const child of source) {
      if (child.parentId == null) continue;
      const key = String(child.parentId);
      let bucket = childrenByParent.get(key);
      if (!bucket) childrenByParent.set(key, bucket = []);
      bucket.push(child);
    }
    let contacts = 0;
    for (const object of list) {
      if (!object || object.nodeType === 'tilemap' || object.visible === false || object.objectType === 'Trigger') continue;
      const children = childrenByParent.get(String(object.id)) || [];
      const rigid = children.find(child => child.nodeType === 'rigid_body');
      const legacyDynamic = children.some(child => ['gravity', 'wasd', 'bounce'].includes(child.nodeType));
      const dynamic = legacyDynamic || (!!rigid && rigid.bodyType !== 'static' && rigid.enabled !== false);
      const collider = children.find(child => !child.isTrigger && ['wall_collider', 'char_collider', 'box_collider'].includes(child.nodeType));
      if (!dynamic || !collider) continue;
      const width = Math.max(1, Number(object.width) || 1), height = Math.max(1, Number(object.height) || 1);
      for (const entry of maps) {
        const { map, data, x: mapX, y: mapY, solidIds } = entry;
        if (global.PlumeCollisionFilter && !global.PlumeCollisionFilter.canCollide(collider, map)) continue;
        const initial = global.getGlobalPos ? global.getGlobalPos(object) : { x: object.x || 0, y: object.y || 0 };
        const minCol = Math.max(0, Math.floor((initial.x - mapX - CONTACT_TOLERANCE) / data.tileWidth));
        const maxCol = Math.min(data.columns - 1, Math.floor((initial.x + width - mapX + CONTACT_TOLERANCE - 0.001) / data.tileWidth));
        const minRow = Math.max(0, Math.floor((initial.y - mapY - CONTACT_TOLERANCE) / data.tileHeight));
        const maxRow = Math.min(data.rows - 1, Math.floor((initial.y + height - mapY + CONTACT_TOLERANCE - 0.001) / data.tileHeight));
        if (minCol > maxCol || minRow > maxRow) continue;
        let objectX = initial.x, objectY = initial.y;
        for (let row = minRow; row <= maxRow; row++) {
          for (let col = minCol; col <= maxCol; col++) {
            if (!solidIds.has(data.cells[row * data.columns + col])) continue;
            const tx = mapX + col * data.tileWidth, ty = mapY + row * data.tileHeight;
            const overlapX = Math.min(objectX + width, tx + data.tileWidth) - Math.max(objectX, tx);
            const overlapY = Math.min(objectY + height, ty + data.tileHeight) - Math.max(objectY, ty);
            if (overlapX < -CONTACT_TOLERANCE || overlapY < -CONTACT_TOLERANCE) continue;
            const penetrationX = Math.max(0, overlapX);
            const penetrationY = Math.max(0, overlapY);
            const restitution = clamp(rigid?.restitution, 0, 1, 0);
            if (penetrationX < penetrationY) {
              const push = objectX + width / 2 < tx + data.tileWidth / 2 ? -penetrationX : penetrationX;
              object.x += push; objectX += push;
              if ((push < 0 && object.vx > 0) || (push > 0 && object.vx < 0)) object.vx = -object.vx * restitution;
              else object.vx = 0;
            } else {
              const push = objectY + height / 2 < ty + data.tileHeight / 2 ? -penetrationY : penetrationY;
              object.y += push; objectY += push;
              if (push < 0 || (push === 0 && objectY + height <= ty + data.tileHeight / 2)) object.isGrounded = true;
              if ((push < 0 && object.vy > 0) || (push > 0 && object.vy < 0)) object.vy = -object.vy * restitution;
              else object.vy = 0;
            }
            object._touchingWall = true;
            if (!object._touchingWallNames) object._touchingWallNames = new Set();
            object._touchingWallNames.add(map.name + ' Tilemap');
            if (!(object._touchingWallContacts instanceof Map)) object._touchingWallContacts = new Map();
            object._touchingWallContacts.set(String(map.id), String(map.name || 'Tilemap') + ' Tilemap');
            contacts++;
          }
        }
      }
    }
    state.stats.contacts = contacts;
    return contacts;
  }

  function normalizeClip(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const property = ['x', 'y', 'width', 'height'].includes(raw.property) ? raw.property : 'x';
    const frames = (Array.isArray(raw.keyframes) ? raw.keyframes : []).map(frame => ({
      time: clamp(frame.time, 0, 600, 0),
      value: clamp(frame.value, -100000, 100000, 0),
      easing: ['linear', 'easeIn', 'easeOut', 'easeInOut'].includes(frame.easing) ? frame.easing : 'linear'
    })).sort((a, b) => a.time - b.time).slice(0, 128);
    if (!frames.length) return null;
    return {
      id: String(raw.id || uid('clip')),
      name: String(raw.name || '動畫片段').slice(0, 60),
      targetId: String(raw.targetId || ''),
      property,
      duration: clamp(raw.duration, 0.01, 600, Math.max(0.01, frames[frames.length - 1].time)),
      loop: !!raw.loop,
      autoplay: !!raw.autoplay,
      enabled: raw.enabled !== false,
      keyframes: frames
    };
  }

  function addTween(object, property, endValue, duration, options) {
    if (!object) throw new Error('請先選取動畫目標物件。');
    const prop = ['x', 'y', 'width', 'height'].includes(property) ? property : 'x';
    const seconds = clamp(duration, 0.05, 600, 1);
    const startValue = Number(object[prop]) || 0;
    const clip = normalizeClip({
      id: uid('clip'),
      name: (object.name || '物件') + ' · ' + prop,
      targetId: String(object.id),
      property: prop,
      duration: seconds,
      loop: !!options?.loop,
      autoplay: !!options?.autoplay,
      keyframes: [{ time: 0, value: startValue, easing: 'linear' }, { time: seconds, value: clamp(endValue, -100000, 100000, startValue), easing: options?.easing || 'easeInOut' }]
    });
    state.animations.push(clip);
    return clip;
  }

  function easeValue(t, easing) {
    if (easing === 'easeIn') return t * t;
    if (easing === 'easeOut') return 1 - (1 - t) * (1 - t);
    if (easing === 'easeInOut') return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    return t;
  }

  function sampleClip(clip, time) {
    const frames = clip.keyframes;
    if (time <= frames[0].time) return frames[0].value;
    if (time >= frames[frames.length - 1].time) return frames[frames.length - 1].value;
    let next = 1;
    while (next < frames.length && frames[next].time < time) next++;
    const a = frames[next - 1], b = frames[next];
    const span = Math.max(0.0001, b.time - a.time);
    const t = easeValue(clamp((time - a.time) / span, 0, 1, 0), b.easing);
    return a.value + (b.value - a.value) * t;
  }

  function playAnimation(id, objects) {
    const clip = state.animations.find(item => item.id === String(id));
    if (!clip || !clip.enabled) return false;
    state.activeAnimations.set(clip.id, { elapsed: 0, startedAt: Date.now() });
    if (!global.__plumeIsPlaying?.()) startPreviewLoop(objects || getObjects());
    return true;
  }

  function stopAnimation(id) {
    if (id == null) state.activeAnimations.clear();
    else state.activeAnimations.delete(String(id));
  }

  let previewRaf = 0;
  function startPreviewLoop(objects) {
    if (previewRaf || typeof global.requestAnimationFrame !== 'function') return;
    let last = 0;
    const frame = now => {
      if (!state.activeAnimations.size || global.__plumeIsPlaying?.()) { previewRaf = 0; return; }
      const delta = last ? Math.min(0.05, (now - last) / 1000) : 0;
      last = now;
      tick(delta, objects, false);
      global.renderScene?.();
      previewRaf = global.requestAnimationFrame(frame);
    };
    previewRaf = global.requestAnimationFrame(frame);
  }

  function normalizeAnimationMachine(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const source = Array.isArray(raw.states)
      ? raw.states
      : Object.entries(raw.states || {}).map(([name, value]) => Object.assign({ name }, value || {}));
    const states = source.slice(0, 64).map(item => ({
      name: String(item.name || '').trim().slice(0, 60),
      clips: Array.isArray(item.clips) ? [...new Set(item.clips.map(String))].slice(0, 128) : [],
      transitions: (Array.isArray(item.transitions) ? item.transitions : []).slice(0, 128).map(row => ({
        event: String(row.event || '').trim().slice(0, 80),
        to: String(row.to || '').trim().slice(0, 60)
      })).filter(row => row.event && row.to)
    })).filter(item => item.name);
    if (!states.length) return null;
    const names = new Set(states.map(item => item.name));
    const initialState = names.has(String(raw.initialState || '')) ? String(raw.initialState) : states[0].name;
    const currentState = names.has(String(raw.currentState || '')) ? String(raw.currentState) : initialState;
    return {
      id: String(raw.id || uid('animsm')),
      name: String(raw.name || '動畫狀態機').slice(0, 80),
      targetId: String(raw.targetId || ''),
      initialState, currentState, states
    };
  }

  function createAnimationStateMachine(raw, objects) {
    const machine = normalizeAnimationMachine(raw);
    if (!machine) throw new Error('動畫狀態機至少需要一個有效狀態。');
    if (state.animationMachines.some(item => item.id === machine.id)) throw new Error('動畫狀態機 ID 重複。');
    const validClipIds = new Set(state.animations.map(clip => clip.id));
    machine.states.forEach(item => {
      item.clips = item.clips.filter(id => validClipIds.has(id));
      item.transitions = item.transitions.filter(row => machine.states.some(target => target.name === row.to));
    });
    state.animationMachines.push(machine);
    setAnimationState(machine.id, machine.initialState, objects);
    dirty();
    return safeClone(machine);
  }

  function setAnimationState(machineId, stateName, objects) {
    const machine = state.animationMachines.find(item => item.id === String(machineId));
    if (!machine) return false;
    const next = machine.states.find(item => item.name === String(stateName));
    if (!next) return false;
    const previous = machine.states.find(item => item.name === machine.currentState);
    (previous?.clips || []).forEach(stopAnimation);
    machine.currentState = next.name;
    (next.clips || []).forEach(id => playAnimation(id, objects || getObjects()));
    dirty();
    return true;
  }

  function triggerAnimationEvent(machineId, eventName, objects) {
    const machine = state.animationMachines.find(item => item.id === String(machineId));
    if (!machine) return false;
    const current = machine.states.find(item => item.name === machine.currentState);
    const transition = current?.transitions.find(item => item.event === String(eventName));
    return transition ? setAnimationState(machine.id, transition.to, objects) : false;
  }

  function removeAnimationStateMachine(machineId) {
    const machine = state.animationMachines.find(item => item.id === String(machineId));
    if (!machine) return false;
    machine.states.forEach(item => item.clips.forEach(stopAnimation));
    state.animationMachines = state.animationMachines.filter(item => item.id !== machine.id);
    dirty();
    return true;
  }

  function startAnimationClips() {
    state.activeAnimations.clear();
    state.animations.filter(clip => clip.enabled && clip.autoplay).forEach(clip => state.activeAnimations.set(clip.id, { elapsed: 0, startedAt: Date.now() }));
    for (const machine of state.animationMachines) {
      const active = machine.states.find(item => item.name === machine.currentState) || machine.states.find(item => item.name === machine.initialState);
      if (!active) continue;
      machine.currentState = active.name;
      active.clips.forEach(id => {
        const clip = state.animations.find(item => item.id === id && item.enabled);
        if (clip) state.activeAnimations.set(clip.id, { elapsed: 0, startedAt: Date.now() });
      });
    }
  }

  function tickAnimations(delta, objects) {
    if (!state.activeAnimations.size) return;
    const byId = new Map((objects || []).map(object => [String(object.id), object]));
    const clipsById = new Map(state.animations.map(item => [item.id, item]));
    for (const [id, runtime] of [...state.activeAnimations.entries()]) {
      const clip = clipsById.get(id);
      const target = clip && byId.get(String(clip.targetId));
      if (!clip || !target || !clip.enabled) { state.activeAnimations.delete(id); continue; }
      runtime.elapsed += delta;
      const lastTime = clip.keyframes[clip.keyframes.length - 1].time;
      const duration = Math.max(clip.duration, lastTime, 0.01);
      let time = runtime.elapsed;
      if (clip.loop) time %= duration;
      else time = Math.min(time, duration);
      target[clip.property] = sampleClip(clip, time);
      if (!clip.loop && runtime.elapsed >= duration) state.activeAnimations.delete(id);
    }
  }

  function normalizeAsset(raw) {
    const portablePath = typeof raw?.data === 'string' && /^assets\/(?:images|videos|audio|fonts|other)\/[A-Za-z0-9._/-]+$/i.test(raw.data) && !raw.data.split('/').includes('..');
    if (!raw || typeof raw !== 'object' || typeof raw.data !== 'string' || (!raw.data.startsWith('data:') && !portablePath)) return null;
    const type = ['image', 'audio', 'font', 'other'].includes(raw.type) ? raw.type : 'other';
    return { id: String(raw.id || uid('asset')), name: String(raw.name || '未命名資源').slice(0, 120), type, mime: String(raw.mime || 'application/octet-stream').slice(0, 120), size: Math.max(0, Number(raw.size) || 0), data: raw.data };
  }

  function addAssetData(meta) {
    const asset = normalizeAsset(meta);
    if (!asset) throw new Error('資源資料格式無效。');
    if (state.assets.length >= MAX_ASSETS) throw new Error('每個專案最多可管理 ' + MAX_ASSETS + ' 個資源。');
    if (asset.size > MAX_ASSET_BYTES) throw new Error('單一資源不可超過 20 MB。');
    const total = state.assets.reduce((sum, item) => sum + item.size, 0);
    if (total + asset.size > MAX_TOTAL_ASSET_BYTES) throw new Error('專案資源總量不可超過 80 MB。');
    const existing = state.assets.find(item => item.id === asset.id);
    if (existing) throw new Error('資源 ID 重複。');
    state.assets.push(asset);
    dirty();
    return asset;
  }

  function importFiles(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return Promise.resolve([]);
    return Promise.all(files.map(file => new Promise((resolve, reject) => {
      if (file.size > MAX_ASSET_BYTES) { reject(new Error(file.name + ' 超過 20 MB。')); return; }
      const mime = String(file.type || 'application/octet-stream');
      const type = mime.startsWith('image/') ? 'image' : (mime.startsWith('audio/') ? 'audio' : (/font|woff|ttf|otf/i.test(mime + file.name) ? 'font' : 'other'));
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const asset = addAssetData({ id: uid('asset'), name: file.name, type, mime, size: file.size, data: String(reader.result || '') });
          const stored = global.PlumeAssetDatabase?.put?.(asset.id, file, asset);
          stored?.catch?.(error => global.log?.('資產庫暫存失敗：' + error.message, 'warn'));
          resolve(asset);
        } catch (error) { reject(error); }
      };
      reader.onerror = () => reject(reader.error || new Error('讀取資源失敗：' + file.name));
      reader.readAsDataURL(file);
    })));
  }

  function removeAsset(id) {
    const asset = state.assets.find(item => item.id === String(id));
    if (!asset) return false;
    state.assets = state.assets.filter(item => item.id !== asset.id);
    if (asset.type === 'audio') stopAudio(asset.id);
    const removal = global.PlumeAssetDatabase?.remove?.(asset.id);
    removal?.catch?.(() => {});
    dirty();
    return true;
  }

  function assignAsset(assetId, object) {
    const asset = state.assets.find(item => item.id === String(assetId));
    const target = object || selectedObject();
    if (!asset || !target) throw new Error('請選取資源與場景物件。');
    if (asset.type === 'image') {
      if (target.nodeType === 'shape_sprite') {
        target.srcData = asset.data;
        target._imgEl = null;
        target.assetId = asset.id;
      } else {
        if (typeof global.createNewObject !== 'function') throw new Error('無法建立外觀組件。');
        const appearance = global.createNewObject(target.id, 'appearance', asset.name);
        appearance.srcType = 'image';
        appearance.srcData = asset.data;
        appearance.assetId = asset.id;
      }
    } else if (asset.type === 'audio') {
      if (typeof global.createNewObject !== 'function') throw new Error('無法建立外觀組件。');
      const appearance = target.nodeType === 'appearance'
        ? target
        : global.createNewObject(target.id, 'appearance', asset.name);
      const helper = global.PlumeAppearanceAudio;
      if (!helper?.attach) throw new Error('外觀音訊模組尚未載入，請重新整理編輯器。');
      helper.attach(appearance, { name: asset.name, type: asset.mime, size: asset.size }, asset.data);
      if (!Number.isFinite(Number(appearance.audioVolume))) appearance.audioVolume = 1;
      appearance.audioAutoplay = false;
      appearance.audioLoop = false;
    } else {
      throw new Error('這種資源不能直接套用到場景物件。');
    }
    dirty();
    return true;
  }

  function audioBusVolume(bus) {
    const b = state.busVolumes;
    return clamp(b.master, 0, 1, 1) * clamp(b[bus] ?? 1, 0, 1, 1);
  }

  function playAudio(assetId, options) {
    const opts = options || {};
    const asset = state.assets.find(item => item.id === String(assetId));
    const source = asset ? asset.data : String(assetId || '');
    if (!source) throw new Error('找不到音訊資源。');
    if (typeof Audio === 'undefined') throw new Error('此環境不支援 HTML Audio。');
    const bus = opts.bus === 'music' ? 'music' : 'sfx';
    const player = new Audio(source);
    const key = String(opts.key || assetId || uid('audio'));
    player.loop = !!opts.loop;
    player.volume = clamp(opts.volume, 0, 1, 1) * audioBusVolume(bus);
    player.preload = 'auto';
    player.onended = () => {
      if (state.players.get(key) === player) state.players.delete(key);
      if (state.musicPlayer === player) state.musicPlayer = null;
    };
    if (state.players.has(key)) stopAudio(key);
    state.players.set(key, player);
    player.play().catch(error => {
      if (typeof global.log === 'function') global.log('音訊播放被瀏覽器阻擋：' + error.message, 'warn');
    });
    return player;
  }

  function stopAudio(key) {
    const id = String(key);
    const player = state.players.get(id);
    if (!player) return false;
    try { player.pause(); player.currentTime = 0; } catch (_) {}
    state.players.delete(id);
    if (state.musicPlayer === player) state.musicPlayer = null;
    return true;
  }

  function playMusic(assetId, options) {
    if (state.musicPlayer) {
      try { state.musicPlayer.pause(); state.musicPlayer.currentTime = 0; } catch (_) {}
    }
    state.musicPlayer = playAudio(assetId, Object.assign({ bus: 'music', loop: true, key: '__music__' }, options || {}));
    return state.musicPlayer;
  }

  function stopMusic() {
    if (!state.musicPlayer) return false;
    stopAudio('__music__');
    state.musicPlayer = null;
    return true;
  }

  function stopAllAudio() {
    for (const key of [...state.players.keys()]) stopAudio(key);
    state.musicPlayer = null;
  }

  function setBusVolume(bus, value) {
    const key = ['master', 'music', 'sfx'].includes(bus) ? bus : 'master';
    state.busVolumes[key] = clamp(value, 0, 1, 1);
    for (const [id, player] of state.players.entries()) {
      const isMusic = id === '__music__';
      player.volume = audioBusVolume(isMusic ? 'music' : 'sfx');
    }
    state.settings.audio = Object.assign({}, state.settings.audio, state.busVolumes);
    dirty();
  }

  function onPlayStart(objects) {
    startAnimationClips();
    for (const component of objects || []) {
      if (component.nodeType === 'appearance' && component.audioAutoplay && component.audioData) {
        try {
          playAudio(component.audioData, {
            loop: !!component.audioLoop,
            volume: clamp(component.audioVolume, 0, 1, 1),
            bus: 'sfx',
            key: 'appearance-audio-' + component.id
          });
        } catch (error) {
          if (typeof global.log === 'function') global.log('外觀音效「' + (component.audioName || component.name || '') + '」無法播放：' + error.message, 'warn');
        }
        continue;
      }
      // Backward compatibility: existing projects with legacy audio components still play.
      if (component.nodeType !== 'audio' || !component.autoplay) continue;
      const source = component.assetId || component.srcData;
      if (!source) continue;
      try {
        playAudio(source, { loop: !!component.loop, volume: clamp(component.volume, 0, 1, 1), bus: 'sfx', key: 'component-' + component.id });
      } catch (error) {
        if (typeof global.log === 'function') global.log('舊版音效組件「' + (component.name || '') + '」無法播放：' + error.message, 'warn');
      }
    }
  }

  function onPlayStop() {
    stopAllAudio();
    state.activeAnimations.clear();
    if (previewRaf && typeof global.cancelAnimationFrame === 'function') global.cancelAnimationFrame(previewRaf);
    previewRaf = 0;
  }

  function emitEvent(name, payload) {
    const key = String(name || 'Event');
    const handlers = state.events.get(key);
    if (handlers) for (const handler of [...handlers]) {
      try { handler(payload); } catch (error) { if (typeof global.log === 'function') global.log('事件處理錯誤：' + error.message, 'error'); }
    }
    if (typeof global.dispatchEvent === 'function' && typeof global.CustomEvent === 'function') {
      global.dispatchEvent(new global.CustomEvent('plumecore:' + key, { detail: payload }));
    }
    if (global.PlumeComponentEvents && typeof global.PlumeComponentEvents.add === 'function') global.PlumeComponentEvents.add(key);
    return payload;
  }

  const Events = {
    on(name, handler) {
      const key = String(name || 'Event');
      if (typeof handler !== 'function') throw new TypeError('事件監聽器必須是函式。');
      if (!state.events.has(key)) state.events.set(key, new Set());
      state.events.get(key).add(handler);
      return () => Events.off(key, handler);
    },
    once(name, handler) {
      const off = Events.on(name, payload => { off(); handler(payload); });
      return off;
    },
    off(name, handler) {
      const set = state.events.get(String(name || 'Event'));
      if (!set) return false;
      const removed = set.delete(handler);
      if (!set.size) state.events.delete(String(name || 'Event'));
      return removed;
    },
    emit: emitEvent
  };

  function findGridPath(tilemap, start, goal) {
    const data = normalizeTilemapObject(tilemap);
    const toKey = (x, y) => x + ',' + y;
    const inside = (x, y) => x >= 0 && y >= 0 && x < data.columns && y < data.rows;
    const walkable = (x, y) => inside(x, y) && !tileSolid(data, data.cells[y * data.columns + x]);
    const sx = Math.round(start.x), sy = Math.round(start.y), gx = Math.round(goal.x), gy = Math.round(goal.y);
    if (!walkable(sx, sy) || !walkable(gx, gy)) return [];
    const open = [];
    let order = 0;
    const less = (a, b) => a.f < b.f || (a.f === b.f && a.order < b.order);
    function push(node) {
      node.order = order++;
      let index = open.length;
      open.push(node);
      while (index > 0) {
        const parent = (index - 1) >> 1;
        if (!less(open[index], open[parent])) break;
        [open[index], open[parent]] = [open[parent], open[index]];
        index = parent;
      }
    }
    function pop() {
      if (!open.length) return null;
      const first = open[0], last = open.pop();
      if (open.length) {
        open[0] = last;
        let index = 0;
        while (true) {
          const left = index * 2 + 1, right = left + 1;
          let smallest = index;
          if (left < open.length && less(open[left], open[smallest])) smallest = left;
          if (right < open.length && less(open[right], open[smallest])) smallest = right;
          if (smallest === index) break;
          [open[index], open[smallest]] = [open[smallest], open[index]];
          index = smallest;
        }
      }
      return first;
    }
    const came = new Map(), score = new Map([[toKey(sx, sy), 0]]), closed = new Set();
    push({ x: sx, y: sy, g: 0, f: Math.abs(gx - sx) + Math.abs(gy - sy) });
    while (open.length && closed.size < data.columns * data.rows) {
      const current = pop(), key = toKey(current.x, current.y);
      if (closed.has(key)) continue;
      if (current.x === gx && current.y === gy) {
        const path = [{ x: gx, y: gy }];
        let cursor = key;
        while (came.has(cursor)) {
          cursor = came.get(cursor);
          const parts = cursor.split(',').map(Number);
          path.push({ x: parts[0], y: parts[1] });
        }
        return path.reverse();
      }
      closed.add(key);
      for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
        const x = current.x + dx, y = current.y + dy, next = toKey(x, y);
        if (!walkable(x, y) || closed.has(next)) continue;
        const tentative = current.g + 1;
        if (tentative >= (score.get(next) ?? Infinity)) continue;
        came.set(next, key); score.set(next, tentative);
        push({ x, y, g: tentative, f: tentative + Math.abs(gx - x) + Math.abs(gy - y) });
      }
    }
    return [];
  }

  function buildCollisionPairs(items, getBounds) {
    const rows = [], source = Array.isArray(items) ? items : [];
    for (let index = 0; index < source.length; index++) {
      const raw = typeof getBounds === 'function' ? getBounds(source[index], index) : source[index];
      if (!raw) continue;
      const x = Number(raw.x), y = Number(raw.y), width = Number(raw.width), height = Number(raw.height);
      if (![x, y, width, height].every(Number.isFinite)) continue;
      const x2 = x + width, y2 = y + height;
      rows.push({ index, left: Math.min(x, x2), right: Math.max(x, x2), top: Math.min(y, y2), bottom: Math.max(y, y2) });
    }
    rows.sort((a, b) => a.left - b.left || a.right - b.right || a.index - b.index);
    const active = [], pairs = [];
    for (const current of rows) {
      for (let i = active.length - 1; i >= 0; i--) if (active[i].right < current.left) active.splice(i, 1);
      for (const other of active) {
        if (other.bottom < current.top || other.top > current.bottom) continue;
        pairs.push([Math.min(other.index, current.index), Math.max(other.index, current.index)]);
      }
      active.push(current);
    }
    pairs.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    return pairs;
  }

  function resetCollisionStats() { state.stats.collisionCandidates = 0; state.stats.collisionTests = 0; }
  function recordCollisionPass(candidateCount, testCount) {
    state.stats.collisionCandidates += Math.max(0, Number(candidateCount) || 0);
    state.stats.collisionTests += Math.max(0, Number(testCount) || 0);
  }

  function tickRigidBodies(delta, objects) {
    const all = Array.isArray(objects) ? objects : [];
    const byId = new Map(), childrenByParent = new Map();
    for (const item of all) {
      if (item.id != null) byId.set(String(item.id), item);
      if (item.parentId == null) continue;
      const key = String(item.parentId);
      let bucket = childrenByParent.get(key);
      if (!bucket) childrenByParent.set(key, bucket = []);
      bucket.push(item);
    }
    for (const body of all) {
      if (body.nodeType !== 'rigid_body' || body.bodyType === 'static' || body.enabled === false) continue;
      const parent = byId.get(String(body.parentId));
      if (!parent || parent.visible === false) continue;
      const siblings = childrenByParent.get(String(parent.id)) || [];
      if (siblings.some(item => ['gravity', 'wasd', 'bounce'].includes(item.nodeType))) continue;
      if (body.bodyType === 'kinematic') {
        parent.vx = clamp(body.velocityX, -1400, 1400, Number(parent.vx) || 0);
        parent.vy = clamp(body.velocityY, -1400, 1400, Number(parent.vy) || 0);
      } else {
        const gravityScale = clamp(body.gravityScale, -20, 20, 1);
        parent.vx = (Number(parent.vx) || 0) + state.settings.physics.gravityX * gravityScale * delta;
        parent.vy = (Number(parent.vy) || 0) + state.settings.physics.gravityY * gravityScale * delta;
      }
      const drag = clamp(body.drag, 0, 1, 0.02), friction = clamp(body.friction, 0, 1, 0.12);
      const damping = Math.pow(1 - drag, delta * 60);
      parent.vx *= damping; parent.vy *= damping;
      const maxV = clamp(state.settings.physics.maxVelocity, 100, 10000, 1400);
      parent.vx = clamp(parent.vx, -maxV, maxV, 0);
      parent.vy = clamp(parent.vy, -maxV, maxV, 0);
      parent.x += parent.vx * delta; parent.y += parent.vy * delta;
      body.velocityX = parent.vx; body.velocityY = parent.vy;
      if (parent.isGrounded) parent.vx *= (1 - friction);
    }
  }

  function afterPhysics(objects) {
    const all = Array.isArray(objects) ? objects : getObjects();
    const byId = new Map(all.filter(item => item.id != null).map(item => [String(item.id), item]));
    for (const body of all) {
      if (body.nodeType !== 'rigid_body') continue;
      const parent = byId.get(String(body.parentId));
      if (parent) { body.velocityX = Number(parent.vx) || 0; body.velocityY = Number(parent.vy) || 0; }
    }
  }

  function tick(delta, objects, runtime) {
    const start = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
    const profiler = getRuntimeProfiler();
    profiler?.beginFrame(start);
    const all = objects || getObjects();
    if (runtime) tickRigidBodies(delta, all);
    tickAnimations(delta, all);
    const elapsed = (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now()) - start;
    state.stats.frameMs = elapsed;
    if (profiler) {
      profiler.record('engine-suite', elapsed);
      profiler.endFrame(start + elapsed);
    }
    state.stats.accumulator += delta;
    state.stats.frames++;
    if (state.stats.accumulator >= 0.5) {
      state.stats.fps = Math.round(state.stats.frames / state.stats.accumulator);
      state.stats.frames = 0;
      state.stats.accumulator = 0;
      if (profiler) {
        const snapshot = profiler.snapshot();
        state.stats.frameP95Ms = snapshot.scopes['engine-suite']?.p95Ms || 0;
        state.stats.overBudgetRate = snapshot.frames.overBudgetRate || 0;
        state.stats.overBudgetFrames = snapshot.frames.overBudgetFrames || 0;
      } else {
        state.stats.frameP95Ms = elapsed;
        state.stats.overBudgetRate = elapsed > (1000 / 60) ? 1 : 0;
      }
    }
    state.stats.objects = all.filter(item => item.nodeType === 'rect' || item.nodeType === 'shape_rect' || item.nodeType === 'shape_sprite' || item.nodeType === 'shape_text').length;
    state.stats.particles = all.filter(item => item.nodeType === 'particle').reduce((sum, item) => sum + (item._particles?.length || 0), 0);
    return state.stats;
  }

  function getActionMap() {
    return global.PlumeComponentSystem?.actionMap || {};
  }

  function setActionBinding(action, key) {
    const name = String(action || '').trim();
    const value = String(key || '').trim();
    if (!name || !value) throw new Error('動作名稱與按鍵不可空白。');
    if (name.length > 48 || value.length > 24) throw new Error('動作名稱或按鍵長度超出限制。');
    const map = getActionMap();
    if (!global.PlumeComponentSystem?.actionMap) throw new Error('Action Map 尚未初始化。');
    map[name] = value;
    dirty();
    return value;
  }

  function removeActionBinding(action) {
    const name = String(action || '').trim();
    const map = getActionMap();
    if (!name || !Object.prototype.hasOwnProperty.call(map, name)) return false;
    delete map[name];
    dirty();
    return true;
  }

  function capturePrefabObject(object, rootId) {
    const clean = {};
    for (const [key, value] of Object.entries(object)) {
      if (key.startsWith('_') || key.startsWith('__') || ['runtime', 'roomId', 'isGlobal', 'vx', 'vy', 'isGrounded', '_prevJumpPressed'].includes(key)) continue;
      if (typeof value === 'function' || value instanceof Set || value instanceof Map || value === undefined) continue;
      try { clean[key] = safeClone(value); } catch (_) { /* Skip non-serializable editor/runtime state. */ }
    }
    clean.id = String(object.id);
    clean.parentId = String(object.id) === String(rootId) ? null : String(object.parentId);
    return clean;
  }

  function createPrefab(name, rootId) {
    const all = getObjects();
    const root = all.find(object => String(object.id) === String(rootId));
    if (!root) throw new Error('請先選取要建立 Prefab 的場景物件。');
    if (state.prefabs.length >= 100) throw new Error('每個專案最多可保存 100 個 Prefab。');
    const queue = [root], visited = new Set(), records = [];
    while (queue.length) {
      const current = queue.shift(), key = String(current.id);
      if (visited.has(key)) continue;
      visited.add(key);
      records.push(capturePrefabObject(current, root.id));
      if (records.length > 1000) throw new Error('單一 Prefab 最多可包含 1,000 個節點。');
      all.filter(child => child.parentId != null && String(child.parentId) === key).forEach(child => queue.push(child));
    }
    const prefab = { id: uid('prefab'), name: String(name || root.name || 'Prefab').trim().slice(0, 80), createdAt: new Date().toISOString(), objects: records };
    if (!prefab.name) prefab.name = 'Prefab';
    state.prefabs.push(prefab);
    dirty();
    return safeClone(prefab);
  }

  function instantiatePrefab(prefabId, x, y) {
    const prefab = state.prefabs.find(item => item.id === String(prefabId));
    if (!prefab) throw new Error('找不到這個 Prefab。');
    if (typeof global.createNewObject !== 'function') throw new Error('場景物件建立介面尚未就緒。');
    const newIds = new Map(), created = [];
    const originX = Number.isFinite(Number(x)) ? Number(x) : 100;
    const originY = Number.isFinite(Number(y)) ? Number(y) : 100;
    for (const raw of prefab.objects) {
      const parentId = raw.parentId == null ? null : newIds.get(String(raw.parentId));
      if (raw.parentId != null && parentId == null) continue;
      const isRoot = raw.parentId == null;
      const px = isRoot ? originX : (Number(raw.x) || 0);
      const py = isRoot ? originY : (Number(raw.y) || 0);
      const object = global.createNewObject(parentId, raw.nodeType, raw.name || raw.nodeType, px, py, Number(raw.width) || 40, Number(raw.height) || 40, raw.color || '#47a3ff');
      if (!object) continue;
      newIds.set(String(raw.id), object.id);
      for (const [key, value] of Object.entries(raw)) {
        if (['id', 'parentId', 'nodeType', 'name', 'x', 'y', 'width', 'height', 'roomId', 'isGlobal'].includes(key)) continue;
        try { object[key] = safeClone(value); } catch (_) {}
      }
      object.parentId = parentId;
      object.x = px; object.y = py;
      object.name = raw.name || object.name;
      if (raw.nodeType === 'tilemap') {
        object.tilemapData = raw.tilemapData ? safeClone(raw.tilemapData) : {};
        normalizeTilemapObject(object);
      }
      created.push(object);
    }
    if (!created.length) throw new Error('Prefab 沒有可生成的場景節點。');
    dirty();
    return created[0];
  }

  function removePrefab(prefabId) {
    const before = state.prefabs.length;
    state.prefabs = state.prefabs.filter(item => item.id !== String(prefabId));
    if (before !== state.prefabs.length) dirty();
    return before !== state.prefabs.length;
  }

  function getPrefabs() { return state.prefabs.map(prefab => safeClone(prefab)); }

  function saveNamespace() {
    const meta = global.__PC_BROWSER_GAME_META__ || global.PlumeProjectMeta || {};
    return encodeURIComponent(String(meta.name || 'PlumeCore Game')).slice(0, 160);
  }
  const SAVE_PREFIX = 'PlumeCore.Save.v1.';
  function getSaveStorage() {
    if (!global.localStorage) throw new Error('目前執行環境不支援本機遊戲存檔。');
    return global.localStorage;
  }
  function saveKey(key) { return SAVE_PREFIX + saveNamespace() + ':' + encodeURIComponent(String(key || '')); }
  const PlumeSave = Object.freeze({
    set(key, value) {
      const serialized = JSON.stringify(value);
      if (serialized === undefined) throw new Error('存檔資料必須是可序列化的 JSON 值。');
      getSaveStorage().setItem(saveKey(key), serialized);
      return value;
    },
    get(key, fallback = null) {
      try {
        const value = getSaveStorage().getItem(saveKey(key));
        return value == null ? fallback : JSON.parse(value);
      } catch (_) { return fallback; }
    },
    has(key) {
      try { return getSaveStorage().getItem(saveKey(key)) !== null; } catch (_) { return false; }
    },
    remove(key) { getSaveStorage().removeItem(saveKey(key)); },
    keys() {
      const storage = getSaveStorage(), prefix = SAVE_PREFIX + saveNamespace() + ':', result = [];
      for (let index = 0; index < storage.length; index++) {
        const key = storage.key(index);
        if (key && key.startsWith(prefix)) result.push(decodeURIComponent(key.slice(prefix.length)));
      }
      return result;
    },
    clear() {
      const storage = getSaveStorage(), prefix = SAVE_PREFIX + saveNamespace() + ':';
      for (let index = storage.length - 1; index >= 0; index--) {
        const key = storage.key(index);
        if (key && key.startsWith(prefix)) storage.removeItem(key);
      }
    },
    get namespace() { return saveNamespace(); }
  });

  function serialize() {
    return {
      version: 1,
      assets: state.assets.map(item => ({ ...item })),
      animations: state.animations.map(clip => safeClone(clip)),
      animationMachines: state.animationMachines.map(machine => safeClone(machine)),
      prefabs: state.prefabs.map(prefab => safeClone(prefab)),
      settings: safeClone(state.settings)
    };
  }

  function load(raw) {
    const data = raw && typeof raw === 'object' ? raw : {};
    state.assets = (Array.isArray(data.assets) ? data.assets : []).map(normalizeAsset).filter(Boolean).slice(0, MAX_ASSETS);
    state.animations = (Array.isArray(data.animations) ? data.animations : []).map(normalizeClip).filter(Boolean).slice(0, 256);
    state.animationMachines = (Array.isArray(data.animationMachines) ? data.animationMachines : []).map(normalizeAnimationMachine).filter(Boolean).slice(0, 128);
    const validClipIds = new Set(state.animations.map(clip => clip.id));
    state.animationMachines.forEach(machine => machine.states.forEach(item => { item.clips = item.clips.filter(id => validClipIds.has(id)); }));
    state.prefabs = (Array.isArray(data.prefabs) ? data.prefabs : []).filter(prefab => prefab && Array.isArray(prefab.objects) && prefab.objects.length > 0 && prefab.objects.length <= 1000).slice(0, 100).map(prefab => ({
      id: String(prefab.id || uid('prefab')),
      name: String(prefab.name || '未命名 Prefab').slice(0, 80),
      createdAt: String(prefab.createdAt || new Date().toISOString()),
      objects: prefab.objects.map(object => safeClone(object)).filter(object => object && typeof object.nodeType === 'string')
    }));
    const settings = data.settings && typeof data.settings === 'object' ? data.settings : {};
    state.settings = {
      physics: Object.assign({}, { gravityX: 0, gravityY: 700, maxVelocity: 1400 }, settings.physics || {}),
      audio: Object.assign({}, { master: 1, music: 0.75, sfx: 1 }, settings.audio || {}),
      debug: Object.assign({}, { overlay: false, collisions: false, grid: false }, settings.debug || {})
    };
    if (global.PlumeCollisionFilter?.setMatrix) {
      state.settings.physics.collisionMatrix = global.PlumeCollisionFilter.setMatrix(settings.physics?.collisionMatrix);
    }
    state.busVolumes = Object.assign({}, state.settings.audio);
    state.activeAnimations.clear();
    stopAllAudio();
    return true;
  }

  function recordDroppedSimulationTime(seconds) {
    state.stats.droppedSimulationTime += Math.max(0, Number(seconds) || 0);
    return state.stats.droppedSimulationTime;
  }

  function setPhysicsSettings(settings) {
    state.settings.physics = Object.assign({}, state.settings.physics, settings || {});
    state.settings.physics.gravityX = clamp(state.settings.physics.gravityX, -10000, 10000, 0);
    state.settings.physics.gravityY = clamp(state.settings.physics.gravityY, -10000, 10000, 700);
    state.settings.physics.maxVelocity = clamp(state.settings.physics.maxVelocity, 100, 10000, 1400);
    dirty();
    return safeClone(state.settings.physics);
  }

  function setCollisionMatrix(matrix) {
    const filter = global.PlumeCollisionFilter;
    if (!filter?.setMatrix) throw new Error('碰撞圖層系統尚未載入。');
    state.settings.physics.collisionMatrix = filter.setMatrix(matrix);
    dirty();
    return safeClone(state.settings.physics.collisionMatrix);
  }

  function setCollisionPair(layerA, layerB, enabled) {
    const filter = global.PlumeCollisionFilter;
    if (!filter?.setPair) throw new Error('碰撞圖層系統尚未載入。');
    return setCollisionMatrix(filter.setPair(layerA, layerB, enabled));
  }

  function setCollisionPreset(presetId) {
    const filter = global.PlumeCollisionFilter;
    if (!filter?.applyPreset) throw new Error('碰撞矩陣預設尚未載入。');
    return setCollisionMatrix(filter.applyPreset(presetId));
  }

  function setDebugSettings(settings) {
    state.settings.debug = Object.assign({}, state.settings.debug, settings || {});
    dirty();
    global.renderScene?.();
    return safeClone(state.settings.debug);
  }

  function renderDebugOverlay(ctx, canvas, objects, runtime) {
    if (!state.settings.debug.overlay || !ctx) return;
    const s = state.stats;
    const contacts = s.contacts;
    const lines = [
      'PLUMECORE ENGINE PROFILE',
      'FPS  ' + s.fps + '    FRAME  ' + s.frameMs.toFixed(2) + ' ms',
      'OBJECTS  ' + s.objects + '    TILEMAPS  ' + s.tilemaps,
      'PARTICLES  ' + s.particles + '    CONTACTS  ' + contacts,
      'BROADPHASE  ' + s.collisionCandidates + '    SAT  ' + s.collisionTests,
      'SIM DROP  ' + s.droppedSimulationTime.toFixed(2) + ' s',
      'ASSETS  ' + state.assets.length + '    ANIMATIONS  ' + state.animations.length + '    MACHINES  ' + state.animationMachines.length,
      runtime ? 'MODE  PLAY' : 'MODE  EDIT'
    ];
    ctx.save();
    ctx.fillStyle = 'rgba(9,15,21,.86)';
    ctx.fillRect(8, 8, 250, 142);
    ctx.strokeStyle = '#3b7484';
    ctx.strokeRect(8, 8, 250, 142);
    ctx.font = '10px Consolas';
    ctx.fillStyle = '#8fd9e6';
    lines.forEach((line, index) => ctx.fillText(line, 17, 24 + index * 15));
    ctx.restore();
  }

  function normalizeSettingsToUI() {
    if (!state.ui.root) return;
    const gravity = state.ui.root.querySelector('[data-setting="gravityY"]');
    const master = state.ui.root.querySelector('[data-bus="master"]');
    const music = state.ui.root.querySelector('[data-bus="music"]');
    const sfx = state.ui.root.querySelector('[data-bus="sfx"]');
    if (gravity) gravity.value = state.settings.physics.gravityY;
    if (master) master.value = state.busVolumes.master;
    if (music) music.value = state.busVolumes.music;
    if (sfx) sfx.value = state.busVolumes.sfx;
  }

  function addStyle() {
    if (document.getElementById('plume-engine-suite-style')) return;
    const style = document.createElement('style');
    style.id = 'plume-engine-suite-style';
    style.textContent = [
      '#plume-engine-suite[hidden]{display:none!important}',
      '#plume-engine-suite{position:fixed;inset:0;z-index:120000;background:#070b10e8;display:grid;place-items:center;padding:16px;font-family:Consolas,Segoe UI,"Microsoft JhengHei",monospace;color:#d8e5ec}',
      '#plume-engine-suite .pc-suite-window{width:min(1080px,98vw);height:min(720px,94vh);display:grid;grid-template-rows:48px minmax(0,1fr);background:#111920;border:1px solid #3b505d;box-shadow:0 25px 90px #000b;border-radius:6px;overflow:hidden}',
      '#plume-engine-suite .pc-suite-head{display:flex;align-items:center;justify-content:space-between;padding:0 16px;background:#19242c;border-bottom:1px solid #344650}',
      '#plume-engine-suite .pc-suite-head strong{font-size:13px;color:#e7f5fa}',
      '#plume-engine-suite .pc-suite-head button,#plume-engine-suite button{font:inherit;cursor:pointer}',
      '#plume-engine-suite .pc-suite-head button{width:30px;height:28px;background:#26343d;border:1px solid #42555f;border-radius:3px;color:#b8cbd4}',
      '#plume-engine-suite .pc-suite-body{display:grid;grid-template-columns:170px minmax(0,1fr);min-height:0}',
      '#plume-engine-suite .pc-suite-nav{display:flex;flex-direction:column;gap:4px;padding:10px;background:#141e25;border-right:1px solid #2b3b45}',
      '#plume-engine-suite .pc-suite-nav button{padding:10px;text-align:left;background:transparent;border:1px solid transparent;border-radius:3px;color:#91a6b1;font-size:11px}',
      '#plume-engine-suite .pc-suite-nav button.active{background:#1d3440;border-color:#335a68;color:#d8f7fa}',
      '#plume-engine-suite .pc-suite-content{padding:16px;min-width:0;overflow:auto}',
      '#plume-engine-suite .pc-suite-content h2{margin:0 0 8px;font-size:16px;color:#e2eef2}',
      '#plume-engine-suite .pc-suite-content p{margin:0 0 14px;color:#8296a1;font-size:10px;line-height:1.7}',
      '#plume-engine-suite .pc-suite-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:10px 0}',
      '#plume-engine-suite button.pc-action{border:1px solid #3d6574;background:#1b3642;color:#cfeaf0;border-radius:3px;padding:7px 10px;font-size:10px}',
      '#plume-engine-suite button.pc-action.primary{background:#155a70;border-color:#24849b;color:white}',
      '#plume-engine-suite button.pc-action.danger{background:#40282b;border-color:#74434a;color:#ffd8d8}',
      '#plume-engine-suite input,#plume-engine-suite select{min-width:0;max-width:100%;background:#0d1419;color:#d8e5eb;border:1px solid #35464f;border-radius:3px;padding:7px;font:10px Consolas,monospace}',
      '#plume-engine-suite label{display:flex;flex-direction:column;gap:5px;color:#a1b5be;font-size:10px}',
      '#plume-engine-suite .pc-field-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:12px 0}',
      '#plume-engine-suite .pc-list{display:grid;gap:6px;margin-top:12px}',
      '#plume-engine-suite .pc-list-item{display:flex;align-items:center;gap:10px;padding:9px;border:1px solid #2b3d46;background:#141f26;min-width:0}',
      '#plume-engine-suite .pc-list-item .pc-copy{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px}',
      '#plume-engine-suite .pc-list-item b{font-size:10px;overflow-wrap:anywhere;color:#d3e5eb}',
      '#plume-engine-suite .pc-list-item small{font-size:9px;color:#81949e}',
      '#plume-engine-suite .pc-swatch{width:22px;height:22px;flex:none;border:1px solid #d6e1e5;border-radius:3px}',
      '#plume-engine-suite .pc-suite-grid{display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:12px;align-items:start}',
      '#plume-engine-suite #pc-tilemap-canvas{display:block;width:100%;max-width:640px;height:auto;background:#0b1115;border:1px solid #435763;image-rendering:pixelated;touch-action:none;cursor:crosshair}',
      '#plume-engine-suite .pc-palette{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0}',
      '#plume-engine-suite .pc-palette button{width:32px;height:32px;border:2px solid transparent;border-radius:3px}',
      '#plume-engine-suite .pc-palette button.active{border-color:#fff;outline:2px solid #47c8d7}',
      '#plume-engine-suite .pc-note{padding:9px;border:1px solid #354953;background:#121e25;color:#89a0ab;font-size:9px;line-height:1.7}',
      '#plume-engine-suite #scriptLanguageStatus.error{color:#ff8a80;border-color:#74434a;background:#24191c}',
      '#plume-engine-suite .pc-script-preview{margin:12px 0;border:1px solid #344953;background:#101920;color:#a9c1cb}',
      '#plume-engine-suite .pc-script-preview summary{padding:9px;cursor:pointer;color:#c4dce5;font-size:10px}',
      '#plume-engine-suite .pc-script-preview pre{max-height:360px;overflow:auto;margin:0;padding:12px;border-top:1px solid #344953;color:#b8d1dc;font:10px/1.55 Consolas,monospace;white-space:pre-wrap;overflow-wrap:anywhere}',

      '#plume-engine-suite #pc-script-language-settings button:disabled{opacity:.45;cursor:not-allowed}',
      '#plume-engine-suite #pc-script-language-settings select:disabled{opacity:.45;cursor:not-allowed}',
      '#plume-engine-suite .pc-network-status{margin:12px 0;padding:10px;border:1px solid #3d5964;background:#12212a;color:#b9dce7;font-size:10px;line-height:1.7;overflow-wrap:anywhere}',
      '#plume-engine-suite .pc-network-status small{display:block;color:#8da8b4}',
      '#plume-engine-suite .pc-network-actions{display:flex;flex-wrap:wrap;gap:7px;margin:12px 0}',
      '#plume-engine-suite .pc-network-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:12px 0}',
      '@media(max-width:760px){#plume-engine-suite .pc-network-grid{grid-template-columns:1fr}}',
      '#plume-engine-suite .pc-empty{padding:20px;border:1px dashed #3b515c;color:#80949e;font-size:10px;text-align:center}',
      '#plume-engine-suite .pc-table{width:100%;border-collapse:collapse;font-size:10px}',
      '#plume-engine-suite .pc-table th,#plume-engine-suite .pc-table td{padding:8px;border-bottom:1px solid #2b3a44;text-align:left}',
      '#plume-engine-suite .pc-table th{color:#7f9ba7;font-weight:500}',
      '#plume-engine-suite .pc-collision-matrix-wrap{overflow:auto;border:1px solid #2b3d46;background:#0e151b}',
      '#plume-engine-suite .pc-collision-matrix{width:100%;min-width:760px;table-layout:fixed;border-collapse:collapse;font-size:9px}',
      '#plume-engine-suite .pc-collision-matrix th{padding:7px 3px;text-align:center;white-space:normal;line-height:1.45;background:#17232b;color:#a9c0ca;border:1px solid #2a3b44}',
      '#plume-engine-suite .pc-collision-matrix th:first-child{width:104px;text-align:left;padding-left:8px}',
      '#plume-engine-suite .pc-collision-matrix td{padding:3px;border:1px solid #263640;text-align:center}',
      '#plume-engine-suite .pc-collision-matrix td:first-child{background:#141f26;text-align:left;padding-left:8px;color:#cbdde4;font-weight:600}',
      '#plume-engine-suite .pc-collision-cell{width:100%;min-height:31px;border:1px solid #3b4d56;border-radius:2px;background:#202c33;color:#71858f;font:11px Consolas,monospace}',
      '#plume-engine-suite .pc-collision-cell.is-on{background:#17483e;border-color:#277d68;color:#a7f1d9}',
      '#plume-engine-suite .pc-collision-cell:focus-visible{outline:2px solid #60c7e4;outline-offset:1px}',
      '#plume-engine-suite .pc-collision-preview{margin-top:14px;padding:12px;border:1px solid #36505d;background:#111c23}',
      '#plume-engine-suite .pc-collision-preview h3{margin:0 0 10px;color:#cbe4eb;font-size:12px}',
      '#plume-engine-suite .pc-collision-preview-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}',
      '#plume-engine-suite .pc-collision-preview label{display:flex;flex-direction:column;gap:5px}',
      '#plume-engine-suite .pc-collision-preview select{width:100%}',
      '#plume-engine-suite .pc-preview-mask-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;margin:8px 0 12px}',
      '#plume-engine-suite .pc-preview-side{display:flex;flex-direction:column;gap:8px;min-width:0}',
      '#plume-engine-suite .pc-preview-mask{display:flex!important;flex-direction:row!important;align-items:center;gap:5px!important;padding:5px;background:#17242b;border:1px solid #2c424d;border-radius:2px;font-size:9px!important}',
      '#plume-engine-suite .pc-preview-mask input{margin:0;accent-color:#5bc6ad}',
      '#plume-engine-suite .pc-preview-checks{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;margin:10px 0}',
      '#plume-engine-suite .pc-preview-check{padding:8px;border:1px solid #334650;background:#17232b;font-size:9px;color:#9db2bc}',
      '#plume-engine-suite .pc-preview-check strong{display:block;margin-top:4px;font-size:10px;color:#dce9ed}',
      '#plume-engine-suite .pc-preview-result{padding:10px;border:1px solid #3a555e;background:#122229;font-size:11px;line-height:1.7}',
      '#plume-engine-suite .pc-preview-result.is-allowed{border-color:#277d68;color:#a7f1d9;background:#12352f}',
      '#plume-engine-suite .pc-preview-result.is-blocked{border-color:#87534a;color:#ffd5c9;background:#39221f}',
      '@media(max-width:760px){#plume-engine-suite .pc-preview-mask-grid{grid-template-columns:repeat(2,minmax(0,1fr))}#plume-engine-suite .pc-preview-checks{grid-template-columns:1fr}}',
      '@media(max-width:760px){#plume-engine-suite{padding:0}#plume-engine-suite .pc-suite-window{width:100vw;height:100dvh;border-radius:0}#plume-engine-suite .pc-suite-body{grid-template-columns:115px minmax(0,1fr)}#plume-engine-suite .pc-suite-content{padding:10px}#plume-engine-suite .pc-field-grid{grid-template-columns:1fr 1fr}#plume-engine-suite .pc-suite-grid{grid-template-columns:1fr}}'
    ].join('');
    document.head.appendChild(style);
  }

  function installUI() {
    if (state.installed || !document.body || document.body.classList.contains('game-mode') || global.__PC_BROWSER_GAME_DATA__ || global.__PC_STARTUP_FILE__) return;
    state.installed = true;
    addStyle();
    const toolbar = document.getElementById('viewport-toolbar');
    if (toolbar && !document.getElementById('openEngineSuiteBtn')) {
      const button = document.createElement('button');
      button.id = 'openEngineSuiteBtn';
      button.className = 'tool-btn';
      button.type = 'button';
      button.textContent = '引擎工作室';
      button.title = '資源、動畫、Tilemap、音訊、物理、效能與介面設定工具';
      button.addEventListener('click', openSuite);
      toolbar.appendChild(button);
    }
    const root = document.createElement('div');
    root.id = 'plume-engine-suite';
    root.hidden = true;
    root.innerHTML = '<section class="pc-suite-window" role="dialog" aria-modal="true" aria-labelledby="pc-suite-title"><header class="pc-suite-head"><strong id="pc-suite-title">PlumeCore · ENGINE STUDIO</strong><button type="button" data-suite-close aria-label="關閉">×</button></header><div class="pc-suite-body"><nav class="pc-suite-nav"><button data-suite-tab="assets" class="active">資源庫</button><button data-suite-tab="animation">動畫時間軸</button><button data-suite-tab="tilemap">Tilemap 編輯器</button><button data-suite-tab="audio">音訊混音器</button><button data-suite-tab="physics">2D 物理</button><button data-suite-tab="collisionMatrix">碰撞矩陣</button><button data-suite-tab="layers">場景圖層</button><button data-suite-tab="prefabs">Prefab 庫</button><button data-suite-tab="inputs">輸入映射</button><button data-suite-tab="network">網路多人</button><button data-suite-tab="saves">遊戲存檔</button><button data-suite-tab="debug">除錯與效能</button><button data-suite-tab="world">大世界效能管理</button><button data-suite-tab="externalEditor">程式碼編輯器</button><button data-suite-tab="settings">設定</button></nav><div class="pc-suite-content" id="pc-suite-content"></div></div></section>';
    document.body.appendChild(root);
    state.ui.root = root;
    root.addEventListener('click', handleUIClick);
    root.addEventListener('change', handleUIChange);
    root.addEventListener('input', handleUIInput);
    root.addEventListener('pointerdown', handleTilePointer);
    root.addEventListener('pointermove', handleTilePointer);
    root.addEventListener('pointerup', () => { state.ui.painting = false; });
    root.addEventListener('pointercancel', () => { state.ui.painting = false; });
    root.querySelector('[data-suite-close]').addEventListener('click', closeSuite);
    document.addEventListener('keydown', event => { if (event.key === 'Escape' && !root.hidden) closeSuite(); });
    document.addEventListener('pointerdown', unlockAudio, { once: true });
  }

  function openSuite(tab) {
    if (!state.ui.root) installUI();
    if (!state.ui.root) return;
    state.ui.root.hidden = false;
    selectTab(tab || state.ui.tab);
  }

  function closeSuite() { if (state.ui.root) state.ui.root.hidden = true; }

  function openSuite(tab = 'assets') {
    if (!state.ui.root && !state.installed) installUI();
    if (!state.ui.root) return false;
    state.ui.root.hidden = false;
    selectTab(tab);
    return true;
  }

  function selectTab(tab) {
    const allowed = ['assets', 'animation', 'tilemap', 'audio', 'physics', 'collisionMatrix', 'layers', 'prefabs', 'inputs', 'network', 'saves', 'debug', 'world', 'externalEditor', 'settings'];
    state.ui.tab = allowed.includes(tab) ? tab : 'assets';
    state.ui.root.querySelectorAll('[data-suite-tab]').forEach(button => button.classList.toggle('active', button.dataset.suiteTab === state.ui.tab));
    renderTab();
  }

  function renderTab() {
    const root = state.ui.root?.querySelector('#pc-suite-content');
    if (!root) return;
    if (state.ui.tab === 'assets') root.innerHTML = renderAssetsTab();
    else if (state.ui.tab === 'animation') root.innerHTML = renderAnimationTab();
    else if (state.ui.tab === 'tilemap') root.innerHTML = renderTilemapTab();
    else if (state.ui.tab === 'audio') root.innerHTML = renderAudioTab();
    else if (state.ui.tab === 'physics') root.innerHTML = renderPhysicsTab();
    else if (state.ui.tab === 'collisionMatrix') root.innerHTML = renderCollisionMatrixTab();
    else if (state.ui.tab === 'layers') root.innerHTML = renderLayersTab();
    else if (state.ui.tab === 'prefabs') root.innerHTML = renderPrefabTab();
    else if (state.ui.tab === 'inputs') root.innerHTML = renderInputsTab();
    else if (state.ui.tab === 'network') root.innerHTML = renderNetworkTab();
    else if (state.ui.tab === 'saves') root.innerHTML = renderSavesTab();
    else if (state.ui.tab === 'debug') root.innerHTML = renderDebugTab();
    else if (state.ui.tab === 'world') root.innerHTML = renderWorldStreamingTab();
    else if (state.ui.tab === 'externalEditor') root.innerHTML = renderExternalEditorTab();
    else if (state.ui.tab === 'settings') root.innerHTML = renderSettingsTab();
    if (state.ui.tab === 'settings') {
      global.PlumeI18n?.mountSelector?.(root.querySelector('#pc-language-setting-mount'));
      global.updateProjectScriptLanguageControls?.();
    }
    normalizeSettingsToUI();
    if (state.ui.tab === 'tilemap') drawTilemapEditor();
  }

  function renderSettingsTab() {
    const meta = global.PlumeProjectMeta || {};
    const language = global.PlumeScriptLanguage?.normalizeLanguage?.(meta.scriptLanguage || 'javascript') || 'javascript';
    const info = global.getProjectScriptLanguageInfo?.() || { language, mixed: false, codedNodes: 0, totalNodes: 0 };
    const languageOptions = [['javascript','JavaScript'],['csharp','C#'],['cpp','C++'],['python','Python']]
      .map(([value,label]) => '<option value="' + value + '"' + (language === value ? ' selected' : '') + '>' + label + '</option>').join('');
    const currentLabel = info.mixed
      ? '混合語言（舊專案）'
      : ({ javascript: 'JavaScript', csharp: 'C#', cpp: 'C++', python: 'Python' }[info.language || language] || language);
    return '<h2>引擎工作室設定</h2>' +
      '<p>調整工作室的介面語言與整個專案使用的程式語言。</p>' +
      '<div class="pc-field-grid"><div><label>介面語言</label><div id="pc-language-setting-mount" aria-label="介面語言選擇"></div></div></div>' +
      '<div class="pc-note">介面語言偏好已儲存於此瀏覽器，Hub 與工作室會自動同步。</div>' +
      '<section id="pc-script-language-settings">' +
        '<h3>專案程式語言</h3>' +
        '<p>這是專案層級設定。變更時會一次轉換所有房間、全域物件與所有節點的主程式及生命週期腳本；之後新增的節點也會使用此語言。</p>' +
        '<div class="pc-field-grid pc-script-language-grid">' +
          '<div><label>目前專案語言</label><div class="pc-script-language-value" id="scriptLanguageCurrent">' + currentLabel + '</div></div>' +
          '<div><label>程式碼節點數</label><div class="pc-script-language-value" id="scriptLanguageNodeName">' + info.codedNodes + ' / ' + info.totalNodes + '</div></div>' +
          '<label for="scriptLanguageTarget">目標程式語言<select id="scriptLanguageTarget" onchange="clearProjectScriptLanguagePreview()">' + languageOptions + '</select></label>' +
        '</div>' +
        '<div class="pc-suite-row">' +
          '<button class="pc-action" type="button" id="scriptLanguagePreviewButton" onclick="previewProjectScriptLanguageConversion()">系統轉換預檢</button>' +
          '<button class="pc-action" type="button" id="scriptLanguageAIButton" onclick="convertProjectScriptLanguageAI()">AI 整批轉換預覽</button>' +
          '<button class="pc-action primary" type="button" id="scriptLanguageSystemButton" onclick="applyProjectScriptLanguagePreview()" disabled>套用整批轉換</button>' +
          '<button class="pc-action" type="button" id="scriptLanguageRestoreButton" onclick="restoreProjectScriptLanguageBackup()" disabled>還原上次整批轉換</button>' +
        '</div>' +
        '<div class="pc-note" id="scriptLanguageStatus" role="status" aria-live="polite">先執行預檢或 AI 預覽；所有程式碼驗證通過後才可套用。</div>' +
        '<details class="pc-script-preview"><summary>檢視轉換後的程式碼預覽</summary><pre id="scriptLanguagePreviewDetails">尚未產生轉換預覽。</pre></details>' +
      '</section>' +
      '<div class="pc-note">系統轉換支援 JavaScript、C#、C++、Python 的 PlumeCore 共通語法子集，不是完整原生編譯器。轉換只改變程式碼語法，並以相同的 PlumeCore JavaScript 執行環境運作；不轉換 PlumeCore 指令、全域底層代碼或組件欄位。任何節點／生命週期腳本不支援或語法檢查失敗，整批都不會套用。每次整批轉換會建立專案級備份，最多保留五份。</div>';
  }
  function renderExternalEditorTab() {
    const bridge = global.PlumeExternalEditor;
    const settings = bridge?.getSettings?.() || { editor: 'vscode', workspacePath: '', relativeFile: '' };
    const esc = escapeHtml;
    return '<h2>外部程式碼編輯器</h2>' +
      '<p>連接本機 Visual Studio Code。設定專案資料夾後，可直接從引擎工作區開啟整個資料夾，或開啟其中指定的程式碼檔案。</p>' +
      '<div class="pc-field-grid">' +
        '<label>外部編輯器<input value="Visual Studio Code（VS Code）" readonly></label>' +
        '<label>本機專案資料夾絕對路徑<input id="pc-external-editor-workspace" type="text" value="' + esc(settings.workspacePath) + '" placeholder="C:\\Users\\你的名稱\\Documents\\MyGame"></label>' +
      '</div>' +
      '<label>指定檔案相對路徑（選填）<input id="pc-external-editor-file" type="text" value="' + esc(settings.relativeFile) + '" placeholder="scripts/player.js"></label>' +
      '<div class="pc-suite-row">' +
        '<button class="pc-action" data-external-editor-action="save">保存設定</button>' +
        '<button class="pc-action primary" data-external-editor-action="open-workspace">開啟專案資料夾</button>' +
        '<button class="pc-action" data-external-editor-action="open-file">開啟指定檔案</button>' +
      '</div>' +
      '<div class="pc-note" id="pc-external-editor-status" role="status">設定只保存在目前裝置的 PlumeCore 瀏覽器資料，不會寫進專案 JSON 或匯出檔。</div>' +
      '<div class="pc-note">首次開啟時，瀏覽器可能詢問是否允許啟動 Visual Studio Code，請選擇允許。若未安裝 VS Code，請先安裝並讓系統註冊 vscode:// 協定。</div>' +
      '<div class="pc-field-grid">' +
        '<label>同步來源<select id="pc-external-sync-mode"><option value="script">目前選取物件：JavaScript</option><option value="command">目前選取物件：指令</option><option value="global">全域底層代碼</option></select></label>' +
        '<label>第一次同步方向<select id="pc-external-sync-direction"><option value="to-file">以 PlumeCore 為準（寫入檔案）</option><option value="to-project">以檔案為準（匯入 PlumeCore）</option></select></label>' +
      '</div>' +
      '<div class="pc-suite-row">' +
        '<button class="pc-action" data-external-sync-action="pick">選擇／授權專案資料夾</button>' +
        '<button class="pc-action" data-external-sync-action="export">匯出目前程式碼</button>' +
        '<button class="pc-action" data-external-sync-action="import">匯入檔案程式碼</button>' +
        '<button class="pc-action primary" data-external-sync-action="start">開始雙向同步</button>' +
        '<button class="pc-action danger" data-external-sync-action="stop">停止同步</button>' +
      '</div>' +
      '<div class="pc-suite-row">' +
        '<button class="pc-action" data-external-sync-action="use-project">衝突：以 PlumeCore 為準</button>' +
        '<button class="pc-action" data-external-sync-action="use-file">衝突：以檔案為準</button>' +
      '</div>' +
      '<div class="pc-note">雙向同步每 0.9 秒檢查一次檔案與 PlumeCore 的變更；若雙方同時修改，會暫停同步並要求選擇保留哪一方。請先選取目標物件，再啟動節點 JS／指令同步；全域底層代碼不需要選取物件。</div>';
  }

  const SUPABASE_PRIVATE_RLS_SQL = [
    '-- PlumeCore Supabase Realtime private-channel baseline policies',
    '-- Run in Supabase SQL Editor. realtime.messages already has RLS enabled.',
    '-- This permits authenticated users to access plume:game:* topics when they know the room code.',
    '-- For per-room membership enforcement, replace the topic-prefix checks with a rooms/members table lookup.',
    'drop policy if exists "PlumeCore private room read" on realtime.messages;',
    'create policy "PlumeCore private room read"',
    'on realtime.messages for select to authenticated',
    'using (',
    "  (select realtime.topic()) like 'plume:game:%'",
    "  and realtime.messages.extension in ('broadcast', 'presence')",
    ');',
    '',
    'drop policy if exists "PlumeCore private room write" on realtime.messages;',
    'create policy "PlumeCore private room write"',
    'on realtime.messages for insert to authenticated',
    'with check (',
    "  (select realtime.topic()) like 'plume:game:%'",
    "  and realtime.messages.extension in ('broadcast', 'presence')",
    ');'
  ].join('\n');

  function renderNetworkTab() {
    const network = global.PlumeNetwork;
    if (!network) return '<h2>網路多人</h2><div class="pc-empty">多人連線模組尚未載入。請重新整理編輯器。</div>';
    const settings = network.getSettings();
    const status = network.getStatus();
    const esc = escapeHtml;
    return '<h2>網路多人系統</h2>' +
      '<p>這是遊戲開發者的連線設定與測試工具。PlumeCore 不代管各款遊戲的多人伺服器；開發者可將伺服器範本部署到自己的主機。伺服器位址設定好後，玩家只需要遊戲提供的房間連線碼，不必安裝 Node.js。</p>' +
      '<div class="pc-network-grid">' +
        '<label>連線方式<select id="pc-network-provider"><option value="colyseus"' + (settings.provider === 'colyseus' ? ' selected' : '') + '>Colyseus 自架伺服器</option><option value="supabase"' + (settings.provider === 'supabase' ? ' selected' : '') + '>Supabase Realtime</option><option value="steam"' + (settings.provider === 'steam' ? ' selected' : '') + '>Steamworks（Windows EXE）</option></select></label>' +
        (settings.provider === 'supabase'
          ? '<label>Supabase Project URL<input id="pc-network-supabase-url" type="url" value="' + esc(settings.supabaseUrl) + '" placeholder="https://your-project.supabase.co"></label>' +
            '<label>Supabase Publishable Key<input id="pc-network-supabase-key" type="password" value="' + esc(settings.supabaseKey) + '" autocomplete="off" placeholder="sb_publishable_..."></label>' +
            '<label>頻道存取<select id="pc-network-supabase-access"><option value="public"' + (settings.supabaseChannelAccess === 'public' ? ' selected' : '') + '>公開頻道（不需登入）</option><option value="private"' + (settings.supabaseChannelAccess === 'private' ? ' selected' : '') + '>私人頻道（Auth + RLS）</option></select></label>' +
            '<label>快速配對頻道名稱<input id="pc-network-room" type="text" value="' + esc(settings.roomName) + '" maxlength="48"></label>'
          : settings.provider === 'steam'
            ? '<label>Steam App ID<input id="pc-network-steam-app-id" type="number" min="1" max="4294967295" step="1" value="' + esc(settings.steamAppId) + '" placeholder="Steamworks 後台提供的 App ID"></label>' +
              '<label>Steam 房間名稱<input id="pc-network-room" type="text" value="' + esc(settings.roomName) + '" maxlength="48"></label>' +
              '<label>房間可見性<select id="pc-network-steam-visibility"><option value="friends"' + (settings.steamLobbyVisibility === 'friends' ? ' selected' : '') + '>好友可見</option><option value="public"' + (settings.steamLobbyVisibility === 'public' ? ' selected' : '') + '>公開</option><option value="private"' + (settings.steamLobbyVisibility === 'private' ? ' selected' : '') + '>私人／僅受邀</option></select></label>' +
              '<label>最大玩家數<input id="pc-network-steam-max-players" type="number" min="2" max="16" step="1" value="' + esc(settings.steamMaxPlayers) + '"></label>'
            : '<label>伺服器位址（開發者部署後設定）<input id="pc-network-server" type="url" value="' + esc(settings.serverUrl) + '" placeholder="https://your-server.example.com"></label>' +
              '<label>房間類型（須與伺服器設定一致）<input id="pc-network-room" type="text" value="' + esc(settings.roomName) + '" maxlength="48"></label>') +
        '<label>玩家名稱<input id="pc-network-player" type="text" value="' + esc(settings.playerName) + '" maxlength="24"></label>' +
        '<label>房間連線碼（建立房間後分享）<input id="pc-network-room-id" type="text" value="' + esc(status.roomId) + '" placeholder="輸入其他玩家分享的連線碼"></label>' +
      '</div>' +
      (settings.provider === 'supabase'
        ? (settings.supabaseChannelAccess === 'private'
          ? '<div class="pc-note">私人頻道會先建立／恢復 Supabase 匿名玩家身分，再以 Auth JWT 加入 private Broadcast／Presence。請先在 Supabase → Authentication → Providers 啟用 Anonymous Sign-Ins，並在 SQL Editor 執行下方 RLS 範本。Publishable Key 可放在遊戲端；禁止使用 Secret／Service Role Key。</div>'
          : '<div class="pc-note">公開頻道使用 Broadcast 傳位置／事件、Presence 維護在線玩家清單，不需 Auth。持有 Project Publishable Key 與房間代碼的人都可能加入；不可填入 Secret Key 或 Service Role Key。</div>')
        : settings.provider === 'steam'
          ? '<div class="pc-note">Steamworks 僅在 PlumeCore Builder 封裝的 Windows x64 EXE 中運作；瀏覽器預覽、HTML 與 ZIP 不會載入原生 Steam 模組。請填入你自己的 Steam App ID，並在 Builder 選取 Steamworks SDK 的 steam_api64.dll。Steam 用戶端必須正在執行。Steam Lobby 管理房間與好友邀請，Steam P2P Messages 傳輸遊戲資料。</div>'
          : '<div class="pc-note">Colyseus 模式使用開發者自行部署的 Node.js 伺服器範本。若要啟用伺服器權威移動，請在伺服器的 server.config.json 將 authoritative 設為 true；所有客戶端會改傳送方向輸入，由伺服器按固定速度計算位置。</div>') +
      '<div class="pc-suite-row"><label><input id="pc-network-enabled" type="checkbox" ' + (settings.enabled ? 'checked' : '') + '> 啟用此專案的多人連線</label>' +
      '<label><input id="pc-network-auto" type="checkbox" ' + (settings.autoConnect ? 'checked' : '') + '> Play 時自動連線（使用相同房間類型）</label>' +
      '<label><input id="pc-network-lobby" type="checkbox" ' + (settings.showLobbyUI ? 'checked' : '') + '> 遊戲內顯示標準多人連線面板</label></div>' +
      '<div class="pc-note">啟用後，Play／匯出遊戲會顯示建立房間、複製連線碼、輸入連線碼加入、玩家數與離開房間等介面。需同時勾選「啟用此專案的多人連線」。預設關閉，不影響既有遊戲畫面。</div>' +
      '<div class="pc-network-actions">' +
        '<button class="pc-action primary" data-action="network-connect">快速配對／加入或建立</button>' +
        '<button class="pc-action" data-action="network-create">建立房間並產生連線碼</button>' +
        '<button class="pc-action" data-action="network-join">使用連線碼加入</button>' +
        '<button class="pc-action" data-action="network-copy-code">複製目前連線碼</button>' +
        '<button class="pc-action danger" data-action="network-leave">離開房間</button>' +
        '<button class="pc-action" data-action="network-save">保存設定</button>' +
      '</div>' +
      '<div class="pc-network-status" id="pc-network-status">' +
        '<strong>' + (status.connected ? '已連線' : status.connecting ? '連線中' : '未連線') + (status.authoritative ? ' · 伺服器權威移動' : '') + ' · ' + esc(status.message || '') + '</strong>' +
        '<small>房間連線碼：' + esc(status.roomId || '—') + '　｜　Session：' + esc(status.sessionId || '—') + '　｜　玩家數：' + Number(status.players || 0) + '</small>' +
        (status.error ? '<small>錯誤：' + esc(status.error) + '</small>' : '') +
      '</div>' +
      (settings.provider === 'supabase'
        ? (settings.supabaseChannelAccess === 'private'
          ? '<div class="pc-note">私人頻道準備：Supabase 專案需啟用 Anonymous Sign-Ins，並在 SQL Editor 套用 RLS 範本。若你要讓此專案只接受私人頻道，請到 Realtime Settings 關閉「Allow public access to channels」；這是整個 Supabase 專案的設定，會一併拒絕該專案其他公開頻道。</div>' +
            '<div class="pc-note" style="margin-top:8px">目前範本授權已登入使用者存取 plume:game:* topic；房間碼仍是加入憑證。它不是逐房間成員名單，也不是權威伺服器或反作弊。若要限制特定玩家，還需建立房間成員資料表或可信任的邀請／授權服務。</div>' +
            '<div class="pc-network-actions"><button class="pc-action primary" data-action="network-copy-supabase-sql">複製私人頻道 RLS SQL</button></div>'
          : '<div class="pc-note">公開頻道不需要 Auth、RLS 或遊戲資料表；建立房間會產生隨機 96-bit 連線碼，快速配對則所有使用相同 Project 與頻道名稱的玩家會進入同一頻道。這不是帳號驗證或權威遊戲伺服器。</div>') +
          '<div class="pc-suite-row"><a href="https://supabase.com/docs/guides/realtime/authorization" target="_blank" rel="noopener">Supabase 私人頻道與 RLS 文件</a><a href="https://supabase.com/docs/guides/auth/auth-anonymous" target="_blank" rel="noopener">Supabase 匿名登入文件</a><a href="https://supabase.com/docs/guides/realtime/settings" target="_blank" rel="noopener">Realtime 專案設定</a></div>'
        : '<div class="pc-note">開發者部署：下載或複製專案中的 <code>network-server/</code> 資料夾到自己的伺服器主機，Windows 可執行「啟動多人伺服器.bat」。第一次啟動會安裝依賴，之後伺服器保持運作即可；不需要為每一位玩家各開一台伺服器。</div>' +
          '<div class="pc-note" style="margin-top:8px">連線碼說明：建立房間後，伺服器會產生房間 ID，這才是要分享給玩家的連線碼。玩家端遊戲應預先設定伺服器位址，再讓玩家輸入房間 ID。若使用自動配對，則需確保玩家使用相同的伺服器位址與房間類型。</div>' +
          '<div class="pc-note" style="margin-top:8px">技術限制：GitHub Pages 不能執行 Node.js 房間伺服器；公開 HTTPS 遊戲需使用可連線的 HTTPS/WSS 伺服器。此版本同步 2D Player 位置與網路事件，尚未提供伺服器權威物理、反作弊、帳號驗證或 3D 同步。</div>' +
          '<div class="pc-suite-row"><a href="https://docs.colyseus.io/" target="_blank" rel="noopener">Colyseus 官方文件</a><a href="../network-server/README.md" target="_blank" rel="noopener">開發者伺服器部署說明</a></div>');
  }

  function renderWorldStreamingTab() {
    const system = global.PlumeWorldStreaming;
    if (!system) return '<h2>大世界效能管理</h2><div class="pc-empty">大世界效能模組尚未載入。請重新整理編輯器。</div>';
    const settings = system.getSettings();
    const stats = system.getStatistics();
    const players = system.getPlayerOptions();
    const playerOptions = '<option value="">自動選擇 Player</option>' + players.map(player =>
      '<option value="' + escapeHtml(player.id) + '"' + (settings.playerId === player.id ? ' selected' : '') + '>' + escapeHtml(player.name) + '</option>'
    ).join('');
    const regionText = stats.region
      ? '中心 (' + Math.round(stats.region.x + stats.region.width / 2) + ', ' + Math.round(stats.region.y + stats.region.height / 2) + ') · 左上 (' + Math.round(stats.region.x) + ', ' + Math.round(stats.region.y) + ') · ' + Math.round(stats.region.width) + ' × ' + Math.round(stats.region.height)
      : '尚未進入 Play，或尚未找到 Player。';
    const stateText = !settings.enabled ? '目前關閉。啟用後，Play 模式會開始追蹤 Player。'
      : stats.playerMissing ? '找不到 Player。請先選取矩形主物件，將物件定義設為 Player。'
      : '追蹤中：' + escapeHtml(stats.player || 'Player') + ' · ' + regionText;
    const count = '<div class="pc-suite-grid">' +
      '<div class="pc-note">載入中物件群：' + Number(stats.activeRoots || 0) + ' 組<br>活動物件：' + Number(stats.activeObjects || 0) + '</div>' +
      '<div class="pc-note">完全靜止：' + Number(stats.pausedRoots || 0) + ' 組<br>低頻模擬：' + Number(stats.lowRoots || 0) + ' 組</div>' +
      '<div class="pc-note">低解析快照：' + Number(stats.blurredRoots || 0) + ' 組<br>完全卸載：' + Number(stats.unloadedRoots || 0) + ' 組</div>' +
      '<div class="pc-note">暫存卸載物件：' + Number(stats.offloadedObjects || 0) + ' 個</div></div>';
    return '<h2>大世界效能管理</h2>' +
      '<p>以 Player 為中心建立會隨玩家移動的正方形載入區域。場景根物件與其全部子節點會視為同一組；Player 所在物件群永遠維持活動。此系統只在 Play 時管理執行效能，不會在編輯模式改動物件位置。</p>' +
      '<div class="pc-suite-row"><label><input id="pc-world-enabled" type="checkbox" ' + (settings.enabled ? 'checked' : '') + '> 啟用大世界管理</label>' +
      '<label><input id="pc-world-bounds" type="checkbox" ' + (settings.showBounds ? 'checked' : '') + '> 顯示載入方框</label></div>' +
      '<div class="pc-field-grid">' +
      '<label>追蹤 Player<select id="pc-world-player">' + playerOptions + '</select></label>' +
      '<label>正方形載入範圍（世界單位）<input id="pc-world-size" type="number" min="128" max="200000" step="128" value="' + settings.size + '"></label>' +
      '<label>範圍外處理<select id="pc-world-mode">' +
      '<option value="pause"' + (settings.mode === 'pause' ? ' selected' : '') + '>完全靜止</option>' +
      '<option value="low"' + (settings.mode === 'low' ? ' selected' : '') + '>低頻模擬</option>' +
      '<option value="unload"' + (settings.mode === 'unload' ? ' selected' : '') + '>完全卸載（進入再生成）</option>' +
      '<option value="blur"' + (settings.mode === 'blur' ? ' selected' : '') + '>低解析模糊快照</option></select></label>' +
      '<label>區域外模擬頻率（Hz）<input id="pc-world-frequency" type="number" min="0.1" max="15" step="0.1" value="' + settings.lowFrequencyHz + '" ' + (settings.mode === 'low' || settings.mode === 'blur' ? '' : 'disabled') + '></label>' +
      '<label>快照解析倍率<input id="pc-world-scale" type="number" min="0.08" max="0.5" step="0.02" value="' + settings.snapshotScale + '" ' + (settings.mode === 'blur' ? '' : 'disabled') + '></label>' +
      '<label>快照模糊半徑<input id="pc-world-blur" type="number" min="0" max="12" step="0.5" value="' + settings.blurRadius + '" ' + (settings.mode === 'blur' ? '' : 'disabled') + '></label>' +
      '</div>' +
      '<div class="pc-suite-row"><button class="pc-action primary" data-action="apply-world-settings">套用大世界設定</button><span class="pc-note">目前範圍：' + escapeHtml(regionText) + '</span></div>' +
      '<div class="pc-note">' + stateText + '</div>' + count +
      '<div class="pc-note"><b>模式說明</b><br>完全靜止：區域外整組物件不執行組件、指令、JS、物理與動畫，但仍正常繪製。<br>低頻模擬：區域外以設定頻率執行模擬；同一批低頻物件會一起更新，以保留彼此碰撞。<br>完全卸載：將物件群序列化並從執行場景移除，接近載入區時再還原；暫存目前只存在記憶體，停止 Play 會回復場景。<br>低解析模糊快照：區域外以低解析畫布快照代替原物件繪製，並可低頻更新；快照為簡化 2D 外觀，不會完整保留所有材質、光照與後處理細節。</div>' +
      '<div class="pc-note">建議先用 2,400～6,000 世界單位測試。載入範圍越大，活動物件越多；完全卸載最省執行時成本，但不適合依賴區域外即時互動或全域引用的遊戲邏輯。</div>';
  }

  function applyWorldStreamingSettings() {
    const system = global.PlumeWorldStreaming;
    const root = state.ui.root?.querySelector('#pc-suite-content');
    if (!system || !root) return;
    const current = system.getSettings();
    const value = id => root.querySelector('#' + id);
    system.setSettings({
      enabled: value('pc-world-enabled')?.checked ?? current.enabled,
      showBounds: value('pc-world-bounds')?.checked ?? current.showBounds,
      playerId: value('pc-world-player')?.value ?? current.playerId,
      size: value('pc-world-size')?.value ?? current.size,
      mode: value('pc-world-mode')?.value ?? current.mode,
      lowFrequencyHz: value('pc-world-frequency')?.value ?? current.lowFrequencyHz,
      snapshotScale: value('pc-world-scale')?.value ?? current.snapshotScale,
      blurRadius: value('pc-world-blur')?.value ?? current.blurRadius
    });
    renderTab();
  }

  function renderAssetsTab() {
    const total = state.assets.reduce((sum, asset) => sum + asset.size, 0);
    const rows = state.assets.map(asset => '<div class="pc-list-item" data-asset-id="' + escapeHtml(asset.id) + '"><span class="pc-swatch" style="background:' + (asset.type === 'image' ? 'linear-gradient(45deg,#334,#899)' : asset.type === 'audio' ? '#275b69' : '#5b4775') + '"></span><div class="pc-copy"><b>' + escapeHtml(asset.name) + '</b><small>' + escapeHtml(asset.type.toUpperCase()) + ' · ' + formatBytes(asset.size) + ' · ' + escapeHtml(asset.mime) + '</small></div><button class="pc-action" data-asset-action="use">套用</button><button class="pc-action" data-asset-action="preview">預覽</button><button class="pc-action danger" data-asset-action="delete">刪除</button></div>').join('');
    return '<h2>專案資源庫</h2><p>圖片、音訊與字型都會內嵌到專案 JSON。每個專案最多 100 個資源、單一檔案 20 MB、總量 80 MB；大型素材建議先壓縮。</p><div class="pc-suite-row"><button class="pc-action primary" data-action="import-assets">＋ 匯入資源</button><input id="pc-asset-input" type="file" accept="image/*,audio/*,.ttf,.otf,.woff,.woff2" multiple hidden><button class="pc-action" data-action="export-assets">匯出資源索引</button><span class="pc-note">已使用 ' + formatBytes(total) + '</span></div><div class="pc-list">' + (rows || '<div class="pc-empty">尚未匯入資源。支援 PNG、JPG、WebP、SVG、MP3、WAV、OGG、字型等檔案。</div>') + '</div>';
  }

  function renderAnimationTab() {
    const target = selectedObject();
    const clips = state.animations.map(clip => {
      const active = state.activeAnimations.has(clip.id);
      return '<div class="pc-list-item" data-clip-id="' + escapeHtml(clip.id) + '"><div class="pc-copy"><b>' + escapeHtml(clip.name) + '</b><small>' + escapeHtml(clip.property) + ' · ' + clip.duration.toFixed(2) + 's · ' + clip.keyframes.length + ' keyframes' + (clip.loop ? ' · 循環' : '') + '</small></div><button class="pc-action primary" data-clip-action="play">' + (active ? '播放中' : '試播') + '</button><button class="pc-action" data-clip-action="stop">停止</button><button class="pc-action danger" data-clip-action="delete">刪除</button></div>';
    }).join('');
    return '<h2>動畫時間軸</h2><p>以關鍵影格製作物件位置與尺寸動畫，支援線性、緩入、緩出及緩入緩出。勾選「Play 時自動播放」即可在遊戲開始時執行。</p><div class="pc-note">目前選取：' + escapeHtml(target ? target.name : '尚未選取物件') + (target ? ' · ID ' + escapeHtml(target.id) : '') + '</div><div class="pc-field-grid"><label>動畫屬性<select id="pc-animation-property"><option value="x">X 座標</option><option value="y">Y 座標</option><option value="width">寬度</option><option value="height">高度</option></select></label><label>結束數值<input id="pc-animation-end" type="number" step="1" value="' + (target ? Number(target.x) + 100 : 100) + '"></label><label>持續秒數<input id="pc-animation-duration" type="number" min="0.05" max="600" step="0.05" value="1"></label><label>緩動方式<select id="pc-animation-easing"><option value="linear">線性</option><option value="easeIn">緩入</option><option value="easeOut">緩出</option><option value="easeInOut" selected>緩入緩出</option></select></label></div><div class="pc-suite-row"><label><input id="pc-animation-loop" type="checkbox"> 循環</label><label><input id="pc-animation-autoplay" type="checkbox"> Play 時自動播放</label><button class="pc-action primary" data-action="add-animation" ' + (target ? '' : 'disabled') + '>＋ 建立補間動畫</button></div><div class="pc-list">' + (clips || '<div class="pc-empty">尚未建立動畫。選取場景物件後即可新增位置／尺寸關鍵影格。</div>') + '</div>';
  }

  function renderTilemapTab() {
    const maps = getTilemapObjects();
    const chosen = maps.find(map => String(map.id) === String(state.ui.tilemapId)) || maps.find(map => String(map.id) === String(selectedId())) || maps[0] || null;
    if (chosen) state.ui.tilemapId = String(chosen.id);
    const options = maps.map(map => '<option value="' + escapeHtml(map.id) + '"' + (chosen && String(map.id) === String(chosen.id) ? ' selected' : '') + '>' + escapeHtml(map.name) + '</option>').join('');
    const data = chosen ? normalizeTilemapObject(chosen) : null;
    const palette = data ? data.palette.map(item => '<button type="button" class="' + (item.id === state.ui.brush ? 'active' : '') + '" style="background:' + item.color + '" title="' + escapeHtml(item.name) + '" data-palette-id="' + item.id + '"></button>').join('') : '';
    const backgrounds = getBackgroundCandidates();
    const reference = chosen ? findBackgroundForTilemap(chosen, data.backgroundTargetId) : null;
    const backgroundOptions = '<option value="">自動尋找背景</option>' + backgrounds.map(item => '<option value="' + escapeHtml(item.id) + '"' + (data && data.backgroundTargetId === item.id ? ' selected' : '') + '>' + escapeHtml(item.name) + ' · ' + Math.round(item.width) + '×' + Math.round(item.height) + '</option>').join('');
    const referenceText = reference
      ? '參照背景：' + escapeHtml(reference.name) + ' · ' + Math.round(reference.width) + '×' + Math.round(reference.height) + ' px · 位置 (' + Math.round(reference.x) + ', ' + Math.round(reference.y) + ')'
      : '沒有找到可用背景圖片或背景物件；仍可手動設定 Tilemap。';
    const collisionLayers = global.PlumeCollisionFilter?.LAYERS || [
      { id:'Default', label:'預設' }, { id:'Player', label:'玩家' }, { id:'Enemy', label:'敵人' },
      { id:'PlayerProjectile', label:'玩家子彈' }, { id:'EnemyProjectile', label:'敵方子彈' },
      { id:'Environment', label:'環境' }, { id:'Item', label:'道具' }, { id:'Sensor', label:'感應器' }
    ];
    const collisionLayerOptions = collisionLayers.map(layer => '<option value="' + layer.id + '"' + (data && data.collisionLayer === layer.id ? ' selected' : '') + '>' + layer.label + '</option>').join('');
    const collisionMask = new Set(data?.collisionMask || collisionLayers.map(layer => layer.id));
    const collisionMaskFields = collisionLayers.map(layer => '<label><input type="checkbox" data-tilemap-mask="' + layer.id + '"' + (collisionMask.has(layer.id) ? ' checked' : '') + '> ' + layer.label + '</label>').join('');
    return '<h2>Tilemap 編輯器</h2><p>圖塊可依場景背景的實際位置與尺寸自動貼合；預覽會把背景和 Tilemap 疊在一起，方便檢查邊界。</p><div class="pc-suite-row"><button class="pc-action primary" data-action="new-tilemap">＋ 新增 Tilemap</button><select id="pc-tilemap-select">' + options + '</select><button class="pc-action" data-action="resize-tilemap" ' + (chosen ? '' : 'disabled') + '>調整尺寸</button></div>' + (chosen ? '<div class="pc-suite-row"><label>背景參照<select id="pc-tilemap-background">' + backgroundOptions + '</select></label><button class="pc-action primary" data-action="tilemap-fit-background" ' + (reference ? '' : 'disabled') + '>依背景自動對齊</button></div><div class="pc-suite-grid"><div><canvas id="pc-tilemap-canvas" width="640" height="420"></canvas><div class="pc-palette">' + palette + '</div></div><div><div class="pc-field-grid"><label>欄數<input id="pc-tilemap-cols" type="number" min="1" max="256" value="' + data.columns + '"></label><label>列數<input id="pc-tilemap-rows" type="number" min="1" max="256" value="' + data.rows + '"></label><label>圖塊尺寸<input id="pc-tilemap-size" type="number" min="4" max="256" step="0.1" value="' + data.tileSize.toFixed(2) + '"></label></div><div class="pc-suite-row"><label><input id="pc-tilemap-solid" type="checkbox" ' + (data.collisionEnabled ? 'checked' : '') + '> 碰撞啟用</label><label><input id="pc-tilemap-grid" type="checkbox" ' + (data.showGrid ? 'checked' : '') + '> 顯示格線</label></div><div class="pc-field-grid"><label>Tilemap 碰撞圖層<select id="pc-tilemap-layer">' + collisionLayerOptions + '</select></label><div><b>允許碰撞圖層（Mask）</b><div class="pc-field-grid">' + collisionMaskFields + '</div></div></div><div class="pc-note">只有雙方 Mask 都允許對方 Layer，才會發生碰撞。</div><div class="pc-suite-row"><button class="pc-action" data-action="tilemap-erase">橡皮擦</button><button class="pc-action" data-action="tilemap-clear">清空圖層</button><button class="pc-action primary" data-action="tilemap-save">套用設定</button></div><div class="pc-note">' + referenceText + '<br>目前範圍：' + data.columns + ' × ' + data.rows + ' 格；單格 ' + data.tileWidth.toFixed(2) + ' × ' + data.tileHeight.toFixed(2) + ' px。自動對齊會保留既有圖塊內容。</div></div></div>' : '<div class="pc-empty">尚未建立 Tilemap。按「新增 Tilemap」開始繪製地圖。</div>');
  }
  function renderAudioTab() {
    const audioAssets = state.assets.filter(asset => asset.type === 'audio');
    const rows = audioAssets.map(asset => '<div class="pc-list-item" data-asset-id="' + escapeHtml(asset.id) + '"><div class="pc-copy"><b>' + escapeHtml(asset.name) + '</b><small>' + formatBytes(asset.size) + '</small></div><button class="pc-action primary" data-audio-action="sfx">播放音效</button><button class="pc-action" data-audio-action="music">設為 BGM</button></div>').join('');
    return '<h2>音訊混音器</h2><p>使用 HTML Audio 播放已匯入的音訊資源，支援音樂／音效兩個 Bus、總音量和獨立音量。遊戲腳本可呼叫 PlumeAudio.play() 與 PlumeAudio.playMusic()。</p><div class="pc-field-grid"><label>總音量<input type="range" min="0" max="1" step="0.01" data-bus="master"></label><label>背景音樂<input type="range" min="0" max="1" step="0.01" data-bus="music"></label><label>音效<input type="range" min="0" max="1" step="0.01" data-bus="sfx"></label></div><div class="pc-suite-row"><button class="pc-action" data-action="stop-music">停止背景音樂</button><button class="pc-action" data-action="stop-audio">停止所有音訊</button></div><div class="pc-list">' + (rows || '<div class="pc-empty">請先到「資源庫」匯入音訊。</div>') + '</div>';
  }

  function renderPhysicsTab() {
    const object = selectedObject();
    const children = object ? getObjects().filter(item => String(item.parentId) === String(object.id)) : [];
    const body = children.find(item => item.nodeType === 'rigid_body');
    const collider = children.find(item => item.nodeType === 'box_collider');
    return '<h2>2D 物理工作區</h2><p>v12 加入可設定質量、重力倍率、阻尼、摩擦力與彈性係數的剛體。既有 gravity／jump／WASD 組件仍可照常使用；剛體可與既有碰撞箱及 Tilemap 碰撞一起運作。</p><div class="pc-note">目前選取：' + escapeHtml(object ? object.name : '尚未選取物件') + '</div><div class="pc-field-grid"><label>世界重力 X<input data-setting="gravityX" type="number" step="10" value="' + state.settings.physics.gravityX + '"></label><label>世界重力 Y<input data-setting="gravityY" type="number" step="10" value="' + state.settings.physics.gravityY + '"></label><label>最大速度<input data-setting="maxVelocity" type="number" min="100" max="10000" step="50" value="' + state.settings.physics.maxVelocity + '"></label></div><div class="pc-suite-row"><button class="pc-action primary" data-action="save-physics">套用物理世界</button><button class="pc-action" data-action="add-rigidbody" ' + (object && !body ? '' : 'disabled') + '>＋ 加入 2D 剛體</button><button class="pc-action" data-action="add-box-collider" ' + (object && !collider ? '' : 'disabled') + '>＋ 加入盒狀碰撞體</button></div>' + (body ? '<div class="pc-field-grid"><label>剛體類型<select id="pc-body-type"><option value="dynamic"' + (body.bodyType === 'dynamic' ? ' selected' : '') + '>動態</option><option value="static"' + (body.bodyType === 'static' ? ' selected' : '') + '>靜態</option><option value="kinematic"' + (body.bodyType === 'kinematic' ? ' selected' : '') + '>運動學</option></select></label><label>質量<input id="pc-body-mass" type="number" min="0.01" step="0.1" value="' + body.mass + '"></label><label>重力倍率<input id="pc-body-gravity" type="number" min="-20" max="20" step="0.1" value="' + body.gravityScale + '"></label><label>阻尼<input id="pc-body-drag" type="number" min="0" max="1" step="0.01" value="' + body.drag + '"></label><label>摩擦力<input id="pc-body-friction" type="number" min="0" max="1" step="0.01" value="' + body.friction + '"></label><label>彈性<input id="pc-body-restitution" type="number" min="0" max="1" step="0.01" value="' + body.restitution + '"></label></div><div class="pc-suite-row"><button class="pc-action primary" data-action="save-body">儲存剛體</button></div>' : '<div class="pc-empty">選取一個場景物件，再加入剛體與碰撞體。</div>') + '<div class="pc-note">物理核心為固定 Delta 的 2D 離散剛體／AABB 碰撞工作流，不是 Box2D 或連續碰撞偵測。高速物件仍應使用較小速度、較大碰撞體或自訂腳本限制位移。</div>';
  }

  function getCollisionPreviewTargets() {
    const objects = getObjects();
    const validTypes = new Set(['wall_collider', 'char_collider', 'box_collider', 'trigger_area']);
    return objects.filter(item => item && (
      item.nodeType === 'tilemap' || validTypes.has(item.nodeType) ||
      (item.collisionLayer != null || item.collisionMask != null)
    )).map(item => {
      const parent = item.parentId == null ? null : objects.find(object => String(object.id) === String(item.parentId));
      const owner = parent || item;
      const typeLabel = item.nodeType === 'tilemap' ? 'Tilemap' :
        item.nodeType === 'trigger_area' ? 'Trigger Area' :
        item.nodeType === 'wall_collider' ? '碰撞箱' :
        item.nodeType === 'char_collider' ? '角色碰撞箱' :
        item.nodeType === 'box_collider' ? '盒狀碰撞體' : '碰撞資料';
      return {
        id: String(item.id),
        label: String(owner.name || '未命名物件') + ' / ' + String(item.name || typeLabel) + ' · ' + typeLabel,
        item
      };
    });
  }

  function renderCollisionPreview(filter, layers) {
    const preview = state.ui.collisionPreview || (state.ui.collisionPreview = {
      objectA: '', objectB: '', layerA: 'Player', layerB: 'Enemy',
      maskA: [...filter.ALL_MASK], maskB: [...filter.ALL_MASK]
    });
    const targets = getCollisionPreviewTargets();
    const targetA = targets.find(target => target.id === String(preview.objectA)) || null;
    const targetB = targets.find(target => target.id === String(preview.objectB)) || null;
    const layerA = targetA ? filter.layerOf(targetA.item) : filter.normalizeLayer(preview.layerA);
    const layerB = targetB ? filter.layerOf(targetB.item) : filter.normalizeLayer(preview.layerB);
    const maskA = targetA ? filter.maskOf(targetA.item) : filter.normalizeMask(preview.maskA);
    const maskB = targetB ? filter.maskOf(targetB.item) : filter.normalizeMask(preview.maskB);
    const result = targetA && targetB
      ? filter.inspectPair(targetA.item, targetB.item)
      : filter.inspectLayers(layerA, layerB, maskA, maskB);
    const layerOptions = selected => layers.map(layer =>
      '<option value="' + escapeHtml(layer.id) + '"' + (selected === layer.id ? ' selected' : '') + '>' +
      escapeHtml(layer.label + ' · ' + layer.id) + '</option>'
    ).join('');
    const objectOptions = selected => '<option value="">手動測試（不指定場景物件）</option>' + targets.map(target =>
      '<option value="' + escapeHtml(target.id) + '"' + (selected === target.id ? ' selected' : '') + '>' + escapeHtml(target.label) + '</option>'
    ).join('');
    const maskOptions = (side, selected) => layers.map(layer =>
      '<label class="pc-preview-mask"><input type="checkbox" data-collision-preview-mask="' + side + '" value="' +
      escapeHtml(layer.id) + '"' + (selected.includes(layer.id) ? ' checked' : '') + '>' +
      '<span>' + escapeHtml(layer.label) + '</span></label>'
    ).join('');
    const manualSide = (side, target, layer, mask) => target
      ? '<div class="pc-note">使用場景真實設定：<b>' + escapeHtml(target.label) + '</b><br>Layer：' +
        escapeHtml(layer) + '<br>Mask：' + escapeHtml(mask.map(id => layers.find(item => item.id === id)?.label || id).join('、') || '（空白）') + '</div>'
      : '<label>測試物件 ' + side.toUpperCase() + ' 的 Layer<select data-collision-preview-layer="' + side + '">' + layerOptions(layer) + '</select></label>' +
        '<div><b>物件 ' + side.toUpperCase() + ' 的 Collision Mask</b><div class="pc-preview-mask-grid">' + maskOptions(side, mask) + '</div></div>';
    const status = value => value ? '允許' : '阻擋';
    const blockerText = {
      matrix: '專案碰撞矩陣已關閉這組圖層配對。',
      maskA: 'A 的 Collision Mask 沒有勾選 B 的 Layer。',
      maskB: 'B 的 Collision Mask 沒有勾選 A 的 Layer。'
    };
    const reasons = result.blockedBy.length
      ? result.blockedBy.map(key => '<li>' + blockerText[key] + '</li>').join('')
      : '<li>全域矩陣與雙方 Collision Mask 均允許這組配對。</li>';
    return '<section class="pc-collision-preview">' +
      '<h3>即時碰撞關係預覽</h3>' +
      '<p>可直接選取場景中的 Tilemap、碰撞箱或 Trigger Area；也能改用手動測試。選取真實物件只讀取設定，不會更動原物件。</p>' +
      '<div class="pc-collision-preview-grid">' +
      '<label>場景物件 A<select data-collision-preview-object="a">' + objectOptions(preview.objectA) + '</select></label>' +
      '<label>場景物件 B<select data-collision-preview-object="b">' + objectOptions(preview.objectB) + '</select></label>' +
      '</div>' +
      '<div class="pc-collision-preview-grid"><div class="pc-preview-side">' + manualSide('a', targetA, layerA, maskA) + '</div>' +
      '<div class="pc-preview-side">' + manualSide('b', targetB, layerB, maskB) + '</div></div>' +
      '<div class="pc-preview-checks">' +
      '<div class="pc-preview-check">全域矩陣<strong>' + status(result.allowedByMatrix) + '</strong></div>' +
      '<div class="pc-preview-check">A Mask → B Layer<strong>' + status(result.allowedByMaskA) + '</strong></div>' +
      '<div class="pc-preview-check">B Mask → A Layer<strong>' + status(result.allowedByMaskB) + '</strong></div>' +
      '</div>' +
      '<div class="pc-preview-result ' + (result.allowed ? 'is-allowed' : 'is-blocked') + '"><b>最終結果：' +
      (result.allowed ? '允許產生碰撞／接觸' : '忽略這組碰撞配對') + '</b><ul>' + reasons + '</ul></div>' +
      '</section>';
  }

  function renderCollisionMatrixTab() {
    const filter = global.PlumeCollisionFilter;
    if (!filter?.LAYERS || !filter.getMatrix) return '<h2>碰撞矩陣</h2><div class="pc-empty">碰撞圖層模組尚未載入，請重新整理編輯器。</div>';
    const layers = filter.LAYERS;
    const matrix = filter.getMatrix();
    const presets = filter.PRESETS || [];
    const presetButtons = presets.map(preset =>
      '<button class="pc-action" data-collision-preset="' + escapeHtml(preset.id) + '" title="' + escapeHtml(preset.description) + '">' + escapeHtml(preset.label) + '</button>'
    ).join('');
    const header = '<tr><th>Layer ↓ / Layer →</th>' + layers.map(layer =>
      '<th title="' + escapeHtml(layer.id) + '">' + escapeHtml(layer.label) + '<br><small>' + escapeHtml(layer.id) + '</small></th>'
    ).join('') + '</tr>';
    const rows = layers.map(row => '<tr><td>' + escapeHtml(row.label) + '<br><small>' + escapeHtml(row.id) + '</small></td>' +
      layers.map(column => {
        const enabled = !!matrix[row.id]?.[column.id];
        return '<td><button type="button" class="pc-collision-cell' + (enabled ? ' is-on' : '') +
          '" data-collision-pair="' + escapeHtml(row.id + '|' + column.id) + '" data-enabled="' + (enabled ? 'true' : 'false') +
          '" aria-pressed="' + (enabled ? 'true' : 'false') + '" title="' + escapeHtml(row.label + ' × ' + column.label + (enabled ? '：允許碰撞' : '：忽略碰撞')) +
          '">' + (enabled ? '✓' : '—') + '</button></td>';
      }).join('') + '</tr>').join('');
    const enabledPairs = [];
    for (let i = 0; i < layers.length; i++) for (let j = i; j < layers.length; j++) {
      if (matrix[layers[i].id][layers[j].id]) enabledPairs.push(layers[i].id + ':' + layers[j].id);
    }
    return '<h2>2D 碰撞矩陣</h2>' +
      '<p>設定兩種 Collision Layer 是否能產生接觸。點擊任一格會同步切換對稱格；矩陣會保存於目前專案。物件仍須通過雙方各自的 Collision Mask 才會真正碰撞。</p>' +
      '<div class="pc-suite-row">' + presetButtons + '</div>' +
      '<div class="pc-note">目前允許 ' + enabledPairs.length + ' / 36 組圖層配對。綠色代表允許，灰色代表忽略；對角線代表同一 Layer 之間是否碰撞。</div>' +
      '<div class="pc-collision-matrix-wrap"><table class="pc-collision-matrix"><thead>' + header + '</thead><tbody>' + rows + '</tbody></table></div>' +
      '<div class="pc-note">矩陣是專案級的總開關，適合一次管理所有物件；Inspector 裡的 Layer／Mask 則負責物件個別例外。舊專案沒有矩陣時預設全部允許，不會改變原本碰撞行為。</div>' +
      renderCollisionPreview(filter, layers);
  }

  function renderLayersTab() {
    const objects = getObjects().filter(item => !item.parentId && item.nodeType !== 'light_point');
    const selected = selectedObject();
    const rows = objects.map(item => '<div class="pc-list-item" data-layer-object="' + escapeHtml(item.id) + '"><div class="pc-copy"><b>' + escapeHtml(item.name) + '</b><small>' + escapeHtml(item.nodeType) + ' · Layer ' + Number(item.renderLayer || 0) + '</small></div><button class="pc-action" data-layer-select>選取</button></div>').join('');
    return '<h2>場景圖層與繪製順序</h2><p>較低的 Render Layer 先繪製，較高的圖層後繪製。預設值為 0；Tilemap 預設 -100，適合當作背景地圖。</p><div class="pc-note">目前選取：' + escapeHtml(selected ? selected.name : '無') + '</div><div class="pc-suite-row"><label>繪製圖層<input id="pc-render-layer" type="number" step="1" value="' + (selected ? Number(selected.renderLayer || 0) : 0) + '" ' + (selected ? '' : 'disabled') + '></label><button class="pc-action primary" data-action="apply-render-layer" ' + (selected ? '' : 'disabled') + '>套用圖層</button></div><div class="pc-list">' + (rows || '<div class="pc-empty">尚未建立場景物件。</div>') + '</div>';
  }

  function renderPrefabTab() {
    const rows = state.prefabs.map(prefab => '<div class="pc-list-item" data-prefab-id="' + escapeHtml(prefab.id) + '"><div class="pc-copy"><b>' + escapeHtml(prefab.name) + '</b><small>' + prefab.objects.length + ' 個節點 · ' + escapeHtml(new Date(prefab.createdAt).toLocaleDateString('zh-TW')) + '</small></div><button class="pc-action primary" data-prefab-action="spawn">生成</button><button class="pc-action danger" data-prefab-action="delete">刪除</button></div>').join('');
    return '<h2>Prefab 預製物件庫</h2><p>將選取的物件及所有子節點打包成可重複使用的 Prefab。Prefab 會跟著專案儲存，可在不同房間重複生成。</p><div class="pc-note">目前選取：' + escapeHtml(selectedObject()?.name || '尚未選取物件') + '</div><div class="pc-suite-row"><label>Prefab 名稱<input id="pc-prefab-name" value="' + escapeHtml(selectedObject()?.name || '新 Prefab') + '" maxlength="80"></label><button class="pc-action primary" data-action="create-prefab" ' + (selectedObject() ? '' : 'disabled') + '>＋ 從選取物件建立</button></div><div class="pc-suite-row"><label>生成 X<input id="pc-prefab-x" type="number" value="100"></label><label>生成 Y<input id="pc-prefab-y" type="number" value="100"></label></div><div class="pc-list">' + (rows || '<div class="pc-empty">尚未建立 Prefab。選取場景物件後建立第一個可重用物件。</div>') + '</div>';
  }

  function renderInputsTab() {
    const map = getActionMap();
    const rows = Object.entries(map).map(([action, key]) => '<div class="pc-list-item" data-action-name="' + escapeHtml(action) + '"><div class="pc-copy"><b>' + escapeHtml(action) + '</b><small>目前按鍵：' + escapeHtml(key) + '</small></div><label>按鍵<input data-action-map-key="' + escapeHtml(action) + '" value="' + escapeHtml(key) + '" maxlength="24"></label><button class="pc-action danger" data-action-map-delete>移除</button></div>').join('');
    return '<h2>輸入映射（Action Map）</h2><p>集中設定技能、互動、衝刺等遊戲動作的按鍵。設定會寫入目前專案 JSON，既有按鍵組件仍可使用各自的覆寫設定。</p><div class="pc-field-grid"><label>動作名稱<input id="pc-action-map-name" value="InteractNew" maxlength="48"></label><label>按鍵<input id="pc-action-map-key" value="F" maxlength="24"></label><div class="pc-suite-row"><button class="pc-action primary" data-action="add-input-action">＋ 新增映射</button></div></div><div class="pc-list">' + (rows || '<div class="pc-empty">目前沒有 Action Map。新增動作名稱與按鍵即可建立。</div>') + '</div>';
  }

  function getSaveEntries() {
    try {
      return PlumeSave.keys().map(key => ({ key, value: PlumeSave.get(key) }));
    } catch (_) { return []; }
  }
  function renderSavesTab() {
    const entries = getSaveEntries().map(entry => '<div class="pc-list-item"><div class="pc-copy"><b>' + escapeHtml(entry.key) + '</b><small>' + escapeHtml(JSON.stringify(entry.value)).slice(0, 180) + '</small></div><button class="pc-action danger" data-save-delete="' + escapeHtml(entry.key) + '">刪除</button></div>').join('');
    return '<h2>遊戲持久化存檔</h2><p>使用 `PlumeSave.set(key,value)`、`get(key,fallback)`、`has(key)`、`remove(key)` 與 `clear()` 保存高分、玩家設定、關卡進度與解鎖資料。存檔會依遊戲名稱命名空間隔離。</p><div class="pc-note">目前命名空間：' + escapeHtml(PlumeSave.namespace) + '</div><div class="pc-field-grid"><label>存檔 Key<input id="pc-save-key" value="highscore"></label><label>JSON Value<input id="pc-save-value" value="0"></label><div class="pc-suite-row"><button class="pc-action primary" data-action="save-test-value">寫入存檔</button><button class="pc-action" data-action="refresh-saves">重新整理</button></div></div><div class="pc-suite-row"><button class="pc-action danger" data-action="clear-saves">清除本遊戲全部存檔</button></div><div class="pc-list">' + (entries || '<div class="pc-empty">這個遊戲目前沒有持久化存檔。</div>') + '</div>';
  }

  function renderDebugTab() {
    return '<h2>除錯與效能分析</h2><p>監看 FPS、單幀耗時、場景物件、Tilemap、粒子及碰撞接觸數。可開啟畫面內的即時 profiler overlay。</p><div class="pc-field-grid"><label><input type="checkbox" data-debug="overlay"' + (state.settings.debug.overlay ? ' checked' : '') + '> 顯示效能 HUD</label><label><input type="checkbox" data-debug="collisions"' + (state.settings.debug.collisions ? ' checked' : '') + '> 顯示碰撞輔助</label><label><input type="checkbox" data-debug="grid"' + (state.settings.debug.grid ? ' checked' : '') + '> 顯示除錯格線</label></div><div class="pc-suite-row"><button class="pc-action primary" data-action="save-debug">套用除錯設定</button><button class="pc-action" data-action="refresh-debug">更新數據</button></div><table class="pc-table"><tbody><tr><th>FPS</th><td>' + state.stats.fps + '</td></tr><tr><th>單幀 Suite 耗時</th><td>' + state.stats.frameMs.toFixed(3) + ' ms</td></tr><tr><th>Suite P95（120 幀）</th><td>' + state.stats.frameP95Ms.toFixed(3) + ' ms</td></tr><tr><th>超過 16.67 ms 預算比例</th><td>' + (state.stats.overBudgetRate * 100).toFixed(1) + '%</td></tr><tr><th>累積超時幀</th><td>' + state.stats.overBudgetFrames + '</td></tr><tr><th>場景可視物件</th><td>' + state.stats.objects + '</td></tr><tr><th>Tilemap</th><td>' + state.stats.tilemaps + '</td></tr><tr><th>粒子數</th><td>' + state.stats.particles + '</td></tr><tr><th>碰撞接觸</th><td>' + state.stats.contacts + '</td></tr><tr><th>資源</th><td>' + state.assets.length + '</td></tr><tr><th>動畫片段</th><td>' + state.animations.length + '</td></tr></tbody></table>';
  }

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
  }
  function formatBytes(value) {
    if (value < 1024) return value + ' B';
    if (value < 1024 * 1024) return (value / 1024).toFixed(1) + ' KB';
    return (value / 1024 / 1024).toFixed(2) + ' MB';
  }

  function drawTilemapEditor() {
    const canvas = state.ui.root?.querySelector('#pc-tilemap-canvas');
    const map = getTilemapObjects().find(item => String(item.id) === String(state.ui.tilemapId));
    if (!canvas || !map) return;
    const data = normalizeTilemapObject(map);
    const ctx = canvas.getContext('2d');
    const selectedBackgroundId = state.ui.root?.querySelector('#pc-tilemap-background')?.value || data.backgroundTargetId;
    const background = findBackgroundForTilemap(map, selectedBackgroundId);
    const mapPosition = global.getGlobalPos ? global.getGlobalPos(map) : { x: Number(map.x) || 0, y: Number(map.y) || 0 };
    const bounds = {
      left: background ? Math.min(background.x, mapPosition.x) : mapPosition.x,
      top: background ? Math.min(background.y, mapPosition.y) : mapPosition.y,
      right: background ? Math.max(background.x + background.width, mapPosition.x + map.width) : mapPosition.x + map.width,
      bottom: background ? Math.max(background.y + background.height, mapPosition.y + map.height) : mapPosition.y + map.height
    };
    const worldWidth = Math.max(1, bounds.right - bounds.left);
    const worldHeight = Math.max(1, bounds.bottom - bounds.top);
    const padding = 18;
    const scale = Math.max(0.001, Math.min((canvas.width - padding * 2) / worldWidth, (canvas.height - padding * 2) / worldHeight));
    const offsetX = (canvas.width - worldWidth * scale) / 2 - bounds.left * scale;
    const offsetY = (canvas.height - worldHeight * scale) / 2 - bounds.top * scale;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#0b1115';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (background) {
      const bx = offsetX + background.x * scale, by = offsetY + background.y * scale;
      const bw = background.width * scale, bh = background.height * scale;
      const previewImage = getBackgroundPreviewImage(background);
      if (previewImage) ctx.drawImage(previewImage, bx, by, bw, bh);
      else {
        ctx.fillStyle = background.color || '#202a36';
        ctx.fillRect(bx, by, bw, bh);
      }
      ctx.strokeStyle = 'rgba(114,190,220,.8)';
      ctx.lineWidth = 1;
      ctx.strokeRect(bx, by, bw, bh);
    }
    const mapScreenX = offsetX + mapPosition.x * scale;
    const mapScreenY = offsetY + mapPosition.y * scale;
    const cellScreenWidth = data.tileWidth * scale;
    const cellScreenHeight = data.tileHeight * scale;
    for (let row = 0; row < data.rows; row++) {
      for (let col = 0; col < data.columns; col++) {
        const id = data.cells[row * data.columns + col];
        const tile = data.palette.find(item => item.id === id);
        const x = mapScreenX + col * cellScreenWidth;
        const y = mapScreenY + row * cellScreenHeight;
        if (tile) {
          ctx.fillStyle = tile.color;
          ctx.fillRect(x, y, cellScreenWidth, cellScreenHeight);
          if (tile.solid) {
            ctx.fillStyle = 'rgba(0,0,0,.25)';
            ctx.fillRect(x + cellScreenWidth * 0.7, y + cellScreenHeight * 0.7, cellScreenWidth * 0.2, cellScreenHeight * 0.2);
          }
        } else if (!background) {
          ctx.fillStyle = '#101820';
          ctx.fillRect(x, y, cellScreenWidth, cellScreenHeight);
        }
        ctx.strokeStyle = background ? 'rgba(235,248,255,.42)' : '#263943';
        ctx.lineWidth = 1;
        ctx.strokeRect(x, y, cellScreenWidth, cellScreenHeight);
      }
    }
    ctx.save();
    ctx.strokeStyle = '#c084fc';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 3]);
    ctx.strokeRect(mapScreenX, mapScreenY, data.columns * cellScreenWidth, data.rows * cellScreenHeight);
    ctx.setLineDash([]);
    ctx.fillStyle = '#e7c8ff';
    ctx.font = '11px Consolas';
    ctx.fillText(map.name + ' · ' + data.columns + '×' + data.rows, mapScreenX + 3, Math.max(12, mapScreenY - 5));
    ctx.restore();
    state.ui.previewTransform = { mapScreenX, mapScreenY, cellScreenWidth, cellScreenHeight };
  }

  function paintTilemapAt(event) {
    const canvas = state.ui.root?.querySelector('#pc-tilemap-canvas');
    const map = getTilemapObjects().find(item => String(item.id) === String(state.ui.tilemapId));
    const transform = state.ui.previewTransform;
    if (!canvas || !map || !transform) return;
    const data = normalizeTilemapObject(map);
    const rect = canvas.getBoundingClientRect();
    const px = (event.clientX - rect.left) * canvas.width / Math.max(1, rect.width);
    const py = (event.clientY - rect.top) * canvas.height / Math.max(1, rect.height);
    const x = Math.floor((px - transform.mapScreenX) / transform.cellScreenWidth);
    const y = Math.floor((py - transform.mapScreenY) / transform.cellScreenHeight);
    if (x < 0 || y < 0 || x >= data.columns || y >= data.rows) return;
    data.cells[y * data.columns + x] = state.ui.erase ? -1 : state.ui.brush;
    dirty();
    drawTilemapEditor();
  }
  function handleTilePointer(event) {
    if (event.target?.id !== 'pc-tilemap-canvas') return;
    if (event.type === 'pointerdown') {
      state.ui.painting = true;
      event.target.setPointerCapture?.(event.pointerId);
      paintTilemapAt(event);
      event.preventDefault();
    } else if (event.type === 'pointermove' && state.ui.painting && (event.buttons & 1)) {
      paintTilemapAt(event);
    }
  }

  async function runExternalEditorSyncAction(action) {
    const bridge = global.PlumeExternalEditor;
    const root = state.ui.root;
    const status = root?.querySelector('#pc-external-editor-status');
    const say = message => { if (status) status.textContent = message; };
    const options = () => ({
      mode: root.querySelector('#pc-external-sync-mode')?.value || 'script',
      objectId: global.getSelectedObjectId?.(),
      filePath: root.querySelector('#pc-external-editor-file')?.value || ''
    });
    try {
      if (!bridge) throw new Error('外部編輯器模組尚未載入，請重新整理 PlumeCore。');
      bridge.saveSettings({
        workspacePath: root.querySelector('#pc-external-editor-workspace')?.value || '',
        relativeFile: root.querySelector('#pc-external-editor-file')?.value || ''
      });
      if (action === 'pick') {
        const picked = await bridge.pickWorkspace();
        say('已授權資料夾：' + picked.name + '。現在可以匯入、匯出或開始雙向同步。');
      } else if (action === 'export') {
        const result = await bridge.exportFile(options());
        say('已匯出 ' + result.path + '（' + result.bytes + ' bytes）。');
      } else if (action === 'import') {
        const result = await bridge.importFile(options());
        say('已從 ' + result.path + ' 匯入程式碼。');
      } else if (action === 'start') {
        const result = await bridge.startSync({
          ...options(),
          initialDirection: root.querySelector('#pc-external-sync-direction')?.value || 'to-file',
          onStatus: message => say(message)
        });
        say('雙向同步已啟動：' + result.path + '（每 0.9 秒檢查變更）。');
      } else if (action === 'stop') {
        bridge.stopSync();
        say('已停止雙向同步。');
      } else if (action === 'use-project') {
        await bridge.resolveConflict('project');
      } else if (action === 'use-file') {
        await bridge.resolveConflict('file');
      }
    } catch (error) {
      say(error.message || '外部編輯器同步失敗。');
    }
  }

  function handleUIClick(event) {
    const tab = event.target.closest('[data-suite-tab]');
    if (tab) { selectTab(tab.dataset.suiteTab); return; }
    const externalSyncButton = event.target.closest('[data-external-sync-action]');
    if (externalSyncButton) { runExternalEditorSyncAction(externalSyncButton.dataset.externalSyncAction); return; }
    const externalEditorButton = event.target.closest('[data-external-editor-action]');
    if (externalEditorButton) {
      const bridge = global.PlumeExternalEditor;
      const root = state.ui.root;
      const status = root?.querySelector('#pc-external-editor-status');
      try {
        if (!bridge) throw new Error('外部編輯器模組尚未載入，請重新整理 PlumeCore。');
        bridge.saveSettings({
          workspacePath: root.querySelector('#pc-external-editor-workspace')?.value || '',
          relativeFile: root.querySelector('#pc-external-editor-file')?.value || ''
        });
        const action = externalEditorButton.dataset.externalEditorAction;
        if (action === 'save') {
          if (status) status.textContent = '設定已保存在目前裝置；此路徑不會寫入專案或分享給其他人。';
        } else {
          const result = action === 'open-workspace' ? bridge.openWorkspace() : bridge.openRelativeFile();
          if (status) status.textContent = '已向系統送出 VS Code 開啟請求（' + result.method + '）。若瀏覽器詢問，請允許開啟 Visual Studio Code。';
        }
      } catch (error) {
        if (status) status.textContent = error.message || '外部編輯器操作失敗。';
        else alert(error.message || '外部編輯器操作失敗。');
      }
      return;
    }
    const collisionPair = event.target.closest('[data-collision-pair]');
    if (collisionPair) {
      const [layerA, layerB] = collisionPair.dataset.collisionPair.split('|');
      setCollisionPair(layerA, layerB, collisionPair.dataset.enabled !== 'true');
      renderTab();
      return;
    }
    const collisionPreset = event.target.closest('[data-collision-preset]');
    if (collisionPreset) {
      try { setCollisionPreset(collisionPreset.dataset.collisionPreset); renderTab(); }
      catch (error) { alert(error.message); }
      return;
    }
    const palette = event.target.closest('[data-palette-id]');
    if (palette) { state.ui.brush = Number(palette.dataset.paletteId); state.ui.erase = false; renderTab(); return; }
    const assetRow = event.target.closest('[data-asset-id]');
    if (assetRow && event.target.closest('[data-asset-action]')) {
      const asset = state.assets.find(item => item.id === assetRow.dataset.assetId);
      const action = event.target.closest('[data-asset-action]').dataset.assetAction;
      if (action === 'use') { try { assignAsset(asset.id); alert('已將資源套用至目前選取物件。'); } catch (error) { alert(error.message); } }
      if (action === 'delete' && confirm('確定刪除資源「' + asset.name + '」？')) { removeAsset(asset.id); renderTab(); }
      if (action === 'preview') {
        if (asset.type === 'audio') { try { playAudio(asset.id); } catch (error) { alert(error.message); } }
        else if (asset.type === 'image') window.open(asset.data, '_blank', 'noopener');
        else alert(asset.name + '\n' + asset.mime + '\n' + formatBytes(asset.size));
      }
      return;
    }
    const audioRow = event.target.closest('[data-audio-action]');
    if (audioRow) {
      const assetId = audioRow.closest('[data-asset-id]')?.dataset.assetId;
      if (audioRow.dataset.audioAction === 'sfx') { try { playAudio(assetId); } catch (error) { alert(error.message); } }
      if (audioRow.dataset.audioAction === 'music') { try { playMusic(assetId); } catch (error) { alert(error.message); } }
      return;
    }
    const prefabRow = event.target.closest('[data-prefab-action]');
    if (prefabRow) {
      const prefabId = prefabRow.closest('[data-prefab-id]')?.dataset.prefabId;
      if (prefabRow.dataset.prefabAction === 'spawn') {
        try { instantiatePrefab(prefabId, Number(state.ui.root.querySelector('#pc-prefab-x')?.value), Number(state.ui.root.querySelector('#pc-prefab-y')?.value)); renderTab(); }
        catch (error) { alert(error.message); }
      }
      if (prefabRow.dataset.prefabAction === 'delete' && confirm('確定刪除此 Prefab？場景中已生成的物件不會受影響。')) { removePrefab(prefabId); renderTab(); }
      return;
    }
    const inputDelete = event.target.closest('[data-action-map-delete]');
    if (inputDelete) {
      const actionName = inputDelete.closest('[data-action-name]')?.dataset.actionName;
      if (actionName && confirm('移除 Action Map 動作「' + actionName + '」？')) { removeActionBinding(actionName); renderTab(); }
      return;
    }
    const saveDelete = event.target.closest('[data-save-delete]');
    if (saveDelete) {
      PlumeSave.remove(saveDelete.dataset.saveDelete);
      renderTab();
      return;
    }
    const clipRow = event.target.closest('[data-clip-action]');
    if (clipRow) {
      const clipId = clipRow.closest('[data-clip-id]')?.dataset.clipId;
      if (clipRow.dataset.clipAction === 'play') playAnimation(clipId);
      if (clipRow.dataset.clipAction === 'stop') stopAnimation(clipId);
      if (clipRow.dataset.clipAction === 'delete') { state.animations = state.animations.filter(item => item.id !== clipId); stopAnimation(clipId); dirty(); }
      renderTab(); return;
    }
    const layerRow = event.target.closest('[data-layer-select]');
    if (layerRow) { const object = getObjects().find(item => String(item.id) === String(layerRow.closest('[data-layer-object]')?.dataset.layerObject)); if (object) global.selectGameObject?.(object.id); renderTab(); return; }

    const action = event.target.closest('[data-action]')?.dataset.action;
    if (!action) return;
    if (action === 'import-assets') state.ui.root.querySelector('#pc-asset-input')?.click();
    if (action === 'export-assets') {
      const blob = new Blob([JSON.stringify(state.assets.map(({ id, name, type, mime, size }) => ({ id, name, type, mime, size })), null, 2)], { type: 'application/json' });
      downloadBlob(blob, 'PlumeCore-Assets-Index.json');
    }
    if (action === 'add-animation') {
      const target = selectedObject();
      if (!target) return;
      const property = state.ui.root.querySelector('#pc-animation-property').value;
      const end = Number(state.ui.root.querySelector('#pc-animation-end').value);
      const duration = Number(state.ui.root.querySelector('#pc-animation-duration').value);
      const clip = addTween(target, property, end, duration, {
        loop: state.ui.root.querySelector('#pc-animation-loop').checked,
        autoplay: state.ui.root.querySelector('#pc-animation-autoplay').checked,
        easing: state.ui.root.querySelector('#pc-animation-easing').value
      });
      dirty(); renderTab(); playAnimation(clip.id);
    }
    if (action === 'new-tilemap') {
      try {
        const map = createTilemap('Tilemap ' + (getTilemapObjects().length + 1), 80, 80, 20, 14, 24);
        const background = findBackgroundForTilemap(map);
        if (background) fitTilemapToBackground(map, background);
        state.ui.tilemapId = String(map.id);
        dirty();
        renderTab();
      } catch (error) { alert(error.message); }
    }
    if (action === 'resize-tilemap') applyTilemapResize();
    if (action === 'tilemap-fit-background') {
      const map = getTilemapObjects().find(item => String(item.id) === String(state.ui.tilemapId));
      const targetId = state.ui.root.querySelector('#pc-tilemap-background')?.value || '';
      const background = findBackgroundForTilemap(map, targetId);
      const result = map && background ? fitTilemapToBackground(map, background) : null;
      if (!result) alert('找不到有效背景，或背景尺寸太小，無法自動對齊。');
      else { dirty(); renderTab(); }
    }
    if (action === 'tilemap-erase') { state.ui.erase = true; renderTab(); }
    if (action === 'tilemap-clear') {
      const map = getTilemapObjects().find(item => String(item.id) === String(state.ui.tilemapId));
      if (map && confirm('清空目前 Tilemap？')) { map.tilemapData.cells.fill(-1); dirty(); drawTilemapEditor(); }
    }
    if (action === 'tilemap-save') saveTilemapSettings();
    if (action === 'stop-music') stopMusic();
    if (action === 'stop-audio') stopAllAudio();
    if (action === 'save-physics') {
      setPhysicsSettings({
        gravityX: Number(state.ui.root.querySelector('[data-setting="gravityX"]').value),
        gravityY: Number(state.ui.root.querySelector('[data-setting="gravityY"]').value),
        maxVelocity: Number(state.ui.root.querySelector('[data-setting="maxVelocity"]').value)
      });
      renderTab();
    }
    if (action === 'add-rigidbody' || action === 'add-box-collider') {
      const object = selectedObject();
      if (object && typeof global.createNewObject === 'function') {
        const type = action === 'add-rigidbody' ? 'rigid_body' : 'box_collider';
        global.createNewObject(object.id, type, type === 'rigid_body' ? '2D 剛體' : '盒狀碰撞體');
        dirty(); renderTab();
      }
    }
    if (action === 'save-body') {
      const object = selectedObject();
      const body = object && getObjects().find(item => item.nodeType === 'rigid_body' && String(item.parentId) === String(object.id));
      if (body) Object.assign(body, {
        bodyType: state.ui.root.querySelector('#pc-body-type').value,
        mass: Number(state.ui.root.querySelector('#pc-body-mass').value),
        gravityScale: Number(state.ui.root.querySelector('#pc-body-gravity').value),
        drag: Number(state.ui.root.querySelector('#pc-body-drag').value),
        friction: Number(state.ui.root.querySelector('#pc-body-friction').value),
        restitution: Number(state.ui.root.querySelector('#pc-body-restitution').value)
      });
      dirty(); renderTab();
    }
    if (action === 'apply-render-layer') {
      const object = selectedObject();
      if (object) { object.renderLayer = Math.round(Number(state.ui.root.querySelector('#pc-render-layer').value) || 0); dirty(); renderTab(); }
    }
    if (action === 'save-debug') {
      setDebugSettings({
        overlay: !!state.ui.root.querySelector('[data-debug="overlay"]').checked,
        collisions: !!state.ui.root.querySelector('[data-debug="collisions"]').checked,
        grid: !!state.ui.root.querySelector('[data-debug="grid"]').checked
      });
      renderTab();
    }
    if (action === 'create-prefab') {
      try {
        const name = state.ui.root.querySelector('#pc-prefab-name').value;
        createPrefab(name, selectedId());
        renderTab();
      } catch (error) { alert(error.message); }
    }
    if (action === 'add-input-action') {
      try {
        const name = state.ui.root.querySelector('#pc-action-map-name').value;
        const key = state.ui.root.querySelector('#pc-action-map-key').value;
        setActionBinding(name, key);
        renderTab();
      } catch (error) { alert(error.message); }
    }
    if (action === 'save-test-value') {
      try {
        const key = state.ui.root.querySelector('#pc-save-key').value;
        const raw = state.ui.root.querySelector('#pc-save-value').value;
        let value;
        try { value = JSON.parse(raw); } catch (_) { value = raw; }
        PlumeSave.set(key, value);
        renderTab();
      } catch (error) { alert(error.message); }
    }
    if (action === 'refresh-saves') renderTab();
    if (action === 'clear-saves' && confirm('只清除目前遊戲命名空間內的存檔？此操作無法復原。')) {
      PlumeSave.clear();
      renderTab();
    }
    if (action === 'refresh-debug') renderTab();
    if (action === 'network-copy-supabase-sql') {
      const copyText = SUPABASE_PRIVATE_RLS_SQL;
      const clipboard = global.navigator?.clipboard;
      if (clipboard?.writeText) {
        clipboard.writeText(copyText).then(() => alert('已複製私人頻道 RLS SQL。請貼到 Supabase SQL Editor 執行。')).catch(() => global.prompt('請手動複製以下 SQL：', copyText));
      } else {
        global.prompt('請手動複製以下 SQL：', copyText);
      }
      return;
    }
    if (action === 'network-copy-code') {
      const network = global.PlumeNetwork;
      const code = String(network?.getStatus?.().roomId || state.ui.root.querySelector('#pc-network-room-id')?.value || '').trim();
      if (!code) { alert('目前沒有房間連線碼。請先建立房間，或輸入要分享的連線碼。'); return; }
      const clipboard = global.navigator?.clipboard;
      if (clipboard?.writeText) {
        clipboard.writeText(code).then(() => alert('已複製房間連線碼：' + code)).catch(() => global.prompt('請手動複製房間連線碼：', code));
      } else {
        global.prompt('請手動複製房間連線碼：', code);
      }
      return;
    }
    if (action === 'network-save' || action === 'network-connect' || action === 'network-create' || action === 'network-join' || action === 'network-leave') {
      const network = global.PlumeNetwork;
      if (!network) { alert('多人連線模組尚未載入。'); return; }
      try {
        const networkSettings = {
          provider: state.ui.root.querySelector('#pc-network-provider')?.value,
          roomName: state.ui.root.querySelector('#pc-network-room')?.value,
          playerName: state.ui.root.querySelector('#pc-network-player')?.value,
          enabled: !!state.ui.root.querySelector('#pc-network-enabled')?.checked,
          autoConnect: !!state.ui.root.querySelector('#pc-network-auto')?.checked,
          showLobbyUI: !!state.ui.root.querySelector('#pc-network-lobby')?.checked
        };
        const steamAppIdField = state.ui.root.querySelector('#pc-network-steam-app-id');
        const steamVisibilityField = state.ui.root.querySelector('#pc-network-steam-visibility');
        const steamMaxPlayersField = state.ui.root.querySelector('#pc-network-steam-max-players');
        if (steamAppIdField) networkSettings.steamAppId = steamAppIdField.value;
        if (steamVisibilityField) networkSettings.steamLobbyVisibility = steamVisibilityField.value;
        if (steamMaxPlayersField) networkSettings.steamMaxPlayers = steamMaxPlayersField.value;
        const supabaseAccessField = state.ui.root.querySelector('#pc-network-supabase-access');
        if (supabaseAccessField) networkSettings.supabaseChannelAccess = supabaseAccessField.value;
        const serverField = state.ui.root.querySelector('#pc-network-server');
        const supabaseUrlField = state.ui.root.querySelector('#pc-network-supabase-url');
        const supabaseKeyField = state.ui.root.querySelector('#pc-network-supabase-key');
        if (serverField) networkSettings.serverUrl = serverField.value;
        if (supabaseUrlField) networkSettings.supabaseUrl = supabaseUrlField.value;
        if (supabaseKeyField) networkSettings.supabaseKey = supabaseKeyField.value;
        network.updateSettings(networkSettings);
        if (action === 'network-save') { renderTab(); return; }
        let task;
        if (action === 'network-connect') task = network.joinOrCreate();
        else if (action === 'network-create') task = network.createRoom();
        else if (action === 'network-join') task = network.joinById(state.ui.root.querySelector('#pc-network-room-id')?.value);
        else task = network.leave();
        Promise.resolve(task).then(() => renderTab()).catch(error => { renderTab(); alert('多人連線操作失敗：' + error.message); });
      } catch (error) {
        alert('多人連線設定錯誤：' + error.message);
      }
      return;
    }
    if (action === 'apply-world-settings') applyWorldStreamingSettings();
  }

  function handleUIChange(event) {
    if (event.target.id === 'pc-network-provider') {
      try { global.PlumeNetwork?.updateSettings?.({ provider: event.target.value }); renderTab(); }
      catch (error) { alert('切換多人連線方式失敗：' + error.message); }
      return;
    }
    if (event.target.id && event.target.id.startsWith('pc-world-')) {
      applyWorldStreamingSettings();
      return;
    }
    if (event.target.matches('[data-action-map-key]')) {
      try { setActionBinding(event.target.dataset.actionMapKey, event.target.value); }
      catch (error) { alert(error.message); renderTab(); }
    }
    if (event.target.id === 'pc-asset-input') {
      importFiles(event.target.files).then(() => { event.target.value = ''; renderTab(); }).catch(error => alert(error.message));
    }
    if (event.target.matches('[data-collision-preview-object]')) {
      const side = event.target.dataset.collisionPreviewObject;
      if (side === 'a' || side === 'b') state.ui.collisionPreview['object' + side.toUpperCase()] = event.target.value;
      renderTab();
      return;
    }
    if (event.target.matches('[data-collision-preview-layer]')) {
      const side = event.target.dataset.collisionPreviewLayer;
      if (side === 'a' || side === 'b') state.ui.collisionPreview['layer' + side.toUpperCase()] = event.target.value;
      renderTab();
      return;
    }
    if (event.target.matches('[data-collision-preview-mask]')) {
      const side = event.target.dataset.collisionPreviewMask;
      if (side === 'a' || side === 'b') {
        state.ui.collisionPreview['mask' + side.toUpperCase()] = [...state.ui.root.querySelectorAll('[data-collision-preview-mask="' + side + '"]:checked')].map(input => input.value);
      }
      renderTab();
      return;
    }
    if (event.target.id === 'pc-tilemap-select') { state.ui.tilemapId = event.target.value; state.ui.erase = false; renderTab(); }
    if (event.target.id === 'pc-tilemap-background') {
      const map = getTilemapObjects().find(item => String(item.id) === String(state.ui.tilemapId));
      if (map) {
        map.tilemapData.backgroundTargetId = event.target.value || '';
        dirty();
        renderTab();
      }
    }
    if (event.target.matches('[data-bus]')) {
      setBusVolume(event.target.dataset.bus, Number(event.target.value));
    }
    if (event.target.id === 'pc-tilemap-solid') saveTilemapSettings();
    if (event.target.id === 'pc-tilemap-grid') saveTilemapSettings();
  }

  function handleUIInput(event) {
    if (event.target.id === 'pc-tilemap-cols' || event.target.id === 'pc-tilemap-rows' || event.target.id === 'pc-tilemap-size') return;
    if (event.target.matches('[data-bus]')) setBusVolume(event.target.dataset.bus, Number(event.target.value));
  }

  function applyTilemapResize() {
    const map = getTilemapObjects().find(item => String(item.id) === String(state.ui.tilemapId));
    if (!map) return;
    const old = normalizeTilemapObject(map);
    const columns = Math.round(clamp(state.ui.root.querySelector('#pc-tilemap-cols').value, 1, TILE_LIMIT, old.columns));
    const rows = Math.round(clamp(state.ui.root.querySelector('#pc-tilemap-rows').value, 1, TILE_LIMIT, old.rows));
    const size = clamp(state.ui.root.querySelector('#pc-tilemap-size').value, 4, 256, old.tileSize);
    const next = new Array(columns * rows).fill(-1);
    for (let y = 0; y < Math.min(rows, old.rows); y++) {
      for (let x = 0; x < Math.min(columns, old.columns); x++) next[y * columns + x] = old.cells[y * old.columns + x];
    }
    map.tilemapData = Object.assign({}, old, { columns, rows, tileSize: size, tileWidth: size, tileHeight: size, cells: next });
    normalizeTilemapObject(map);
    dirty(); renderTab();
  }

  function saveTilemapSettings() {
    const map = getTilemapObjects().find(item => String(item.id) === String(state.ui.tilemapId));
    if (!map) return;
    const data = normalizeTilemapObject(map);
    data.collisionEnabled = !!state.ui.root.querySelector('#pc-tilemap-solid')?.checked;
    data.showGrid = !!state.ui.root.querySelector('#pc-tilemap-grid')?.checked;
    data.collisionLayer = global.PlumeCollisionFilter?.normalizeLayer(state.ui.root.querySelector('#pc-tilemap-layer')?.value, 'Environment') || 'Environment';
    data.collisionMask = [...state.ui.root.querySelectorAll('[data-tilemap-mask]:checked')].map(input => input.dataset.tilemapMask);
    dirty(); drawTilemapEditor();
  }

  function handleUIInputChangeSafe() {}

  function unlockAudio() {
    // HTMLAudio is unlocked after a user gesture; this function intentionally avoids autoplay before interaction.
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function addRigidBodyDefaults(object) {
    Object.assign(object, { bodyType: 'dynamic', mass: 1, gravityScale: 1, drag: 0.02, friction: 0.12, restitution: 0, velocityX: 0, velocityY: 0, enabled: true });
    return object;
  }

  function getStatistics() { return safeClone(state.stats); }
  function getAssets() { return state.assets.map(item => ({ id: item.id, name: item.name, type: item.type, mime: item.mime, size: item.size })); }
  function getAnimations() { return state.animations.map(clip => safeClone(clip)); }

  const API = {
    normalizeTilemapObject, createTilemap, getTilemapObjects, renderTilemaps, resolveTilemapCollisions, findGridPath,
    buildCollisionPairs, resetCollisionStats, recordCollisionPass, recordDroppedSimulationTime,
    createAnimationStateMachine, setAnimationState, triggerAnimationEvent, removeAnimationStateMachine,
    getAnimationStateMachines: () => state.animationMachines.map(machine => safeClone(machine)),
    getBackgroundCandidates, findBackgroundForTilemap, findTilemapGridFit, fitTilemapToBackground,
    addTween, playAnimation, stopAnimation, sampleClip, tick, afterPhysics, onPlayStart, onPlayStop,
    createPrefab, instantiatePrefab, removePrefab, getPrefabs,
    getActionMap, setActionBinding, removeActionBinding,
    getCollisionPreviewTargets,
    serialize, load, addAssetData, importFiles, removeAsset, assignAsset, getAssets, getAnimations, open: openSuite,
    playAudio, playMusic, stopAudio, stopMusic, stopAllAudio, setBusVolume,
    setPhysicsSettings, setCollisionMatrix, setCollisionPair, setCollisionPreset,
    setDebugSettings, renderDebugOverlay, getStatistics, addRigidBodyDefaults,
    emit: emitEvent, events: Events,
    get settings() { return safeClone(state.settings); },
    get state() { return state; }
  };
  global.PlumeEngineSuite = API;
  global.PlumeAudio = Object.freeze({ play: playAudio, playMusic, stop: stopAudio, stopMusic, stopAll: stopAllAudio, setBusVolume });
  global.PlumeSave = PlumeSave;
  global.PlumeEvents = Events;
  global.PlumeFindGridPath = findGridPath;

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', installUI, { once: true });
  else installUI();
})(window);
