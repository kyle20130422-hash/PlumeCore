const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(__dirname + '/../js/engine-suite.js', 'utf8');
new vm.Script(source, { filename: 'engine-suite.js' });
const context = {
  console, Math, Date, Map, Set, Object, String, Number, Array, RegExp, Error, JSON,
  document: { readyState: 'loading', addEventListener() {} },
  performance: { now: () => 100 },
  objects: [],
  localStorage: (() => {
    const data = new Map();
    return {
      get length() { return data.size; },
      key(index) { return [...data.keys()][index] ?? null; },
      getItem(key) { return data.has(String(key)) ? data.get(String(key)) : null; },
      setItem(key, value) { data.set(String(key), String(value)); },
      removeItem(key) { data.delete(String(key)); }
    };
  })(),
  PlumeComponentSystem: { actionMap: { Skill1: 'Q' } },
  getObjects() { return this.objects; },
  getGlobalPos(object) { return { x: Number(object.x) || 0, y: Number(object.y) || 0 }; },
  markProjectDirty() {},
  renderScene() {},
  refreshHierarchy() {},
  createNewObject(parentId, nodeType, name, x, y, width, height, color) {
    const object = { id: 'clone-' + (++this.cloneId || (this.cloneId = 1)), parentId, nodeType, name, x, y, width, height, color };
    this.objects.push(object);
    return object;
  },
  cloneId: 0,
  CustomEvent: undefined
};
context.window = context;
context.__plumeDebug = {
  getObjects: () => context.objects,
  findObject: id => context.objects.find(object => String(object.id) === String(id)) || null
};
vm.createContext(context);
vm.runInContext(source, context, { filename: 'engine-suite.js' });
const suite = context.PlumeEngineSuite;
if (!suite || typeof context.PlumeAudio?.play !== 'function' || typeof context.PlumeEvents?.emit !== 'function') throw new Error('Engine Suite public APIs were not installed.');

const map = {
  id: 'map-1', name: 'Test Map', nodeType: 'tilemap', x: 0, y: 0, width: 48, height: 24,
  tilemapData: {
    columns: 2, rows: 1, tileSize: 24,
    palette: [{ id: 0, name: '地面', color: '#559966', solid: false }, { id: 1, name: '牆', color: '#667788', solid: true }],
    cells: [0, 1], collisionEnabled: true, showGrid: true
  }
};
const normalized = suite.normalizeTilemapObject(map);
if (normalized.cells.length !== 2 || normalized.columns !== 2 || normalized.tileSize !== 24) throw new Error('Tilemap normalization failed.');
const path = suite.findGridPath(map, { x: 0, y: 0 }, { x: 0, y: 0 });
if (!Array.isArray(path) || path.length !== 1) throw new Error('A* pathfinding did not return the reachable start/goal cell.');

const background = {
  id: 'background-1', name: '背景圖片', nodeType: 'shape_sprite',
  x: 120, y: 70, width: 800, height: 450,
  srcData: 'data:image/png;base64,AAAA'
};
const fittedMap = {
  id: 'fit-map', name: 'Fitted Tilemap', nodeType: 'tilemap',
  x: 0, y: 0, tilemapData: {
    columns: 2, rows: 1, tileSize: 24,
    palette: [{ id: 0, name: '地面', color: '#559966', solid: false }, { id: 1, name: '牆', color: '#667788', solid: true }],
    cells: [0, 1], collisionEnabled: true
  }
};
context.objects = [background, fittedMap];
const backgroundCandidate = suite.findBackgroundForTilemap(fittedMap);
if (!backgroundCandidate || backgroundCandidate.id !== background.id) throw new Error('Tilemap did not detect the scene background.');
const fit = suite.fitTilemapToBackground(fittedMap, backgroundCandidate);
if (!fit || Math.abs(fittedMap.x - 120) > 0.001 || Math.abs(fittedMap.y - 70) > 0.001) throw new Error('Tilemap did not align its world position to the background.');
if (Math.abs(fittedMap.width - 800) > 0.001 || Math.abs(fittedMap.height - 450) > 0.001) throw new Error('Tilemap did not exactly match the background dimensions.');
if (fittedMap.tilemapData.backgroundTargetId !== background.id || fittedMap.tilemapData.cells.length !== fittedMap.tilemapData.columns * fittedMap.tilemapData.rows) throw new Error('Tilemap background reference or cell resize was not preserved.');
if (Math.abs(fittedMap.tilemapData.tileWidth / fittedMap.tilemapData.tileHeight - 1) > 0.03) throw new Error('Automatic tile sizing produced visibly stretched cells.');

suite.addAssetData({ id: 'pixel-1', name: 'pixel.png', type: 'image', mime: 'image/png', size: 4, data: 'data:image/png;base64,AAAA' });
if (suite.getAssets().length !== 1 || suite.getAssets()[0].name !== 'pixel.png') throw new Error('Asset import/metadata failed.');

const target = { id: 'target-1', name: 'Target', nodeType: 'rect', x: 0, y: 0, width: 32, height: 32 };
const clip = suite.addTween(target, 'x', 100, 1, { easing: 'linear', loop: false, autoplay: false });
context.objects = [target];
if (!suite.playAnimation(clip.id, context.objects)) throw new Error('Animation clip did not start.');
suite.tick(0.5, context.objects, false);
if (Math.abs(target.x - 50) > 0.001) throw new Error('Keyframe interpolation is incorrect: ' + target.x);
suite.stopAnimation();

let eventValue = null;
const unsubscribe = context.PlumeEvents.on('TestEvent', value => { eventValue = value; });
context.PlumeEvents.emit('TestEvent', { value: 7 });
unsubscribe();
if (eventValue?.value !== 7) throw new Error('Engine event bus did not deliver its payload.');

const bodyTarget = { id: 'body-target', nodeType: 'rect', x: 0, y: 0, width: 10, height: 10, vx: 0, vy: 0 };
const rigidBody = { id: 'body-component', parentId: 'body-target', nodeType: 'rigid_body', bodyType: 'dynamic', mass: 10, gravityScale: 1, drag: 0, friction: 0, restitution: 0, enabled: true };
suite.tick(0.1, [bodyTarget, rigidBody], true);
if (!(bodyTarget.y > 0 && bodyTarget.vy > 0)) throw new Error('Rigid-body gravity integration failed.');

const wallMap = {
  id: 'wall-map', name: 'WallMap', nodeType: 'tilemap', x: 0, y: 0,
  tilemapData: { columns: 1, rows: 1, tileSize: 24, tileWidth: 24, tileHeight: 12, palette: [{ id: 1, name: '牆', color: '#666666', solid: true }], cells: [1], collisionEnabled: true }
};
const player = { id: 'player', nodeType: 'rect', name: 'Player', x: 4, y: 4, width: 10, height: 10, vx: 10, vy: 10 };
const collider = { id: 'player-collider', parentId: 'player', nodeType: 'box_collider', isTrigger: false };
const playerRigidBody = { id: 'player-rigidbody', parentId: 'player', nodeType: 'rigid_body', bodyType: 'dynamic', restitution: 0, enabled: true };
const contacts = suite.resolveTilemapCollisions([player], [player, collider, playerRigidBody, wallMap]);
if (contacts < 1 || (player.x === 4 && player.y === 4)) throw new Error('Tilemap solid collision did not resolve the overlap.');

const prefabRoot = { id: 'prefab-root', parentId: null, nodeType: 'rect', name: 'Chest', x: 8, y: 12, width: 24, height: 24, color: '#aa8844' };
const prefabChild = { id: 'prefab-child', parentId: 'prefab-root', nodeType: 'life', name: 'Chest Life', maxHP: 50, currentHP: 50 };
context.objects = [prefabRoot, prefabChild];
const prefab = suite.createPrefab('Chest Prefab', prefabRoot.id);
const spawned = suite.instantiatePrefab(prefab.id, 200, 220);
if (spawned.x !== 200 || context.objects.length !== 4 || suite.getPrefabs().length !== 1) throw new Error('Prefab capture/instantiate did not preserve its hierarchy.');

suite.setActionBinding('Jump', 'Space');
if (context.PlumeComponentSystem.actionMap.Jump !== 'Space') throw new Error('Action Map remapping failed.');

context.PlumeSave.set('highscore', 9001);
if (context.PlumeSave.get('highscore') !== 9001 || !context.PlumeSave.has('highscore')) throw new Error('Persistent game save read/write failed.');
context.PlumeSave.remove('highscore');
if (context.PlumeSave.has('highscore')) throw new Error('Persistent game save removal failed.');

const saved = suite.serialize();
suite.load(saved);
if (suite.getAssets().length !== 1 || suite.getAnimations().length !== 1 || suite.getPrefabs().length !== 1) throw new Error('Engine Suite serialization did not preserve assets, animations and prefabs.');
console.log('PASS: Engine Suite assets, background-fitted Tilemap, rectangular tile collision, A* pathfinding, keyframe animation, audio/events, rigid bodies, Prefabs, Action Map and persistent game saves.');
