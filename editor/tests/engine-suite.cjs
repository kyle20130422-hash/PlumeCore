const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(__dirname + '/../js/engine-suite.js', 'utf8');
const geometry = require(__dirname + '/../js/shape-geometry.js');
const collisionFilter = require(__dirname + '/../js/collision-filter-system.js');
new vm.Script(source, { filename: 'engine-suite.js' });
const audioPlayers = [];
class FakeAudio {
  constructor(source) { this.src = source; this.loop = false; this.volume = 1; this.paused = true; audioPlayers.push(this); }
  play() { this.paused = false; return Promise.resolve(); }
  pause() { this.paused = true; }
}
const context = {
  console, Math, Date, Map, Set, Object, String, Number, Array, RegExp, Error, JSON, Audio: FakeAudio,
  PlumeAppearanceAudio: {
    attach(appearance, file, data) {
      appearance.audioData = data;
      appearance.audioName = file.name;
      appearance.audioVolume ??= 1;
      appearance.audioLoop ??= false;
      appearance.audioAutoplay ??= false;
      return appearance;
    }
  },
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
  PlumeCollisionFilter: collisionFilter,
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
const broadphasePairs = suite.buildCollisionPairs([
  { x: 0, y: 0, width: 30, height: 30 }, { x: 20, y: 10, width: 30, height: 30 },
  { x: 0, y: 80, width: 30, height: 30 }, { x: 200, y: 0, width: 20, height: 20 }
]);
if (JSON.stringify(broadphasePairs) !== '[[0,1]]') throw new Error('Sweep-and-prune broadphase returned incorrect candidate pairs.');
const extendedShape = geometry.normalizeShape({
  points: [{ x: -0.5, y: 0 }, { x: 1.5, y: 0 }, { x: 1.5, y: 1 }, { x: -0.5, y: 1 }]
});
const extendedPolygon = geometry.sampleShape(extendedShape, 50, 50);
const extendedBounds = geometry.bounds(extendedPolygon);
if (extendedBounds.x !== -25 || extendedBounds.width !== 100) throw new Error('Collider polygon bounds must include custom geometry outside the parent object.');
const colliderEdgePairs = suite.buildCollisionPairs([
  { polygon: extendedPolygon },
  { polygon: geometry.sampleShape(geometry.defaultRect(), 20, 50).map(point => ({ x: point.x + 70, y: point.y })) }
], entry => geometry.bounds(entry.polygon));
if (JSON.stringify(colliderEdgePairs) !== '[[0,1]]') throw new Error('Broadphase dropped a real SAT candidate whose custom collider extends beyond its parent rectangle.');
const sparseScene = Array.from({ length: 600 }, (_, i) => ({ x: i * 300, y: (i % 7) * 300, width: 24, height: 24 }));
if (suite.buildCollisionPairs(sparseScene).length !== 0) throw new Error('Sparse scenes should avoid unnecessary broadphase candidate pairs.');
const largeOpenMap = {
  id: 'large-open-map', nodeType: 'tilemap', x: 0, y: 0,
  tilemapData: { columns: 64, rows: 64, tileSize: 16, palette: [{ id: 0, name: '空地', color: '#555555', solid: false }], cells: Array(64 * 64).fill(0), collisionEnabled: false }
};
const longPath = suite.findGridPath(largeOpenMap, { x: 0, y: 0 }, { x: 63, y: 63 });
if (longPath.length !== 127 || longPath[0].x !== 0 || longPath[0].y !== 0 || longPath[longPath.length - 1].x !== 63 || longPath[longPath.length - 1].y !== 63) throw new Error('Heap A* failed to find the shortest route on a larger Tilemap.');
for (let i = 1; i < longPath.length; i++) {
  if (Math.abs(longPath[i].x - longPath[i - 1].x) + Math.abs(longPath[i].y - longPath[i - 1].y) !== 1) throw new Error('A* returned a discontinuous route.');
}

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
suite.addAssetData({ id: 'sfx-1', name: 'click.wav', type: 'audio', mime: 'audio/wav', size: 4, data: 'data:audio/wav;base64,QUJD' });
const appearanceTarget = { id: 'appearance-target', name: 'Door', nodeType: 'rect', x: 0, y: 0, width: 32, height: 32 };
context.objects = [appearanceTarget];
suite.assignAsset('sfx-1', appearanceTarget);
const attachedAppearance = context.objects.find(item => item.nodeType === 'appearance' && item.parentId === appearanceTarget.id);
if (!attachedAppearance || attachedAppearance.audioData !== 'data:audio/wav;base64,QUJD' || attachedAppearance.audioName !== 'click.wav') throw new Error('Assigning a library audio asset must attach it to the appearance component without a separate audio node.');
if (attachedAppearance.srcData || attachedAppearance.srcType !== undefined) throw new Error('Audio library assignment must not alter the appearance visual source.');
suite.removeAsset('sfx-1'); // Keep the existing asset-library serialization fixture isolated to one image.

const target = { id: 'target-1', name: 'Target', nodeType: 'rect', x: 0, y: 0, width: 32, height: 32 };
const clip = suite.addTween(target, 'x', 100, 1, { easing: 'linear', loop: false, autoplay: false });
context.objects = [target];
if (!suite.playAnimation(clip.id, context.objects)) throw new Error('Animation clip did not start.');
suite.tick(0.5, context.objects, false);
if (Math.abs(target.x - 50) > 0.001) throw new Error('Keyframe interpolation is incorrect: ' + target.x);
suite.stopAnimation();
const machine=suite.createAnimationStateMachine({
  id:'machine-1',name:'Player Locomotion',targetId:target.id,initialState:'Idle',
  states:[
    {name:'Idle',clips:[],transitions:[{event:'move',to:'Walk'}]},
    {name:'Walk',clips:[clip.id],transitions:[{event:'stop',to:'Idle'}]}
  ]
},context.objects);
if(machine.currentState!=='Idle')throw new Error('Animation state machine did not enter its initial state.');
if(!suite.triggerAnimationEvent(machine.id,'move')||suite.getAnimationStateMachines()[0].currentState!=='Walk')throw new Error('Animation state machine did not transition on an event.');
if(!suite.triggerAnimationEvent(machine.id,'stop')||suite.getAnimationStateMachines()[0].currentState!=='Idle')throw new Error('Animation state machine did not return to Idle.');


let eventValue = null;
const unsubscribe = context.PlumeEvents.on('TestEvent', value => { eventValue = value; });
context.PlumeEvents.emit('TestEvent', { value: 7 });
unsubscribe();
if (eventValue?.value !== 7) throw new Error('Engine event bus did not deliver its payload.');

const bodyTarget = { id: 'body-target', nodeType: 'rect', x: 0, y: 0, width: 10, height: 10, vx: 0, vy: 0 };
const attachedForPlay = {
  id: 'appearance-audio-play', nodeType: 'appearance', srcType: 'image', srcData: 'data:image/png;base64,IMAGE',
  audioData: 'assets/audio/audio-test.wav', audioName: 'test.wav', audioAutoplay: true, audioLoop: true, audioVolume: 0.35
};
const beforeAudioPlayCount = audioPlayers.length;
suite.onPlayStart([attachedForPlay]);
if (audioPlayers.length !== beforeAudioPlayCount + 1) throw new Error('Play must start an appearance-attached audio source when autoplay is enabled.');
const appearancePlayer = audioPlayers.at(-1);
if (appearancePlayer.src !== attachedForPlay.audioData || appearancePlayer.loop !== true || Math.abs(appearancePlayer.volume - 0.35) > 0.001) throw new Error('Appearance audio autoplay must use its own audioData, loop and volume settings.');
if (attachedForPlay.srcData !== 'data:image/png;base64,IMAGE' || attachedForPlay.srcType !== 'image') throw new Error('Appearance audio playback must not alter its visual image source.');
suite.onPlayStop();
if (!appearancePlayer.paused) throw new Error('Play stop must stop appearance-attached audio.');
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
const playerTwo = { id: 'player-two', nodeType: 'rect', x: 5, y: 5, width: 10, height: 10, vx: 0, vy: 0 };
const colliderTwo = { id: 'player-two-collider', parentId: 'player-two', nodeType: 'box_collider', isTrigger: false };
const rigidBodyTwo = { id: 'player-two-rigidbody', parentId: 'player-two', nodeType: 'rigid_body', bodyType: 'dynamic', enabled: true };
const contactsTwo = suite.resolveTilemapCollisions([playerTwo], [playerTwo, colliderTwo, rigidBodyTwo, wallMap]);
if (contactsTwo < 1) throw new Error('Indexed Tilemap collision lookup missed a valid solid contact.');
const filteredPlayer = { id: 'filtered-player', nodeType: 'rect', x: 4, y: 4, width: 10, height: 10, vx: 10, vy: 10 };
const filteredCollider = { id: 'filtered-collider', parentId: filteredPlayer.id, nodeType: 'box_collider', isTrigger: false, collisionLayer: 'Player', collisionMask: ['Player'] };
const filteredBody = { id: 'filtered-body', parentId: filteredPlayer.id, nodeType: 'rigid_body', bodyType: 'dynamic', enabled: true };
const filteredContacts = suite.resolveTilemapCollisions([filteredPlayer], [filteredPlayer, filteredCollider, filteredBody, wallMap]);
if (filteredContacts !== 0 || filteredPlayer.x !== 4 || filteredPlayer.y !== 4) throw new Error('Tilemap collisions must respect the collider layer mask.');
filteredCollider.collisionMask = ['Environment'];
const allowedContacts = suite.resolveTilemapCollisions([filteredPlayer], [filteredPlayer, filteredCollider, filteredBody, wallMap]);
if (allowedContacts < 1) throw new Error('Tilemap collision must resume when the Environment layer is allowed.');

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
if (suite.getAssets().length !== 1 || suite.getAnimations().length !== 1 || suite.getAnimationStateMachines().length !== 1 || suite.getPrefabs().length !== 1) throw new Error('Engine Suite serialization did not preserve assets, animations and prefabs.');
const projectMatrix = collisionFilter.createMatrix(true);
projectMatrix.Player.Enemy = false;
suite.setCollisionMatrix(projectMatrix);
const collisionSettingsSave = suite.serialize();
if (collisionSettingsSave.settings.physics.collisionMatrix.Player.Enemy !== false || collisionSettingsSave.settings.physics.collisionMatrix.Enemy.Player !== false) throw new Error('Project serialization did not preserve the symmetric collision matrix.');
suite.setCollisionMatrix(null);
suite.load(collisionSettingsSave);
if (collisionFilter.canCollide({ collisionLayer: 'Player' }, { collisionLayer: 'Enemy' }) !== false) throw new Error('Loading a project must restore its collision matrix into the physics filter.');
suite.setCollisionPreset('pve');
if (collisionFilter.canCollide({ collisionLayer: 'PlayerProjectile' }, { collisionLayer: 'Enemy' }) !== true) throw new Error('Engine Suite collision preset application failed.');
if (!source.includes('data-suite-tab="network"') || !source.includes('renderNetworkTab') || !source.includes('network-connect')) throw new Error('Engine Suite must expose the PlumeCore multiplayer connection tab.');
if (!source.includes('network-copy-code') || !source.includes('房間連線碼（建立房間後分享）') || !source.includes('開發者部署')) throw new Error('Multiplayer UI must distinguish the generated room code from developer-hosted server configuration.');
if (!source.includes('pc-network-lobby') || !source.includes('showLobbyUI')) throw new Error('Engine Suite must allow opting into the standard in-game multiplayer lobby.');
if (!source.includes('pc-network-provider') || !source.includes('Supabase Realtime') || !source.includes('Steamworks（Windows EXE）') || !source.includes('pc-network-supabase-url') || !source.includes('pc-network-supabase-key') || !source.includes('pc-network-steam-app-id')) throw new Error('Engine Suite must expose Supabase and Steamworks providers with their connection settings.');
if (!source.includes('pc-network-supabase-access') || !source.includes('network-copy-supabase-sql') || !source.includes('SUPABASE_PRIVATE_RLS_SQL')) throw new Error('Engine Suite must expose the Supabase public/private channel selector and copyable RLS setup.');
if (!source.includes('pc-network-steam-app-id') || !source.includes('pc-network-steam-visibility') || !source.includes('pc-network-steam-max-players')) throw new Error('Engine Suite must expose Steamworks App ID, visibility, and player limit fields.');
if (!source.includes("helper.attach(appearance, { name: asset.name, type: asset.mime, size: asset.size }, asset.data)")) throw new Error('Assigning a library audio asset must attach it to an appearance component.');
if (!source.includes('function renderCollisionPreview') || !source.includes('最終結果：')) throw new Error('Collision Matrix tab must render the live preview result and blocker explanations.');
if (!source.includes('data-collision-preview-layer') || !source.includes('data-collision-preview-mask')) throw new Error('Live preview must allow independent selection of both test layers and masks.');
if (!source.includes('getCollisionPreviewTargets') || !source.includes('data-collision-preview-object') || !source.includes('inspectPair')) throw new Error('Collision preview must be able to inspect real scene colliders.');
context.objects = [{ id: 'touch-tile', name: 'Floor', nodeType: 'tilemap', tilemapData: { collisionLayer: 'Environment', collisionMask: ['Player'] } }, { id: 'touch-player', name: 'Player', nodeType: 'rect' }, { id: 'touch-player-collider', parentId: 'touch-player', name: 'Player Collider', nodeType: 'box_collider', collisionLayer: 'Player', collisionMask: ['Environment'] }];
const previewTargets = suite.getCollisionPreviewTargets();
if (previewTargets.length !== 2 || !previewTargets.some(item => item.id === 'touch-tile') || !previewTargets.some(item => item.id === 'touch-player-collider')) throw new Error('Collision preview must list real Tilemap and collider components.');
if (!collisionFilter.inspectPair(previewTargets.find(item => item.id === 'touch-player-collider').item, previewTargets.find(item => item.id === 'touch-tile').item).allowed) throw new Error('Real object preview must use the actual collider Layer and Mask settings.');
console.log('PASS: Engine Suite assets, background-fitted Tilemap, rectangular tile collision, A* pathfinding, keyframe animation, audio/events, rigid bodies, Prefabs, Action Map, persistent saves, project collision matrix, live pair preview and scene collider selection.');
