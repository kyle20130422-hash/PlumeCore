(function (global) {
  'use strict';
  // Runtime-only allowlisted command runner for UI buttons. Never evaluates JavaScript.
  const MAX_STEPS = 64, MAX_JSON_LENGTH = 65536;
  const NODE_TYPES = new Set(['rect', 'shape_rect', 'shape_text', 'shape_sprite']);
  const COMPONENT_TYPES = new Set([
    'wall_collider','char_collider','wasd','gravity','jump','bounce','camera_follow',
    'world_bounds','particle','life','damage','projectile','skill','timer','random',
    'trigger_area','status_effect','state_machine','object_pool','room_portal',
    'light_point','gravity_inversion'
  ]);
  const PROPERTY_TYPES = {
    name:'string',text:'string',color:'color',bodyType:'bodyType',eventName:'string',
    triggerMode:'string',statusName:'string',state:'string',skillName:'string',
    keyOverride:'string',toggleKey:'string',particleMode:'string',particleTrigger:'string',
    particleShape:'string',particleColor:'color',particleOrigin:'string',lightColor:'color',
    visible:'boolean',locked:'boolean',enabled:'boolean',isTrigger:'boolean',
    rollOnStart:'boolean',lightEnabled:'boolean',
    x:'number',y:'number',width:'positive',height:'positive',speed:'number',
    speedX:'number',speedY:'number',gravity:'number',jumpForce:'number',mass:'number',
    gravityScale:'number',drag:'number',friction:'number',restitution:'number',
    velocityX:'number',velocityY:'number',maxHP:'number',currentHP:'number',
    damage:'number',cooldown:'number',duration:'number',charges:'number',
    currentCharges:'number',size:'positive',min:'number',max:'number',
    lightRadius:'number',lightIntensity:'number',lightX:'number',lightY:'number',
    radius:'number',intensity:'number',remaining:'number',particleCount:'number',
    particleSpeed:'number',particleLifetime:'number',particleSize:'number',
    particleInterval:'number',cameraOffsetX:'number',cameraOffsetY:'number'
  };
  const COMMANDS = {
    'room.create': {
      fields:{name:{type:'string',max:100}}, produces:true,
      run:p=>{
        const room=global.RoomSystem?.addRoom?.(p.name||'');
        if(!room?.id) throw new Error('房間建立功能目前不可用或建立失敗。');
        return {room:{id:room.id,name:room.name}};
      }
    },
    'room.switch': {
      fields:{room_id:{type:'idRef'}}, required:['room_id'],
      run:(p,refs)=>{
        const id=resolveId(p.room_id,refs);
        if(!global.RoomSystem?.switchRoom?.(String(id))) throw new Error('找不到要切換的房間：'+id);
        return {room_id:String(id)};
      }
    },
    'node.create': {
      fields:{
        node_type:{type:'nodeType'},name:{type:'string',max:120},
        parent_id:{type:'nullableIdRef'},x:{type:'number',min:-100000,max:100000},
        y:{type:'number',min:-100000,max:100000},width:{type:'number',min:.1,max:100000},
        height:{type:'number',min:.1,max:100000},color:{type:'color'},properties:{type:'properties'}
      }, required:['node_type'], produces:true,
      run:(p,refs)=>{
        const parentId=p.parent_id==null?null:resolveId(p.parent_id,refs);
        const parent=parentId==null?null:findNode(parentId);
        if(parentId!=null&&!parent) throw new Error('找不到父物件 ID：'+parentId);
        return {node:summarize(createNode(parent,p,false))};
      }
    },
    'node.add_component': {
      fields:{
        node_type:{type:'componentType'},name:{type:'string',max:120},
        parent_id:{type:'idRef'},x:{type:'number',min:-100000,max:100000},
        y:{type:'number',min:-100000,max:100000},width:{type:'number',min:.1,max:100000},
        height:{type:'number',min:.1,max:100000},color:{type:'color'},properties:{type:'properties'}
      }, required:['node_type','parent_id'], produces:true,
      run:(p,refs)=>{
        const parentId=resolveId(p.parent_id,refs),parent=findNode(parentId);
        if(!parent) throw new Error('找不到父物件 ID：'+parentId);
        return {node:summarize(createNode(parent,p,true))};
      }
    },
    'node.update': {
      fields:{node_id:{type:'idRef'},properties:{type:'properties'}},
      required:['node_id','properties'],
      run:(p,refs)=>{
        const id=resolveId(p.node_id,refs),node=findNode(id);
        if(!node) throw new Error('找不到要修改的物件 ID：'+id);
        Object.assign(node,validateProperties(p.properties));
        global.renderScene?.();
        return {node:summarize(node),updated:Object.keys(p.properties)};
      }
    },
    'tilemap.create': {
      fields:{
        name:{type:'string',max:120},x:{type:'number',min:-100000,max:100000},
        y:{type:'number',min:-100000,max:100000},columns:{type:'integer',min:1,max:256},
        rows:{type:'integer',min:1,max:256},tile_size:{type:'number',min:1,max:256}
      }, produces:true,
      run:p=>{
        const map=global.PlumeEngineSuite?.createTilemap?.(
          p.name||'玩家地圖',p.x??80,p.y??80,p.columns??20,p.rows??14,p.tile_size??24
        );
        if(!map?.id) throw new Error('Tilemap 建立功能目前不可用或建立失敗。');
        return {node:summarize(map)};
      }
    },
    'player_map.open_manager': {
      fields:{},
      run:async()=>{
        if(!global.PlumePlayerMaps?.openManager) throw new Error('玩家地圖系統尚未載入。');
        global.PlumePlayerMaps.openManager();
        return {opened:true};
      }
    },
    'player_map.save': {
      fields:{name:{type:'string',max:48},room_id:{type:'idRef'},id:{type:'string',max:80}},
      produces:true,
      run:async(p,refs)=>{
        if(!global.PlumePlayerMaps?.save) throw new Error('玩家地圖系統尚未載入。');
        const roomId=p.room_id==null?undefined:resolveId(p.room_id,refs);
        return {map:await global.PlumePlayerMaps.save({name:p.name,roomId,id:p.id})};
      }
    },
    'player_map.load': {
      fields:{id:{type:'string',max:80},room_name:{type:'string',max:48}},
      required:['id'],produces:true,
      run:async p=>{
        if(!global.PlumePlayerMaps?.load) throw new Error('玩家地圖系統尚未載入。');
        const result=await global.PlumePlayerMaps.load(p.id,{roomName:p.room_name});
        return {room:{id:result.roomId,name:result.name},object_count:result.objectCount,map_id:result.id};
      }
    },
    'player_map.list': {
      fields:{},
      run:async()=>{
        if(!global.PlumePlayerMaps?.list) throw new Error('玩家地圖系統尚未載入。');
        return {maps:await global.PlumePlayerMaps.list()};
      }
    },
    'player_map.delete': {
      fields:{id:{type:'string',max:80}},required:['id'],
      run:async p=>{
        if(!global.PlumePlayerMaps?.remove) throw new Error('玩家地圖系統尚未載入。');
        const removed=await global.PlumePlayerMaps.remove(p.id);
        if(!removed) throw new Error('找不到要刪除的玩家地圖。');
        return {deleted:true,id:p.id};
      }
    },
    'player_map.export': {
      fields:{id:{type:'string',max:80}},required:['id'],
      run:async p=>{
        if(!global.PlumePlayerMaps?.download) throw new Error('玩家地圖系統尚未載入。');
        return {exported:await global.PlumePlayerMaps.download(p.id)};
      }
    }
  };
  function isPlainObject(value) {
    if(!value||typeof value!=='object'||Array.isArray(value)) return false;
    const proto=Object.getPrototypeOf(value);
    return proto===Object.prototype||proto===null;
  }
  function summarize(node) {
    return {id:node.id,parent_id:node.parentId??null,name:node.name,node_type:node.nodeType,
      x:node.x,y:node.y,width:node.width,height:node.height,room_id:node.roomId??null};
  }
  function findNode(id) {
    return (global.__plumeDebug?.getObjects?.()||[]).find(node=>String(node.id)===String(id))||null;
  }
  function validateProperties(properties) {
    if(!isPlainObject(properties)) throw new Error('properties 必須是 JSON 物件。');
    const keys=Object.keys(properties),output={};
    if(!keys.length||keys.length>40) throw new Error('properties 欄位數必須介於 1 到 40。');
    for(const key of keys) {
      if(!Object.prototype.hasOwnProperty.call(PROPERTY_TYPES,key)) throw new Error('不允許修改物件屬性：'+key);
      const type=PROPERTY_TYPES[key],value=properties[key];
      if(!type) throw new Error('不允許修改物件屬性：'+key);
      if(type==='string'&&(typeof value!=='string'||value.length>500)) throw new Error('屬性 '+key+' 必須是 500 字元內的字串。');
      if(type==='color'&&(typeof value!=='string'||!/^#[0-9a-f]{6}$/i.test(value))) throw new Error('屬性 '+key+' 必須是 #RRGGBB 顏色。');
      if(type==='boolean'&&typeof value!=='boolean') throw new Error('屬性 '+key+' 必須是布林值。');
      if(['number','positive'].includes(type)&&(typeof value!=='number'||!Number.isFinite(value))) throw new Error('屬性 '+key+' 必須是有限數字。');
      if(type==='positive'&&value<=0) throw new Error('屬性 '+key+' 必須大於 0。');
      if(type==='bodyType'&&!['static','dynamic','kinematic'].includes(value)) throw new Error('bodyType 僅支援 static、dynamic 或 kinematic。');
      output[key]=value;
    }
    return output;
  }
  function validateField(key,rule,value,aliases) {
    const type=rule.type;
    if(type==='properties'){validateProperties(value);return;}
    if(type==='nodeType'&&(typeof value!=='string'||!NODE_TYPES.has(value))) throw new Error('node_type 不是允許的場景物件類型。');
    if(type==='componentType'&&(typeof value!=='string'||!COMPONENT_TYPES.has(value))) throw new Error('node_type 不是允許的組件類型。');
    if(type==='idRef'||type==='nullableIdRef') {
      if(type==='nullableIdRef'&&value===null)return;
      if(!(typeof value==='string'||(typeof value==='number'&&Number.isFinite(value)))) throw new Error('參數 '+key+' 必須是物件 ID 或先前步驟的參照。');
      if(typeof value==='string'&&value.startsWith('$')) {
        const match=/^\$([A-Za-z][A-Za-z0-9_-]{0,31})$/.exec(value);
        if(!match||!aliases.has(match[1])) throw new Error('參數 '+key+' 使用了尚未建立的指令參照：'+value);
      }
      return;
    }
    const valid=type==='string'?typeof value==='string':
      type==='number'?typeof value==='number'&&Number.isFinite(value):
      type==='integer'?Number.isInteger(value):
      type==='color'?typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value):true;
    if(!valid)throw new Error('參數 '+key+' 類型錯誤。');
    if(typeof value==='string'&&rule.max!=null&&value.length>rule.max)throw new Error('參數 '+key+' 超出字串長度限制。');
    if(typeof value==='number'&&((rule.min!=null&&value<rule.min)||(rule.max!=null&&value>rule.max)))throw new Error('參數 '+key+' 超出允許範圍。');
  }
  function parseAndValidate(input) {
    let raw;
    if(typeof input==='string')raw=input;
    else {try{raw=JSON.stringify(input);}catch(_){throw new Error('內嵌指令不是有效的 JSON 資料。');}}
    if(typeof raw!=='string'||raw.length>MAX_JSON_LENGTH)throw new Error('內嵌指令超過 64 KB 限制。');
    let steps;
    try{steps=JSON.parse(raw);}catch(_){throw new Error('內嵌指令不是有效的 JSON。');}
    if(!Array.isArray(steps)||!steps.length)throw new Error('內嵌指令必須是非空的 JSON 陣列。');
    if(steps.length>MAX_STEPS)throw new Error('單次最多執行 64 條內嵌指令。');
    const aliases=new Set();
    return steps.map((step,index)=>{
      if(!isPlainObject(step))throw new Error('第 '+(index+1)+' 條指令必須是 JSON 物件。');
      for(const key of Object.keys(step))if(!['command','parameters','save_as'].includes(key))throw new Error('第 '+(index+1)+' 條指令不接受欄位：'+key);
      if(typeof step.command!=='string'||!Object.prototype.hasOwnProperty.call(COMMANDS,step.command))throw new Error('第 '+(index+1)+' 條指令不在玩家可執行白名單內。');
      if(!isPlainObject(step.parameters))throw new Error('第 '+(index+1)+' 條指令的 parameters 必須是 JSON 物件。');
      const spec=COMMANDS[step.command];
      for(const key of Object.keys(step.parameters))if(!Object.prototype.hasOwnProperty.call(spec.fields,key))throw new Error('第 '+(index+1)+' 條指令不接受參數：'+key);
      for(const key of spec.required||[])if(!Object.prototype.hasOwnProperty.call(step.parameters,key))throw new Error('第 '+(index+1)+' 條指令缺少必要參數：'+key);
      for(const [key,value]of Object.entries(step.parameters))validateField(key,spec.fields[key],value,aliases);
      let saveAs=null;
      if(step.save_as!==undefined) {
        if(!spec.produces)throw new Error('第 '+(index+1)+' 條指令不能建立 save_as 參照。');
        if(typeof step.save_as!=='string'||! /^[A-Za-z][A-Za-z0-9_-]{0,31}$/.test(step.save_as))throw new Error('save_as 必須是英文字母開頭、最多 32 字元的識別名稱。');
        if(aliases.has(step.save_as))throw new Error('save_as 名稱重複：'+step.save_as);
        saveAs=step.save_as;aliases.add(saveAs);
      }
      return {command:step.command,parameters:JSON.parse(JSON.stringify(step.parameters)),save_as:saveAs,index};
    });
  }
  function resolveId(value,refs) {
    if(typeof value!=='string'||!value.startsWith('$'))return value;
    const entity=refs.get(value.slice(1));
    if(!entity||entity.id==null)throw new Error('無法解析指令參照：'+value);
    return entity.id;
  }
  function createNode(parent,parameters,isComponent) {
    if(typeof global.createNewObject!=='function')throw new Error('遊戲物件建立功能目前不可用。');
    const type=parameters.node_type,defaults=global.PlumeUISystem?.getDefaults?.(type)||{};
    const compact=['camera_follow','light_point','particle'].includes(type);
    const defaultWidth=isComponent?(compact?20:(Number(parent.width)||40)):60;
    const defaultHeight=isComponent?(compact?20:(Number(parent.height)||40)):60;
    const node=global.createNewObject(parent?.id??null,type,parameters.name||type,
      parameters.x??(isComponent?0:(defaults.x??40)),parameters.y??(isComponent?0:(defaults.y??40)),
      parameters.width??(defaults.width??defaultWidth),parameters.height??(defaults.height??defaultHeight),
      parameters.color||defaults.color||'#47a3ff');
    if(!node)throw new Error('引擎未能建立物件：'+type);
    if(Object.keys(defaults).length)Object.assign(node,defaults);
    const props=parameters.properties===undefined?{}:validateProperties(parameters.properties);
    for(const key of ['x','y','width','height','color'])if(parameters[key]!==undefined)props[key]=parameters[key];
    if(Object.keys(props).length)Object.assign(node,props);
    global.renderScene?.();
    return node;
  }
  async function run(input,context={}) {
    let plan;
    try {
      if(!global.__plumeIsPlaying?.()&&!global.PlumeCoreAIHost?.getIsPlaying?.())throw new Error('內嵌指令只能在遊戲執行時使用。');
      plan=parseAndValidate(input);
    } catch(error) {
      return {ok:false,failed_step:0,completed:0,partial:false,error:error.message};
    }
    const refs=new Map(),completed=[];
    for(const step of plan) {
      try {
        const result=await COMMANDS[step.command].run(step.parameters,refs);
        if(step.save_as) {
          const entity=result.room||result.node||result.map;
          if(!entity||entity.id==null)throw new Error('第 '+(step.index+1)+' 條指令沒有回傳可供參照的 ID。');
          refs.set(step.save_as,entity);
        }
        completed.push({step:step.index+1,command:step.command,result});
      } catch(error) {
        const message='第 '+(step.index+1)+' 條內嵌指令失敗：'+error.message;
        global.log?.(message,'error');
        return {ok:false,failed_step:step.index+1,completed:completed.length,partial:completed.length>0,error:error.message,results:completed};
      }
    }
    global.log?.('內嵌指令執行完成，共 '+completed.length+' 條。','sys');
    return {ok:true,completed:completed.length,results:completed,source_id:context.sourceId??null};
  }
  global.PlumeEmbeddedCommands=Object.freeze({
    run,commandNames:()=>Object.keys(COMMANDS),
    limits:Object.freeze({maxSteps:MAX_STEPS,maxJsonLength:MAX_JSON_LENGTH})
  });
})(window);
