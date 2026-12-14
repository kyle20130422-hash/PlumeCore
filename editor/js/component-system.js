/* PlumeCore 元件登錄表與可擴充的元件執行核心 */
(function (global) {
  'use strict';

  const COLLISION_LAYERS = global.PlumeCollisionFilter?.LAYERS || [
    { id: 'Default', label: '預設' }, { id: 'Player', label: '玩家' }, { id: 'Enemy', label: '敵人' },
    { id: 'PlayerProjectile', label: '玩家子彈' }, { id: 'EnemyProjectile', label: '敵方子彈' },
    { id: 'Environment', label: '環境' }, { id: 'Item', label: '道具' }, { id: 'Sensor', label: '感應器' }
  ];
  const ALL_COLLISION_MASK = COLLISION_LAYERS.map(layer => layer.id);
  const definitions = {
    key_trigger: { label: '按鍵組件', category: '控制', defaults: { key: 'E', action: 'run_script', eventName: 'KeyTriggered', enabled: true } },
    wasd: { label: '移動組件', category: '控制', defaults: { speed: 200, moveLeft: 'A', moveRight: 'D', moveUp: 'W', moveDown: 'S', inputMode: 'topdown' } },
    gravity: { label: '重力組件', category: '物理', defaults: { gravity: 700 } },
    jump: { label: '跳躍組件', category: '物理', defaults: { jumpForce: 350, jumpKeys: 'Space,W,ArrowUp' } },
    gravity_inversion: { label: '重力反轉組件', category: '物理', defaults: { inverted: false, toggleKey: 'G', gravityMultiplier: 1 } },
    life: { label: '生命組件', category: '戰鬥', defaults: { maxHP: 100, currentHP: 100, invincible: false } },
    damage: { label: '傷害組件', category: '戰鬥', defaults: { damage: 10, attackInterval: 0.5, targetName: '' } },
    projectile: { label: '投射物組件', category: '戰鬥', defaults: { speed: 400, damage: 10, lifetime: 3, direction: 'right' } },
    skill: { label: '技能組件', category: '技能', defaults: { skillName: '技能一', actionName: 'Skill1', bindingMode: 'both', keyOverride: 'Q', cooldown: 3, duration: 0, castTime: 0, charges: 1, currentCharges: 1, state: 'ready' } },
    timer: { label: '計時器組件', category: '事件', defaults: { interval: 1, elapsed: 0, repeat: true, running: true, eventName: 'TimerElapsed' } },
    random: { label: '隨機組件', category: '事件', defaults: { min: 0, max: 100, result: 0, rollOnStart: false } },
    trigger_area: { label: '觸發區域組件', category: '事件', defaults: { triggerMode: 'enter', enabled: true, eventName: 'AreaTriggered', collisionLayer: 'Sensor', collisionMask: [...ALL_COLLISION_MASK] } },
    status_effect: { label: '狀態效果組件', category: '效果', defaults: { effect: 'poison', duration: 3, magnitude: 1, stacks: 1, active: false, remaining: 0 } },
    state_machine: { label: '狀態機組件', category: '邏輯', defaults: { state: 'Idle', previousState: '', eventName: 'StateChanged' } },
    object_pool: { label: '物件池組件', category: '管理', defaults: { poolName: 'DefaultPool', capacity: 20 } },
    audio: { label: '音效組件', category: '音訊', defaults: { volume: 1, loop: false, autoplay: false, srcData: '', srcName: '', assetId: '' } },
    rigid_body: { label: '2D 剛體', category: '物理', defaults: { bodyType: 'dynamic', mass: 1, gravityScale: 1, drag: 0.02, friction: 0.12, restitution: 0, velocityX: 0, velocityY: 0, enabled: true } },
    wall_collider: { label: '碰撞箱', category: '物理', defaults: { friction: 0.6, collisionLayer: 'Default', collisionMask: [...ALL_COLLISION_MASK] } },
    char_collider: { label: '角色碰撞箱', category: '物理', defaults: { friction: 0.6, collisionLayer: 'Default', collisionMask: [...ALL_COLLISION_MASK] } },
    box_collider: { label: '盒狀碰撞體', category: '物理', defaults: { isTrigger: false, friction: 0.6, collisionLayer: 'Default', collisionMask: [...ALL_COLLISION_MASK] } },
    room_portal: { label: '房間傳送組件', category: '房間', defaults: { targetRoomId: '', transitionType: 'portal', destinationX: 0, destinationY: 0, preserveVelocity: false } },
    click_teleport: { label: '點擊傳送組件', category: '事件', defaults: { enabled: true, targetName: '', destinationMode: 'position', destinationObjectName: '', destinationRoomId: '', destinationX: 0, destinationY: 0, offsetX: 0, offsetY: 0, preserveVelocity: false } },
    ui_canvas: { label: 'UI 畫布', category: 'UI', defaults: { width: 520, height: 340, designWidth: 520, designHeight: 340, inputEnabled: true, visible: true } },
    ui_panel: { label: 'UI 面板', category: 'UI', defaults: { x: 12, y: 12, width: 180, height: 100, backgroundColor: '#202a36', borderColor: '#63788a', borderWidth: 1, radius: 6, opacity: 0.92, anchor: 'top-left', zIndex: 0 } },
    ui_text: { label: 'UI 文字', category: 'UI', defaults: { x: 20, y: 20, width: 180, height: 30, text: '文字標籤', fontSize: 18, color: '#ffffff', align: 'left', anchor: 'top-left', opacity: 1, zIndex: 10 } },
    ui_button: { label: 'UI 按鈕', category: 'UI', defaults: { x: 20, y: 60, width: 140, height: 38, text: '按鈕', fontSize: 15, backgroundColor: '#176b9d', hoverColor: '#2187bd', textColor: '#ffffff', borderColor: '#5aa6cf', borderWidth: 1, radius: 5, opacity: 1, anchor: 'top-left', enabled: true, action: 'emit_event', eventName: 'UIButtonClicked', targetName: '', actionValue: 1, zIndex: 20 } },
    ui_timer: { label: 'UI 計時器', category: 'UI', defaults: { x: 20, y: 105, width: 160, height: 30, label: '時間', mode: 'countdown', duration: 60, running: true, startOnPlay: true, eventName: 'UITimerFinished', fontSize: 18, color: '#ffffff', anchor: 'top-left', zIndex: 10 } },
    ui_health_bar: { label: 'UI 血條', category: 'UI', defaults: { x: 20, y: 145, width: 190, height: 22, label: 'HP', targetName: 'Player', value: 100, maxValue: 100, showText: true, fillColor: '#39c46a', backgroundColor: '#3b444b', borderColor: '#aab5bd', borderWidth: 1, radius: 3, anchor: 'top-left', zIndex: 10 } },
    ui_random_number: { label: 'UI 隨機數字', category: 'UI', defaults: { x: 20, y: 180, width: 150, height: 30, label: '隨機', min: 1, max: 100, value: 0, rollOnStart: true, autoRoll: false, rollInterval: 1, fontSize: 18, color: '#ffd36a', anchor: 'top-left', zIndex: 10 } },
    ui_progress_bar: { label: 'UI 進度條', category: 'UI', defaults: { x: 20, y: 220, width: 190, height: 18, label: '', value: 35, maxValue: 100, showText: true, fillColor: '#42a5f5', backgroundColor: '#303942', borderColor: '#8b9aa5', borderWidth: 1, radius: 3, anchor: 'top-left', zIndex: 10 } },
    ui_checkbox: { label: 'UI 勾選框', category: 'UI', defaults: { x: 20, y: 255, width: 190, height: 28, label: '勾選項目', checked: false, boxSize: 18, fontSize: 15, color: '#ffffff', accentColor: '#39a7e8', anchor: 'top-left', zIndex: 20, eventName: 'UICheckboxChanged' } },
    ui_slider: { label: 'UI 滑桿', category: 'UI', defaults: { x: 20, y: 290, width: 190, height: 24, label: '數值', min: 0, max: 100, value: 50, step: 1, trackColor: '#3b454d', fillColor: '#42a5f5', thumbColor: '#ffffff', showValue: true, anchor: 'top-left', zIndex: 20, eventName: 'UISliderChanged' } },
    ui_virtual_joystick: { label: '手機虛擬搖桿', category: 'UI', defaults: { x: 24, y: 24, width: 112, height: 112, anchor: 'bottom-left', opacity: 0.76, deadZone: 0.18, keyLeft: 'A', keyRight: 'D', keyUp: 'W', keyDown: 'S', backgroundColor: '#162b39', borderColor: '#9ac9df', borderWidth: 2, knobColor: '#56b6dc', mobileOnly: false, desktopPreview: true, eventName: 'UIJoystick', zIndex: 100 } },
    ui_touch_button: { label: '手機觸控按鈕', category: 'UI', defaults: { x: 28, y: 28, width: 76, height: 76, text: 'A', key: 'Space', fontSize: 24, anchor: 'bottom-right', opacity: 0.82, backgroundColor: '#176b9d', pressedColor: '#2c9eac', textColor: '#ffffff', borderColor: '#9ac9df', borderWidth: 2, radius: 38, mobileOnly: false, desktopPreview: true, enabled: true, eventName: 'TouchButton', zIndex: 110 } }
  };

  const fieldSchema = {
    key_trigger: [['key', '觸發按鍵', 'text'], ['action', '觸發效果', 'select', ['run_script', 'toggle_visibility', 'show', 'hide', 'emit_event']], ['eventName', '事件名稱', 'text'], ['enabled', '啟用', 'checkbox']],
    wasd: [
      ['speed', '移動速度', 'number'], ['moveLeft', '左移按鍵', 'text'], ['moveRight', '右移按鍵', 'text'],
      ['moveUp', '上移按鍵', 'text'], ['moveDown', '下移按鍵', 'text'],
      ['inputMode', '移動模式', 'select', ['topdown', 'platform']]
    ],
    gravity: [['gravity', '重力加速度', 'number']],
    jump: [['jumpForce', '跳躍力度', 'number'], ['jumpKeys', '跳躍按鍵（逗號分隔）', 'text']],
    gravity_inversion: [['inverted', '目前反轉', 'checkbox'], ['toggleKey', '切換按鍵', 'text'], ['gravityMultiplier', '倍率', 'number']],
    life: [['maxHP', '最大生命', 'number'], ['currentHP', '目前生命', 'number'], ['invincible', '無敵', 'checkbox']],
    damage: [['damage', '傷害值', 'number'], ['attackInterval', '攻擊間隔（秒）', 'number'], ['targetName', '目標名稱', 'text']],
    projectile: [['speed', '飛行速度', 'number'], ['damage', '傷害', 'number'], ['lifetime', '存活時間（秒）', 'number'], ['direction', '方向', 'select', ['right', 'left', 'up', 'down', 'target']]],
    skill: [['skillName', '技能名稱', 'text'], ['actionName', 'Action Map 動作', 'text'], ['bindingMode', '按鍵來源', 'select', ['action', 'override', 'both']], ['keyOverride', '獨立按鍵', 'text'], ['cooldown', '冷卻時間（秒）', 'number'], ['castTime', '施放時間（秒）', 'number'], ['duration', '持續時間（秒）', 'number'], ['charges', '最大充能', 'number']],
    timer: [['interval', '間隔（秒）', 'number'], ['repeat', '重複', 'checkbox'], ['running', '啟動', 'checkbox'], ['eventName', '事件名稱', 'text']],
    random: [['min', '最小值', 'number'], ['max', '最大值', 'number'], ['rollOnStart', '開始時抽取', 'checkbox']],
    trigger_area: [['triggerMode', '觸發方式', 'select', ['enter', 'exit', 'stay']], ['enabled', '啟用', 'checkbox'], ['eventName', '事件名稱', 'text'], ['collisionLayer', '碰撞圖層', 'select', COLLISION_LAYERS.map(layer => layer.id)]],
    status_effect: [['effect', '效果類型', 'select', ['poison', 'burn', 'freeze', 'stun', 'slow', 'haste', 'shield', 'regen']], ['duration', '持續時間（秒）', 'number'], ['magnitude', '效果強度', 'number'], ['stacks', '層數', 'number']],
    state_machine: [['state', '目前狀態', 'text'], ['eventName', '狀態變更事件', 'text']],
    object_pool: [['poolName', '物件池名稱', 'text'], ['capacity', '容量', 'number']],
    audio: [['volume', '音量', 'number'], ['loop', '循環播放', 'checkbox'], ['autoplay', '自動播放', 'checkbox']],
    rigid_body: [['bodyType', '剛體類型', 'select', ['dynamic', 'static', 'kinematic']], ['mass', '質量', 'number'], ['gravityScale', '重力倍率', 'number'], ['drag', '阻尼', 'number'], ['friction', '摩擦力', 'number'], ['restitution', '彈性', 'number'], ['enabled', '啟用', 'checkbox']],
    wall_collider: [['isTrigger', '僅觸發、不阻擋', 'checkbox'], ['friction', '表面摩擦力', 'number'], ['collisionLayer', '碰撞圖層', 'select', COLLISION_LAYERS.map(layer => layer.id)]],
    char_collider: [['isTrigger', '僅觸發、不阻擋', 'checkbox'], ['friction', '表面摩擦力', 'number'], ['collisionLayer', '碰撞圖層', 'select', COLLISION_LAYERS.map(layer => layer.id)]],
    box_collider: [['isTrigger', '僅觸發、不阻擋', 'checkbox'], ['friction', '表面摩擦力', 'number'], ['collisionLayer', '碰撞圖層', 'select', COLLISION_LAYERS.map(layer => layer.id)]],
    room_portal: [['targetRoomId', '目標房間', 'room'], ['transitionType', '轉換方式', 'select', ['portal', 'seamless']], ['destinationX', '抵達 X', 'number'], ['destinationY', '抵達 Y', 'number'], ['preserveVelocity', '保留傳送前速度', 'checkbox']],
    click_teleport: [['enabled', '啟用點擊傳送', 'checkbox'], ['targetName', '要傳送的玩家', 'object'], ['destinationMode', '目的地類型', 'select', ['position', 'object']], ['destinationObjectName', '目的物件', 'object'], ['destinationRoomId', '座標目的房間', 'room'], ['destinationX', '抵達 X', 'number'], ['destinationY', '抵達 Y', 'number'], ['offsetX', '額外 X 偏移', 'number'], ['offsetY', '額外 Y 偏移', 'number'], ['preserveVelocity', '保留傳送前速度', 'checkbox']],
    ui_canvas: [['designWidth','設計寬度','number'],['designHeight','設計高度','number'],['inputEnabled','接收 UI 點擊','checkbox'],['visible','顯示 UI','checkbox']],
    ui_panel: [['x','X','number'],['y','Y','number'],['width','寬度','number'],['height','高度','number'],['backgroundColor','背景色','color'],['borderColor','邊框色','color'],['borderWidth','邊框寬度','number'],['radius','圓角','number'],['opacity','不透明度','number'],['anchor','錨點','select',['top-left','top-center','top-right','center-left','center','center-right','bottom-left','bottom-center','bottom-right']]],
    ui_text: [['x','X','number'],['y','Y','number'],['width','寬度','number'],['height','高度','number'],['text','文字','text'],['fontSize','字體大小','number'],['color','文字顏色','color'],['align','對齊','select',['left','center','right']],['anchor','錨點','select',['top-left','top-center','top-right','center','bottom-left','bottom-center','bottom-right']]],
    ui_button: [['x','X','number'],['y','Y','number'],['width','寬度','number'],['height','高度','number'],['text','按鈕文字','text'],['fontSize','字體大小','number'],['backgroundColor','按鈕色','color'],['textColor','文字色','color'],['action','點擊動作','select',['emit_event','toggle_visibility','show','hide','roll_random','start_timer','stop_timer','reset_timer','set_value','increase_value','decrease_value']],['eventName','事件名稱','text'],['targetName','目標物件名稱','text'],['actionValue','動作數值','number'],['anchor','錨點','select',['top-left','top-center','top-right','center','bottom-left','bottom-center','bottom-right']],['enabled','啟用','checkbox']],
    ui_timer: [['x','X','number'],['y','Y','number'],['width','寬度','number'],['height','高度','number'],['label','標籤','text'],['mode','模式','select',['countdown','stopwatch']],['duration','秒數','number'],['running','啟動','checkbox'],['startOnPlay','開始遊戲時啟動','checkbox'],['eventName','結束事件','text'],['fontSize','字體大小','number'],['color','顏色','color']],
    ui_health_bar: [['x','X','number'],['y','Y','number'],['width','寬度','number'],['height','高度','number'],['label','標籤','text'],['targetName','目標物件名稱','text'],['value','手動數值','number'],['maxValue','最大值','number'],['showText','顯示數值','checkbox'],['fillColor','血條顏色','color'],['backgroundColor','背景色','color']],
    ui_random_number: [['x','X','number'],['y','Y','number'],['width','寬度','number'],['height','高度','number'],['label','標籤','text'],['min','最小值','number'],['max','最大值','number'],['rollOnStart','開始時抽取','checkbox'],['autoRoll','自動重抽','checkbox'],['rollInterval','重抽間隔','number'],['fontSize','字體大小','number'],['color','顏色','color']],
    ui_progress_bar: [['x','X','number'],['y','Y','number'],['width','寬度','number'],['height','高度','number'],['label','標籤','text'],['value','目前數值','number'],['maxValue','最大值','number'],['showText','顯示數值','checkbox'],['fillColor','填充色','color'],['backgroundColor','背景色','color']],
    ui_checkbox: [['x','X','number'],['y','Y','number'],['width','寬度','number'],['height','高度','number'],['label','文字','text'],['checked','預設勾選','checkbox'],['boxSize','勾選框大小','number'],['fontSize','字體大小','number'],['color','文字顏色','color'],['accentColor','勾選顏色','color'],['eventName','事件名稱','text']],
    ui_slider: [['x','X','number'],['y','Y','number'],['width','寬度','number'],['height','高度','number'],['label','標籤','text'],['min','最小值','number'],['max','最大值','number'],['value','目前數值','number'],['step','每次變化','number'],['showValue','顯示數值','checkbox'],['trackColor','軌道顏色','color'],['fillColor','填充顏色','color'],['thumbColor','滑塊顏色','color'],['eventName','事件名稱','text']],
    ui_virtual_joystick: [['x','X','number'],['y','Y','number'],['width','寬度','number'],['height','高度','number'],['deadZone','死區比例','number'],['keyLeft','左移按鍵','text'],['keyRight','右移按鍵','text'],['keyUp','上移按鍵','text'],['keyDown','下移按鍵','text'],['mobileOnly','僅觸控裝置顯示','checkbox']],
    ui_touch_button: [['x','X','number'],['y','Y','number'],['width','寬度','number'],['height','高度','number'],['text','按鈕文字','text'],['key','輸出按鍵','text'],['fontSize','字體大小','number'],['mobileOnly','僅觸控裝置顯示','checkbox'],['enabled','啟用','checkbox'],['eventName','事件名稱前綴','text']]
  };

  const actionMap = { Skill1: 'Q', Skill2: 'E', Skill3: 'R', Skill4: 'F', Interact: 'E', Dash: 'Shift' };
  const events = new Set();
  const claimedKeys = new Map();
  const normalizeKey = key => String(key || '').trim().toLowerCase() === 'space' ? ' ' : String(key || '').trim().toLowerCase();
  function isKeyClaimed(parentId, key) { return !!claimedKeys.get(String(parentId))?.has(normalizeKey(key)); }

  function createDefaults(type, raw = {}) {
    const def = definitions[type];
    return def ? { ...def.defaults, ...raw } : {};
  }
  function label(type) { return definitions[type]?.label || type; }
  function has(type) { return !!definitions[type]; }
  function getFields(type) { return fieldSchema[type] || []; }
  function renderInspector(obj) {
    const group = document.getElementById('props-extension-group');
    const title = document.getElementById('extensionComponentTitle');
    const fields = document.getElementById('extensionComponentFields');
    if (!group || !fields) return;
    if (global.PlumeUISystem?.isUIObject(obj)) { group.style.display = 'none'; fields.replaceChildren(); return; }
    if (!has(obj.nodeType)) { group.style.display = 'none'; return; }
    group.style.display = 'flex'; title.textContent = `${label(obj.nodeType)}設定`;
    fields.innerHTML = '';
    for (const field of getFields(obj.nodeType)) {
      const [key, labelText, type, options] = field;
      const row = document.createElement('div'); row.className = 'prop-row';
      const labelEl = document.createElement('label'); labelEl.textContent = labelText;
      let input;
      if (type === 'select' || type === 'room' || type === 'object') {
        input = document.createElement('select');
        if (type === 'room') {
          const empty = document.createElement('option'); empty.value = ''; empty.textContent = '使用目前房間'; input.appendChild(empty);
          const rooms = typeof RoomSystem !== 'undefined' ? RoomSystem.getRooms() : [];
          rooms.forEach(room => { const op = document.createElement('option'); op.value = room.id; op.textContent = room.name; input.appendChild(op); });
        } else if (type === 'object') {
          const empty = document.createElement('option'); empty.value = ''; empty.textContent = key === 'targetName' ? '自動尋找 Player' : '不指定（使用座標）'; input.appendChild(empty);
          const choices = Array.isArray(gameObjects) ? gameObjects.filter(item => item.parentId == null && item.nodeType === 'rect') : [];
          choices.forEach(item => { const op = document.createElement('option'); op.value = item.name || ''; op.textContent = (item.name || '未命名') + (item.objectType === 'Player' ? '（Player）' : ''); input.appendChild(op); });
        } else {
          const translated = obj.nodeType === 'key_trigger' && key === 'action' ? {
            run_script: '執行父節點 JS', toggle_visibility: '切換顯示／隱藏',
            show: '顯示父節點', hide: '隱藏父節點', emit_event: '發出事件'
          } : null;
          options.forEach(value => {
            const op = document.createElement('option'); op.value = value;
            op.textContent = key === 'collisionLayer' ? (COLLISION_LAYERS.find(layer => layer.id === value)?.label || value) : (translated?.[value] || value);
            input.appendChild(op);
          });
        }
      } else {
        input = document.createElement('input'); input.type = type;
      }
      input.value = obj[key] ?? (type === 'checkbox' ? '' : '');
      if (type === 'number' && key === 'friction') {
        input.min = '0'; input.max = '2.5'; input.step = '0.05';
        input.title = '0 = 光滑易滑動；數值越高，接觸抓地力越強（0～2.5）。';
      }
      if (type === 'checkbox') input.checked = !!obj[key];
      input.dataset.componentField = key;
      input.onchange = () => updateField(obj, key, type, input.value, input.checked);
      input.oninput = type === 'text' || type === 'number' ? input.onchange : null;
      row.append(labelEl, input); fields.appendChild(row);
    }
    if (obj.nodeType === 'audio') {
      const panel = document.createElement('div');
      panel.className = 'prop-row audio-upload-panel';
      panel.style.cssText = 'display:flex;flex-direction:column;align-items:stretch;gap:7px;padding:9px 0;border-top:1px solid #303b47;';
      const heading = document.createElement('label');
      heading.textContent = '音效檔案';
      const status = document.createElement('div');
      status.className = 'hint';
      status.style.cssText = 'overflow-wrap:anywhere;';
      const fileInput = document.createElement('input');
      fileInput.type = 'file';
      fileInput.accept = 'audio/*,.mp3,.wav,.ogg,.m4a,.aac,.flac,.opus';
      fileInput.hidden = true;
      const controls = document.createElement('div');
      controls.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;';
      const uploadButton = document.createElement('button');
      uploadButton.type = 'button';
      uploadButton.className = 'btn-file';
      uploadButton.textContent = '📁 上傳音效';
      uploadButton.onclick = () => fileInput.click();
      const previewButton = document.createElement('button');
      previewButton.type = 'button';
      previewButton.className = 'btn-file';
      previewButton.textContent = '▶ 試播';
      const stopButton = document.createElement('button');
      stopButton.type = 'button';
      stopButton.className = 'btn-file';
      stopButton.textContent = '■ 停止試播';
      const clearButton = document.createElement('button');
      clearButton.type = 'button';
      clearButton.className = 'btn-file';
      clearButton.textContent = '移除音效';
      const previewKey = 'plume-audio-inspector-' + String(obj.id || 'selected');
      const hasSource = () => !!(obj.assetId || obj.srcData);
      const syncAudioStatus = () => {
        if (obj.srcName) status.textContent = '已上傳：' + obj.srcName;
        else if (obj.assetId) status.textContent = '已連結資源庫音效（' + String(obj.assetId) + '）';
        else if (obj.srcData) status.textContent = '已載入音效檔案';
        else status.textContent = '尚未上傳音效。支援 MP3、WAV、OGG、M4A、AAC、FLAC、OPUS；單檔上限 20 MB。';
        previewButton.disabled = !hasSource();
        stopButton.disabled = !hasSource();
        clearButton.disabled = !hasSource();
      };
      previewButton.onclick = () => {
        if (!hasSource()) return;
        try {
          if (!global.PlumeAudio?.play) throw new Error('音訊播放模組尚未載入。');
          global.PlumeAudio.play(obj.assetId || obj.srcData, {
            volume: Math.max(0, Math.min(1, Number(obj.volume) || 0)),
            loop: false,
            key: previewKey
          });
        } catch (error) {
          if (typeof global.alert === 'function') global.alert('音效試播失敗：' + error.message);
        }
      };
      stopButton.onclick = () => global.PlumeAudio?.stop?.(previewKey);
      clearButton.onclick = () => {
        global.PlumeAudio?.stop?.(previewKey);
        obj.srcData = '';
        obj.srcName = '';
        obj.assetId = '';
        syncAudioStatus();
        if (typeof global.markProjectDirty === 'function') global.markProjectDirty();
        if (typeof renderScene === 'function') renderScene();
      };
      fileInput.onchange = event => {
        const file = event?.target?.files?.[0];
        if (event?.target) event.target.value = '';
        if (!file) return;
        const validAudio = String(file.type || '').toLowerCase().startsWith('audio/')
          || /\.(mp3|wav|ogg|m4a|aac|flac|opus)$/i.test(String(file.name || ''));
        if (!validAudio) {
          if (typeof global.alert === 'function') global.alert('請選擇支援的音訊檔案。');
          return;
        }
        if (Number(file.size) > 20 * 1024 * 1024) {
          if (typeof global.alert === 'function') global.alert('單一音效檔案不可超過 20 MB。');
          return;
        }
        const reader = new FileReader();
        reader.onload = () => {
          let data = String(reader.result || '');
          if (data.startsWith('data:application/octet-stream')) {
            const extension = String(file.name || '').split('.').pop().toLowerCase();
            const inferredMime = {
              mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4',
              aac: 'audio/aac', flac: 'audio/flac', opus: 'audio/ogg'
            }[extension];
            if (inferredMime) data = data.replace(/^data:application\\/octet-stream/, 'data:' + inferredMime);
          }
          if (!data.startsWith('data:audio/')) {
            if (typeof global.alert === 'function') global.alert('音效檔案讀取結果無效。');
            return;
          }
          global.PlumeAudio?.stop?.(previewKey);
          obj.srcData = data;
          obj.srcName = String(file.name || 'audio');
          obj.assetId = '';
          syncAudioStatus();
          if (typeof global.markProjectDirty === 'function') global.markProjectDirty();
          if (typeof renderScene === 'function') renderScene();
          if (typeof global.log === 'function') global.log('已載入音效檔案：' + obj.srcName, 'sys');
        };
        reader.onerror = () => {
          if (typeof global.alert === 'function') global.alert('無法讀取音效檔案。');
        };
        reader.readAsDataURL(file);
      };
      controls.append(uploadButton, previewButton, stopButton, clearButton);
      panel.append(heading, controls, status, fileInput);
      fields.appendChild(panel);
      syncAudioStatus();
    }

    if (['wall_collider', 'char_collider', 'box_collider', 'trigger_area'].includes(obj.nodeType)) {
      const maskGroup = document.createElement('div');
      maskGroup.className = 'prop-row';
      maskGroup.style.cssText = 'display:block;padding:7px 0;border-top:1px solid #303b47;';
      const titleEl = document.createElement('label');
      titleEl.textContent = '允許碰撞的圖層（Mask）';
      maskGroup.appendChild(titleEl);
      const selectedMask = new Set(global.PlumeCollisionFilter?.normalizeMask(obj.collisionMask) || (Array.isArray(obj.collisionMask) ? obj.collisionMask : ALL_COLLISION_MASK));
      const grid = document.createElement('div');
      grid.style.cssText = 'display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px 10px;margin-top:7px;';
      COLLISION_LAYERS.forEach(layer => {
        const labelEl = document.createElement('label');
        labelEl.style.cssText = 'display:flex;align-items:center;gap:6px;font-size:12px;';
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.checked = selectedMask.has(layer.id);
        checkbox.dataset.collisionMaskLayer = layer.id;
        checkbox.onchange = () => {
          const next = [...grid.querySelectorAll('input[data-collision-mask-layer]:checked')].map(input => input.dataset.collisionMaskLayer);
          updateField(obj, 'collisionMask', 'array', next, false);
        };
        const caption = document.createElement('span');
        caption.textContent = layer.label;
        labelEl.append(checkbox, caption);
        grid.appendChild(labelEl);
      });
      maskGroup.appendChild(grid);
      const note = document.createElement('div');
      note.className = 'hint';
      note.textContent = '只有雙方 Mask 都允許對方 Layer，才會發生碰撞。取消全部代表不與任何圖層互動。舊專案預設全部允許。';
      maskGroup.appendChild(note);
      fields.appendChild(maskGroup);
      if (['wall_collider', 'char_collider', 'box_collider'].includes(obj.nodeType)) {
        const frictionNote = document.createElement('div'); frictionNote.className = 'hint';
        frictionNote.textContent = '摩擦係數 0～2.5；數值越高越不易打滑。接觸時會與另一側碰撞箱合併計算，坡面會依摩擦力保持貼合，並保留角色輸入的移動方向。';
        fields.appendChild(frictionNote);
      }
    }
    if (obj.nodeType === 'click_teleport') {
      const note = document.createElement('div'); note.className = 'hint';
      note.textContent = obj.destinationMode === 'object'
        ? '點擊父物件時，將指定 Player 傳送到目的物件左上角，再套用額外偏移。目的物件所在房間會自動作為目的房間。'
        : '點擊父物件時，將指定 Player 傳送到所選房間的 X/Y 座標；未指定房間時使用玩家目前房間。空白玩家欄位會自動尋找物件定義為 Player 的主物件。';
      fields.appendChild(note);
    }
    if (obj.nodeType === 'room_portal') {
      const note = document.createElement('div'); note.className = 'hint';
      const targetRoom = typeof RoomSystem !== 'undefined' ? RoomSystem.getRoom(obj.targetRoomId) : null;
      if (!targetRoom) {
        note.textContent = obj.targetRoomId
          ? '目標房間 ID 不存在，請重新選擇目標房間。'
          : '先選擇目標房間，再設定抵達座標。抵達 X/Y 是角色左上角在目標房間內的座標。';
        note.style.color = '#e7b86a';
      } else {
        note.textContent = `抵達「${targetRoom.name}」的房間內座標 (${Number(obj.destinationX) || 0}, ${Number(obj.destinationY) || 0})；預設清除傳送前速度，避免慣性把角色推離落點。`;
      }
      fields.appendChild(note);
    }
  }
  function updateField(obj, key, type, value, checked) {
    obj[key] = type === 'checkbox' ? checked : type === 'number' ? Number(value) : value;
    if (global.PlumePriority) global.PlumePriority.clearConflicts('組件設定已修改');
    if (obj.nodeType === 'life') obj.currentHP = Math.max(0, Math.min(Number(obj.maxHP) || 1, Number(obj.currentHP) || 0));
    if (obj.nodeType === 'random') obj.result = Math.floor(Math.random() * (Number(obj.max) - Number(obj.min) + 1)) + Number(obj.min);
    if (typeof renderScene === 'function') renderScene();
    if (typeof markProjectDirty === 'function') markProjectDirty();
  }

  function parentOf(component) { return component && component.parentId != null ? findObject(component.parentId) : null; }

  // 這個預掃描必須在底層代碼與一般指令執行之前完成，才能讓按鍵組件真正取得優先權。
  function prepareKeyClaims() {
    claimedKeys.clear();
    const visibleObjects = typeof RoomSystem !== 'undefined' ? RoomSystem.visibleObjects(gameObjects) : gameObjects;
    const objects = global.PlumeWorldStreaming?.filterSimulationObjects?.(visibleObjects) || visibleObjects;
    for (const comp of objects) {
      if (comp.nodeType !== 'key_trigger' || comp.enabled === false) continue;
      const parent = parentOf(comp);
      if (!parent) continue;
      const key = String(comp.key || 'E').trim();
      if (!global.PlumeInput?.isKeyPressed(key)) continue;
      const id = String(parent.id);
      if (!claimedKeys.has(id)) claimedKeys.set(id, new Set());
      claimedKeys.get(id).add(normalizeKey(key));
    }
  }

  function tick(delta) {
    events.clear();
    prepareKeyClaims();
    const visibleObjects = typeof RoomSystem !== 'undefined' ? RoomSystem.visibleObjects(gameObjects) : gameObjects;
    const objects = global.PlumeWorldStreaming?.filterSimulationObjects?.(visibleObjects) || visibleObjects;

    // 按鍵組件先行取得按鍵所有權，因此同一按鍵不會再觸發父節點的低優先度按鍵效果。
    for (const comp of objects) {
      if (comp.nodeType !== 'key_trigger' || comp.enabled === false) continue;
      const parent = parentOf(comp);
      if (!parent) continue;
      const key = String(comp.key || 'E').trim();
      const pressed = !!global.PlumeInput?.isKeyPressed(key);
      if (pressed && !comp._wasPressed) {
        const action = comp.action || 'run_script';
        if (action === 'run_script' && typeof global.__plumeTriggerNodeScript === 'function') global.__plumeTriggerNodeScript(parent.id);
        else if (action === 'toggle_visibility') parent.visible = !parent.visible;
        else if (action === 'show') parent.visible = true;
        else if (action === 'hide') parent.visible = false;
        events.add(comp.eventName || 'KeyTriggered');
        if (typeof global.markProjectDirty === 'function') global.markProjectDirty();
      }
      comp._wasPressed = pressed;
    }

    for (const comp of objects) {
      const parent = parentOf(comp);
      if (comp.nodeType === 'timer') {
        if (!comp.running) continue;
        comp.elapsed = (comp.elapsed || 0) + delta;
        if (comp.elapsed >= Math.max(0.01, Number(comp.interval) || 1)) {
          comp.elapsed = comp.repeat ? comp.elapsed % Math.max(0.01, Number(comp.interval) || 1) : 0;
          events.add(comp.eventName || 'TimerElapsed');
          comp.lastTriggered = true;
          if (!comp.repeat) comp.running = false;
        } else comp.lastTriggered = false;
      }
      if (comp.nodeType === 'random' && comp.rollOnStart && !comp._rolled) {
        comp.result = Math.floor(Math.random() * (Number(comp.max) - Number(comp.min) + 1)) + Number(comp.min);
        comp._rolled = true;
      }
      if (comp.nodeType === 'trigger_area') {
        const area = parent;
        const candidates = objects.filter(other => other.parentId == null && other.id !== area?.id && other.id !== comp.id && other.objectType !== 'Trigger');
        const nowInside = new Set();
        if (area && comp.enabled) {
          const areaPolygon = global.getCollisionPolygon?.(area);
          for (const other of candidates) {
            const otherCollider = getChildren(other.id).find(item => ['wall_collider', 'char_collider', 'box_collider'].includes(item.nodeType)) || other;
            if (global.PlumeCollisionFilter && !global.PlumeCollisionFilter.canCollide(comp, otherCollider)) continue;
            let overlap = false;
            const otherPolygon = global.getCollisionPolygon?.(other);
            if (areaPolygon?.length >= 3 && otherPolygon?.length >= 3 && global.PlumeShapeGeometry?.sat) {
              overlap = !!global.PlumeShapeGeometry.sat(areaPolygon, otherPolygon);
            } else {
              const areaPos = typeof getGlobalPos === 'function' ? getGlobalPos(area) : area;
              const pos = typeof getGlobalPos === 'function' ? getGlobalPos(other) : other;
              overlap = pos.x < areaPos.x + area.width && pos.x + other.width > areaPos.x &&
                pos.y < areaPos.y + area.height && pos.y + other.height > areaPos.y;
            }
            if (overlap) {
              nowInside.add(String(other.id));
              global.PlumeContactEvents?.record({
                aId: area.id, bId: other.id,
                aName: area.name, bName: other.name,
                source: 'trigger_area', channelId: comp.id,
                sensor: true, wallContact: false,
                eventName: comp.eventName || 'AreaTriggered'
              });
            }
          }
        }
        const previous = new Set(comp._insideIds || []);
        const mode = comp.triggerMode || 'enter';
        const fired = mode === 'enter' ? [...nowInside].some(id => !previous.has(id)) :
          mode === 'exit' ? [...previous].some(id => !nowInside.has(id)) : nowInside.size > 0;
        comp.lastTriggered = !!fired;
        comp._insideIds = [...nowInside];
        if (fired) events.add(comp.eventName || 'AreaTriggered');
      }
      if (comp.nodeType === 'skill') {
        comp.cooldownRemaining = Math.max(0, (comp.cooldownRemaining || 0) - delta);
        comp.castRemaining = Math.max(0, (comp.castRemaining || 0) - delta);
        if (comp.state === 'active' && comp.duration > 0) {
          comp.activeRemaining = Math.max(0, (comp.activeRemaining || 0) - delta);
          if (comp.activeRemaining <= 0) comp.state = 'cooldown';
        }
        if (comp.state === 'cooldown' && comp.cooldownRemaining <= 0) {
          const maxCharges = Math.max(1, Number(comp.charges) || 1);
          comp.currentCharges = Math.min(maxCharges, Number(comp.currentCharges) + 1);
          comp.state = comp.currentCharges > 0 ? 'ready' : 'cooldown';
        }
        const actionKey = actionMap[comp.actionName] || '';
        const keysToCheck = [];
        if (comp.bindingMode === 'action' || comp.bindingMode === 'both') if (actionKey) keysToCheck.push(actionKey);
        if (comp.bindingMode === 'override' || comp.bindingMode === 'both') if (comp.keyOverride) keysToCheck.push(comp.keyOverride);
        const pressed = keysToCheck.some(k => !isKeyClaimed(comp.parentId, k) && global.PlumeCommands.evaluateTrigger(k));
        if (pressed && !comp._wasPressed && comp.state === 'ready') {
          comp.state = 'casting'; comp.castRemaining = Number(comp.castTime) || 0;
          if (comp.castRemaining <= 0) activateSkill(comp);
        }
        if (comp.state === 'casting' && comp.castRemaining <= 0) activateSkill(comp);
        comp._wasPressed = pressed;
      }
      if (comp.nodeType === 'status_effect' && comp.active) {
        comp.remaining = Math.max(0, (comp.remaining || 0) - delta);
        if (comp.remaining <= 0) comp.active = false;
      }
      if (comp.nodeType === 'gravity_inversion' && parent) {
        const key = comp.toggleKey || 'G';
        const down = !isKeyClaimed(comp.parentId, key) && global.PlumeCommands.evaluateTrigger(key);
        if (down && !comp._wasPressed) comp.inverted = !comp.inverted;
        comp._wasPressed = down;
      }
    }
    global.PlumeComponentEvents = events;
  }
  function activateSkill(comp) {
    comp.state = Number(comp.duration) > 0 ? 'active' : 'cooldown';
    comp.activeRemaining = Number(comp.duration) || 0;
    comp.cooldownRemaining = Number(comp.cooldown) || 0;
    comp.currentCharges = Math.max(0, Number(comp.currentCharges ?? comp.charges ?? 1) - 1);
    events.add(`Skill:${comp.skillName || comp.name}:Activated`);
    if (typeof log === 'function') log(`技能「${comp.skillName || comp.name}」已啟動`, 'sys');
  }
  function gravityFor(parent, gravityComponent) {
    const inverter = getChildren(parent.id).find(c => c.nodeType === 'gravity_inversion');
    let value = Number(gravityComponent?.gravity) || 700;
    if (inverter?.inverted) value *= -1;
    return value * (Number(inverter?.gravityMultiplier) || 1);
  }
  function add(type, parent) {
    const name = label(type);
    const obj = createNewObject(parent.id, type, name);
    Object.assign(obj, createDefaults(type));
    if (type === 'life') obj.currentHP = obj.maxHP;
    if (type === 'skill') obj.currentCharges = obj.charges;
    if (typeof refreshHierarchy === 'function') refreshHierarchy();
    return obj;
  }

  global.PlumeComponentRegistry = Object.freeze(Object.fromEntries(Object.entries(definitions).map(([key, value]) => [key, { label: value.label, category: value.category }])));
  global.PlumeComponentSystem = { definitions, createDefaults, label, has, getFields, renderInspector, prepareKeyClaims, tick, gravityFor, add, actionMap, isKeyClaimed };
})(window);
