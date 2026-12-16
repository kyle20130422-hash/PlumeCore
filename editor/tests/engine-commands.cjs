const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const commandSource = fs.readFileSync(__dirname + '/../js/engine-commands.js', 'utf8');
const aiSource = fs.readFileSync(__dirname + '/../js/plumecore-ai.js', 'utf8');
const indexSource = fs.readFileSync(__dirname + '/../index.html', 'utf8');
const cssSource = fs.readFileSync(__dirname + '/../css/editor.css', 'utf8');

new vm.Script(commandSource, { filename: 'engine-commands.js' });
new vm.Script(aiSource, { filename: 'plumecore-ai.js' });

const nodes = [];
let selectedId = null;
let nextId = 10;
let dirtyCount = 0;
const project = { name: 'Command Test', activeRoomId: 'room-a', rooms: [{ id: 'room-a', name: '主場景' }], objects: nodes };
const context = {
  console, Math, Date, Map, Set, Object, String, Number, Array, RegExp, Error, JSON,
  __plumeDebug: {
    getObjects: () => nodes,
    findObject: id => nodes.find(node => String(node.id) === String(id)) || null
  },
  PlumeCoreAIHost: {
    getProjectData: () => ({ ...project, objects: nodes.map(node => ({ ...node })) }),
    getIsPlaying: () => false,
    getEngineInfo: () => ({ nodeTypes: ['rect', 'shape_rect', 'shape_text', 'wasd', 'gravity', 'jump'] }),
    saveProject: () => true
  },
  createNewObject(parentId, nodeType, name, x, y, width, height, color) {
    const node = { id: nextId++, parentId, nodeType, name, x, y, width, height, color, visible: true, locked: false, scriptText: '', commandText: '' };
    nodes.push(node);
    return node;
  },
  selectGameObject(id) { selectedId = id; },
  getSelectedObjectId() { return selectedId; },
  deleteSelectedObject() { const index = nodes.findIndex(node => String(node.id) === String(selectedId)); if (index >= 0) nodes.splice(index, 1); selectedId = null; },
  duplicateSelectedObject() {},
  togglePlay() {},
  resetCamera() {},
  updateEditorCameraZoom() {},
  toggleCameraPanel() {},
  toggleGrid() {},
  togglePhysicsDebug() {},
  markProjectDirty() { dirtyCount++; },
  refreshHierarchy() {},
  renderScene() {},
  log() {},
  PlumeLowCode: { load() {} },
  RoomSystem: {
    activeRoomId: () => 'room-a',
    getRooms: () => [{ id: 'room-a', name: '主場景', loaded: true }],
    switchRoom: id => id === 'room-a',
    loadRoom: () => true,
    unloadRoom: () => true
  },
  PlumeEngineSuite: { getStatistics: () => ({ fps: 60, objects: nodes.length }), findGridPath: () => [{ x: 0, y: 0 }] }
};
context.window = context;
vm.createContext(context);
vm.runInContext(commandSource, context, { filename: 'engine-commands.js' });
const api = context.PlumeEngineCommands;
assert.ok(api, 'one-shot command API is installed');
assert.ok(api.commandNames().includes('node.create'));
assert.ok(api.commandNames().includes('editor.play'));
assert.ok(api.commandNames().includes('3d.inspect'));
assert.ok(!api.commandNames().includes('/move'), 'legacy in-game command syntax is not reused');

assert.throws(() => api.executeInput('not json'), /有效 JSON/);
assert.throws(() => api.executeInput('[]'), /不能使用陣列/);
assert.throws(() => api.executeInput('{"command":"scene.inspect","parameters":{},"batch":[]}'), /不接受欄位/);
assert.throws(() => api.execute('does.not.exist', {}), /未知的引擎操作指令/);
assert.throws(() => api.execute('node.create', { node_type: 'rect', name: 'X', arbitrary: true }), /不接受參數/);

const created = api.executeInput('{"command":"node.create","parameters":{"node_type":"rect","name":"Player","x":40,"y":60,"properties":{"speed":180}}}');
assert.equal(created.ok, true);
assert.equal(created.result.created, true);
const player = nodes[0];
player.scriptText = 'do-not-disclose';
player.material = { model: 'glass', opacity: 0.5 };
assert.equal(player.name, 'Player');
assert.equal(player.x, 40);
assert.equal(player.speed, 180);

const updated = api.execute('node.update', { node_id: player.id, properties: { x: 120, color: '#336699' } }, { source: 'console' });
assert.equal(updated.result.updated, true);
assert.equal(player.x, 120);
assert.equal(player.color, '#336699');
assert.throws(() => api.execute('node.update', { node_id: player.id, properties: { scriptText: 'alert(1)' } }), /不允許/);
assert.throws(() => api.execute('node.update', { node_id: player.id, properties: { x: 'not-a-number' } }), /必須是有限數字/);
assert.throws(() => api.execute('node.update', { node_id: player.id, properties: JSON.parse('{"__proto__":{"polluted":true}}') }), /不允許/);
assert.throws(() => api.execute('node.set_material', { node_id: player.id, material: { model: 'unknown' } }), /不支援的材質模型/);
assert.throws(() => api.execute('node.set_material', { node_id: player.id, material: { constructor: { polluted: true } } }), /不允許/);

const search = api.execute('scene.search', { query: 'player' });
assert.equal(search.result.count, 1);
const inspect = api.execute('node.inspect', { node_id: player.id });
assert.equal(inspect.result.node.name, 'Player');
const scene = api.executeInput('{"command":"scene.inspect","parameters":{}}');
assert.equal(scene.result.node_count, 1);

const staged = [];
const aiOptions = {
  source: 'ai',
  permissions: {
    readStructure: true, operateEngine: true, createNodes: true, editProperties: true,
    deleteNodes: false, reparentNodes: true, editScripts: true, editMaterials: true,
    editRendering: true, editLowLevelCode: true
  },
  stageAction(action) { staged.push(action); return { staged: true, action }; }
};
const privateInspect = api.execute('node.inspect', { node_id: player.id }, { source: 'ai', permissions: { readStructure: true, readScripts: false, readMaterialsLighting: false } });
assert.equal(privateInspect.result.node.scriptText, undefined);
assert.equal(privateInspect.result.node.material, undefined);
assert.equal(privateInspect.result.node.properties.material, undefined);
const beforeAI = nodes.length;
const aiCreate = api.execute('node.create', { node_type: 'rect', name: 'AI Created', properties: { x: 15, y: 25 } }, aiOptions);
assert.equal(aiCreate.result.staged, true);
assert.equal(nodes.length, beforeAI, 'AI node creation must not modify the project before confirmation');
assert.equal(staged[0].type, 'create_node');

api.execute('node.update', { node_id: player.id, properties: { x: 210, y: 90 } }, aiOptions);
assert.equal(nodes[0].x, 120, 'AI property changes stay staged');
assert.equal(staged.at(-2).type, 'set_property');
assert.equal(staged.at(-1).property, 'y');

api.execute('node.set_script', { node_id: player.id, script: 'function onStart() {}' }, aiOptions);
assert.equal(staged.at(-1).type, 'set_node_script');
assert.equal(player.scriptText, 'do-not-disclose', 'AI scripts must remain unchanged until confirmation');
api.execute('project.set_name', { name: 'AI Proposed Name' }, aiOptions);
assert.equal(staged.at(-1).type, 'set_project_name');
assert.throws(() => api.execute('node.delete', { node_id: player.id }, aiOptions), /刪除物件／組件/);
assert.throws(() => api.execute('room.switch', { room_id: 'room-a' }, aiOptions), /僅開放給控制台/);
assert.throws(() => api.execute('node.set_script', { node_id: player.id, script: 'x' }, { source: 'ai', permissions: { editScripts: false }, stageAction() {} }), /修改節點 JS／指令/);

const aiCatalog = api.catalog({ source: 'ai' });
assert.ok(aiCatalog.some(item => item.command === 'node.create'));
assert.ok(!aiCatalog.some(item => item.command === 'room.switch'));
assert.ok(aiCatalog.every(item => item.ai_available));
assert.ok(indexSource.includes('id="console-command-input"'));
assert.ok(indexSource.includes('js/engine-commands.js'));
assert.ok(indexSource.indexOf('js/engine-commands.js') < indexSource.indexOf('js/plumecore-ai.js'), 'command dispatcher loads before AI function tools');
assert.ok(cssSource.includes('#console-command-row'));
assert.ok(cssSource.includes('#console-wrapper { width: 100%; margin-bottom: 0;'), 'console must sit flush above the shared bottom control row');
assert.match(aiSource, /engine_command_catalog/);
assert.match(aiSource, /engine_execute_command/);
assert.ok(dirtyCount >= 2);

console.log('PASS: independent one-shot JSON engine commands, argument/type/material validation, console integration, AI command catalog, permission checks and staged project mutations.');
