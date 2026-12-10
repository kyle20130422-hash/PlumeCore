/* PlumeCore 執行優先級仲裁：指令 > 組件 > JS > 底層代碼 */
(function (global) {
  'use strict';

  const PRIORITY = Object.freeze({
    '底層代碼': 10,
    'JS': 20,
    '組件': 30,
    '指令': 40
  });
  const TRACKED = new Set([
    'x', 'y', 'width', 'height', 'vx', 'vy', 'rotation', 'angle', 'scale', 'opacity',
    'visible', 'color', 'currentHP', 'maxHP', 'hp', 'health', 'value', 'damage',
    'gravity', 'jumpForce', 'inverted', 'active', 'state', 'isGrounded', 'speed',
    'amount', 'shield', 'stacks', 'remaining', 'cooldownRemaining', 'castRemaining'
  ]);
  const SKIP = new Set(['id', 'parentId', 'name', 'nodeType', 'roomId', 'scriptText', 'commandText']);

  const wrapped = new WeakMap();
  const objectIds = new WeakMap();
  let nextObjectId = 1;
  let frameRecords = new Map();
  let currentSource = null;
  let frameActive = false;
  let frameConflicts = new Map();
  let frameScope = 'project';
  const activeConflictsByScope = new Map();
  const blockedWritesByScope = new Map();
  const history = [];
  const MAX_HISTORY = 200;

  function priorityOf(source) {
    if (Object.prototype.hasOwnProperty.call(PRIORITY, source)) return PRIORITY[source];
    return PRIORITY[String(source || '')] || 0;
  }

  function objectIdentity(obj) {
    if (obj && obj.id !== undefined && obj.id !== null) return String(obj.id);
    if (!objectIds.has(obj)) objectIds.set(obj, `anonymous-${nextObjectId++}`);
    return objectIds.get(obj);
  }

  function displayValue(value) {
    if (typeof value === 'string') return `「${value}」`;
    if (value === undefined) return 'undefined';
    try { return JSON.stringify(value); } catch (_) { return String(value); }
  }

  function equalValue(a, b) {
    if (Object.is(a, b)) return true;
    if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) < 1e-9;
    return false;
  }

  function objectFrameRecord(obj, key, storedValue) {
    let fields = frameRecords.get(obj);
    if (!fields) { fields = new Map(); frameRecords.set(obj, fields); }
    let record = fields.get(key);
    if (!record) {
      record = { base: storedValue, writes: new Map() };
      fields.set(key, record);
    }
    return record;
  }

  function lockKey(obj, key) { return `${objectIdentity(obj)}\u0000${key}`; }

  function noteConflicts(obj, key, record, source, value) {
    const currentPriority = priorityOf(source);
    for (const [otherPriority, other] of record.writes) {
      if (otherPriority === currentPriority || equalValue(other.value, value)) continue;
      const lower = otherPriority < currentPriority ? other : { source, value };
      const higher = otherPriority > currentPriority ? other : { source, value };
      const lowerPriority = Math.min(otherPriority, currentPriority);
      const higherPriority = Math.max(otherPriority, currentPriority);
      const targetId = objectIdentity(obj);
      const signature = `${frameScope}\u0000${targetId}\u0000${key}\u0000${lowerPriority}\u0000${higherPriority}`;
      frameConflicts.set(signature, {
        signature,
        scope: frameScope,
        targetId,
        targetName: String(obj.name || obj.id || '未命名物件'),
        property: key,
        lowerSource: lower.source,
        higherSource: higher.source,
        lowerValue: lower.value,
        higherValue: higher.value
      });
    }
  }

  function instrumentObject(obj) {
    if (!obj || typeof obj !== 'object') return obj;
    let keys = wrapped.get(obj);
    if (!keys) { keys = new Set(); wrapped.set(obj, keys); }
    for (const key of Object.keys(obj)) {
      const descriptor = Object.getOwnPropertyDescriptor(obj, key);
      const value = descriptor && Object.prototype.hasOwnProperty.call(descriptor, 'value') ? descriptor.value : undefined;
      const primitive = value === null || ['number', 'string', 'boolean'].includes(typeof value);
      if ((!TRACKED.has(key) && (!primitive || SKIP.has(key))) || SKIP.has(key) || keys.has(key)) continue;
      if (!descriptor || !descriptor.configurable || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) continue;
      let storedValue = descriptor.value;
      Object.defineProperty(obj, key, {
        configurable: true,
        enumerable: descriptor.enumerable,
        get() {
          if (!frameActive || !currentSource) return storedValue;
          const record = objectFrameRecord(obj, key, storedValue);
          const ownWrite = record.writes.get(priorityOf(currentSource));
          // 每個優先層讀取自己的暫存結果，其他較低層的暫存不會污染高層判斷。
          return ownWrite ? ownWrite.value : record.base;
        },
        set(nextValue) {
          if (!frameActive || !currentSource) { storedValue = nextValue; return; }
          const rank = priorityOf(currentSource);
          const scopeLocks = blockedWritesByScope.get(frameScope);
          const lock = scopeLocks && scopeLocks.get(lockKey(obj, key));
          // 已確認的矛盾會持續封鎖低優先層，直到開發者修改其中一個來源。
          if (lock && rank < lock.higherPriority) return;
          const record = objectFrameRecord(obj, key, storedValue);
          noteConflicts(obj, key, record, currentSource, nextValue);
          record.writes.set(rank, { source: currentSource, value: nextValue });
        }
      });
      keys.add(key);
    }
    return obj;
  }

  function instrumentAll(objects) {
    if (!Array.isArray(objects)) return;
    objects.forEach(instrumentObject);
  }

  function beginFrame(objects, scope = 'project') {
    if (frameActive) commitFrame();
    instrumentAll(objects || global.gameObjects);
    frameScope = String(scope || 'project');
    frameRecords = new Map();
    frameConflicts = new Map();
    currentSource = null;
    frameActive = true;
  }

  function withSource(source, callback) {
    if (typeof callback !== 'function') return undefined;
    const previous = currentSource;
    currentSource = Object.prototype.hasOwnProperty.call(PRIORITY, source) ? source : 'JS';
    try { return callback(); }
    finally { currentSource = previous; }
  }

  function commitFrame() {
    if (!frameActive) return;
    // 同一屬性只提交最高優先級的寫入；低層寫入若與高層矛盾即被捨棄。
    for (const [obj, fields] of frameRecords) {
      const metas = wrapped.get(obj);
      for (const [key, record] of fields) {
        if (!record.writes.size) continue;
        let winner = null;
        for (const [rank, write] of record.writes) {
          if (!winner || rank > winner.rank) winner = { rank, write };
        }
        const descriptor = Object.getOwnPropertyDescriptor(obj, key);
        if (!descriptor || typeof descriptor.set !== 'function') continue;
        currentSource = null;
        descriptor.set.call(obj, winner.write.value);
      }
    }

    const activeScopeConflicts = activeConflictsByScope.get(frameScope) || new Map();
    let scopeLocks = blockedWritesByScope.get(frameScope);
    if (!scopeLocks) { scopeLocks = new Map(); blockedWritesByScope.set(frameScope, scopeLocks); }
    for (const [signature, conflict] of frameConflicts) {
      if (!activeScopeConflicts.has(signature)) {
        const message = `[優先級衝突] ${conflict.targetName}.${conflict.property}：${conflict.lowerSource} 的 ${displayValue(conflict.lowerValue)} 被 ${conflict.higherSource} 的 ${displayValue(conflict.higherValue)} 覆蓋；低優先級來源已鎖定，修改相關來源後才會重新評估。`;
        if (typeof global.log === 'function') global.log(message, 'error');
        history.push({ ...conflict, message, resolved: false, time: Date.now() });
        if (history.length > MAX_HISTORY) history.shift();
      }
      activeScopeConflicts.set(signature, conflict);
      const key = `${conflict.targetId}\u0000${conflict.property}`;
      const oldLock = scopeLocks.get(key);
      const higherPriority = Math.max(priorityOf(conflict.lowerSource), priorityOf(conflict.higherSource));
      if (!oldLock || higherPriority > oldLock.higherPriority) scopeLocks.set(key, { higherPriority, conflicts: [signature] });
      else if (!oldLock.conflicts.includes(signature)) oldLock.conflicts.push(signature);
    }
    activeConflictsByScope.set(frameScope, activeScopeConflicts);
    frameRecords.clear();
    frameConflicts.clear();
    currentSource = null;
    frameActive = false;
  }

  function abortFrame() {
    if (!frameActive) return;
    // 放棄尚未提交的本幀寫入，保留上一幀正式狀態。
    frameRecords.clear(); frameConflicts.clear(); currentSource = null; frameActive = false;
  }

  function getConflicts(scope) {
    if (scope !== undefined) return [...(activeConflictsByScope.get(String(scope)) || new Map()).values()].map(item => ({ ...item }));
    return [...activeConflictsByScope.values()].flatMap(map => [...map.values()]).map(item => ({ ...item }));
  }
  function getHistory(scope) {
    return history.filter(item => scope === undefined || item.scope === String(scope)).map(item => ({ ...item }));
  }
  function clearConflicts(reason = '相關來源已修改') {
    for (const [scope, conflicts] of activeConflictsByScope) {
      for (const conflict of conflicts.values()) {
        const message = `[優先級衝突已解除] ${conflict.targetName}.${conflict.property}：${reason}，已解除低優先級鎖定。`;
        if (typeof global.log === 'function') global.log(message, 'sys');
        history.push({ ...conflict, message, resolved: true, time: Date.now() });
        if (history.length > MAX_HISTORY) history.shift();
      }
      conflicts.clear();
    }
    for (const locks of blockedWritesByScope.values()) locks.clear();
    if (frameActive) frameConflicts.clear();
  }

  global.PlumePriority = Object.freeze({
    PRIORITY,
    beginFrame,
    withSource,
    commitFrame,
    abortFrame,
    instrumentObject,
    instrumentAll,
    priorityOf,
    getCurrentSource: () => currentSource,
    getConflicts,
    getHistory,
    clearConflicts,
    clearHistory: () => history.splice(0, history.length)
  });
})(window);
