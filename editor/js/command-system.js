/* PlumeCore 指令系統 v0.3 - 獨立解析與執行模組 */
(function (global) {
  'use strict';

  const state = new Map();
  const FRAME_DEDUP = new Set();
  const MODE_HANDLERS = new Map();
  let frameId = 0;

  function suggestionForError(message) {
    if (message.includes('未知指令')) return '可用：/move、/resize、/button、/stop、/damage、/heal、/spawn、/play、/wait';
    if (message.includes('必須以')) return '例如：:/move @玩家 {W1=$x+1}';
    if (message.includes('預期「{」')) return '在指令後加入 {輸入源=動作}，例如 {W=y+1}。';
    if (message.includes('缺少「}」')) return '確認每個 { 都有對應的 }。';
    if (message.includes('至少需要一組')) return '加入至少一組 {W=動作}。';
    if (message.includes('輸入源與動作')) return '等號左側放輸入源，右側放動作，例如 {W1=*方塊*}。';
    if (message.includes('模式')) return '模式格式：[(模式名{參數})@目標組件]。';
    return '檢查指令名稱、目標前綴（@／#）及大括號是否成對。';
  }
  function report(message, line = 1, column = 1, severity = 'error') {
    const label = `${severity === 'warning' ? '警告' : '錯誤'} [第 ${line} 行，第 ${column} 欄] ${message}`;
    if (typeof log === 'function') log(label, severity === 'warning' ? 'warn' : 'error');
    return { message, line, column, severity, suggestion: suggestionForError(message) };
  }

  function splitTopLevel(text, delimiter) {
    const parts = [];
    let depthBrace = 0, depthParen = 0, depthBracket = 0, start = 0;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (c === '{') depthBrace++;
      else if (c === '}') depthBrace--;
      else if (c === '(') depthParen++;
      else if (c === ')') depthParen--;
      else if (c === '[') depthBracket++;
      else if (c === ']') depthBracket--;
      if (c === delimiter && depthBrace === 0 && depthParen === 0 && depthBracket === 0) {
        parts.push(text.slice(start, i).trim()); start = i + 1;
      }
    }
    parts.push(text.slice(start).trim());
    return parts.filter(Boolean);
  }

  function readBraced(text, start) {
    if (text[start] !== '{') return null;
    let depth = 0;
    for (let i = start; i < text.length; i++) {
      if (text[i] === '{') depth++;
      if (text[i] === '}') depth--;
      if (depth === 0) return { value: text.slice(start + 1, i), end: i + 1 };
    }
    return null;
  }

  function readBracketed(text, start, open = '[', close = ']') {
    if (text[start] !== open) return null;
    let depth = 0, brace = 0, paren = 0;
    for (let i = start; i < text.length; i++) {
      const c = text[i];
      if (c === open) depth++;
      else if (c === close) depth--;
      else if (c === '{') brace++;
      else if (c === '}') brace--;
      else if (c === '(') paren++;
      else if (c === ')') paren--;
      if (depth === 0 && brace === 0 && paren === 0) return { value: text.slice(start, i + 1), end: i + 1 };
    }
    return null;
  }

  function findMappingSeparator(value) {
    const candidates = [];
    for (let i = 0; i < value.length; i++) {
      if (value[i] !== '=') continue;
      const before = value[i - 1] || '', after = value[i + 1] || '';
      if (before === '=' || before === '<' || before === '>' || after === '=') continue;
      candidates.push(i);
    }
    if (!candidates.length) return -1;
    // 條件來源可包含 @狀態=中毒，故以最後一個獨立等號切開動作；按鍵來源則以第一個切開。
    return value.trimStart().startsWith('@') ? candidates[candidates.length - 1] : candidates[0];
  }

  function parseMappings(rest) {
    const mappings = [];
    let i = 0;
    while (i < rest.length) {
      while (/\s/.test(rest[i] || '')) i++;
      if (i >= rest.length) break;
      if (rest[i] !== '{') return { error: `預期「{」；位置 ${i + 1}`, mappings };
      const block = readBraced(rest, i);
      if (!block) return { error: '缺少「}」結束符', mappings };
      const eq = findMappingSeparator(block.value);
      if (eq < 1) return { error: '輸入源與動作之間必須有「=」', mappings };
      const source = block.value.slice(0, eq).trim();
      const action = block.value.slice(eq + 1).trim();
      if (!source || !action) return { error: '輸入源與動作不可為空', mappings };
      mappings.push({ source, action, raw: block.value });
      i = block.end;
    }
    return { mappings };
  }

  function parseLine(text) {
    const source = String(text || '').trim();
    if (!source) return { empty: true };
    const match = source.match(/^(:)?\s*\/([A-Za-z_][\w-]*)\b\s*(.*)$/);
    if (!match) return { error: '指令必須以「/指令名」開頭，例如 /move。' };
    const persistent = !!match[1];
    const command = match[2].toLowerCase();
    let rest = match[3] || '';
    let target = null;
    const trimmedRest = rest.trimStart();
    if (trimmedRest.startsWith('@') || trimmedRest.startsWith('#')) {
      const scope = trimmedRest[0];
      const boundaries = [trimmedRest.indexOf('{'), trimmedRest.indexOf('[')].filter(index => index >= 0);
      const boundary = boundaries.length ? Math.min(...boundaries) : trimmedRest.length;
      const name = trimmedRest.slice(1, boundary).trim();
      if (!name) return { error: '目標名稱不可為空。' };
      target = { scope: scope === '@' ? 'scene' : 'runtime', name };
      rest = trimmedRest.slice(boundary).trimStart();
    }
    const modes = [];
    while (rest.trim().startsWith('[')) {
      const trimmed = rest.trim();
      const startIndex = rest.indexOf('[');
      const block = readBracketed(rest, startIndex, '[', ']');
      if (!block) return { error: '模式描述塊缺少「]」。' };
      const mode = parseModeAction(block.value);
      if (mode?.error) return { error: mode.error };
      modes.push(mode);
      rest = rest.slice(block.end);
    }
    const parsed = rest.trim() ? parseMappings(rest) : { mappings: [] };
    if (parsed.error) return { error: parsed.error };
    if (!['move', 'resize', 'button', 'stop', 'damage', 'heal', 'spawn', 'play', 'wait'].includes(command)) {
      return { error: `未知指令「/${command}」。可用指令：/move、/resize、/button、/stop、/damage、/heal、/spawn、/play、/wait。` };
    }
    if (!parsed.mappings.length && !modes.length) return { error: '指令至少需要一組 {輸入源=動作} 或一個 [模式描述塊]。' };
    return { persistent, command, target, mappings: parsed.mappings, modes, source };
  }

  function allObjects() {
    const list = Array.isArray(gameObjects) ? gameObjects : [];
    const visible = typeof RoomSystem !== 'undefined' ? RoomSystem.visibleObjects(list) : list;
    return global.PlumeWorldStreaming?.filterSimulationObjects?.(visible) || visible;
  }

  function findNamedTarget(target) {
    if (!target) return null;
    const list = allObjects();
    if (target.scope === 'runtime') {
      return list.find(o => o.__runtimeGenerated && o.name === target.name) || null;
    }
    // 名稱重複時，遵守 Hierarchy 從上往下第一個命中的規則。
    return list.find(o => !o.__runtimeGenerated && o.name === target.name) || null;
  }

  function defaultTarget(owner) {
    // 目標省略時，精確指向這條指令所掛載的組件；後續動詞再決定如何作用於宿主物件。
    return owner || null;
  }

  const VISUAL_NODE_TYPES = new Set(['rect', 'shape_rect', 'shape_text', 'shape_sprite']);
  function hostObjectForComponent(target) {
    if (!target || target.parentId == null || VISUAL_NODE_TYPES.has(target.nodeType)) return target;
    return typeof findObject === 'function' ? (findObject(target.parentId) || target) : target;
  }

  function healthComponentForTarget(target) {
    if (!target) return null;
    if (target.nodeType === 'life') return target;
    const host = hostObjectForComponent(target);
    if (host && typeof getChildren === 'function') {
      return getChildren(host.id).find(child => child.nodeType === 'life') || host;
    }
    return host;
  }

  function resolveTarget(parsed, owner, inheritedTarget) {
    if (parsed && parsed.target) return findNamedTarget(parsed.target);
    if (inheritedTarget) return inheritedTarget;
    return defaultTarget(owner);
  }

  function normalizeKeyName(name) {
    const aliases = {
      'SPACE': ' ', 'SPACEBAR': ' ', '空白鍵': ' ', '左鍵': 'MouseLeft', '滑鼠左鍵': 'MouseLeft',
      '右鍵': 'MouseRight', '滑鼠右鍵': 'MouseRight', '上': 'ArrowUp', '下': 'ArrowDown',
      '左': 'ArrowLeft', '右': 'ArrowRight', 'CTRL': 'Control', 'CONTROL': 'Control',
      'ALT': 'Alt', 'SHIFT': 'Shift'
    };
    const upper = String(name).trim().toUpperCase();
    return aliases[upper] || (name.length === 1 ? name.toLowerCase() : name);
  }

  function keyDown(name) {
    const key = normalizeKeyName(name);
    if (typeof keys === 'undefined') return false;
    if (key === 'MouseLeft') return !!keys.MouseLeft;
    if (key === 'MouseRight') return !!keys.MouseRight;
    return !!keys[key] || !!keys[String(key).toLowerCase()] || !!keys[String(key).toUpperCase()];
  }

  function findNamedComponent(name) {
    return allObjects().find(o => !o.__runtimeGenerated && o.name === name) || null;
  }

  function evaluateAtomicTrigger(token, ownerId = null) {
    const cond = token.trim();
    const contactCondition = cond.match(/^(ContactEnter|ContactStay|ContactExit|碰撞進入|持續接觸|碰撞離開)(?:\((.*)\))?$/i);
    if (contactCondition && global.PlumeContactEvents?.wasTriggered) {
      const aliases = { 碰撞進入: 'enter', 持續接觸: 'stay', 碰撞離開: 'exit' };
      const eventType = aliases[contactCondition[1]] || contactCondition[1];
      const selectors = contactCondition[2] ? contactCondition[2].split(',').map(value => value.trim()).filter(Boolean) : [];
      return global.PlumeContactEvents.wasTriggered(eventType, selectors);
    }
    const compCondition = cond.match(/^@(.+?)(<=|>=|==|<|>)(-?\d+(?:\.\d+)?)$/);
    if (compCondition) {
      const obj = findNamedComponent(compCondition[1].trim());
      if (!obj) return false;
      const value = Number(obj.value ?? obj.currentHP ?? obj.hp ?? obj.gravity ?? obj.damage ?? 0);
      const n = Number(compCondition[3]);
      switch (compCondition[2]) {
        case '<': return value < n;
        case '>': return value > n;
        case '<=': return value <= n;
        case '>=': return value >= n;
        case '==': return value === n;
      }
    }
    const stringCondition = cond.match(/^@(.+?)=([^=].*)$/);
    if (stringCondition) {
      const obj = findNamedComponent(stringCondition[1].trim());
      if (!obj) return false;
      const actual = obj.value ?? obj.status ?? obj.effect ?? obj.state ?? obj.name;
      const aliases = { '中毒': 'poison', '燃燒': 'burn', '冰凍': 'freeze', '暈眩': 'stun', '緩速': 'slow', '加速': 'haste', '護盾': 'shield', '再生': 'regen' };
      const expected = aliases[stringCondition[2].trim()] || stringCondition[2].trim();
      return String(actual).toLowerCase() === expected.toLowerCase();
    }
    if (cond.startsWith('@')) {
      const component = findNamedComponent(cond.slice(1));
      if (!component) return false;
      if (component.nodeType === 'timer') return !!component.lastTriggered;
      if (component.nodeType === 'status_effect') return !!component.active;
      if (component.nodeType === 'skill') return component.state === 'active';
      if (component.nodeType === 'trigger_area') return !!component.lastTriggered;
      return true;
    }
    if (ownerId != null && global.PlumeComponentSystem?.isKeyClaimed(ownerId, cond)) return false;
    return keyDown(cond);
  }

  function evaluateTrigger(source, ownerId = null) {
    const alternatives = splitTopLevel(source, '|');
    return alternatives.some(orPart => {
      const all = splitTopLevel(orPart, '&');
      return all.every(token => evaluateAtomicTrigger(token, ownerId));
    });
  }

  function resolveEntityProperty(reference) {
    const m = String(reference).match(/^([@#])([^,\s()+\-*/~]+)\.([A-Za-z_$][\w$]*)$/);
    if (!m) return null;
    const obj = findNamedTarget({ scope: m[1] === '#' ? 'runtime' : 'scene', name: m[2] });
    if (!obj || !(m[3] in obj)) throw new Error(`找不到實體屬性「${reference}」`);
    const value = Number(obj[m[3]]);
    if (!Number.isFinite(value)) throw new Error(`實體屬性「${reference}」不是數字`);
    return value;
  }
  function resolveScalar(value) {
    const text = String(value).trim();
    const prop = resolveEntityProperty(text);
    if (prop !== null) return prop;
    const ref = text.match(/^([@#])(.+)$/);
    if (ref) {
      const obj = findNamedTarget({ scope: ref[1] === '#' ? 'runtime' : 'scene', name: ref[2] });
      if (!obj) throw new Error(`找不到實體「${text}」`);
      for (const key of ['value', 'damage', 'amount', 'currentHP', 'hp', 'gravity', 'maxHP']) {
        if (obj[key] !== undefined && Number.isFinite(Number(obj[key]))) return Number(obj[key]);
      }
      throw new Error(`實體「${text}」沒有可讀取的數值欄位`);
    }
    return evaluateSafeExpression(text);
  }
  function evaluateSafeExpression(expression, randomAllowed = true) {
    let text = String(expression).trim();
    if (randomAllowed) {
      text = text.replace(/(-?\d+)\s*~\s*(-?\d+)/g, (_, a, b) => {
        const lo = Math.min(Number(a), Number(b)), hi = Math.max(Number(a), Number(b));
        return String(Math.floor(Math.random() * (hi - lo + 1)) + lo);
      });
    }
    text = text.replace(/([@#][^,\s()+\-*/~]+\.[A-Za-z_$][\w$]*)/g, ref => {
      const value = resolveEntityProperty(ref);
      if (value === null) throw new Error(`無法解析實體取值「${ref}」`);
      return String(value);
    });
    if (!/^[\d\s.+\-*/()%]+$/.test(text)) throw new Error(`不支援的數值算式：「${expression}」`);
    const value = Function(`"use strict"; return (${text});`)();
    if (!Number.isFinite(value)) throw new Error('算式結果不是有限數字');
    return value;
  }

  function parseModeAction(source) {
    const text = String(source || '').trim();
    if (!text.startsWith('[(')) return null;
    const match = text.match(/^\[\(([\s\S]*?)\)@([^\]]+)\]$/);
    if (!match) return { error: '模式動作格式應為 [(模式名{參數})@目標組件]。' };
    const body = match[1].trim();
    const firstBrace = body.indexOf('{');
    const name = (firstBrace < 0 ? body : body.slice(0, firstBrace)).trim();
    if (!name) return { error: '模式名稱不可為空。' };
    let rest = firstBrace < 0 ? '' : body.slice(firstBrace);
    const params = {};
    while (rest.trim()) {
      rest = rest.trim();
      if (!rest.startsWith('{')) return { error: `模式參數格式錯誤：「${rest}」` };
      const block = readBraced(rest, 0);
      if (!block) return { error: '模式參數缺少「}」。' };
      const eq = block.value.indexOf('=');
      if (eq < 1) return { error: '模式參數必須使用 key=value。' };
      params[block.value.slice(0, eq).trim()] = block.value.slice(eq + 1).trim();
      rest = rest.slice(block.end);
    }
    const targetText = match[2].trim();
    const scope = targetText.startsWith('#') ? 'runtime' : 'scene';
    const targetName = targetText.replace(/^[@#]/, '');
    if (!targetName) return { error: '模式目標不可為空。' };
    return { name, params, target: { scope, name: targetName } };
  }

  function instantiateFromTemplate(instanceName, templateRef, owner) {
    let template = null;
    if (templateRef.startsWith('@')) template = findNamedTarget({ scope: 'scene', name: templateRef.slice(1).trim() });
    else if (templateRef.startsWith('#')) template = findNamedTarget({ scope: 'runtime', name: templateRef.slice(1).trim() });
    if (!template && templateRef) throw new Error(`找不到模板「${templateRef}」`);
    const sourceTree = template ? collectTree(template) : [{ nodeType: 'rect', x: 0, y: 0, width: 40, height: 40, color: '#47a3ff', name: instanceName }];
    const idMap = new Map();
    sourceTree.forEach(item => idMap.set(String(item.id), `${Date.now()}-${Math.random()}`));
    const created = [];
    for (const source of sourceTree) {
      const item = { ...source };
      item.id = idMap.get(String(source.id)) || `${Date.now()}-${Math.random()}`;
      item.parentId = source.parentId != null && idMap.has(String(source.parentId)) ? idMap.get(String(source.parentId)) : null;
      if (source === sourceTree[0]) item.name = instanceName;
      item.__runtimeGenerated = true;
      item.roomId = (owner && owner.roomId) || (typeof RoomSystem !== 'undefined' ? RoomSystem.activeRoomId() : 'room-1');
      item.scriptText = source.scriptText || '';
      item.commandText = source.commandText || '';
      item.runtime = { onUpdate: null, error: null };
      item.vx = 0; item.vy = 0;
      item._particles = [];
      item._imgEl = null; item._videoEl = null;
      created.push(item);
    }
    // visibleObjects() 回傳的是篩選副本；生成必須寫入真正的場景資料陣列。
    if (!Array.isArray(gameObjects)) throw new Error('場景資料尚未初始化，無法生成物件。');
    gameObjects.push(...created);
    if (global.PlumePriority) created.forEach(global.PlumePriority.instrumentObject);
    if (typeof rebuildObjectIndex === 'function') rebuildObjectIndex();
    return created[0];
  }

  function collectTree(root) {
    const result = [], stack = [root];
    while (stack.length) {
      const current = stack.pop();
      result.push(current);
      const children = typeof getChildren === 'function' ? getChildren(current.id) : [];
      for (let i = children.length - 1; i >= 0; i--) stack.push(children[i]);
    }
    return result;
  }

  function createGenerated(name, templateRef, owner) {
    return instantiateFromTemplate(name, templateRef || '', owner);
  }

  function removeGenerated(name) {
    const list = Array.isArray(gameObjects) ? gameObjects : [];
    const target = list.find(o => o.__runtimeGenerated && o.name === name &&
      (typeof RoomSystem === 'undefined' || RoomSystem.visible(o)));
    if (!target) return false;
    const ids = new Set(collectTree(target).map(o => String(o.id)));
    for (let i = list.length - 1; i >= 0; i--) if (ids.has(String(list[i].id))) list.splice(i, 1);
    if (typeof rebuildObjectIndex === 'function') rebuildObjectIndex();
    return true;
  }

  function applyNumericAction(command, action, target) {
    if (!target) throw new Error('找不到操作目標；請確認 @ / # 名稱或組件掛載位置。');
    let value = action.trim();
    const tuple = value.match(/^\(\s*x\s*,\s*y\s*\)\s*=\s*\(\s*([^,]+)\s*,\s*([^\)]+)\s*\)$/i);
    if (tuple) {
      target.x = evaluateSafeExpression(tuple[1]); target.y = evaluateSafeExpression(tuple[2]); return;
    }
    const sizeTuple = value.match(/^\(\s*a\s*,\s*b\s*\)\s*=\s*\(\s*([^,]+)\s*,\s*([^\)]+)\s*\)$/i);
    if (sizeTuple) {
      target.width = Math.max(10, evaluateSafeExpression(sizeTuple[1]));
      target.height = Math.max(10, evaluateSafeExpression(sizeTuple[2])); return;
    }
    const full = value.match(/^\(\s*x\s*,\s*y\s*,\s*a\s*,\s*b\s*\)\s*=\s*\(\s*([^,]+)\s*,\s*([^,]+)\s*,\s*([^,]+)\s*,\s*([^\)]+)\s*\)$/i);
    if (full) {
      target.x = evaluateSafeExpression(full[1]); target.y = evaluateSafeExpression(full[2]);
      target.width = Math.max(10, evaluateSafeExpression(full[3])); target.height = Math.max(10, evaluateSafeExpression(full[4])); return;
    }
    const axis = value.match(/^([xyab])\s*(\+\+|--|\+=|-=|==|=|\+|-)\s*(.+)$/i);
    if (!axis) throw new Error(`無法解析動作「${action}」`);
    const key = axis[1].toLowerCase();
    const current = key === 'x' ? target.x : key === 'y' ? target.y : key === 'a' ? target.width : target.height;
    const amount = axis[2] === '++' || axis[2] === '--' ? 1 : evaluateSafeExpression(axis[3]);
    let next = current;
    if (axis[2] === '==') next = amount;
    else if (axis[2] === '-' || axis[2] === '-=' || axis[2] === '--') next -= amount;
    else next += amount;
    if (key === 'x') target.x = next;
    else if (key === 'y') target.y = next;
    else if (key === 'a') target.width = Math.max(10, next);
    else target.height = Math.max(10, next);
  }

  function parseTimedAction(action) {
    let text = action.trim(), delay = 0, cooldown = 0, duration = 0, repeat = false;
    const repeatMatch = text.match(/^(?:(\d+(?:\.\d+)?)\s*)?\$\s*(?:(\d+(?:\.\d+)?)\s*)?(.*)$/);
    if (repeatMatch) {
      repeat = true; delay = Number(repeatMatch[1] || 0); duration = Number(repeatMatch[2] || 0); text = repeatMatch[3].trim();
    } else {
      const deletePrefix = text.match(/^(\d+(?:\.\d+)?)\s*(?=-\*[^*]+\*)/);
      const prefix = text.match(/^(\d+(?:\.\d+)?)\s*(?=\*[^*]+\*)/);
      if (deletePrefix) { delay = Number(deletePrefix[1]); text = text.slice(deletePrefix[0].length); }
      else if (prefix) { delay = Number(prefix[1]); text = text.slice(prefix[0].length); }
    }
    const suffix = text.match(/(\d+(?:\.\d+)?)\s*$/);
    if (suffix && /\*[^*]+\*\s*$/.test(text.slice(0, suffix.index))) {
      cooldown = Number(suffix[1]); text = text.slice(0, suffix.index).trim();
    }
    return { delay, cooldown, duration, repeat, action: text };
  }

  function executeMode(mode, command, target, owner) {
    const modeTarget = findNamedTarget(mode.target);
    if (!modeTarget) throw new Error(`找不到模式目標「${mode.target.name}」。`);
    const handler = MODE_HANDLERS.get(mode.name.toLowerCase());
    if (!handler) throw new Error(`模式「${mode.name}」尚未註冊執行行為。`);
    handler({ command, action: mode, owner, outerTarget: target, target: modeTarget, params: mode.params });
  }

  function executeAction(command, action, target, owner) {
    let text = action.trim();
    if (!text) return;
    if (text.startsWith('-$')) {
      const wanted = text.slice(2).trim();
      const states = owner && owner.__commandStates ? Object.values(owner.__commandStates) : [];
      states.forEach(item => { if (item.repeatAction === wanted) item.active = false; });
      return;
    }
    // 簡單的存在條件：#物件&動作；物件不存在就不執行。
    const conditionSplit = splitTopLevel(text, '&');
    if (conditionSplit.length > 1) {
      const condition = conditionSplit.shift();
      if (condition.startsWith('#') && !findNamedTarget({ scope: 'runtime', name: condition.slice(1) })) return;
      text = conditionSplit.join('&').trim();
    }
    const timed = parseTimedAction(text);
    text = timed.action;
    if (timed.delay > 0) {
      schedule(owner, () => executeAction(command, text, target, owner), timed.delay, timed.cooldown);
      return;
    }
    if (text.startsWith('[(')) {
      const mode = parseModeAction(text);
      if (!mode || mode.error) throw new Error(mode?.error || '模式動作解析失敗。');
      executeMode(mode, command, target, owner);
      return;
    }
    const randomItems = splitTopLevel(text, '~');
    if (randomItems.length > 1 && randomItems.every(x => /^\*[^*]+\*(?:\s*=\s*[@#].+)?$/.test(x))) {
      text = randomItems[Math.floor(Math.random() * randomItems.length)];
    }
    if (/^-\*[^*]+\*$/.test(text)) {
      removeGenerated(text.slice(2, -1)); return;
    }
    const clone = text.match(/^\*([^*]+)\*\s*=\s*([@#])(.+)$/);
    if (clone) { createGenerated(clone[1], clone[2] + clone[3].trim(), owner); return; }
    const spawn = text.match(/^\*([^*]+)\*$/);
    if (spawn && command === 'button') { createGenerated(spawn[1], '', owner); return; }
    if (command === 'stop') {
      const named = text.match(/^@(.+)$/);
      const selected = named ? findNamedTarget({ scope: 'scene', name: named[1] }) : target;
      const obj = hostObjectForComponent(selected);
      if (obj && obj.runtime) { obj.runtime.suspended = true; obj.runtime.onUpdate = null; }
      return;
    }
    if (command === 'damage' || command === 'heal') {
      const hpTarget = healthComponentForTarget(target);
      if (!hpTarget) throw new Error('找不到生命目標');
      const amount = text ? resolveScalar(text) : 1;
      hpTarget.maxHP = Number(hpTarget.maxHP ?? 100);
      hpTarget.currentHP = Number(hpTarget.currentHP ?? hpTarget.maxHP) + (command === 'heal' ? amount : -amount);
      hpTarget.currentHP = Math.max(0, Math.min(hpTarget.maxHP, hpTarget.currentHP));
      return;
    }
    if (command === 'play') {
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('plume:play', { detail: { value: text, target } }));
      return;
    }
    if (command === 'wait') return;
    applyNumericAction(command, text, hostObjectForComponent(target));
  }

  function schedule(owner, callback, seconds, cooldown) {
    const id = `${owner?.id || 'global'}:${Date.now()}:${Math.random()}`;
    state.set(id, { ownerId: owner?.id, callback, remain: seconds, cooldown: cooldown || 0 });
  }

  function tickScheduled(delta) {
    for (const [id, item] of state) {
      item.remain -= delta;
      if (item.remain <= 0) {
        try { item.callback(); } catch (err) { report(err.message); }
        state.delete(id);
      }
    }
  }

  function commandState(owner, index) {
    owner.__commandStates ||= {};
    return owner.__commandStates[index] ||= { wasDown: false, active: false, elapsed: 0, cooldown: 0, didRun: false };
  }

  function executeMapping(parsed, mapping, owner, target, index, force = false, delta = 0) {
    const key = `${owner.id}:${index}`;
    if (FRAME_DEDUP.has(key)) return;
    const mapState = commandState(owner, index);
    const sourceTokens = splitTopLevel(mapping.source, '&');
    const isDiscrete = sourceTokens.some(t => /1$/.test(t) && !t.startsWith('@'));
    const stripped = mapping.source.replace(/([^\s&|]+)1(?=\s*(?:[&|]|$))/g, '$1');
    const down = evaluateTrigger(stripped, owner?.id);
    const edge = down && !mapState.wasDown;
    mapState.wasDown = down;
    if (mapState.cooldown > 0) mapState.cooldown -= delta;
    if (mapState.pending) return;
    let fire = force || (down && !isDiscrete) || (edge && isDiscrete);
    const actionTimed = parseTimedAction(mapping.action);
    if (actionTimed.repeat) {
      if (fire && !mapState.active) mapState.elapsed = 0;
      if (fire) { mapState.active = true; mapState.repeatAction = actionTimed.action; }
      if (!down && !force && !isDiscrete) mapState.active = false;
      if (mapState.active) {
        mapState.elapsed += delta;
        if (actionTimed.delay > 0 && mapState.elapsed < actionTimed.delay) fire = false;
        else if (actionTimed.duration > 0 && mapState.elapsed > actionTimed.delay + actionTimed.duration) { mapState.active = false; fire = false; }
        else fire = true;
      }
    }
    if (!fire || mapState.cooldown > 0) return;
    FRAME_DEDUP.add(key);
    try {
      if (actionTimed.delay > 0 && !actionTimed.repeat) {
        mapState.pending = true;
        schedule(owner, () => {
          try { executeAction(parsed.command, actionTimed.action, target, owner); }
          catch (err) { report(err.message); }
          mapState.pending = false;
          mapState.cooldown = actionTimed.cooldown || 0;
        }, actionTimed.delay, 0);
      } else {
        // 重複動作在此層已經管理延遲與持續時間；執行時只送入剝除時間標記後的動作。
        const actionToRun = actionTimed.repeat ? actionTimed.action : mapping.action;
        executeAction(parsed.command, actionToRun, target, owner);
        mapState.cooldown = actionTimed.cooldown || 0;
      }
    } catch (err) { report(err.message); mapState.pending = false; }
  }

  function tick(delta = 0) {
    tickScheduled(delta);
    frameId++; FRAME_DEDUP.clear();
    for (const owner of allObjects()) {
      if (owner.__runtimeGenerated || !owner.commandText || !owner.commandText.trim()) continue;
      const parsed = parseLine(owner.commandText);
      if (parsed.error) { if (!owner.__commandErrorShown) { owner.__commandErrorShown = true; report(parsed.error); } continue; }
      owner.__commandErrorShown = false;
      const target = resolveTarget(parsed, owner);
      if (parsed.modes && parsed.modes.length && (parsed.persistent || !owner.__commandModesDidRun)) {
        parsed.modes.forEach(mode => { try { executeMode(mode, parsed.command, target, owner); } catch (err) { report(err.message); } });
        if (!parsed.persistent) owner.__commandModesDidRun = true;
      }
      parsed.mappings.forEach((mapping, index) => {
        const mapState = commandState(owner, index);
        if (!parsed.persistent && mapState.didRun) return;
        executeMapping(parsed, mapping, owner, target, index, false, delta);
        if (!parsed.persistent) mapState.didRun = true;
      });
    }
  }

  function executeInline(command, action, target, owner, force = true) {
    const resolved = target || defaultTarget(owner);
    const targets = Array.isArray(resolved) ? resolved : [resolved];
    if (!targets.length) { executeAction(command || 'move', action, null, owner); return; }
    for (const one of targets) executeAction(command || 'move', action, one, owner);
  }

  function validate(text) {
    const parsed = parseLine(text);
    if (parsed.empty) return [];
    if (parsed.error) return [report(parsed.error)];
    for (const mapping of parsed.mappings) {
      if (!mapping.source || !mapping.action) return [report('輸入源與動作不可為空。')];
      if (mapping.action.trim().startsWith('[(')) {
        const mode = parseModeAction(mapping.action);
        if (mode?.error) return [report(mode.error)];
      }
    }
    return [];
  }

  function registerMode(name, handler) {
    if (!name || typeof handler !== 'function') throw new Error('模式註冊需要名稱與函式。');
    MODE_HANDLERS.set(String(name).toLowerCase(), handler);
    return () => MODE_HANDLERS.delete(String(name).toLowerCase());
  }
  function reset() {
    state.clear(); FRAME_DEDUP.clear(); frameId = 0;
    if (Array.isArray(gameObjects)) gameObjects.forEach(obj => { delete obj.__commandStates; delete obj.__commandErrorShown; delete obj.__commandModesDidRun; });
  }

  global.PlumeCommands = {
    parseLine, parseMappings, findMappingSeparator, parseModeAction, parseTimedAction, registerMode, evaluateTrigger, executeInline, executeAction, tick, reset,
    validate, findNamedTarget, defaultTarget, hostObjectForComponent, splitTopLevel, report
  };
})(window);
