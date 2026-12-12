const assert = require('node:assert/strict');
const fs = require('node:fs');
const html = fs.readFileSync('index.html', 'utf8');
const core = fs.readFileSync('js/core.js', 'utf8');
const ai = fs.readFileSync('js/plumecore-ai.js', 'utf8');
const css = fs.readFileSync('css/editor.css', 'utf8');

const treeStart = html.indexOf('<div id="object-tree"></div>');
const aiDockStart = html.indexOf('id="plumeAIHierarchyItem"');
const inspectorStart = html.indexOf('<section id="inspector">');
const inspectorAIStart = html.indexOf('id="plumeAIModal" class="plume-ai-inspector"');
assert.ok(treeStart >= 0 && aiDockStart > treeStart && aiDockStart < inspectorStart,
  'PlumeCoreAI dock must be a sibling after the scrolling tree and before the inspector');
assert.ok(inspectorAIStart > inspectorStart, 'AI conversation must be embedded inside the right Inspector');
assert.match(css, /#object-tree\s*\{[^}]*overflow-y:\s*auto/s, 'scene tree must have its own vertical scroll');
assert.match(css, /\.ai-hierarchy-item\s*\{[^}]*flex:\s*none/s, 'AI dock must not shrink with the tree');
assert.match(core, /function selectPlumeCoreAI\(\)/);
assert.match(core, /window\.selectPlumeCoreAI\s*=\s*selectPlumeCoreAI/);
assert.match(ai, /function assertActionPermissions\(/);
assert.match(ai, /previewPatch\(host\.getProjectData\(\), \{ actions: pendingPatch\.actions \}.*getPermissions\(\)\)/,
  'permissions must be rechecked immediately before apply');

const permissions = [
  'readStructure','readScripts','readLowLevelCode','readMaterialsLighting','editProperties','createNodes',
  'deleteNodes','editScripts','editLowLevelCode','editMaterials','editRendering','reparentNodes','operateEngine','readEngineSource','editEngineSource'
];
for (const permission of permissions) {
  assert.ok(html.includes(`data-ai-permission="${permission}"`), `missing permission checkbox: ${permission}`);
}
assert.ok(!html.includes('plume-ai-launch" onclick="PlumeCoreAI.open()'), 'old header AI launcher should be removed');
assert.ok(html.indexOf('js/engine-source-access.js') < html.indexOf('js/core.js'), 'engine source access module must load before core host');
assert.ok(html.includes('id="plumeAIEnginePatch"'), 'engine source diff review panel must exist');
assert.ok(html.includes('id="plumeAIUndoEngineButton"'), 'engine source undo control must exist');
assert.match(ai, /function parseEngineActionDocument\(/);
assert.match(ai, /function applyPendingEnginePatch\(/);
assert.match(ai, /readEngineSource.*editEngineSource/s);
assert.ok(html.includes('id="plumeAIProvider"') && html.includes('value="openai"') && html.includes('value="gemini"') && html.includes('value="openrouter"'), 'Cloud provider choices must be available without Ollama.');
assert.ok(html.includes('id="plumeAILoopbackHelp"'), 'Ollama provider must show browser loopback permission guidance.');
assert.ok(ai.includes("targetAddressSpace = 'loopback'"), 'Browser fetch must declare the loopback address space for local endpoints.');
assert.ok(ai.includes("navigator.permissions.query({ name: 'loopback-network' })"), 'AI connection diagnostics must inspect the Chrome loopback permission.');
assert.ok(ai.includes('OLLAMA_ORIGINS') && ai.includes('回送網路'), 'Ollama diagnostics must explain browser permission and CORS origin requirements.');
assert.ok(html.includes('data-ai-permission="operateEngine"'), 'Direct editor operation permission must be exposed.');
assert.ok(ai.includes('async function requestAgent(') && ai.includes('function executeEngineTool('), 'AI must run actual engine tool calls.');
assert.ok(ai.includes('function_call_output') && ai.includes("role:'tool'"), 'Tool responses must be returned through the provider-specific call loop.');
assert.ok(core.includes('selectNode: id =>') && core.includes('setPlayMode: playing =>') && core.includes('saveProject: () =>'), 'AI host must expose editor selection, Play and save operations.');
console.log('PlumeCoreAI cloud providers, engine tools and permission integration tests passed');
