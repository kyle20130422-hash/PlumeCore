/* PlumeCore v11：新增組件、單物件細部編輯、可編輯碰撞輪廓、單組件 JSON 匯入／匯出 */
(function (global) {
  'use strict';

  const $ = id => document.getElementById(id);
  const clone = value => JSON.parse(JSON.stringify(value));
  const getObjects = () => global.__plumeDebug?.getObjects?.() || [];
  const findObject = id => global.__plumeDebug?.findObject?.(id) || null;
  const getChildren = id => global.__plumeDebug?.getChildren?.(id) || [];
  const selectedId = () => global.getSelectedObjectId?.() ?? null;
  const Geometry = () => global.PlumeShapeGeometry;
  const typeLabels = {
    rect:'矩形主物件', shape_rect:'子矩形', shape_text:'子文字', shape_sprite:'子圖片',
    wall_collider:'碰撞箱', char_collider:'角色碰撞箱', particle:'粒子系統', appearance:'外觀組件',
    world_bounds:'世界邊界', camera_follow:'攝影機跟隨', key_trigger:'按鍵組件', light_point:'2D 點光源',
    rigid_body:'2D 剛體', box_collider:'盒狀碰撞體', tilemap:'Tilemap 地圖',
    ui_canvas:'UI 畫布',ui_panel:'UI 面板',ui_scroll_view:'UI 捲動區域',ui_text:'UI 文字',ui_button:'UI 按鈕',ui_timer:'UI 計時器',ui_health_bar:'UI 血量',ui_random_number:'UI 隨機數字',ui_progress_bar:'UI 進度條',ui_checkbox:'UI 勾選框',ui_slider:'UI 滑桿',ui_virtual_joystick:'手機虛擬搖桿',ui_touch_button:'手機觸控按鈕'
  };

  let detailTargetId = null;
  let detailSelectedIndex = -1;
  let detailColorSampling = false;
  let detailDrag = null;
  let colliderTargetId = null;
  let colliderParentId = null;
  let colliderSelectedPoint = -1;
  let colliderSelectedEdge = -1;
  let colliderDrag = null;
  let detailView = null;
  let colliderView = null;

  function nextId() { return Date.now() + Math.random(); }
  function markChanged() {
    global.markProjectDirty?.();
    global.refreshHierarchy?.();
    global.renderScene?.();
  }
  function safeText(value) { return String(value ?? '').replace(/[<>]/g, ''); }

  // ---------- 新增組件選擇介面 ----------
  const extraComponents = [
    {type:'wall_collider', label:'碰撞箱', category:'物理', icon:'⬡', description:'自訂角點、直線與弧線碰撞輪廓'},
    {type:'bounce', label:'邊界彈跳', category:'物理', icon:'↗', description:'設定物件碰到邊界時的彈跳速度'},
    {type:'char_collider', label:'角色碰撞箱', category:'物理', icon:'▱', description:'角色使用的碰撞輪廓'},
    {type:'shape_rect', label:'子矩形', category:'外觀', icon:'▰', description:'建立可獨立調整的子矩形'},
    {type:'shape_text', label:'子文字', category:'外觀', icon:'T', description:'建立子文字物件'},
    {type:'shape_sprite', label:'子圖片', category:'外觀', icon:'▧', description:'建立圖片子物件'},
    {type:'particle', label:'粒子系統', category:'特效', icon:'✣', description:'建立粒子發射器'},
    {type:'appearance', label:'外觀組件', category:'外觀', icon:'◈', description:'圖片／影片外觀與按鍵切換'},
    {type:'world_bounds', label:'世界邊界', category:'世界', icon:'▦', description:'設定世界範圍'},
    {type:'camera_follow', label:'攝影機跟隨', category:'世界', icon:'⌖', description:'讓攝影機跟隨父節點'},
    {type:'click_teleport', label:'點擊傳送', category:'事件', icon:'⇢', description:'點擊父物件，將 Player 傳送到指定物件或座標'},
    {type:'light_point', label:'2D 點光源', category:'光影', icon:'☀', description:'建立可調整顏色、範圍與強度的柔光光源'},
    {type:'ui_canvas', label:'UI 畫布', category:'UI 介面', icon:'▤', description:'建立獨立於攝影機與世界座標的遊戲介面畫布'},
    {type:'ui_panel', label:'UI 面板', category:'UI 介面', icon:'▱', description:'建立 HUD 面板與容器'},
    {type:'ui_scroll_view', label:'UI 捲動區域', category:'UI 介面', icon:'↕', description:'內容超出可視範圍時自動顯示水平／垂直捲軸'},
    {type:'ui_text', label:'UI 文字', category:'UI 介面', icon:'T', description:'建立遊戲介面文字標籤'},
    {type:'ui_button', label:'UI 按鈕', category:'UI 介面', icon:'▣', description:'建立可點擊並觸發事件／動作的按鈕'},
    {type:'ui_timer', label:'UI 計時器', category:'UI 介面', icon:'◷', description:'建立倒數或正向計時器'},
    {type:'ui_health_bar', label:'UI 血量', category:'UI 介面', icon:'♥', description:'連接角色生命組件，支援長條血量或心心制與自訂心心圖片'},
    {type:'ui_random_number', label:'UI 隨機數字', category:'UI 介面', icon:'⚄', description:'顯示指定範圍內隨機數值'},
    {type:'ui_progress_bar', label:'UI 進度條', category:'UI 介面', icon:'▰', description:'顯示數值進度'},
    {type:'ui_checkbox', label:'UI 勾選框', category:'UI 介面', icon:'☑', description:'建立可互動的勾選控制'},
    {type:'ui_slider', label:'UI 滑桿', category:'UI 介面', icon:'━', description:'建立可拖曳的數值滑桿'},
    {type:'ui_virtual_joystick', label:'手機虛擬搖桿', category:'UI 介面', icon:'◎', description:'手機觸控移動控制，可輸出 WASD 或自訂方向鍵'},
    {type:'ui_touch_button', label:'手機觸控按鈕', category:'UI 介面', icon:'●', description:'手機按住輸出自訂按鍵，例如 Space、E、Q'}
  ];

  function componentEntries(includeLegacy = false) {
    const registry = global.PlumeComponentRegistry || {};
    const items = Object.entries(registry).filter(([type]) => includeLegacy || type !== 'audio').map(([type, def]) => ({
      type, label: def.label || type, category: def.category || '其他', icon: type === 'key_trigger' ? '⌨' : '◇',
      description: type === 'key_trigger' ? '指定按鍵觸發父節點效果，優先於父節點原有按鍵' : `${def.category || '其他'}組件`
    }));
    const seen = new Set(items.map(x => x.type));
    extraComponents.forEach(x => { if (!seen.has(x.type)) items.push(x); });
    return items;
  }

  function openAddComponentModal() {
    const modal = $('addComponentModal');
    if (!modal) return;
    renderAddComponentChoices();
    modal.classList.add('open'); modal.setAttribute('aria-hidden','false');
  }
  function closeAddComponentModal() {
    $('addComponentModal')?.classList.remove('open');
    $('addComponentModal')?.setAttribute('aria-hidden','true');
  }
  function renderAddComponentChoices() {
    const root = $('addComponentChoices');
    if (!root) return;
    root.innerHTML = '';
    const isThreeD = !!global.PlumeCore3D?.state?.active;
    const modalTitle = $('addComponentModalTitle'), modalSubtitle = $('addComponentModalSubtitle');
    if (modalTitle) modalTitle.textContent = isThreeD ? '＋ 新增 3D 組件' : '＋ 新增組件';
    if (modalSubtitle) modalSubtitle.textContent = isThreeD
      ? '選擇要加入目前 3D 物件的組件；所有 2D 組件均提供對應的 3D 版本。'
      : '選擇要新增的場景節點或子組件。子組件會加入目前選取節點底下。';
    const groups = new Map();
    const all = isThreeD
      ? global.PlumeCore3D.getComponentEntries(componentEntries(true))
      : [
          {type:'rect', label:'矩形主物件', category:'場景節點', icon:'▰', description:'建立新的場景主節點'},
          {type:'shape_text', label:'文字節點', category:'場景節點', icon:'T', description:'建立文字節點'},
          {type:'shape_sprite', label:'圖片節點', category:'場景節點', icon:'▧', description:'建立圖片節點'},
          ...componentEntries()
        ];
    for (const item of all) {
      if (!groups.has(item.category)) groups.set(item.category, []);
      groups.get(item.category).push(item);
    }
    for (const [category, entries] of groups) {
      const section = document.createElement('section'); section.className = 'add-choice-group';
      const heading = document.createElement('div'); heading.className = 'add-choice-heading'; heading.textContent = category;
      const grid = document.createElement('div'); grid.className = 'add-choice-grid';
      entries.forEach(item => {
        const button = document.createElement('button'); button.type='button'; button.className='add-choice-card';
        button.innerHTML = `<span class="add-choice-icon">${item.icon}</span><span class="add-choice-title"></span><small class="add-choice-description"></small>`;
        button.querySelector('.add-choice-title').textContent = item.label;
        button.querySelector('.add-choice-description').textContent = item.description;
        button.onclick = () => addChosenComponent(item.type, item.label);
        grid.appendChild(button);
      });
      section.append(heading,grid); root.appendChild(section);
    }
  }
  function addChosenComponent(type, label) {
    if (global.PlumeCore3D?.state?.active && String(type).startsWith('3d_')) {
      const added = global.PlumeCore3D.attachComponent(type);
      if (!added) { global.log?.('無法新增此 3D 組件，請先選取 3D 物件。','warn'); return; }
      closeAddComponentModal();
      global.PlumeCore3D.renderUI?.();
      global.markProjectDirty?.();
      global.log?.('已新增 '+(label||type)+'。設定可在右側 Inspector 編輯。','sys');
      return;
    }
    const current = findObject(selectedId());
    if (type === 'ui_canvas') {
      const root = global.createNewObject(null,'ui_canvas',label || 'UI 畫布',0,0,520,340,'#000000');
      if (root) { Object.assign(root, global.PlumeUISystem?.getDefaults('ui_canvas') || {}); global.selectGameObject(root.id); }
      closeAddComponentModal(); markChanged(); return;
    }
    if (String(type).startsWith('ui_')) {
      let parent = current;
      if (!parent || !global.PlumeUISystem?.isUIObject(parent)) {
        parent = getObjects().find(item => item.nodeType === 'ui_canvas');
      } else if (!['ui_canvas','ui_panel','ui_scroll_view'].includes(parent.nodeType)) {
        parent = findObject(parent.parentId);
        if (parent && parent.nodeType !== 'ui_panel' && parent.nodeType !== 'ui_scroll_view' && parent.nodeType !== 'ui_canvas') parent = null;
      }
      if (!parent) {
        parent = global.createNewObject(null,'ui_canvas','UI 畫布',0,0,520,340,'#000000');
        if (parent) Object.assign(parent, global.PlumeUISystem?.getDefaults('ui_canvas') || {});
      }
      if (!parent) return;
      const defaults = global.PlumeUISystem?.getDefaults(type) || {};
      const child = global.createNewObject(parent.id,type,label || type,defaults.x || 0,defaults.y || 0,defaults.width || 120,defaults.height || 30,'#ffffff');
      if (child) { Object.assign(child, defaults); global.selectGameObject(child.id); }
      closeAddComponentModal(); markChanged();
      global.log?.(`已新增 ${label || type}，可在 UI 細部編輯器拖曳版面並於 Inspector 調整屬性。`,'sys');
      return;
    }
    if (type === 'rect') {
      const obj = global.createNewObject(null,'rect','新物件',40,40,60,60,'#47a3ff');
      if (obj) global.selectGameObject(obj.id);
    } else if (type === 'shape_text' || type === 'shape_sprite') {
      const obj = global.createNewObject(null,type,type === 'shape_text' ? '新文字' : '新圖片',40,40,80,40,'#ffffff');
      if (obj) global.selectGameObject(obj.id);
    } else {
      let parent = current;
      if (!parent || ['wall_collider','char_collider','key_trigger','wasd','gravity','jump','skill','timer','random','trigger_area','status_effect','state_machine','object_pool','audio','room_portal','light_point','gravity_inversion','life','damage','projectile','bounce'].includes(parent.nodeType)) {
        parent = global.createNewObject(null,'rect','新物件',40,40,60,60,'#47a3ff');
      }
      if (!parent) return;
      const childName = label || typeLabels[type] || type;
      const w = ['camera_follow','appearance','particle','shape_text','light_point'].includes(type) ? 20 : parent.width;
      const h = ['camera_follow','appearance','particle','shape_text','light_point'].includes(type) ? 20 : parent.height;
      const child = global.createNewObject(parent.id,type,childName,0,0,w,h,parent.color);
      if (type === 'key_trigger') { child.key='E'; child.action='run_script'; child.enabled=true; }
      if (child) global.selectGameObject(child.id);
    }
    closeAddComponentModal();
    markChanged();
  }

  function importComponentFile() {
    const input = $('componentImportInput');
    if (!input) return;
    input.value = '';
    input.click();
  }
  function handleComponentImport(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) { alert('單組件 JSON 大小不可超過 20 MB。'); return; }
    const reader = new FileReader();
    reader.onload = () => {
      try { importComponentData(JSON.parse(String(reader.result || ''))); }
      catch (error) { alert(`匯入組件失敗：${error.message}`); global.log?.(`單組件匯入失敗：${error.message}`,'error'); }
    };
    reader.onerror = () => alert('無法讀取選取的 JSON 檔案。');
    reader.readAsText(file);
  }
  function importComponentData(data) {
    if (!data || data.format !== 'PlumeCore.SingleComponent' || !Array.isArray(data.componentTree)) {
      throw new Error('檔案格式不符。請選擇由「匯出單組件」產生的 JSON。');
    }
    if (!data.componentTree.length || data.componentTree.length > 5000) throw new Error('組件節點數量無效（上限 5000）。');
    if (data.componentTree.some(x => !x || typeof x !== 'object' || x.id == null || typeof x.nodeType !== 'string')) throw new Error('組件檔含有無效節點資料。');
    const sourceIds = new Set(data.componentTree.map(x => String(x.id)));
    if (sourceIds.size !== data.componentTree.length) throw new Error('檔案內含重複的節點 ID。');
    const rootSource = data.componentTree.find(x => String(x.id) === String(data.rootId)) || data.componentTree[0];
    const rawById = new Map(data.componentTree.map(x => [String(x.id), x]));
    for (const raw of data.componentTree) {
      if (raw.parentId != null && !sourceIds.has(String(raw.parentId))) throw new Error(`節點「${raw.name || raw.id}」的父節點參照不存在。`);
      const visited = new Set(); let current = raw;
      while (current && current.parentId != null) {
        const key = String(current.id);
        if (visited.has(key)) throw new Error('組件節點階層包含循環父子關係。');
        visited.add(key); current = rawById.get(String(current.parentId));
      }
    }
    const parent = findObject(selectedId());
    const idMap = new Map(data.componentTree.map(x => [String(x.id), nextId()]));
    const imported = data.componentTree.map(raw => {
      const obj = clone(raw);
      obj.id = idMap.get(String(raw.id));
      obj.parentId = String(raw.id) === String(rootSource.id)
        ? (parent ? parent.id : null)
        : (sourceIds.has(String(raw.parentId)) ? idMap.get(String(raw.parentId)) : idMap.get(String(rootSource.id)));
      obj.runtime = {onUpdate:null,error:null};
      delete obj.__runtimeGenerated;
      delete obj._particles; delete obj._imgEl; delete obj._videoEl; delete obj._touchingWallNames;
      if (obj.nodeType === 'particle') obj._particles = [];
      if (obj.nodeType === 'shape_sprite') obj._imgEl = null;
      if (obj.nodeType === 'appearance') { obj._imgEl=null; obj._videoEl=null; }
      return obj;
    });
    // 匯入到另一個房間或全域節點時，整棵子樹繼承新父節點的房間範圍。
    const importedById = new Map(imported.map(obj => [String(obj.id), obj]));
    const importedRoot = importedById.get(String(idMap.get(String(rootSource.id))));
    if (importedRoot) {
      if (parent) {
        importedRoot.roomId = parent.roomId || (global.RoomSystem?.activeRoomId?.() ?? importedRoot.roomId);
        if (parent.isGlobal) importedRoot.isGlobal = true;
      } else if (global.RoomSystem?.activeRoomId) {
        importedRoot.roomId = importedRoot.roomId || global.RoomSystem.activeRoomId();
      }
      for (const obj of imported) {
        if (obj === importedRoot) continue;
        const newParent = importedById.get(String(obj.parentId));
        if (newParent) {
          obj.roomId = newParent.roomId || obj.roomId;
          if (newParent.isGlobal) obj.isGlobal = true;
        }
      }
    }
    const objects = getObjects();
    objects.push(...imported);
    global.__plumeDebug?.rebuildObjectIndex?.();
    imported.forEach(obj => global.compileScript?.(obj));
    global.selectGameObject?.(idMap.get(String(rootSource.id)));
    markChanged();
    closeAddComponentModal();
    global.log?.(`已匯入「${rootSource.name || '未命名組件'}」及其 ${imported.length-1} 個子節點。`,'sys');
  }

  function serializeSubtree(root) {
    const objects = getObjects();
    const selected = new Set();
    const visit = id => {
      selected.add(String(id));
      objects.filter(o => String(o.parentId) === String(id) && !o.__runtimeGenerated).forEach(child => visit(child.id));
    };
    visit(root.id);
    return objects.filter(o => selected.has(String(o.id)) && !o.__runtimeGenerated).map(obj => {
      const clean = {};
      for (const [key,value] of Object.entries(obj)) {
        if (key.startsWith('_') || key.startsWith('__') || key === 'runtime' || typeof value === 'function' || value instanceof Set || value instanceof Map) continue;
        clean[key] = value;
      }
      clean.scriptText = obj.scriptText || ''; clean.commandText = obj.commandText || '';
      if (String(obj.id) === String(root.id)) clean.parentId = null;
      return clean;
    });
  }
  function exportSingleComponent(rootId = detailTargetId) {
    const root = findObject(rootId);
    if (!root) { alert('請先選擇要匯出的組件。'); return; }
    const componentTree = serializeSubtree(root);
    const data = {
      format:'PlumeCore.SingleComponent', formatVersion:1,
      name:root.name || '未命名組件', rootId:root.id,
      exportedAt:new Date().toISOString(), componentTree
    };
    const blob = new Blob([JSON.stringify(data,null,2)],{type:'application/json;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href=url;
    a.download = `${String(root.name || 'PlumeCore組件').replace(/[\\/:*?"<>|]/g,'_')}.plumecmp.json`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1200);
    global.log?.(`已匯出「${root.name}」與 ${componentTree.length-1} 個子節點。`,'sys');
  }

  // ---------- 單物件細部外觀編輯 ----------
  function openDetailEditor() {
    const obj = findObject(selectedId());
    if (!obj || (obj.nodeType !== 'rect' && obj.nodeType !== 'shape_rect')) {
      alert('請先選取一個主物件或子矩形，再開啟細部編輯。'); return;
    }
    detailTargetId = obj.id;
    if (!Array.isArray(obj.detailShapes) || !obj.detailShapes.length) {
      obj.detailShapes = [{id:nextId(),type:'rect',x:0,y:0,width:obj.width,height:obj.height,color:obj.color || '#47a3ff',material:global.PlumeLighting.defaultMaterial(),appearanceData:'',appearanceFit:'cover'}];
    }
    // Migrate legacy detail primitives without disturbing their geometry or colour.
    obj.detailShapes = obj.detailShapes.map(shape => ({
      ...shape,
      material: global.PlumeLighting.normalizeMaterial(shape.material || obj.material),
      appearanceData: typeof shape.appearanceData === 'string' ? shape.appearanceData : '',
      appearanceType: shape.appearanceType === 'video' ? 'video' : 'image',
      colorReplace: global.PlumeColorReplace.normalize(shape.colorReplace),
      appearanceFit: ['cover','contain','stretch'].includes(shape.appearanceFit) ? shape.appearanceFit : 'cover'
    }));
    detailSelectedIndex = 0;
    $('detailEditorTitle').textContent = `細部編輯 — ${obj.name}`;
    $('detailEditorModal').classList.add('open'); $('detailEditorModal').setAttribute('aria-hidden','false');
    renderDetailEditor(); markChanged();
  }
  function closeDetailEditor() {
    $('detailEditorModal')?.classList.remove('open'); $('detailEditorModal')?.setAttribute('aria-hidden','true');
    detailTargetId = null; detailSelectedIndex = -1; detailDrag = null;
  }
  function detailShape() {
    const obj=findObject(detailTargetId); return obj?.detailShapes?.[detailSelectedIndex] || null;
  }
  function addDetailShape(type) {
    const obj=findObject(detailTargetId); if(!obj) return;
    const index=obj.detailShapes.length;
    const base=Math.min(obj.width,obj.height,50);
    const shape={id:nextId(),type,x:Math.max(0,(obj.width-base)/2)+index*5,y:Math.max(0,(obj.height-base)/2)+index*5,width:base,height:base,color:['#4fc3f7','#ffca58','#b39ddb','#81c784'][index%4],material:global.PlumeLighting.defaultMaterial(),appearanceData:'',appearanceType:'image',colorReplace:global.PlumeColorReplace.normalize(null),appearanceFit:'cover'};
    if(type==='rect'){shape.width=Math.max(12,base);shape.height=Math.max(12,base*0.72);}
    if(type==='triangle'){shape.width=Math.max(16,base);shape.height=Math.max(16,base);}
    obj.detailShapes.push(shape); detailSelectedIndex=obj.detailShapes.length-1; renderDetailEditor(); markChanged();
  }
  function renderDetailEditor() {
    const obj=findObject(detailTargetId); if(!obj) return;
    const list=$('detailShapeList'); list.innerHTML='';
    obj.detailShapes.forEach((shape,index)=>{
      const button=document.createElement('button'); button.type='button'; button.className=`detail-shape-item${index===detailSelectedIndex?' active':''}`;
      button.textContent=`${index+1}. ${shape.type==='circle'?'圓形':shape.type==='triangle'?'三角形':'方塊'}`;
      button.onclick=()=>{detailSelectedIndex=index;renderDetailEditor();}; list.appendChild(button);
    });
    const shape=detailShape();
    $('detailProperties')?.setAttribute('aria-disabled',shape?'false':'true');
    document.querySelectorAll('.detail-properties input,.detail-properties select,.detail-properties button').forEach(el=>{ el.disabled=!shape; });
    if(shape){
      $('detailShapeX').value=Math.round(shape.x); $('detailShapeY').value=Math.round(shape.y);
      $('detailShapeW').value=Math.round(shape.width); $('detailShapeH').value=Math.round(shape.height);
      $('detailShapeColor').value=shape.color || '#47a3ff';
      $('detailShapeAppearanceFit').value=shape.appearanceFit || 'cover';
      $('detailShapeAppearanceStatus').textContent=shape.appearanceData?('已加入'+(shape.appearanceType==='video'?'影片':'圖片')+'（已保存至專案）'):'尚未加入外觀圖片／影片';
      renderDetailMediaPreview(shape); syncDetailColorReplaceControls(shape);
      syncDetailMaterial(shape.material);
    } else {
      $('detailShapeAppearanceStatus').textContent='請先新增或選取圖形';
      renderDetailMediaPreview(null); syncDetailColorReplaceControls(null);
    }
    drawDetailCanvas();
  }
  function syncDetailColorReplaceControls(shape) {
    const settings=global.PlumeColorReplace.normalize(shape?.colorReplace);
    const set=(id,value)=>{const el=$(id);if(el)el.value=value;};
    const enabled=$('detailColorReplaceEnabled');if(enabled)enabled.checked=settings.enabled;
    set('detailColorReplaceSource',settings.sourceColor);set('detailColorReplaceTarget',settings.targetColor);
    set('detailColorReplaceStrength',settings.strength);set('detailColorReplaceOpacity',settings.targetOpacity);
    const strength=$('detailColorReplaceStrengthValue'),opacity=$('detailColorReplaceOpacityValue');
    if(strength)strength.textContent=Math.round(settings.strength)+'%';
    if(opacity)opacity.textContent=Math.round(settings.targetOpacity)+'%';
  }
  function renderDetailMediaPreview(shape) {
    const box=$('detailShapeMediaPreview');if(!box)return;
    box.onclick=handleDetailMediaPreviewClick;
    box.classList.remove('sampling');
    if(!shape?.appearanceData){box.textContent='尚未加入圖片／影片';return;}
    if(shape.appearanceType==='video')box.innerHTML='<video src="'+shape.appearanceData+'" muted autoplay loop playsinline></video>';
    else box.innerHTML='<img src="'+shape.appearanceData+'" alt="細部外觀圖片">';
  }
  function updateDetailColorReplace() {
    const shape=detailShape();if(!shape)return;
    shape.colorReplace=global.PlumeColorReplace.normalize({
      enabled:$('detailColorReplaceEnabled').checked,
      sourceColor:$('detailColorReplaceSource').value,
      targetColor:$('detailColorReplaceTarget').value,
      strength:Number($('detailColorReplaceStrength').value),
      targetOpacity:Number($('detailColorReplaceOpacity').value)
    });
    syncDetailColorReplaceControls(shape);drawDetailCanvas();markChanged();
  }
  const detailColorReplaceControlIds = new Set([
    'detailColorReplaceEnabled','detailColorReplaceSource','detailColorReplaceTarget',
    'detailColorReplaceStrength','detailColorReplaceOpacity'
  ]);
  const handleDetailColorReplaceInput = event => {
    if (detailColorReplaceControlIds.has(event.target?.id)) updateDetailColorReplace();
  };
  document.addEventListener('input', handleDetailColorReplaceInput);
  document.addEventListener('change', handleDetailColorReplaceInput);

  function toggleDetailColorSampling() {
    const shape=detailShape();
    if(!shape?.appearanceData){alert('請先上傳圖片或影片，再使用滴管取色。');return;}
    detailColorSampling=!detailColorSampling;
    const box=$('detailShapeMediaPreview'),button=$('detailColorSampleButton');
    box?.classList.toggle('sampling',detailColorSampling);
    if(button){button.classList.toggle('active',detailColorSampling);button.textContent=detailColorSampling?'現在點擊上方圖片／影片取原色':'滴管：從上方圖片／影片取色';}
  }
  function handleDetailMediaPreviewClick(event) {
    if(!detailColorSampling)return;
    const media=event.target?.closest?.('img,video');if(!media)return;
    const sampled=global.PlumeColorReplace.sampleFromElement(media,event.clientX,event.clientY);
    if(!sampled){alert('無法讀取這個位置的顏色，請點擊圖片或影片的實際畫面。');return;}
    const shape=detailShape();if(!shape)return;
    shape.colorReplace=global.PlumeColorReplace.normalize({...shape.colorReplace,enabled:true,sourceColor:sampled});
    detailColorSampling=false;
    syncDetailColorReplaceControls(shape);
    $('detailShapeMediaPreview')?.classList.remove('sampling');
    const button=$('detailColorSampleButton');if(button){button.classList.remove('active');button.textContent='滴管：從上方圖片／影片取色';}
    drawDetailCanvas();markChanged();
    global.log?.('已取樣原始顏色 '+sampled+'；細部圖形顏色替換已啟用。','sys');
    event.preventDefault();event.stopPropagation();
  }

  function detailMap(obj) {
    const canvas=$('detailCanvas'), pad=36;
    const scale=Math.min((canvas.width-pad*2)/Math.max(1,obj.width),(canvas.height-pad*2)/Math.max(1,obj.height));
    return {scale,ox:(canvas.width-obj.width*scale)/2,oy:(canvas.height-obj.height*scale)/2};
  }
  function drawDetailCanvas() {
    const obj=findObject(detailTargetId), canvas=$('detailCanvas'); if(!obj||!canvas) return;
    const ctx=canvas.getContext('2d'), map=detailMap(obj); ctx.clearRect(0,0,canvas.width,canvas.height);
    ctx.fillStyle='#151719';ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.strokeStyle='rgba(255,255,255,.08)';ctx.lineWidth=1;
    for(let x=0;x<canvas.width;x+=20){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,canvas.height);ctx.stroke();}
    for(let y=0;y<canvas.height;y+=20){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(canvas.width,y);ctx.stroke();}
    ctx.strokeStyle='#65727c';ctx.setLineDash([5,4]);ctx.strokeRect(map.ox,map.oy,obj.width*map.scale,obj.height*map.scale);ctx.setLineDash([]);
    obj.detailShapes.forEach((shape,index)=>{
      const x=map.ox+shape.x*map.scale,y=map.oy+shape.y*map.scale,w=shape.width*map.scale,h=shape.height*map.scale;
      if (global.PlumeMaterialRenderer) global.PlumeMaterialRenderer.previewPrimitive(ctx,{...shape,color:shape.color||obj.color||'#47a3ff'},x,y,w,h,shape.type,shape.material);
      else { ctx.fillStyle=shape.color||obj.color||'#47a3ff';ctx.beginPath();if(shape.type==='circle')ctx.ellipse(x+w/2,y+h/2,w/2,h/2,0,0,Math.PI*2);else if(shape.type==='triangle'){ctx.moveTo(x+w/2,y);ctx.lineTo(x+w,y+h);ctx.lineTo(x,y+h);ctx.closePath();}else ctx.rect(x,y,w,h);ctx.fill(); }
      if(index===detailSelectedIndex){ctx.strokeStyle='#4fc3f7';ctx.lineWidth=2;ctx.setLineDash([5,3]);ctx.strokeRect(x-3,y-3,w+6,h+6);ctx.setLineDash([]);}
    });
    ctx.fillStyle='#9aa5af';ctx.font='12px Consolas';ctx.fillText(`物件尺寸 ${obj.width} × ${obj.height}`,12,18);
  }
  function detailCanvasPoint(event) {
    const canvas=$('detailCanvas'), rect=canvas.getBoundingClientRect();
    return {x:(event.clientX-rect.left)*canvas.width/rect.width,y:(event.clientY-rect.top)*canvas.height/rect.height};
  }
  function detailHit(shape, point, map) {
    const x=map.ox+shape.x*map.scale,y=map.oy+shape.y*map.scale,w=shape.width*map.scale,h=shape.height*map.scale;
    if(shape.type==='circle') {const dx=(point.x-(x+w/2))/(w/2||1),dy=(point.y-(y+h/2))/(h/2||1);return dx*dx+dy*dy<=1;}
    if(shape.type==='triangle'){
      const pts=[{x:x+w/2,y},{x:x+w,y:y+h},{x,y:y+h}];
      const [a,b,c]=pts; const sign=(p1,p2,p3)=>(p1.x-p3.x)*(p2.y-p3.y)-(p2.x-p3.x)*(p1.y-p3.y);
      const d1=sign(point,a,b),d2=sign(point,b,c),d3=sign(point,c,a);return !((d1<0||d2<0||d3<0)&&(d1>0||d2>0||d3>0));
    }
    return point.x>=x&&point.x<=x+w&&point.y>=y&&point.y<=y+h;
  }
  function onDetailPointerDown(event) {
    const obj=findObject(detailTargetId); if(!obj)return;
    const p=detailCanvasPoint(event), map=detailMap(obj);
    for(let i=obj.detailShapes.length-1;i>=0;i--){if(detailHit(obj.detailShapes[i],p,map)){detailSelectedIndex=i;detailDrag={start:p,originX:obj.detailShapes[i].x,originY:obj.detailShapes[i].y};renderDetailEditor();$('detailCanvas').setPointerCapture(event.pointerId);return;}}
  }
  function onDetailPointerMove(event) {
    if(!detailDrag)return;const obj=findObject(detailTargetId),shape=detailShape();if(!obj||!shape)return;
    const p=detailCanvasPoint(event),map=detailMap(obj);
    shape.x=Math.round(detailDrag.originX+(p.x-detailDrag.start.x)/map.scale);
    shape.y=Math.round(detailDrag.originY+(p.y-detailDrag.start.y)/map.scale);
    renderDetailEditor();markChanged();
  }
  function syncDetailMaterial(raw) {
    const m=global.PlumeLighting.normalizeMaterial(raw);
    const values={Model:m.model,Opacity:m.opacity,Roughness:m.roughness,Metallic:m.metallic,Reflectivity:m.reflectivity,Ior:m.ior,
      Refraction:m.refraction,Transmission:m.transmission,Frost:m.frost,Thickness:m.thickness,Tint:m.tint,Emission:m.emission,EmissionColor:m.emissionColor,
      GlowRadius:m.glowRadius,Clearcoat:m.clearcoat,ClearcoatRoughness:m.clearcoatRoughness,MirrorBlur:m.mirrorBlur,
      DistortionX:m.distortionX,DistortionY:m.distortionY,Blend:m.blendMode,CastsShadow:m.castsShadow};
    for(const [key,value] of Object.entries(values)){const el=$('detailMaterial'+key);if(el){if(key==='CastsShadow')el.checked=!!value;else el.value=value;}}
  }
  function updateDetailShapeBasic() {
    const shape=detailShape();if(!shape)return;
    shape.x=Number($('detailShapeX').value)||0;shape.y=Number($('detailShapeY').value)||0;
    shape.width=Math.max(1,Number($('detailShapeW').value)||1);shape.height=Math.max(1,Number($('detailShapeH').value)||1);
    shape.color=$('detailShapeColor').value||'#47a3ff';shape.appearanceFit=$('detailShapeAppearanceFit').value||'cover';
    drawDetailCanvas();markChanged();global.renderScene?.();
  }
  function updateDetailShapeMaterial(applyPreset=false) {
    const shape=detailShape();if(!shape)return;
    let material=global.PlumeLighting.normalizeMaterial(shape.material);
    if(applyPreset){material=global.PlumeMaterialCore.applyPreset($('detailMaterialModel').value,material);}
    else material=global.PlumeLighting.normalizeMaterial({
      ...material,model:$('detailMaterialModel').value,opacity:Number($('detailMaterialOpacity').value),
      roughness:Number($('detailMaterialRoughness').value),metallic:Number($('detailMaterialMetallic').value),
      reflectivity:Number($('detailMaterialReflectivity').value),ior:Number($('detailMaterialIor').value),
      refraction:Number($('detailMaterialRefraction').value),transmission:Number($('detailMaterialTransmission').value),
      frost:Number($('detailMaterialFrost').value),thickness:Number($('detailMaterialThickness').value),tint:$('detailMaterialTint').value,
      emission:Number($('detailMaterialEmission').value),emissionColor:$('detailMaterialEmissionColor').value,
      glowRadius:Number($('detailMaterialGlowRadius').value),clearcoat:Number($('detailMaterialClearcoat').value),
      clearcoatRoughness:Number($('detailMaterialClearcoatRoughness').value),mirrorBlur:Number($('detailMaterialMirrorBlur').value),
      distortionX:Number($('detailMaterialDistortionX').value),distortionY:Number($('detailMaterialDistortionY').value),
      blendMode:$('detailMaterialBlend').value,castsShadow:$('detailMaterialCastsShadow').checked
    });
    shape.material=material;syncDetailMaterial(material);drawDetailCanvas();markChanged();global.renderScene?.();
  }
  function resetDetailShapeMaterial() {
    const shape=detailShape();if(!shape)return;
    shape.material=global.PlumeLighting.defaultMaterial();syncDetailMaterial(shape.material);drawDetailCanvas();markChanged();global.renderScene?.();
  }
  function onDetailShapeAppearanceUpload(event) {
    const shape=detailShape(),file=event?.target?.files?.[0];if(!shape||!file)return;
    const isVideo=/^video\//i.test(file.type),isImage=/^image\//i.test(file.type);
    if(!isVideo&&!isImage){alert('請選擇圖片或影片檔案。');event.target.value='';return;}
    const maxBytes=isVideo?20*1024*1024:8*1024*1024;
    if(file.size>maxBytes){alert(isVideo?'影片超過 20 MB，請先縮小影片。':'圖片超過 8 MB，請先縮小圖片。');event.target.value='';return;}
    const reader=new FileReader();
    reader.onload=()=>{
      if(isVideo){
        shape.appearanceData=String(reader.result||'');shape.appearanceType='video';shape.appearanceFit=$('detailShapeAppearanceFit').value||'cover';
        $('detailShapeAppearanceStatus').textContent='已加入影片（專案內嵌）';renderDetailEditor();markChanged();global.renderScene?.();return;
      }
      const image=new Image();
      image.onload=()=>{
        const max=1024,scale=Math.min(1,max/Math.max(image.naturalWidth,image.naturalHeight));
        const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
        const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0,canvas.width,canvas.height);
        try{shape.appearanceData=canvas.toDataURL('image/png');shape.appearanceType='image';shape.appearanceFit=$('detailShapeAppearanceFit').value||'cover';$('detailShapeAppearanceStatus').textContent=`已加入圖片 ${canvas.width}×${canvas.height}（專案內嵌）`;renderDetailEditor();markChanged();global.renderScene?.();}
        catch(error){alert('圖片處理失敗：'+error.message);}
      };
      image.onerror=()=>alert('無法讀取這張圖片。');image.src=String(reader.result||'');
    };
    reader.onerror=()=>alert('圖片／影片檔案讀取失敗。');reader.readAsDataURL(file);
  }
  function clearDetailShapeAppearance() {
    const shape=detailShape();if(!shape)return;shape.appearanceData='';shape.appearanceType='image';
    $('detailShapeAppearance').value='';$('detailShapeAppearanceStatus').textContent='尚未加入外觀圖片／影片';renderDetailMediaPreview(shape);drawDetailCanvas();markChanged();global.renderScene?.();
  }

  function updateDetailProperty(key,value) {
    const shape=detailShape();if(!shape)return;
    shape[key]=key==='color'?value:Number(value);
    drawDetailCanvas();markChanged();
  }
  function deleteDetailShape() {
    const obj=findObject(detailTargetId);if(!obj||detailSelectedIndex<0)return;
    if(obj.detailShapes.length<=1){alert('至少保留一個外觀圖形。');return;}
    obj.detailShapes.splice(detailSelectedIndex,1);detailSelectedIndex=Math.max(0,detailSelectedIndex-1);renderDetailEditor();markChanged();
  }
  function generateColliderFromDetail() {
    const obj=findObject(detailTargetId);if(!obj)return;
    let collider=getChildren(obj.id).find(c=>c.nodeType==='wall_collider');
    if(!collider) collider=global.createNewObject(obj.id,'wall_collider','碰撞箱',0,0,obj.width,obj.height,'#ff9800');
    collider.customShape=Geometry().shapeFromPrimitives(obj.detailShapes,obj.width,obj.height);
    global.selectGameObject?.(collider.id);markChanged();
    global.log?.(`已依「${obj.name}」的細部外觀產生碰撞輪廓（凸包近似）。`,'sys');
  }

  // ---------- 碰撞輪廓編輯：角點／直線／二次弧線 ----------
  function openCollisionEditor() {
    let selected=findObject(selectedId());if(!selected)return;
    let collider=selected.nodeType==='wall_collider'||selected.nodeType==='char_collider'?selected:getChildren(selected.id).find(c=>c.nodeType==='wall_collider'||c.nodeType==='char_collider');
    let parent=collider?findObject(collider.parentId):selected;
    if(!parent||parent===collider){alert('請先選取主物件，或選取它底下的碰撞箱組件。');return;}
    if(!collider) collider=global.createNewObject(parent.id,'wall_collider','碰撞箱',0,0,parent.width,parent.height,'#ff9800');
    collider.customShape=Geometry().normalizeShape(collider.customShape);
    colliderTargetId=collider.id; colliderParentId=parent.id; colliderSelectedPoint=-1; colliderSelectedEdge=0;
    $('colliderEditorTitle').textContent=`碰撞輪廓 — ${parent.name}`;
    $('colliderEditorModal').classList.add('open');$('colliderEditorModal').setAttribute('aria-hidden','false');
    drawColliderCanvas();markChanged();
  }
  function closeCollisionEditor(){ $('colliderEditorModal')?.classList.remove('open');$('colliderEditorModal')?.setAttribute('aria-hidden','true');colliderTargetId=null;colliderParentId=null;colliderDrag=null; }
  function colliderShape(){return findObject(colliderTargetId)?.customShape || Geometry().defaultRect();}
  function colliderMap(parent){const canvas=$('colliderCanvas'),pad=48,scale=Math.min((canvas.width-pad*2)/Math.max(1,parent.width),(canvas.height-pad*2)/Math.max(1,parent.height));return{scale,ox:(canvas.width-parent.width*scale)/2,oy:(canvas.height-parent.height*scale)/2};}
  function mapColliderPoint(point,map){return{x:map.ox+point.x*findObject(colliderParentId).width*map.scale,y:map.oy+point.y*findObject(colliderParentId).height*map.scale};}
  function drawColliderCanvas(){
    const parent=findObject(colliderParentId),shape=colliderShape(),canvas=$('colliderCanvas');if(!parent||!canvas)return;
    const ctx=canvas.getContext('2d'),map=colliderMap(parent),w=parent.width,h=parent.height;
    ctx.clearRect(0,0,canvas.width,canvas.height);ctx.fillStyle='#151719';ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.strokeStyle='rgba(255,255,255,.07)';ctx.lineWidth=1;for(let x=0;x<canvas.width;x+=20){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,canvas.height);ctx.stroke();}for(let y=0;y<canvas.height;y+=20){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(canvas.width,y);ctx.stroke();}
    ctx.strokeStyle='#63717b';ctx.setLineDash([5,4]);ctx.strokeRect(map.ox,map.oy,w*map.scale,h*map.scale);ctx.setLineDash([]);
    const pts=shape.points;ctx.beginPath();
    pts.forEach((p,i)=>{const a=mapColliderPoint(p,map);if(i===0)ctx.moveTo(a.x,a.y);const e=shape.edges[i]||{type:'line'};const b=mapColliderPoint(pts[(i+1)%pts.length],map);if(e.type==='curve'){const c=mapColliderPoint({x:e.cx,y:e.cy},map);ctx.quadraticCurveTo(c.x,c.y,b.x,b.y);}else ctx.lineTo(b.x,b.y);});
    ctx.closePath();ctx.strokeStyle='#ffab40';ctx.lineWidth=3;ctx.stroke();ctx.fillStyle='rgba(255,152,0,.08)';ctx.fill();
    pts.forEach((p,i)=>{const a=mapColliderPoint(p,map);ctx.beginPath();ctx.arc(a.x,a.y,i===colliderSelectedPoint?8:6,0,Math.PI*2);ctx.fillStyle=i===colliderSelectedPoint?'#4fc3f7':'#ffd166';ctx.fill();ctx.strokeStyle='#20252a';ctx.lineWidth=2;ctx.stroke();});
    if(colliderSelectedEdge>=0&&shape.edges[colliderSelectedEdge]?.type==='curve'){
      const a=mapColliderPoint(pts[colliderSelectedEdge],map),b=mapColliderPoint(pts[(colliderSelectedEdge+1)%pts.length],map),c=mapColliderPoint(shape.edges[colliderSelectedEdge],map);
      ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(c.x,c.y);ctx.lineTo(b.x,b.y);ctx.strokeStyle='#e57373';ctx.lineWidth=1.5;ctx.setLineDash([4,3]);ctx.stroke();ctx.setLineDash([]);ctx.beginPath();ctx.arc(c.x,c.y,6,0,Math.PI*2);ctx.fillStyle='#e57373';ctx.fill();
    }
    ctx.fillStyle='#aeb8c1';ctx.font='12px Consolas';ctx.fillText(`${pts.length} 個角點 · ${shape.edges.filter(e=>e.type==='curve').length} 段弧線`,12,18);
  }
  function colliderCanvasPoint(event){const canvas=$('colliderCanvas'),r=canvas.getBoundingClientRect();return{x:(event.clientX-r.left)*canvas.width/r.width,y:(event.clientY-r.top)*canvas.height/r.height};}
  function pointDistance(a,b){return Math.hypot(a.x-b.x,a.y-b.y);}
  function edgeScreenPoints(i,map,shape,parent){const a=mapColliderPoint(shape.points[i],map),b=mapColliderPoint(shape.points[(i+1)%shape.points.length],map),e=shape.edges[i]||{type:'line'};if(e.type!=='curve')return[a,b];const c=mapColliderPoint(e,map),out=[];for(let n=0;n<=16;n++){const t=n/16,u=1-t;out.push({x:u*u*a.x+2*u*t*c.x+t*t*b.x,y:u*u*a.y+2*u*t*c.y+t*t*b.y});}return out;}
  function nearestEdge(point,map,shape,parent){let best={index:-1,d:Infinity};for(let i=0;i<shape.points.length;i++){const pts=edgeScreenPoints(i,map,shape,parent);for(let j=0;j<pts.length-1;j++){const a=pts[j],b=pts[j+1],dx=b.x-a.x,dy=b.y-a.y,l2=dx*dx+dy*dy||1,t=Math.max(0,Math.min(1,((point.x-a.x)*dx+(point.y-a.y)*dy)/l2)),q={x:a.x+t*dx,y:a.y+t*dy},d=pointDistance(point,q);if(d<best.d)best={index:i,d};}}return best;}
  function onColliderPointerDown(event){
    const parent=findObject(colliderParentId),collider=findObject(colliderTargetId),shape=collider?.customShape;if(!parent||!shape)return;
    const p=colliderCanvasPoint(event),map=colliderMap(parent);
    let nearest={index:-1,d:Infinity};shape.points.forEach((pt,i)=>{const q=mapColliderPoint(pt,map),d=pointDistance(p,q);if(d<nearest.d)nearest={index:i,d};});
    if(nearest.d<14){colliderSelectedPoint=nearest.index;colliderSelectedEdge=nearest.index;colliderDrag={kind:'point'};$('colliderCanvas').setPointerCapture(event.pointerId);drawColliderCanvas();return;}
    if(colliderSelectedEdge>=0&&shape.edges[colliderSelectedEdge]?.type==='curve'){
      const c=mapColliderPoint(shape.edges[colliderSelectedEdge],map);if(pointDistance(p,c)<14){colliderDrag={kind:'control'};$('colliderCanvas').setPointerCapture(event.pointerId);return;}
    }
    const edge=nearestEdge(p,map,shape,parent);colliderSelectedPoint=-1;colliderSelectedEdge=edge.d<14?edge.index:-1;drawColliderCanvas();
  }
  function onColliderPointerMove(event){
    if(!colliderDrag)return;const parent=findObject(colliderParentId),collider=findObject(colliderTargetId);if(!parent||!collider)return;
    const p=colliderCanvasPoint(event),map=colliderMap(parent),x=(p.x-map.ox)/(map.scale*parent.width),y=(p.y-map.oy)/(map.scale*parent.height);
    const clamped={x:Math.max(-.5,Math.min(1.5,x)),y:Math.max(-.5,Math.min(1.5,y))};
    if(colliderDrag.kind==='point'&&colliderSelectedPoint>=0){collider.customShape.points[colliderSelectedPoint]=clamped;}
    if(colliderDrag.kind==='control'&&colliderSelectedEdge>=0){Object.assign(collider.customShape.edges[colliderSelectedEdge],clamped);}
    drawColliderCanvas();markChanged();
  }
  function addColliderVertex(){
    const collider=findObject(colliderTargetId),shape=collider?.customShape;if(!shape)return;
    let i=colliderSelectedEdge;if(i<0)i=0;
    const a=shape.points[i],b=shape.points[(i+1)%shape.points.length];
    const mid={x:(a.x+b.x)/2,y:(a.y+b.y)/2};
    shape.points.splice(i+1,0,mid);
    shape.edges.splice(i,1,{type:'line'},{type:'line'});
    colliderSelectedPoint=i+1;colliderSelectedEdge=i+1;drawColliderCanvas();markChanged();
  }
  function toggleColliderCurve(){
    const collider=findObject(colliderTargetId),shape=collider?.customShape;if(!shape)return;
    const i=colliderSelectedEdge>=0?colliderSelectedEdge:0,a=shape.points[i],b=shape.points[(i+1)%shape.points.length],edge=shape.edges[i];
    if(edge.type==='curve') shape.edges[i]={type:'line'};
    else shape.edges[i]={type:'curve',cx:(a.x+b.x)/2,cy:(a.y+b.y)/2-.16};
    colliderSelectedPoint=-1;colliderSelectedEdge=i;drawColliderCanvas();markChanged();
  }
  function deleteColliderSelection(){
    const collider=findObject(colliderTargetId),shape=collider?.customShape;if(!shape)return;
    if(colliderSelectedPoint>=0){
      if(shape.points.length<=3){alert('碰撞輪廓至少需要 3 個角點。');return;}
      const oldCount=shape.points.length,i=colliderSelectedPoint;shape.points.splice(i,1);shape.edges.splice(i,1);
      const previous=(i-1+oldCount-1)%(oldCount-1);shape.edges[previous]={type:'line'};
      colliderSelectedPoint=-1;colliderSelectedEdge=previous;
    } else if(colliderSelectedEdge>=0){
      const edgeIndex=colliderSelectedEdge;
      if(shape.edges[edgeIndex]?.type==='curve') {
        // 刪除選取弧線：保留兩端角點，將曲線恢復為直線。
        shape.edges[edgeIndex]={type:'line'};
      } else {
        // 刪除選取直線段：移除它的終點，讓前後線段重新連接。
        if(shape.points.length<=3){alert('碰撞輪廓至少需要 3 個角點。');return;}
        const removeIndex=(edgeIndex+1)%shape.points.length;
        shape.points.splice(removeIndex,1);shape.edges.splice(removeIndex,1);
        colliderSelectedEdge=Math.min(edgeIndex,shape.points.length-1);
      }
    }
    drawColliderCanvas();markChanged();
  }
  function saveColliderAndClose(){markChanged();closeCollisionEditor();}

  // ---------- 介面事件 ----------
  document.addEventListener('DOMContentLoaded', () => {
    $('componentImportInput')?.addEventListener('change',handleComponentImport);
    $('detailCanvas')?.addEventListener('pointerdown',onDetailPointerDown);
    $('detailCanvas')?.addEventListener('pointermove',onDetailPointerMove);
    $('detailCanvas')?.addEventListener('pointerup',()=>detailDrag=null);
    $('detailCanvas')?.addEventListener('pointercancel',()=>detailDrag=null);
    $('colliderCanvas')?.addEventListener('pointerdown',onColliderPointerDown);
    $('colliderCanvas')?.addEventListener('pointermove',onColliderPointerMove);
    $('colliderCanvas')?.addEventListener('pointerup',()=>colliderDrag=null);
    $('colliderCanvas')?.addEventListener('pointercancel',()=>colliderDrag=null);
    ['detailShapeX','detailShapeY','detailShapeW','detailShapeH','detailShapeColor','detailShapeAppearanceFit'].forEach(id=>$(id)?.addEventListener('input',updateDetailShapeBasic));
    ['addComponentModal','detailEditorModal','colliderEditorModal'].forEach(id=>$(id)?.addEventListener('mousedown',e=>{if(e.target===$(id)){if(id==='addComponentModal')closeAddComponentModal();if(id==='detailEditorModal')closeDetailEditor();if(id==='colliderEditorModal')closeCollisionEditor();}}));
  });

  global.__plumeRefreshDetailCanvas = drawDetailCanvas;
  Object.assign(global,{
    openAddComponentModal,closeAddComponentModal,importComponentFile,
    openDetailEditor,closeDetailEditor,addDetailShape,deleteDetailShape,exportSingleComponent,generateColliderFromDetail,
    updateDetailShapeBasic,updateDetailShapeMaterial,resetDetailShapeMaterial,onDetailShapeAppearanceUpload,clearDetailShapeAppearance,
    updateDetailColorReplace,toggleDetailColorSampling,
    openCollisionEditor,closeCollisionEditor,addColliderVertex,toggleColliderCurve,deleteColliderSelection,saveColliderAndClose
  });
})(window);
