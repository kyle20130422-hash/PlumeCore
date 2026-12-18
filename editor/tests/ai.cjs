const assert = require('node:assert/strict');
const AI = require('../js/plumecore-ai.js');

assert.equal(AI.normalizeEndpoint('http://127.0.0.1:11434/v1/chat/completions'), 'http://127.0.0.1:11434/v1/chat/completions');
assert.equal(AI.normalizeEndpoint('http://127.0.0.1:11434/v1'), 'http://127.0.0.1:11434/v1/chat/completions');
assert.equal(AI.normalizeEndpoint('https://example.test'), 'https://example.test/v1/chat/completions');
assert.equal(typeof AI.convertScriptLanguage, 'function', 'PlumeCoreAI must expose its script language conversion method');

const project = {
  name: 'AI 測試專案', version: 9, activeRoomId: 'room-1',
  rooms: [{ id: 'room-1', name: '主場景' }], lowLevelCode: ';:sample',
  renderSettings: { enabled: false, ambientIntensity: 0.3, ambientColor: '#ffffff', shadowsEnabled: true },
  objects: [
    { id: 1, parentId: null, name: '玩家', nodeType: 'rect', x: 10, y: 20, width: 30, height: 40, color: '#ffffff', visible: true, material: { opacity: 1 }, scriptText: '', commandText: '' },
    { id: 2, parentId: 1, name: '移動', nodeType: 'wasd', speed: 200, scriptText: '', commandText: '' }
  ]
};
const info = { nodeTypes: ['rect','wasd','jump','light_point'] };
const context = AI.buildProjectContext(project, 1, info);
assert.match(context.text, /AI 測試專案/);
assert.match(context.text, /玩家/);
assert.equal(context.info.nodeCount, 2);
assert.equal(context.info.selected.id, 1);

const answer = '我會建立一個玩家光源。\n```plumecore-actions\n{"plumecore_actions":[{"type":"set_material","node_id":1,"material":{"opacity":0.6}},{"type":"create_node","node_type":"light_point","name":"玩家光源","parent_id":1,"properties":{"radius":220,"intensity":0.8}}]}\n```';
const doc = AI.parseActionDocument(answer);
assert.equal(doc.actions.length, 2);
const preview = AI.previewPatch(project, doc, info);
assert.equal(preview.count, 2);
assert.equal(preview.project.objects[0].material.opacity, 0.6);
assert.equal(preview.project.objects.length, 3);
assert.equal(preview.project.objects[2].parentId, 1);
assert.equal(project.objects[0].material.opacity, 1, 'preview should not mutate the source project');

assert.throws(() => AI.previewPatch(project, { actions: [{ type: 'delete_node', node_id: 1 }, { type: 'create_node', node_type: 'unknown', name: 'bad' }] }, info, { ...AI.DEFAULT_PERMISSIONS, deleteNodes: true }), /沒有註冊/);
assert.throws(() => AI.previewPatch(project, { actions: [{ type: 'delete_node', node_id: 1 }] }, info), /刪除物件／組件.*未勾選/);
assert.throws(() => AI.previewPatch(project, { actions: [{ type: 'set_property', node_id: 1, property: 'material', value: { opacity: 0.5 } }] }, info, { ...AI.DEFAULT_PERMISSIONS, editMaterials: false }), /修改材質／半透明.*未勾選/);
assert.throws(() => AI.previewPatch(project, { actions: [{ type: 'create_node', node_type: 'light_point', name: '新光源' }] }, info, { ...AI.DEFAULT_PERMISSIONS, editRendering: false }), /修改光影／渲染設定.*未勾選/);
assert.throws(() => AI.previewPatch(project, { actions: [{ type: 'set_property', node_id: 1, property: 'constructor', value: {} }] }, info), /不允許修改欄位/);
assert.throws(() => AI.previewPatch(project, { actions: [{ type: 'reparent_node', node_id: 1, parent_id: 2 }] }, info, { ...AI.DEFAULT_PERMISSIONS, reparentNodes: true }), /循環/);
const deleted = AI.previewPatch(project, { actions: [{ type: 'delete_node', node_id: 1 }] }, info, { ...AI.DEFAULT_PERMISSIONS, deleteNodes: true });
assert.equal(deleted.project.objects.length, 0, 'delete should remove descendants recursively');
const scriptPatch = AI.previewPatch(project, { actions: [{ type: 'set_node_script', node_id: 1, script: 'log("hello")' }] }, info, { ...AI.DEFAULT_PERMISSIONS, editScripts: true });
assert.equal(scriptPatch.project.objects[0].scriptText, 'log("hello")');

const sensitiveProject = { ...project, lowLevelCode: 'SECRET_LOW_LEVEL', objects: [{ ...project.objects[0], scriptText: 'SECRET_SCRIPT', commandText: 'SECRET_COMMAND' }] };
const limitedContext = AI.buildProjectContext(sensitiveProject, 1, info, { ...AI.DEFAULT_PERMISSIONS, readScripts: false, readLowLevelCode: false, readMaterialsLighting: false });
assert.doesNotMatch(limitedContext.text, /SECRET_SCRIPT|SECRET_COMMAND|SECRET_LOW_LEVEL/, 'unchecked read permissions must redact protected project content');
assert.doesNotMatch(limitedContext.text, /\"material\"\s*:|\"renderSettings\"\s*:|\"lightColor\"\s*:/, 'unchecked material/lighting read permission must redact rendering values');
const noStructure = AI.buildProjectContext(sensitiveProject, 1, info, { ...AI.DEFAULT_PERMISSIONS, readStructure: false });
assert.doesNotMatch(noStructure.text, /AI 測試專案|SECRET_SCRIPT/, 'unchecked structure permission must hide scene structure and source project name');


const engineAnswer = '我會先做一個精確修改提案。\n```plumecore-engine-actions\n{"plumecore_engine_actions":[{"type":"edit_engine_file","path":"js/lighting-system.js","replacements":[{"find":"function shade(){ return 1; }","replace":"function shade(){ return 2; }"}]}]}\n```';
const engineDoc = AI.parseEngineActionDocument(engineAnswer);
assert.equal(engineDoc.actions.length, 1);
assert.equal(engineDoc.actions[0].path, 'js/lighting-system.js');
assert.equal(AI.DEFAULT_PERMISSIONS.readEngineSource, false);
assert.equal(AI.DEFAULT_PERMISSIONS.editEngineSource, false);
global.localStorage = { getItem: () => JSON.stringify({ ...AI.DEFAULT_PERMISSIONS, readEngineSource: true, editEngineSource: false }), setItem: () => {} };
global.window = { PlumeCoreAIHost: { previewEngineSourcePatch: () => ({ count: 1, files: [] }) } };
assert.throws(() => AI.previewEngineSourcePatch(engineDoc.actions), /未授權.*修改引擎原始碼/);
global.localStorage = { getItem: () => JSON.stringify({ ...AI.DEFAULT_PERMISSIONS, readEngineSource: true, editEngineSource: true }), setItem: () => {} };
assert.deepEqual(AI.previewEngineSourcePatch(engineDoc.actions), { count: 1, files: [] });
delete global.window;
delete global.localStorage;

// Cloud provider defaults and actual editor tool-call permissions.
assert.equal(AI.loadSavedSettings().provider, 'openai', 'fresh setup must select a cloud provider');
global.localStorage = { getItem: () => JSON.stringify({ endpoint: 'http://127.0.0.1:11434/v1/chat/completions', model: 'qwen2.5-coder:7b' }), setItem: () => {} };
const migratedSettings = AI.loadSavedSettings();
assert.equal(migratedSettings.provider, 'openai', 'a previous Ollama-only setup must migrate to the cloud default');
assert.equal(migratedSettings.endpoint, 'https://api.openai.com/v1/responses');
assert.equal(migratedSettings.model, 'gpt-6.3-astra');
delete global.localStorage;
assert.equal(AI.PROVIDER_PRESETS.openai.apiMode, 'responses');
assert.equal(AI.PROVIDER_PRESETS.openai.endpoint, 'https://api.openai.com/v1/responses');
assert.equal(AI.PROVIDER_PRESETS.gemini.model, 'gemini-3.8-flash');
assert.equal(AI.PROVIDER_PRESETS.openrouter.model, 'openrouter/auto');
assert.equal(AI.PROVIDER_PRESETS.ollama.model, 'qwen3:8b', 'Ollama preset should use the Qwen3 model installed for local testing');
assert.equal(AI.isLoopbackEndpoint('http://127.0.0.1:11434/v1/chat/completions'), true);
assert.equal(AI.isLoopbackEndpoint('http://localhost:11434/v1/chat/completions'), true);
assert.equal(AI.isLoopbackEndpoint('http://[::1]:11434/v1/chat/completions'), true);
assert.equal(AI.isLoopbackEndpoint('https://api.openai.com/v1/responses'), false);
const loopbackFetchOptions = AI.buildBrowserFetchOptions('http://127.0.0.1:11434/v1/chat/completions', { 'Content-Type': 'application/json' }, '{}');
assert.equal(loopbackFetchOptions.mode, 'cors');
assert.equal(loopbackFetchOptions.targetAddressSpace, 'loopback', 'Browser calls to local Ollama must declare loopback address space for Chrome LNA');
const cloudFetchOptions = AI.buildBrowserFetchOptions('https://api.openai.com/v1/responses', {}, '{}');
assert.equal(cloudFetchOptions.targetAddressSpace, undefined, 'Cloud endpoints must not be marked as loopback');
assert.ok(AI.ENGINE_TOOLS.some(tool => tool.name === 'inspect_scene'));
assert.ok(AI.ENGINE_TOOLS.some(tool => tool.name === 'set_play_mode'));

const settings = { ...AI.DEFAULT_PERMISSIONS, operateEngine: false };
let hostReads = 0, selectedNode = null;
global.localStorage = { getItem: () => JSON.stringify(settings), setItem: () => {} };
global.window = { PlumeCoreAIHost: {
  getProjectData: () => { hostReads++; return project; },
  selectNode: id => { selectedNode = id; return id; }
} };
assert.throws(() => AI.executeEngineTool('select_node', { node_id: 1 }, []), /需要先授權.*操作編輯器/);
assert.equal(hostReads, 0, 'denied editor operations must fail before reading project data');

settings.operateEngine = true;
global.localStorage = { getItem: () => JSON.stringify(settings), setItem: () => {} };
const selected = AI.executeEngineTool('select_node', { node_id: 1 }, []);
assert.equal(selected.selected, true);
assert.equal(selectedNode, 1, 'select_node must call the real editor host action');

const staged = [];
const stagedResult = AI.executeEngineTool('set_node_property', { node_id: 1, property: 'x', value: 77 }, staged);
assert.equal(stagedResult.staged, true);
assert.equal(project.objects[0].x, 10, 'engine tool edits must never mutate the live project before user confirmation');
assert.equal(staged.length, 1);
assert.equal(staged[0].value, 77);

settings.readScripts = false;
global.localStorage = { getItem: () => JSON.stringify(settings), setItem: () => {} };
const inspected = AI.executeEngineTool('inspect_node', { node_id: 1 }, []);
assert.equal(inspected.node.scriptText, undefined, 'inspect_node must respect script read permissions');
delete global.window;
delete global.localStorage;

console.log('PlumeCoreAI cloud provider, engine tool execution, permission and proposal tests passed');
