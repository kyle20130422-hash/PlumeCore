const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const dispatched = [];
const embeddedCalls = [];
const virtualKeySources = new Map();
const window = {
  RoomSystem: { visible: () => true },
  dispatchEvent(event) { dispatched.push(event); },
  markProjectDirty() {},
  __plumeIsPlaying: () => true,
  PlumeEmbeddedCommands: { run(input, context) { embeddedCalls.push({ input, context }); return { ok: true, completed: 3 }; } },
  PlumeInput: {
    setVirtualKey(key, pressed, source) {
      const sources = virtualKeySources.get(String(key)) || new Set();
      if (pressed) sources.add(String(source)); else sources.delete(String(source));
      if (sources.size) virtualKeySources.set(String(key), sources); else virtualKeySources.delete(String(key));
    },
    clearVirtualInputs() { virtualKeySources.clear(); }
  }
};
class CustomEvent { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } }
const context = { window, CustomEvent, Math, Number, Object, String, Array, Set, Date, document: undefined };
vm.createContext(context);
vm.runInContext(fs.readFileSync(__dirname + '/../js/ui-system.js', 'utf8'), context, { filename: 'ui-system.js' });
const UI = window.PlumeUISystem;
const componentRegistrySource = fs.readFileSync(__dirname + '/../js/component-system.js', 'utf8');
assert.match(componentRegistrySource, /ui_scroll_view: \{ label: 'UI 捲動區域'/, 'generic component registry must include the scroll view');
assert.ok(UI.types.includes('ui_button') && UI.types.includes('ui_timer') && UI.types.includes('ui_health_bar') && UI.types.includes('ui_random_number'), 'required UI types must be registered');
assert.ok(UI.types.includes('ui_checkbox') && UI.types.includes('ui_slider'), 'checkbox and slider UI types must be registered');
assert.ok(UI.types.includes('ui_virtual_joystick') && UI.types.includes('ui_touch_button'), 'mobile joystick and touch button UI types must be registered');
assert.ok(UI.types.includes('ui_scroll_view'), 'scroll view UI type must be registered');
assert.equal(UI.getDefaults('ui_scroll_view').scrollMode, 'both', 'scroll view should default to two-axis automatic overflow');
assert.ok(UI.getEditorFields('ui_scroll_view').some(([key]) => key === 'scrollMode'), 'scroll view Inspector must expose scroll direction');
assert.equal(UI.getDefaults('ui_virtual_joystick').keyLeft, 'A', 'virtual joystick must map its default left direction to A');
assert.equal(UI.getDefaults('ui_virtual_joystick').mobileOnly, false, 'mobile joystick must be visible on desktop preview by default');
assert.equal(UI.getDefaults('ui_touch_button').key, 'Space', 'touch button must output a configurable key');
assert.equal(UI.getDefaults('ui_touch_button').mobileOnly, false, 'touch button must be visible on desktop preview by default');
assert.ok(UI.getEditorFields('ui_virtual_joystick').some(([key]) => key === 'deadZone'), 'joystick Inspector must expose its dead zone');
assert.equal(UI.getDefaults('ui_button').actionValue, 1, 'button action value default must exist');
const heartDefaults = UI.getDefaults('ui_health_bar');
assert.equal(heartDefaults.displayMode, 'bar', 'existing health bars must keep their bar appearance by default');
assert.equal(heartDefaults.heartCount, 10, 'heart mode must default to ten heart units');
assert.ok(UI.getEditorFields('ui_health_bar').some(([key]) => key === 'displayMode'), 'health Inspector must expose bar or heart display mode');
assert.ok(UI.getEditorFields('ui_health_bar').some(([key, , type]) => key === 'heartFullImage' && type === 'image'), 'health Inspector must expose a full-heart image upload');
assert.ok(UI.getEditorFields('ui_health_bar').some(([key, , type]) => key === 'heartEmptyImage' && type === 'image'), 'health Inspector must expose an empty-heart image upload');
assert.equal(UI.getDefaults('ui_button').embeddedCommands, '[]', 'UI buttons should default to an empty embedded command list');
assert.ok(UI.getEditorFields('ui_button').some(([key]) => key === 'embeddedCommands'), 'button Inspector must expose the embedded command JSON field');
assert.ok(UI.getEditorFields('ui_button').find(([key]) => key === 'action')[3].includes('run_embedded_commands'), 'button action list must expose embedded commands');
assert.ok(UI.getEditorFields('ui_slider').some(([key]) => key === 'step'), 'slider Inspector must expose step');

const calls = [];
const ctx = new Proxy({ globalAlpha: 1, fillStyle: '', strokeStyle: '', lineWidth: 1, textAlign: 'left', textBaseline: 'middle', font: '' }, {
  get(target, key) {
    if (key in target) return target[key];
    if (key === 'measureText') return text => ({ width: String(text).length * 8 });
    return (...args) => { calls.push([String(key), ...args]); };
  },
  set(target, key, value) { target[key] = value; return true; }
});
const canvas = { width: 520, height: 340, getBoundingClientRect: () => ({ left: 0, top: 0, width: 520, height: 340 }) };
const root = { id: 'hud', nodeType: 'ui_canvas', name: 'HUD', visible: true, inputEnabled: true, designWidth: 520, designHeight: 340 };
const door = { id: 'door', nodeType: 'rect', name: 'Door', visible: true, x: 0, y: 0, width: 20, height: 20 };
const button = { id: 'button', nodeType: 'ui_button', name: 'ToggleDoor', parentId: 'hud', x: 10, y: 10, width: 100, height: 40, text: '開門', action: 'toggle_visibility', targetName: 'Door', enabled: true };
const embeddedButton = { id: 'embedded', nodeType: 'ui_button', name: 'BuildMap', parentId: 'hud', x: 360, y: 10, width: 130, height: 40, text: '創造地圖', action: 'run_embedded_commands', embeddedCommands: '[{\"command\":\"room.create\",\"parameters\":{}}]', enabled: true };
const checkbox = { id: 'check', nodeType: 'ui_checkbox', name: 'Option', parentId: 'hud', x: 10, y: 60, width: 150, height: 28, label: '啟用選項', checked: false };
const healButton = { id: 'heal', nodeType: 'ui_button', name: 'Heal', parentId: 'hud', x: 230, y: 10, width: 100, height: 40, text: '+10 HP', action: 'increase_value', targetName: 'Player', actionValue: 10, enabled: true };
const slider = { id: 'slider', nodeType: 'ui_slider', name: 'Volume', parentId: 'hud', x: 10, y: 110, width: 200, height: 24, min: 0, max: 100, value: 0, step: 5, showValue: true };
const timer = { id: 'timer', nodeType: 'ui_timer', name: 'Clock', parentId: 'hud', duration: 10, mode: 'countdown', running: true, startOnPlay: true };
const healthBar = { id: 'hpbar', nodeType: 'ui_health_bar', name: 'HP Bar', parentId: 'hud', targetName: 'Player', x: 10, y: 150, width: 180, height: 20, showText: true };
const player = { id: 'player', nodeType: 'rect', name: 'Player', visible: true, x: 0, y: 0, width: 20, height: 20 };
const life = { id: 'life', nodeType: 'life', name: '生命', parentId: 'player', maxHP: 100, currentHP: 42 };
const random = { id: 'random', nodeType: 'ui_random_number', name: 'RNG', parentId: 'hud', min: 2, max: 8, rollOnStart: true, autoRoll: false };
const joystick = { id: 'joystick', nodeType: 'ui_virtual_joystick', name: 'Mobile Move', parentId: 'hud', ...UI.getDefaults('ui_virtual_joystick') };
const touchButton = { id: 'touch-button', nodeType: 'ui_touch_button', name: 'Mobile Jump', parentId: 'hud', ...UI.getDefaults('ui_touch_button') };
const objects = [root, door, button, healButton, embeddedButton, checkbox, slider, timer, healthBar, player, life, random, joystick, touchButton];
UI.render(ctx, canvas, objects, { editMode: false });
assert.equal(UI.handlePointerDown({ pointerId: 20, button: 0, clientX: 80, clientY: 260, preventDefault() {} }, canvas, objects), true, 'default joystick must appear and accept desktop preview pointer input');
UI.handlePointerUp({ pointerId: 20 });
assert.ok(calls.some(call => call[0] === 'fillText'), 'UI canvas must draw text elements');

assert.equal(UI.handleClick({ clientX: 25, clientY: 25 }, canvas, objects), true, 'UI button should receive clicks');
assert.equal(door.visible, false, 'button should execute toggle_visibility on target');
assert.equal(UI.handleClick({ clientX: 250, clientY: 25 }, canvas, objects), true, 'numeric UI button should handle click');
assert.equal(life.currentHP, 52, 'numeric UI button should update the targeted life component');
assert.equal(UI.handleClick({ clientX: 380, clientY: 25 }, canvas, objects), true, 'embedded-command button should receive clicks');
assert.equal(embeddedCalls.length, 1, 'clicking a UI button must invoke the embedded command runner');
assert.equal(embeddedCalls[0].input, embeddedButton.embeddedCommands, 'button should pass its saved JSON sequence');
assert.equal(embeddedCalls[0].context.sourceId, embeddedButton.id, 'button ID should be passed to the runtime runner');
assert.equal(UI.handleClick({ clientX: 20, clientY: 70 }, canvas, objects), true, 'checkbox should receive clicks');
assert.equal(checkbox.checked, true, 'checkbox should toggle');

// Slider drag is converted from screen coordinates to the UI canvas design coordinates.
UI.handlePointerDown({ button: 0, clientX: 20, clientY: 120 }, canvas);
assert.equal(UI.handlePointerMove({ clientX: 160, clientY: 120 }, canvas, objects), true, 'slider drag should be handled');
assert.equal(slider.value, 75, 'slider drag should update and snap to configured step');
UI.handlePointerUp();
UI.handleClick({ clientX: 160, clientY: 120 }, canvas, objects);
assert.equal(slider.value, 75, 'post-drag click must not alter the slider twice');
assert.ok(dispatched.some(event => event.detail?.name === 'UICheckboxChanged'), 'checkbox should publish its UI event');
assert.ok(dispatched.some(event => event.detail?.name === 'UISliderChanged'), 'slider should publish its UI event');

// 虛擬搖桿持續輸出方向按鍵，移動到另一側後會正確切換，放開則清除。
assert.equal(UI.handlePointerDown({ pointerId: 21, button: 0, clientX: 104, clientY: 260, preventDefault() {} }, canvas, objects), true, 'virtual joystick should capture touch pointer');
assert.ok(virtualKeySources.has('D'), 'joystick right direction must hold D');
assert.equal(UI.handlePointerMove({ pointerId: 21, clientX: 56, clientY: 260 }, canvas, objects), true, 'joystick pointer move should update directional input');
assert.ok(virtualKeySources.has('A') && !virtualKeySources.has('D'), 'joystick direction change must release the previous key and press the new key');
assert.equal(UI.handlePointerUp({ pointerId: 21 }), true, 'joystick pointer up should be handled');
assert.equal(virtualKeySources.has('A'), false, 'joystick must release keys when the finger is lifted');

// 觸控按鈕按住輸出 Space，放開會立即歸還按鍵狀態。
assert.equal(UI.handlePointerDown({ pointerId: 22, button: 0, clientX: 454, clientY: 274, preventDefault() {} }, canvas, objects), true, 'touch button should capture pointer');
assert.ok(virtualKeySources.has('Space'), 'touch button must hold its configured key');
assert.equal(touchButton._touchPressCount, 1, 'touch button should render a pressed state while held');
assert.equal(UI.handlePointerUp({ pointerId: 22 }), true, 'touch button pointer up should be handled');
assert.equal(virtualKeySources.has('Space'), false, 'touch button must release its key on pointer up');
assert.equal(touchButton._touchPressCount, 0, 'touch button pressed state should reset on release');
assert.ok(dispatched.some(event => event.detail?.name === 'TouchButtonDown'), 'touch button should publish a pressed event');
assert.ok(dispatched.some(event => event.detail?.name === 'TouchButtonUp'), 'touch button should publish a released event');

UI.resetForPlay(objects);
const before = timer._timerRemaining;
UI.tick(objects, 0.1, true);
assert.ok(timer._timerRemaining < before, 'countdown timer should advance during Play');
const rolled = UI.rollRandom(random);
assert.ok(rolled >= 2 && rolled <= 8, 'random number should respect inclusive min/max bounds');

// 不同螢幕比例使用 contain 等比例縮放，不能把 UI X/Y 分別拉伸。
const wideViewport = UI.computeViewport(1440, 900, 520, 340);
assert.equal(wideViewport.scale, Math.min(1440 / 520, 900 / 340), 'UI must use one uniform scale factor');
assert.ok(wideViewport.offsetX > 0 && wideViewport.offsetY === 0, '16:10-like viewport should center the original UI frame with horizontal letterboxing');
assert.ok(Math.abs((wideViewport.width / wideViewport.height) - (520 / 340)) < 1e-9, 'UI design aspect ratio must remain unchanged');

// 寬螢幕上的 UI 點擊也必須先扣除 letterbox，再轉回設計座標。
const wideCanvas = { width: 1440, height: 900, getBoundingClientRect: () => ({ left: 0, top: 0, width: 1440, height: 900 }) };
const wideDoor = { id: 'wide-door', nodeType: 'rect', name: 'WideDoor', visible: true, x: 0, y: 0, width: 20, height: 20 };
const wideButton = { id: 'wide-button', nodeType: 'ui_button', name: 'WideToggle', parentId: 'hud', x: 10, y: 10, width: 100, height: 40, action: 'toggle_visibility', targetName: 'WideDoor', enabled: true };
const wideObjects = [root, wideDoor, wideButton];
UI.render(ctx, wideCanvas, wideObjects, { editMode: false });
const wideClickX = wideViewport.offsetX + 60 * wideViewport.scale;
const wideClickY = 30 * wideViewport.scale;
assert.equal(UI.handleClick({ clientX: wideClickX, clientY: wideClickY }, wideCanvas, wideObjects), true, 'letterboxed UI button remains clickable at its scaled screen position');
assert.equal(wideDoor.visible, false, 'letterboxed UI click should map back to the correct design-space button');

// Health-bar rendering resolves the target object and its attached life component.
UI.render(ctx, canvas, objects, { editMode: false });
assert.ok(calls.some(call => call[0] === 'fillRect' || call[0] === 'fillText'), 'health bar must render through the runtime UI pass');

// Heart mode uses the same Life component values and falls back to vector hearts when no images are uploaded.
const heartBar = { ...healthBar, id: 'heart-hud', displayMode: 'hearts', heartCount: 10, heartSize: 22, heartGap: 2, heartFullImage: '', heartEmptyImage: '' };
const heartCallsStart = calls.length;
UI.render(ctx, canvas, [root, player, life, heartBar], { editMode: false });
const heartCalls = calls.slice(heartCallsStart);
assert.ok(heartCalls.some(call => call[0] === 'bezierCurveTo'), 'heart mode must draw the built-in heart silhouette without uploaded images');
assert.ok(heartCalls.some(call => call[0] === 'clip'), 'partially filled hearts must be clipped to the current health fraction');
const scrollView = { id: 'scroll-view', nodeType: 'ui_scroll_view', name: 'Scroll View', parentId: 'hud', ...UI.getDefaults('ui_scroll_view'), x: 300, y: 100, width: 100, height: 100 };
const scrollContent = { id: 'scroll-content', nodeType: 'ui_panel', name: 'Long Content', parentId: 'scroll-view', ...UI.getDefaults('ui_panel'), x: 0, y: 0, width: 240, height: 230 };
const scrollObjects = [root, scrollView, scrollContent];
UI.render(ctx, canvas, scrollObjects, { editMode: false });
assert.equal(UI.handleWheel({ clientX: 310, clientY: 110, deltaX: 0, deltaY: 70, shiftKey: false }, canvas, scrollObjects), true, 'wheel input over a scroll view should be consumed');
UI.render(ctx, canvas, scrollObjects, { editMode: false });
assert.equal(UI.handleWheel({ clientX: 310, clientY: 110, deltaX: 0, deltaY: 45, shiftKey: true }, canvas, scrollObjects), true, 'Shift+wheel should scroll horizontally when allowed');
assert.equal(UI.handlePointerDown({ pointerId: 50, pointerType: 'touch', button: 0, clientX: 315, clientY: 120, preventDefault() {} }, canvas, scrollObjects), true, 'touch dragging inside scroll content should be captured');
assert.equal(UI.handlePointerMove({ pointerId: 50, pointerType: 'touch', clientX: 315, clientY: 90 }, canvas, scrollObjects), true, 'touch dragging should update scroll offset');
assert.equal(UI.handlePointerUp({ pointerId: 50 }), true, 'touch scroll should release its pointer');
assert.equal(UI.handleWheel({ clientX: 500, clientY: 300, deltaY: 60 }, canvas, scrollObjects), false, 'wheel input outside scroll views must remain unhandled');
const noOverflowView = { id: 'small-scroll', nodeType: 'ui_scroll_view', parentId: 'hud', ...UI.getDefaults('ui_scroll_view'), x: 300, y: 10, width: 100, height: 80 };
const smallChild = { id: 'small-child', nodeType: 'ui_panel', parentId: 'small-scroll', ...UI.getDefaults('ui_panel'), x: 0, y: 0, width: 40, height: 30 };
const smallObjects = [root, noOverflowView, smallChild];
UI.render(ctx, canvas, smallObjects, { editMode: false });
assert.equal(UI.handleWheel({ clientX: 310, clientY: 20, deltaY: 40 }, canvas, smallObjects), false, 'scrollbars must remain hidden when content fits');
console.log('PASS: UI Canvas、互動、等比例縮放、血量、觸控控制與水平／垂直捲動。');
