/* PlumeCore2D one-shot engine commands. Independent from the in-game PlumeCommands / PlumeLowCode language. */
(function (global) {
  'use strict';
  const registry = new Map();
  const NO_FIELDS = {};
  const SAFE_KEYS = new Set(['name','x','y','width','height','color','visible','locked','clickTrigger','isGlobal','speed','speedX','speedY','gravity','jumpForce','jumpKeys','moveLeft','moveRight','moveUp','moveDown','text','size','srcType','videoSound','videoVolume','appKey','appCode','appDuration','particleMode','particleTrigger','particleShape','particleCount','particleSpeed','particleLifetime','particleSize','particleColor','particleInterval','particleOrigin','particleOriginX','particleOriginY','maxHP','currentHP','damage','cooldown','duration','charges','currentCharges','skillName','keyOverride','toggleKey','bodyType','mass','gravityScale','drag','friction','restitution','velocityX','velocityY','lightRadius','lightIntensity','lightEnabled','enabled','eventName','triggerMode','min','max','rollOnStart','state','statusName','remaining','lightX','lightY','lightColor','radius','intensity','cameraOffsetX','cameraOffsetY']);
  const FORBIDDEN = new Set(['__proto__','prototype','constructor','id','parentId','nodeType','runtime','scriptText','commandText']);
  const isAI = o => o && o.source === 'ai';
  const objects = () => global.__plumeDebug?.getObjects?.() || [];
  const find = id => global.__plumeDebug?.findObject?.(id) || objects().find(n => String(n.id) === String(id)) || null;
  const log = (m,t) => global.log?.(m,t || 'sys');
  const changed = () => { global.markProjectDirty?.(); global.refreshHierarchy?.(); global.renderScene?.(); };
  const requireFn = (fn,label) => { if(typeof fn!=='function') throw new Error(label+'目前不可用。'); return fn; };
  const requirePermission = (o,key,label) => { if(isAI(o)&&!o.permissions?.[key]) throw new Error('AI 尚未取得「'+label+'」權限。'); };
  const requireEditor = () => { if(!global.__plumeDebug) throw new Error('此指令只能在 PlumeCore 編輯器中執行。'); if(global.PlumeCoreAIHost?.getIsPlaying?.()) throw new Error('請先停止 Play，再執行編輯器修改。'); };
  const stage = (o,action) => { if(!isAI(o)) return null; if(typeof o.stageAction!=='function') throw new Error('AI 修改必須先建立待確認提案。'); return o.stageAction(action); };
  const summary = n => ({id:n.id,parent_id:n.parentId??null,name:n.name,node_type:n.nodeType,x:n.x,y:n.y,width:n.width,height:n.height,room_id:n.roomId??null});
  const clone = v => JSON.parse(JSON.stringify(v));
  function register(name,description,category,fields,required,run,ai) {
    registry.set(name,{name,description,category,fields:fields||{},required:required||[],run,ai:ai!==false});
  }
  function validate(name,p) {
    const spec=registry.get(name);
    if(!p||typeof p!=='object'||Array.isArray(p)) throw new Error('parameters 必須是 JSON 物件。');
    for(const key of Object.keys(p)) if(!Object.prototype.hasOwnProperty.call(spec.fields,key)) throw new Error('指令 '+name+' 不接受參數：'+key);
    for(const key of spec.required) if(!Object.prototype.hasOwnProperty.call(p,key)) throw new Error('缺少必要參數：'+key);
    for(const [key,rule] of Object.entries(spec.fields)) if(Object.prototype.hasOwnProperty.call(p,key)) {
      const v=p[key],t=rule.type;
      const ok=t==='any'||(t==='string'&&typeof v==='string')||(t==='number'&&typeof v==='number'&&Number.isFinite(v))||(t==='boolean'&&typeof v==='boolean')||(t==='object'&&v&&typeof v==='object'&&!Array.isArray(v))||(t==='array'&&Array.isArray(v))||(t==='id'&&(typeof v==='string'||(typeof v==='number'&&Number.isFinite(v))))||(t==='nullable_id'&&(v===null||typeof v==='string'||(typeof v==='number'&&Number.isFinite(v))));
      if(!ok) throw new Error('參數 '+key+' 類型錯誤，預期 '+t+'。');
      if(rule.enum&&!rule.enum.includes(v)) throw new Error('參數 '+key+' 不在允許選項內。');
      if(typeof v==='string'&&rule.max&&v.length>rule.max) throw new Error('參數 '+key+' 長度超出限制。');
      if(typeof v==='number'&&((rule.min!=null&&v<rule.min)||(rule.max!=null&&v>rule.max))) throw new Error('參數 '+key+' 超出允許範圍。');
    }
  }
  function dataObject(value,label) {
    if(!value||typeof value!=='object'||Array.isArray(value)) throw new Error(label+'必須是 JSON 物件。');
    if(Object.keys(value).length>80) throw new Error(label+'欄位數超過上限。');
    for(const [key,v] of Object.entries(value)) {
      if(!/^[a-zA-Z][a-zA-Z0-9_]*$/.test(key)||FORBIDDEN.has(key)||key.startsWith('_')) throw new Error('不允許的欄位：'+key);
      if(JSON.stringify(v)===undefined||JSON.stringify(v).length>100000) throw new Error('欄位 '+key+' 的資料無效或過大。');
    }
    return value;
  }
  function safeProps(value) {
    dataObject(value,'properties');
    const numeric=new Set(['x','y','width','height','speed','speedX','speedY','gravity','jumpForce','size','videoVolume','appDuration','particleCount','particleSpeed','particleLifetime','particleSize','particleInterval','particleOriginX','particleOriginY','maxHP','currentHP','damage','cooldown','duration','charges','currentCharges','mass','gravityScale','drag','friction','restitution','velocityX','velocityY','lightRadius','lightIntensity','min','max','remaining','lightX','lightY','radius','intensity','cameraOffsetX','cameraOffsetY']);
    const booleans=new Set(['visible','locked','clickTrigger','isGlobal','videoSound','enabled','rollOnStart','lightEnabled']);
    const strings=new Set(['name','color','text','srcType','appKey','appCode','particleMode','particleTrigger','particleShape','particleColor','particleOrigin','skillName','keyOverride','toggleKey','bodyType','eventName','triggerMode','state','statusName','lightColor']);
    for(const [key,val] of Object.entries(value)) {
      if(!SAFE_KEYS.has(key)) throw new Error('一般屬性指令不允許修改「'+key+'」；請使用專用指令。');
      if(numeric.has(key)&& (typeof val!=='number'||!Number.isFinite(val))) throw new Error('屬性 '+key+' 必須是有限數字。');
      if(booleans.has(key)&&typeof val!=='boolean') throw new Error('屬性 '+key+' 必須是布林值。');
      if(strings.has(key)&&typeof val!=='string') throw new Error('屬性 '+key+' 必須是字串。');
      if(key==='color'&&!/^#[0-9a-f]{6}$/i.test(val)) throw new Error('color 必須是 #RRGGBB。');
      if((key==='width'||key==='height'||key==='size')&&val<=0) throw new Error('尺寸必須大於 0。');
      if(key==='particleCount'&&(val<0||val>10000)) throw new Error('particleCount 必須介於 0 到 10000。');
    }
    return value;
  }
  function validateMaterial(value) {
    dataObject(value,'material');
    const allowed=['model','opacity','emission','emissionColor','castsShadow','blendMode','roughness','metallic','reflectivity','ior','refraction','transmission','frost','thickness','tint','clearcoat','clearcoatRoughness','mirrorBlur','glowRadius','distortionX','distortionY'];
    for(const [key,val] of Object.entries(value)) {
      if(!allowed.includes(key)) throw new Error('不允許的材質欄位：'+key);
      if(key==='model'&&!['standard','mirror','emissive','glass','metal','matte','frosted'].includes(val)) throw new Error('不支援的材質模型。');
      if(key==='blendMode'&&!['normal','add','screen','multiply'].includes(val)) throw new Error('不支援的混合模式。');
      if(['opacity','emission','roughness','metallic','reflectivity','refraction','transmission','frost','thickness','clearcoat','clearcoatRoughness','mirrorBlur','glowRadius','distortionX','distortionY','ior'].includes(key)&& (typeof val!=='number'||!Number.isFinite(val))) throw new Error('材質 '+key+' 必須是有限數字。');
      if(['tint','emissionColor'].includes(key)&&(typeof val!=='string'||!/^#[0-9a-f]{6}$/i.test(val))) throw new Error('材質顏色必須是 #RRGGBB。');
      if(key==='castsShadow'&&typeof val!=='boolean') throw new Error('castsShadow 必須是布林值。');
      if(['opacity','roughness','metallic','reflectivity','refraction','transmission','frost','clearcoat','clearcoatRoughness'].includes(key)&&(val<0||val>1)) throw new Error('材質 '+key+' 必須介於 0 到 1。');
      if(key==='ior'&&(val<1||val>3)) throw new Error('材質 ior 必須介於 1 到 3。');
    }
    return value;
  }
  function noCycle(node,parentId) {
    let cursor=parentId==null?null:find(parentId),visited=new Set();
    if(cursor&&String(cursor.id)===String(node.id)) throw new Error('節點不能成為自己的子節點。');
    while(cursor) { if(String(cursor.id)===String(node.id)) throw new Error('重新掛載會形成父子循環。'); if(visited.has(String(cursor.id))) throw new Error('目前場景已有循環階層。'); visited.add(String(cursor.id)); cursor=cursor.parentId==null?null:find(cursor.parentId); }
  }
  function registerNodeCreate(name,forceParent) {
    register(name,name==='node.create'?'新增場景節點。':'新增指定父節點下的組件／子節點。','node',
      {node_type:{type:'string',max:80},name:{type:'string',max:120},parent_id:{type:'nullable_id'},x:{type:'number',min:-100000,max:100000},y:{type:'number',min:-100000,max:100000},width:{type:'number',min:.1,max:100000},height:{type:'number',min:.1,max:100000},color:{type:'string',max:32},properties:{type:'object'}},
      name==='node.create'?['node_type']:['node_type','parent_id'],
      (p,o)=>{
        requirePermission(o,'createNodes','新增物件／組件');
        const type=p.node_type,info=global.PlumeCoreAIHost?.getEngineInfo?.();
        if(info?.nodeTypes&&!info.nodeTypes.includes(type)&&!global.PlumeUISystem?.types?.includes(type)) throw new Error('引擎未註冊節點類型：'+type);
        const parentId=forceParent? p.parent_id : (p.parent_id??null);
        if(parentId!=null&&!find(parentId)) throw new Error('找不到父節點：'+parentId);
        const props=safeProps(p.properties||{}),extra={};
        for(const k of ['x','y','width','height','color']) if(p[k]!==undefined) extra[k]=p[k];
        Object.assign(extra,props);
        const nameText=p.name||type;
        if(isAI(o)) {
          if(type==='light_point') requirePermission(o,'editRendering','修改光影');
          return stage(o,{type:'create_node',node_type:type,name:nameText,parent_id:parentId,properties:extra});
        }
        requireEditor();
        let parent=parentId==null?null:find(parentId);
        if(type==='ui_canvas') parent=null;
        else if(type.startsWith('ui_')&&(!parent||!['ui_canvas','ui_panel'].includes(parent.nodeType))) parent=objects().find(n=>n.nodeType==='ui_canvas')||null;
        if(type.startsWith('ui_')&&type!=='ui_canvas'&&!parent) {
          parent=requireFn(global.createNewObject,'節點建立介面')(null,'ui_canvas','UI 畫布',0,0,520,340,'#000000');
          Object.assign(parent,global.PlumeUISystem?.getDefaults?.('ui_canvas')||{});
        }
        const defaults=global.PlumeUISystem?.getDefaults?.(type)||{};
        const node=requireFn(global.createNewObject,'節點建立介面')(parent?.id??null,type,nameText,p.x??defaults.x??40,p.y??defaults.y??40,p.width??defaults.width??60,p.height??defaults.height??60,p.color||defaults.color||'#47a3ff');
        Object.assign(node,defaults,extra);
        requireFn(global.selectGameObject,'節點選取介面')(node.id);
        changed();
        return {created:true,node:summary(node)};
      },true);
  }

  register('system.catalog','列出可用的一次性引擎操作指令。','system',NO_FIELDS,[],(p,o)=>catalog({source:o.source}),true);
  register('scene.inspect','讀取目前專案、房間與場景節點摘要。','scene',NO_FIELDS,[],(p,o)=>{
    requirePermission(o,'readStructure','讀取場景與節點結構');
    const project=global.PlumeCoreAIHost?.getProjectData?.(); if(!project) throw new Error('無法讀取目前專案。');
    const nodes=(project.objects||[]).map(summary);
    return {project:project.name||'未命名專案',active_room_id:project.activeRoomId||null,rooms:(project.rooms||[]).map(r=>({id:r.id,name:r.name})),node_count:nodes.length,nodes:nodes.slice(0,250),truncated:nodes.length>250};
  },true);
  register('scene.search','依名稱、ID 或類型搜尋場景節點。','scene',{query:{type:'string',max:160},node_type:{type:'string',max:80}},['query'],(p,o)=>{
    requirePermission(o,'readStructure','讀取場景與節點結構');
    const q=p.query.trim().toLowerCase(); if(!q) throw new Error('搜尋條件不可空白。');
    const hits=objects().filter(n=>(String(n.name||'').toLowerCase().includes(q)||String(n.id).toLowerCase().includes(q)||String(n.nodeType||'').toLowerCase().includes(q))&&(!p.node_type||n.nodeType===p.node_type));
    return {count:hits.length,matches:hits.slice(0,100).map(summary),truncated:hits.length>100};
  },true);
  register('scene.select','在階層與 Inspector 選取節點。','scene',{node_id:{type:'id'}},['node_id'],(p,o)=>{
    requirePermission(o,'operateEngine','操作編輯器'); const node=find(p.node_id); if(!node) throw new Error('找不到節點 ID：'+p.node_id);
    requireFn(global.selectGameObject,'節點選取介面')(node.id); return {selected:true,node:summary(node)};
  },true);
  register('node.inspect','讀取單一節點的屬性與子節點。','node',{node_id:{type:'id'}},['node_id'],(p,o)=>{
    requirePermission(o,'readStructure','讀取場景與節點結構'); const n=find(p.node_id); if(!n) throw new Error('找不到節點 ID：'+p.node_id);
    const out=summary(n); out.properties={};
    for(const key of SAFE_KEYS) if(n[key]!==undefined) { if(isAI(o)&&!o.permissions?.readMaterialsLighting&&(key==='material'||['lightColor','lightRadius','lightIntensity','lightEnabled','lightX','lightY','radius','intensity'].includes(key))) continue; out.properties[key]=n[key]; }
    if(!isAI(o)||o.permissions?.readScripts) { out.scriptText=n.scriptText||''; out.commandText=n.commandText||''; }
    if(!isAI(o)||o.permissions?.readMaterialsLighting) {
      if(n.material) out.material=clone(n.material);
      for(const key of ['lightColor','lightRadius','lightIntensity','lightEnabled','lightX','lightY']) if(n[key]!==undefined) out[key]=n[key];
    }
    const children=objects().filter(v=>String(v.parentId)===String(n.id));
    return {node:out,children:children.slice(0,100).map(summary),child_count:children.length};
  },true);
  registerNodeCreate('node.create',false);
  registerNodeCreate('node.add_component',true);
  register('node.update','一次更新同一節點的多個一般屬性。','node',{node_id:{type:'id'},properties:{type:'object'}},['node_id','properties'],(p,o)=>{
    if(!isAI(o)) requirePermission(o,'editProperties','修改物件屬性');
    const n=find(p.node_id); if(!n) throw new Error('找不到節點 ID：'+p.node_id);
    const props=safeProps(p.properties); if(!Object.keys(props).length) throw new Error('properties 至少需要一個欄位。');
    if(isAI(o)) return {staged:true,actions:Object.entries(props).map(([property,value])=>stage(o,{type:'set_property',node_id:n.id,property,value}))};
    requireEditor(); Object.assign(n,clone(props)); changed(); return {updated:true,node:summary(n),properties:Object.keys(props)};
  },true);
  register('node.delete','刪除節點及其全部子階層。','node',{node_id:{type:'id'}},['node_id'],(p,o)=>{
    requirePermission(o,'deleteNodes','刪除物件／組件'); const n=find(p.node_id); if(!n) throw new Error('找不到節點 ID：'+p.node_id);
    if(isAI(o)) return stage(o,{type:'delete_node',node_id:n.id});
    requireEditor(); requireFn(global.selectGameObject,'節點選取介面')(n.id); requireFn(global.deleteSelectedObject,'節點刪除介面')(); return {deleted:true,node_id:n.id};
  },true);
  register('node.duplicate','複製節點與整個子階層。','node',{node_id:{type:'id'}},['node_id'],(p,o)=>{
    if(isAI(o)) throw new Error('AI 複製子階層尚未提供安全預覽；可改用 node.create。');
    requireEditor(); const n=find(p.node_id); if(!n) throw new Error('找不到節點 ID：'+p.node_id);
    requireFn(global.selectGameObject,'節點選取介面')(n.id); requireFn(global.duplicateSelectedObject,'節點複製介面')();
    return {duplicated:true,selected_id:global.getSelectedObjectId?.()??null};
  },false);
  register('node.reparent','重新設定節點父子關係。','node',{node_id:{type:'id'},parent_id:{type:'nullable_id'}},['node_id','parent_id'],(p,o)=>{
    requirePermission(o,'reparentNodes','調整物件父子階層'); const n=find(p.node_id); if(!n) throw new Error('找不到節點 ID：'+p.node_id);
    if(p.parent_id!=null&&!find(p.parent_id)) throw new Error('找不到新父節點。');
    let cursor=p.parent_id==null?null:find(p.parent_id),visited=new Set();
    while(cursor){if(String(cursor.id)===String(n.id)) throw new Error('重新掛載會形成父子循環。');if(visited.has(String(cursor.id)))throw new Error('原階層已有循環。');visited.add(String(cursor.id));cursor=cursor.parentId==null?null:find(cursor.parentId);}
    if(isAI(o)) return stage(o,{type:'reparent_node',node_id:n.id,parent_id:p.parent_id});
    requireEditor(); n.parentId=p.parent_id; changed(); return {reparented:true,node_id:n.id,parent_id:n.parentId};
  },true);
  register('node.set_script','替換節點 JavaScript。','node',{node_id:{type:'id'},script:{type:'string',max:50000}},['node_id','script'],(p,o)=>{
    requirePermission(o,'editScripts','修改節點 JS／指令'); const n=find(p.node_id); if(!n) throw new Error('找不到節點。');
    if(isAI(o)) return stage(o,{type:'set_node_script',node_id:n.id,script:p.script});
    requireEditor(); n.scriptText=p.script; requireFn(global.compileScript,'節點 JS 編譯')(n); changed(); return {updated:true,node_id:n.id,characters:p.script.length,compile_error:n.runtime?.error||null};
  },true);
  register('node.set_command','替換節點既有的遊戲指令欄位。','node',{node_id:{type:'id'},command:{type:'string',max:30000}},['node_id','command'],(p,o)=>{
    requirePermission(o,'editScripts','修改節點 JS／指令'); const n=find(p.node_id); if(!n) throw new Error('找不到節點。');
    if(isAI(o)) return stage(o,{type:'set_node_command',node_id:n.id,command:p.command});
    requireEditor(); n.commandText=p.command.replace(/[\r\n]+/g,' ').trim(); changed(); return {updated:true,node_id:n.id};
  },true);
  register('node.set_material','更新節點材質。','node',{node_id:{type:'id'},material:{type:'object'}},['node_id','material'],(p,o)=>{
    requirePermission(o,'editMaterials','修改材質／半透明'); const n=find(p.node_id); if(!n) throw new Error('找不到節點。');
    if(!['rect','shape_rect','shape_text','shape_sprite'].includes(n.nodeType)) throw new Error('此節點類型不支援材質。');
    validateMaterial(p.material);
    if(isAI(o)) return stage(o,{type:'set_material',node_id:n.id,material:clone(p.material)});
    requireEditor();
    const nextMaterial=Object.assign({},n.material||{},clone(p.material));
    n.material=global.PlumeMaterialCore?.normalize?.(nextMaterial)||nextMaterial; changed(); return {updated:true,node_id:n.id,material:clone(n.material)};
  },true);

  register('room.list','列出專案房間。','room',NO_FIELDS,[],(p,o)=>{
    requirePermission(o,'readStructure','讀取場景與節點結構');
    return {active_room_id:global.RoomSystem?.activeRoomId?.()??null,rooms:(global.RoomSystem?.getRooms?.()||[]).map(r=>({id:r.id,name:r.name,loaded:!!r.loaded,lifecycle:r.lifecycle,simulation:r.simulation}))};
  },true);
  register('room.create','建立並切換到新房間。','room',{name:{type:'string',max:100}},[],(p,o)=>{
    if(isAI(o)) throw new Error('AI 房間建立尚未接入待確認提案，請由控制台操作。');
    requireEditor(); const r=requireFn(global.RoomSystem?.addRoom,'房間系統')(p.name||''); return {created:true,room:{id:r.id,name:r.name}};
  },false);
  register('room.switch','切換目前編輯房間。','room',{room_id:{type:'id'}},['room_id'],(p,o)=>{
    if(isAI(o)) throw new Error('AI 房間切換僅允許使用者操作。');
    requireEditor(); if(!global.RoomSystem?.switchRoom?.(String(p.room_id))) throw new Error('找不到房間。'); return {switched:true,room_id:String(p.room_id)};
  },false);
  register('room.load','載入指定房間。','room',{room_id:{type:'id'}},['room_id'],(p,o)=>{
    if(isAI(o)) throw new Error('AI 房間載入僅允許使用者操作。');
    requireEditor(); if(!global.RoomSystem?.loadRoom?.(String(p.room_id))) throw new Error('房間載入失敗。'); return {loaded:true,room_id:String(p.room_id)};
  },false);
  register('room.unload','卸載非活動房間。','room',{room_id:{type:'id'}},['room_id'],(p,o)=>{
    if(isAI(o)) throw new Error('AI 房間卸載僅允許使用者操作。');
    requireEditor(); if(!global.RoomSystem?.unloadRoom?.(String(p.room_id))) throw new Error('房間卸載失敗；不可卸載活動房間。'); return {unloaded:true,room_id:String(p.room_id)};
  },false);
  register('room.teleport','將場景節點傳送至指定房間座標。','room',{node_id:{type:'id'},room_id:{type:'id'},x:{type:'number'},y:{type:'number'},preserve_velocity:{type:'boolean'}},['node_id','room_id','x','y'],(p,o)=>{
    if(isAI(o)) throw new Error('AI 傳送操作僅允許使用者操作。'); requireEditor();
    const n=find(p.node_id); if(!n) throw new Error('找不到節點。');
    if(!global.RoomSystem?.teleportActor?.(n,{roomId:String(p.room_id),x:p.x,y:p.y,preserveVelocity:p.preserve_velocity===true,reason:'engine-command'})) throw new Error('傳送失敗，請確認目的房間存在且已載入。');
    return {teleported:true,node_id:n.id,room_id:String(p.room_id),x:p.x,y:p.y};
  },false);

  register('editor.play','開始執行遊戲。','editor',NO_FIELDS,[],(p,o)=>{
    requirePermission(o,'operateEngine','操作編輯器'); if(global.PlumeCoreAIHost?.getIsPlaying?.()) return {playing:true};
    requireFn(global.togglePlay,'Play 控制')(); return {playing:true};
  },true);
  register('editor.stop','停止遊戲執行。','editor',NO_FIELDS,[],(p,o)=>{
    requirePermission(o,'operateEngine','操作編輯器'); if(!global.PlumeCoreAIHost?.getIsPlaying?.()) return {playing:false};
    requireFn(global.togglePlay,'Play 控制')(); return {playing:false};
  },true);
  register('editor.save','儲存目前專案。','editor',NO_FIELDS,[],(p,o)=>{
    requirePermission(o,'operateEngine','操作編輯器'); return {saved:!!requireFn(global.PlumeCoreAIHost?.saveProject,'專案儲存')()};
  },true);
  register('editor.camera.reset','重置編輯攝影機。','editor',NO_FIELDS,[],(p,o)=>{
    if(isAI(o)) throw new Error('攝影機視角操作僅限控制台。'); requireEditor(); requireFn(global.resetCamera,'攝影機重置')(); return {reset:true};
  },false);
  register('editor.camera.zoom','設定編輯攝影機縮放倍率。','editor',{factor:{type:'number',min:.2,max:5}},['factor'],(p,o)=>{
    if(isAI(o)) throw new Error('攝影機視角操作僅限控制台。'); requireEditor();
    const el=global.document?.getElementById('editorCameraZoom'); if(el) el.value=String(p.factor);
    requireFn(global.updateEditorCameraZoom,'攝影機縮放')(); return {zoom:p.factor};
  },false);
  register('editor.camera.panel.toggle','切換攝影機設定面板。','editor',NO_FIELDS,[],(p,o)=>{
    if(isAI(o)) throw new Error('攝影機面板操作僅限控制台。'); requireEditor(); requireFn(global.toggleCameraPanel,'攝影機面板')(); return {toggled:true};
  },false);
  register('editor.grid.toggle','切換編輯網格顯示。','editor',NO_FIELDS,[],(p,o)=>{
    if(isAI(o)) throw new Error('網格顯示操作僅限控制台。'); requireEditor(); requireFn(global.toggleGrid,'網格切換')(); return {toggled:true};
  },false);
  register('editor.physics_debug.toggle','切換物理除錯視覺化。','editor',NO_FIELDS,[],(p,o)=>{
    if(isAI(o)) throw new Error('物理除錯操作僅限控制台。'); requireEditor(); requireFn(global.togglePhysicsDebug,'物理除錯切換')(); return {toggled:true};
  },false);
  register('editor.lighting.set','設定 2D 環境光與陰影。','editor',{enabled:{type:'boolean'},ambient_intensity:{type:'number',min:0,max:1},ambient_color:{type:'string',max:7},shadows_enabled:{type:'boolean'}},[],(p,o)=>{
    requirePermission(o,'editRendering','修改光影／渲染設定');
    const settings={...(p.enabled===undefined?{}:{enabled:p.enabled}),...(p.ambient_intensity===undefined?{}:{ambientIntensity:p.ambient_intensity}),...(p.ambient_color===undefined?{}:{ambientColor:p.ambient_color}),...(p.shadows_enabled===undefined?{}:{shadowsEnabled:p.shadows_enabled})};
    if(p.ambient_color!==undefined&&!/^#[0-9a-f]{6}$/i.test(p.ambient_color)) throw new Error('ambient_color 必須是 #RRGGBB。');
    if(isAI(o)) return stage(o,{type:'set_render_settings',settings});
    requireEditor(); const current=global.__plumeDebug?.getRenderSettings?.()||{};
    if(p.enabled!==undefined&&!!current.enabled!==p.enabled) requireFn(global.toggleLighting,'光照切換')();
    if(p.ambient_intensity!==undefined){const el=global.document?.getElementById('ambientIntensity');if(el)el.value=String(p.ambient_intensity);}
    if(p.ambient_color!==undefined){const el=global.document?.getElementById('ambientColor');if(el)el.value=p.ambient_color;}
    if(p.shadows_enabled!==undefined){const el=global.document?.getElementById('lightingShadows');if(el)el.checked=p.shadows_enabled;}
    if(p.ambient_intensity!==undefined||p.ambient_color!==undefined||p.shadows_enabled!==undefined) requireFn(global.updateLightingSettings,'光照設定')();
    return {updated:true,settings:global.__plumeDebug?.getRenderSettings?.()||{}};
  },true);
  register('editor.ui.open','開啟目前選取節點的 UI 細部編輯器。','editor',NO_FIELDS,[],(p,o)=>{
    if(isAI(o)) throw new Error('UI 編輯視窗僅限控制台操作。'); requireEditor(); requireFn(global.openUIEditorForSelection,'UI 編輯器')(); return {opened:true};
  },false);
  register('editor.ui.add','新增遊戲 UI 元件。','editor',{type:{type:'string',enum:['ui_panel','ui_scroll_view','ui_text','ui_button','ui_timer','ui_health_bar','ui_random_number','ui_progress_bar','ui_checkbox','ui_slider','ui_virtual_joystick','ui_touch_button']}},['type'],(p,o)=>{
    if(isAI(o)) throw new Error('UI 元件新增僅限控制台操作。'); requireEditor(); requireFn(global.PlumeUISystem?.addEditorElement,'UI 元件新增')(p.type); return {added:true,type:p.type};
  },false);
  register('editor.effects.apply','套用後處理特效預設。','editor',{preset:{type:'string',enum:['none','crt','scanlines','line_gaps','monitor','sepia','glitch']}},['preset'],(p,o)=>{
    if(isAI(o)) throw new Error('畫面特效操作僅限控制台。'); requireEditor(); const select=global.document?.getElementById('screenEffectsPreset'); if(!select) throw new Error('畫面特效選單尚未載入。'); select.value=p.preset; requireFn(global.applyScreenEffectPreset,'畫面特效預設')(); return {applied:true,preset:p.preset};
  },false);
  register('editor.effects.clear','清除後處理特效。','editor',NO_FIELDS,[],(p,o)=>{
    if(isAI(o)) throw new Error('畫面特效操作僅限控制台。'); requireEditor(); requireFn(global.clearScreenEffects,'清除畫面特效')(); return {cleared:true};
  },false);

  register('suite.open','開啟引擎工作區。','suite',NO_FIELDS,[],(p,o)=>{
    if(isAI(o)) throw new Error('引擎工作區視窗僅限控制台開啟。'); requireEditor(); requireFn(global.PlumeEngineSuite?.open,'引擎工作區')(); return {opened:true};
  },false);
  register('suite.stats','讀取 Profiler 效能統計。','suite',NO_FIELDS,[],()=>global.PlumeEngineSuite?.getStatistics?.()||{},true);
  register('suite.physics.set','設定物理全域參數。','suite',{gravity_x:{type:'number',min:-10000,max:10000},gravity_y:{type:'number',min:-10000,max:10000},max_velocity:{type:'number',min:100,max:10000}},[],(p,o)=>{
    if(isAI(o)) throw new Error('物理全域設定目前僅限控制台。'); requireEditor();
    const old=global.PlumeEngineSuite?.settings?.physics||{};
    return requireFn(global.PlumeEngineSuite?.setPhysicsSettings,'物理設定')({gravityX:p.gravity_x??old.gravityX,gravityY:p.gravity_y??old.gravityY,maxVelocity:p.max_velocity??old.maxVelocity});
  },false);
  register('suite.debug.set','設定 Profiler 除錯 Overlay。','suite',{overlay:{type:'boolean'},collisions:{type:'boolean'},grid:{type:'boolean'}},[],(p,o)=>{
    if(isAI(o)) throw new Error('Profiler 顯示設定目前僅限控制台。'); requireEditor();
    const old=global.PlumeEngineSuite?.settings?.debug||{};
    return requireFn(global.PlumeEngineSuite?.setDebugSettings,'除錯設定')({overlay:p.overlay??old.overlay,collisions:p.collisions??old.collisions,grid:p.grid??old.grid});
  },false);
  register('suite.audio.play','播放資源庫音訊。','suite',{asset_id:{type:'string',max:200},loop:{type:'boolean'},volume:{type:'number',min:0,max:1},bus:{type:'string',enum:['sfx','music']},key:{type:'string',max:100}},['asset_id'],(p,o)=>{
    if(isAI(o)) throw new Error('音訊播放目前僅限控制台。'); const opts={}; for(const k of ['loop','volume','bus','key']) if(p[k]!==undefined)opts[k]=p[k];
    const player=requireFn(global.PlumeEngineSuite?.playAudio,'音訊播放')(p.asset_id,opts); return {playing:true,paused:!!player?.paused,key:p.key||p.asset_id};
  },false);
  register('suite.audio.stop','停止指定音訊播放器。','suite',{key:{type:'string',max:100}},['key'],(p,o)=>{
    if(isAI(o)) throw new Error('音訊控制目前僅限控制台。'); return {stopped:!!requireFn(global.PlumeEngineSuite?.stopAudio,'音訊停止')(p.key)};
  },false);
  register('suite.audio.stop_all','停止全部音訊。','suite',NO_FIELDS,[],(p,o)=>{
    if(isAI(o)) throw new Error('音訊控制目前僅限控制台。'); requireFn(global.PlumeEngineSuite?.stopAllAudio,'音訊停止')(); return {stopped:true};
  },false);
  register('suite.audio.volume','設定 Master／Music／SFX 音量。','suite',{bus:{type:'string',enum:['master','music','sfx']},volume:{type:'number',min:0,max:1}},['bus','volume'],(p,o)=>{
    if(isAI(o)) throw new Error('音訊混音設定目前僅限控制台。'); requireFn(global.PlumeEngineSuite?.setBusVolume,'音量設定')(p.bus,p.volume); return {bus:p.bus,volume:p.volume};
  },false);
  register('suite.action_map.bind','設定 Action Map 按鍵。','suite',{action:{type:'string',max:48},key:{type:'string',max:24}},['action','key'],(p,o)=>{
    if(isAI(o)) throw new Error('Action Map 修改僅限控制台。'); return {bound:requireFn(global.PlumeEngineSuite?.setActionBinding,'Action Map')(p.action,p.key)};
  },false);
  register('suite.action_map.unbind','移除 Action Map 動作。','suite',{action:{type:'string',max:48}},['action'],(p,o)=>{
    if(isAI(o)) throw new Error('Action Map 修改僅限控制台。'); return {removed:!!requireFn(global.PlumeEngineSuite?.removeActionBinding,'Action Map')(p.action)};
  },false);
  register('suite.animation.play','播放動畫片段。','suite',{animation_id:{type:'string',max:160}},['animation_id'],(p,o)=>{
    if(isAI(o)) throw new Error('動畫控制僅限控制台。'); return {playing:!!requireFn(global.PlumeEngineSuite?.playAnimation,'動畫播放')(p.animation_id,objects())};
  },false);
  register('suite.animation.stop','停止動畫片段或全部動畫。','suite',{animation_id:{type:'string',max:160}},[],(p,o)=>{
    if(isAI(o)) throw new Error('動畫控制僅限控制台。'); requireFn(global.PlumeEngineSuite?.stopAnimation,'動畫停止')(p.animation_id); return {stopped:true};
  },false);
  register('suite.animation.state','切換動畫狀態機狀態。','suite',{machine_id:{type:'string',max:160},state:{type:'string',max:120}},['machine_id','state'],(p,o)=>{
    if(isAI(o)) throw new Error('動畫狀態機控制僅限控制台。'); return {changed:!!requireFn(global.PlumeEngineSuite?.setAnimationState,'動畫狀態機')(p.machine_id,p.state,objects())};
  },false);
  register('suite.animation.event','對動畫狀態機送出事件。','suite',{machine_id:{type:'string',max:160},event:{type:'string',max:120}},['machine_id','event'],(p,o)=>{
    if(isAI(o)) throw new Error('動畫狀態機控制僅限控制台。'); return {changed:!!requireFn(global.PlumeEngineSuite?.triggerAnimationEvent,'動畫狀態機')(p.machine_id,p.event,objects())};
  },false);
  register('suite.prefab.create','將節點子樹建立為 Prefab。','suite',{name:{type:'string',max:120},node_id:{type:'id'}},['name','node_id'],(p,o)=>{
    if(isAI(o)) throw new Error('Prefab 操作僅限控制台。'); return requireFn(global.PlumeEngineSuite?.createPrefab,'Prefab 建立')(p.name,p.node_id);
  },false);
  register('suite.prefab.instantiate','在場景中生成 Prefab 實例。','suite',{prefab_id:{type:'string',max:160},x:{type:'number'},y:{type:'number'}},['prefab_id'],(p,o)=>{
    if(isAI(o)) throw new Error('Prefab 操作僅限控制台。'); return requireFn(global.PlumeEngineSuite?.instantiatePrefab,'Prefab 生成')(p.prefab_id,p.x,p.y);
  },false);
  register('suite.prefab.remove','移除 Prefab 定義。','suite',{prefab_id:{type:'string',max:160}},['prefab_id'],(p,o)=>{
    if(isAI(o)) throw new Error('Prefab 操作僅限控制台。'); return {removed:!!requireFn(global.PlumeEngineSuite?.removePrefab,'Prefab 刪除')(p.prefab_id)};
  },false);
  register('suite.tilemap.create','新增 Tilemap 地圖。','suite',{name:{type:'string',max:120},x:{type:'number'},y:{type:'number'},columns:{type:'number',min:1,max:256},rows:{type:'number',min:1,max:256},tile_size:{type:'number',min:1,max:256}},[],(p,o)=>{
    if(isAI(o)) throw new Error('Tilemap 建立僅限控制台。'); requireEditor();
    const map=requireFn(global.PlumeEngineSuite?.createTilemap,'Tilemap 建立')(p.name||'Tilemap',p.x??80,p.y??80,p.columns??20,p.rows??14,p.tile_size??24);
    return {created:true,node:summary(map)};
  },false);
  register('suite.tilemap.pathfind','計算 Tilemap 格子路徑。','suite',{node_id:{type:'id'},start:{type:'object'},goal:{type:'object'}},['node_id','start','goal'],(p,o)=>{
    requirePermission(o,'readStructure','讀取場景與節點結構'); const map=find(p.node_id); if(!map||map.nodeType!=='tilemap') throw new Error('指定節點不是 Tilemap。');
    const path=requireFn(global.PlumeEngineSuite?.findGridPath,'Tilemap 尋路')(map,p.start,p.goal); return {path,count:path.length};
  },true);
  register('suite.asset.list','列出資源庫素材。','suite',NO_FIELDS,[],(p,o)=>{
    requirePermission(o,'readStructure','讀取場景與節點結構'); return global.PlumeEngineSuite?.getAssets?.()||[];
  },true);
  register('suite.asset.assign','將素材套用至目前或指定節點。','suite',{asset_id:{type:'string',max:160},node_id:{type:'id'}},['asset_id'],(p,o)=>{
    if(isAI(o)) throw new Error('素材套用僅限控制台。'); const n=p.node_id==null?null:find(p.node_id); if(p.node_id!=null&&!n) throw new Error('找不到目標節點。');
    requireFn(global.PlumeEngineSuite?.assignAsset,'素材套用')(p.asset_id,n||undefined); return {assigned:true,asset_id:p.asset_id,node_id:n?.id??global.getSelectedObjectId?.()??null};
  },false);
  register('suite.asset.remove','移除資源庫素材。','suite',{asset_id:{type:'string',max:160}},['asset_id'],(p,o)=>{
    if(isAI(o)) throw new Error('素材移除僅限控制台。'); return {removed:!!requireFn(global.PlumeEngineSuite?.removeAsset,'素材移除')(p.asset_id)};
  },false);

  register('project.set_name','修改專案名稱。','project',{name:{type:'string',max:120}},['name'],(p,o)=>{
    requirePermission(o,'editProperties','修改專案屬性'); const name=p.name.trim(); if(!name) throw new Error('專案名稱不可空白。');
    if(isAI(o)) return stage(o,{type:'set_project_name',name});
    requireEditor(); if(global.PlumeProjectMeta)global.PlumeProjectMeta.name=name; if(global.__PC_BROWSER_GAME_META__)global.__PC_BROWSER_GAME_META__.name=name;
    global.PlumeCoreAIHost?.saveProject?.(); return {updated:true,name};
  },true);
  register('project.set_low_level_code','替換專案全域底層代碼。','project',{code:{type:'string',max:100000}},['code'],(p,o)=>{
    requirePermission(o,'editLowLevelCode','修改全域底層代碼');
    if(isAI(o)) return stage(o,{type:'set_low_level_code',code:p.code});
    requireEditor(); requireFn(global.PlumeLowCode?.load,'底層代碼載入')(p.code); global.markProjectDirty?.(); return {updated:true,characters:p.code.length};
  },true);
  register('project.set_render_settings','修改全域光照渲染參數。','project',{settings:{type:'object'}},['settings'],(p,o)=>{
    requirePermission(o,'editRendering','修改光影／渲染設定');
    const s=p.settings,allowed=['enabled','ambientIntensity','ambientColor','shadowsEnabled'];
    for(const [k,v] of Object.entries(s)) {
      if(!allowed.includes(k)) throw new Error('不允許的渲染欄位：'+k);
      if(k==='ambientIntensity'&&(!Number.isFinite(v)||v<0||v>1)) throw new Error('ambientIntensity 必須介於 0 到 1。');
      if(k==='ambientColor'&&(typeof v!=='string'||!/^#[0-9a-f]{6}$/i.test(v))) throw new Error('ambientColor 必須是 #RRGGBB。');
      if(['enabled','shadowsEnabled'].includes(k)&&typeof v!=='boolean') throw new Error(k+' 必須是布林值。');
    }
    if(isAI(o)) return stage(o,{type:'set_render_settings',settings:s});
    requireEditor();
    return command('editor.lighting.set',{...(s.enabled===undefined?{}:{enabled:s.enabled}),...(s.ambientIntensity===undefined?{}:{ambient_intensity:s.ambientIntensity}),...(s.ambientColor===undefined?{}:{ambient_color:s.ambientColor}),...(s.shadowsEnabled===undefined?{}:{shadows_enabled:s.shadowsEnabled})},o);
  },true);

  register('3d.inspect','讀取 PlumeCore3D 場景與物件摘要。','3d',NO_FIELDS,[],(p,o)=>{
    requirePermission(o,'readStructure','讀取場景與節點結構'); const s=global.PlumeCore3D?.state; if(!s) throw new Error('PlumeCore3D 尚未載入。');
    return {active:!!s.active,mode:s.mode,selected_id:s.selectedId,object_count:s.objects?.length||0,objects:(s.objects||[]).map(v=>({id:v.id,name:v.name,type:v.type,position:v.position,rotation:v.rotation,scale:v.scale}))};
  },true);
  register('3d.toggle','切換 PlumeCore3D 工作區。','3d',{active:{type:'boolean'}},[],(p,o)=>{
    if(isAI(o)) throw new Error('3D 工作區切換僅限控制台。'); return {active:!!requireFn(global.PlumeCore3D?.toggleMode,'3D 工作區')(p.active)};
  },false);
  register('3d.object.create','新增 3D 幾何物件。','3d',{type:{type:'string',enum:['cube','sphere','plane']},name:{type:'string',max:100}},['type'],(p,o)=>{
    if(isAI(o)) throw new Error('3D 物件建立僅限控制台。'); const v=requireFn(global.PlumeCore3D?.addObject,'3D 物件建立')(p.type,p.name); return {created:true,id:v.id,name:v.name,type:v.type};
  },false);
  register('3d.object.select','選取 3D 物件。','3d',{object_id:{type:'string',max:160}},['object_id'],(p,o)=>{
    if(isAI(o)) throw new Error('3D 物件選取僅限控制台。'); return {selected:!!requireFn(global.PlumeCore3D?.selectObject,'3D 物件選取')(p.object_id)};
  },false);
  register('3d.object.update','修改目前選取 3D 物件欄位。','3d',{key:{type:'string',max:80},value:{type:'any'}},['key','value'],(p,o)=>{
    if(isAI(o)) throw new Error('3D 物件修改僅限控制台。'); if(!requireFn(global.PlumeCore3D?.updateObjectField,'3D 屬性修改')(p.key,p.value)) throw new Error('3D 屬性更新失敗。'); return {updated:true,key:p.key};
  },false);
  register('3d.camera.mode','設定 3D 攝影機模式。','3d',{mode:{type:'string',enum:['firstPerson','thirdPerson','fixed']}},['mode'],(p,o)=>{
    if(isAI(o)) throw new Error('3D 攝影機設定僅限控制台。'); return {updated:!!requireFn(global.PlumeCore3D?.setCameraMode,'3D 攝影機')(p.mode),mode:p.mode};
  },false);
  register('3d.camera.bind','設定 3D 攝影機跟隨目標。','3d',{target_id:{type:'string',max:160}},['target_id'],(p,o)=>{
    if(isAI(o)) throw new Error('3D 攝影機設定僅限控制台。'); return {updated:!!requireFn(global.PlumeCore3D?.bindTarget,'3D 攝影機')(p.target_id)};
  },false);
  register('3d.lighting.set','調整 3D 環境光或照明強度。','3d',{light:{type:'string',enum:['ambient','intensity']},value:{type:'number',min:0,max:4}},['light','value'],(p,o)=>{
    if(isAI(o)) throw new Error('3D 光照設定僅限控制台。'); return {updated:!!requireFn(global.PlumeCore3D?.setLighting,'3D 光照')(p.light,p.value)};
  },false);
  register('external_editor.open_workspace','使用 VS Code 開啟專案資料夾。','external_editor',NO_FIELDS,[],(p,o)=>{
    if(isAI(o)) throw new Error('啟動本機外部程式僅允許使用者操作。'); return requireFn(global.PlumeExternalEditor?.openWorkspace,'VS Code 工作區')();
  },false);
  register('external_editor.open_file','使用 VS Code 開啟已設定的檔案。','external_editor',NO_FIELDS,[],(p,o)=>{
    if(isAI(o)) throw new Error('啟動本機外部程式僅允許使用者操作。'); return requireFn(global.PlumeExternalEditor?.openRelativeFile,'VS Code 檔案')();
  },false);
  register('detail.open','開啟目前節點的細部外觀編輯器。','editor',NO_FIELDS,[],(p,o)=>{
    if(isAI(o)) throw new Error('細部外觀視窗僅限控制台。'); const id=global.getSelectedObjectId?.(); if(id==null)throw new Error('請先選取節點。'); requireFn(global.openDetailEditor,'細部外觀編輯器')(id); return {opened:true,node_id:id};
  },false);
  register('collision.open','開啟目前節點的碰撞輪廓編輯器。','editor',NO_FIELDS,[],(p,o)=>{
    if(isAI(o)) throw new Error('碰撞輪廓視窗僅限控制台。'); const id=global.getSelectedObjectId?.(); if(id==null)throw new Error('請先選取節點。'); requireFn(global.openCollisionEditor,'碰撞輪廓編輯器')(id); return {opened:true,node_id:id};
  },false);

  function command(name,p,o) {
    const spec=registry.get(name);
    if(!spec) throw new Error('未知的引擎操作指令：'+name+'。請執行 system.catalog。');
    if(isAI(o)&&!spec.ai) throw new Error('此指令目前僅開放給控制台，不開放 AI 呼叫。');
    validate(name,p);
    return spec.run(p,o||{});
  }
  function catalog(options) {
    return [...registry.values()].filter(item=>options?.source!=='ai'||item.ai).map(item=>({
      command:item.name,category:item.category,description:item.description,parameters:item.fields,required:item.required.slice(),ai_available:item.ai
    }));
  }
  function parseInput(input) {
    let data=input;
    if(typeof input==='string') { try { data=JSON.parse(input); } catch(e) { throw new Error('指令必須是有效 JSON：'+e.message); } }
    if(!data||typeof data!=='object'||Array.isArray(data)) throw new Error('一次只能輸入一個 JSON 指令物件，不能使用陣列。');
    for(const key of Object.keys(data)) if(!['command','parameters'].includes(key)) throw new Error('指令外層不接受欄位：'+key);
    if(typeof data.command!=='string'||!data.command.trim()) throw new Error('必須提供 command 字串。');
    return {command:data.command.trim(),parameters:data.parameters===undefined?{}:data.parameters};
  }
  function execute(name,parameters,options) {
    if(typeof name!=='string'||!name.trim()) throw new Error('command 必須是字串。');
    const opts=options||{};
    try {
      const result=command(name.trim(),parameters===undefined?{}:parameters,opts);
      if(isAI(opts)&&name.trim()!=='system.catalog') { log('AI 引擎操作：'+name.trim(),'sys'); log(stringify(result),'info'); }
      return {ok:true,command:name.trim(),result:result===undefined?null:result};
    } catch(error) { if(isAI(opts)) log('AI 引擎操作失敗：'+(error?.message||String(error)),'warn'); throw error; }
  }
  function executeInput(input,options) {
    const parsed=parseInput(input);
    return execute(parsed.command,parsed.parameters,options);
  }
  function stringify(value) {
    let result; try { result=JSON.stringify(value,null,2); } catch (_) { result=String(value); }
    if(!result) result=String(value);
    return result.length>14000?result.slice(0,14000)+'\n…（結果過長，已截斷）':result;
  }
  async function runFromConsole() {
    const input=global.document?.getElementById('console-command-input');
    if(!input) return;
    if(!input.value.trim()) { log('請輸入一個 JSON 引擎操作指令。','warn'); return; }
    try {
      const parsed=parseInput(input.value);
      const output=await Promise.resolve(execute(parsed.command,parsed.parameters,{source:'console'}));
      log('執行完成：'+parsed.command,'sys'); log(stringify(output.result),'info');
      input.value=''; input.classList.remove('command-invalid');
    } catch(e) {
      input.classList.add('command-invalid'); log('指令失敗：'+(e?.message||String(e)),'error');
    }
  }
  function bindConsole() {
    const input=global.document?.getElementById('console-command-input');
    const button=global.document?.getElementById('console-command-submit');
    if(!input||!button||input.dataset.bound==='1') return false;
    input.dataset.bound='1';
    button.addEventListener('click',runFromConsole);
    input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();runFromConsole();}});
    return true;
  }
  global.PlumeEngineCommands=Object.freeze({
    version:'1.0.0',execute,executeInput,parseInput,catalog,commandNames:()=>[...registry.keys()],
    aiCommandNames:()=>[...registry.values()].filter(item=>item.ai).map(item=>item.name),bindConsole,runFromConsole
  });
  if(global.document) {
    if(global.document.readyState==='loading') global.document.addEventListener('DOMContentLoaded',bindConsole,{once:true});
    else bindConsole();
  }
})(window);
