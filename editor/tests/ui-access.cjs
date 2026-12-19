const fs=require('node:fs');const vm=require('node:vm');const assert=require('node:assert/strict');
const html=fs.readFileSync('index.html','utf8'),authoring=fs.readFileSync('js/authoring-system.js','utf8'),ui=fs.readFileSync('js/ui-system.js','utf8');
assert.match(html,/<button[^>]+id="openUieditorBtn"[^>]+onclick="openUIEditorForSelection\(\)"/,'toolbar has direct UI editor entry');
assert.match(html,/<div id="uiEditorModal"/,'UI designer modal remains present');
assert.match(html,/<canvas id="uiDesignCanvas"/,'UI designer canvas remains present');
const required=['ui_canvas','ui_panel','ui_scroll_view','ui_text','ui_button','ui_timer','ui_health_bar','ui_random_number','ui_progress_bar','ui_checkbox','ui_slider'];
for(const type of required){assert.ok(authoring.includes(`type:'${type}'`),`Add Component exposes ${type}`);assert.ok(ui.includes(`'${type}'`),`UI runtime supports ${type}`);}
assert.match(html,/<div class="prop-group" id="props-ui-edit-group"/,'UI inspector group remains present');
assert.match(html,/<div id="uiDynamicInspectorFields"/,'dynamic UI inspector fields host exists');
assert.match(html,/<div id="uiEditorInspectorFields"/,'UI designer contains a direct property editor for the selected UI element');
assert.ok(ui.includes('function renderInspector(obj)'), 'UI properties must be rendered into the right Inspector');
assert.ok(ui.includes('renderInspector, focusSelectedInInspector'), 'dynamic UI inspector renderer is exposed to core');
assert.ok(ui.includes("canvas.addEventListener('pointerdown',editorDown)"), 'UI designer supports pointer selection and dragging on mouse and touch devices');
assert.ok(ui.includes("'uiEditorInspectorFields'"), 'UI system renders properties into the UI designer sidebar');
assert.ok(html.includes("addEditorElement('ui_virtual_joystick')"),'UI designer must expose the virtual joystick tool');
assert.ok(html.includes("addEditorElement('ui_scroll_view')"),'UI designer must expose the UI scroll view tool');
assert.ok(html.includes("addEditorElement('ui_touch_button')"),'UI designer must expose the touch button tool');
console.log('PASS: UI 編輯器入口、UI Inspector、UI 畫布與全部 UI 元件均可從介面存取。');
