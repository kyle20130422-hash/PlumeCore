/* PlumeCore 編輯器面板：節點 JS 彈窗、專案底層代碼抽屜、圖示設定 */
(function (global) {
  'use strict';
  let lowCodeDebounce = null;
  let selectedIconFileName = '';
  const commandTemplates = [
    { code: ':/move {W1=$x+1}', title: '移動', detail: '按下 W 後持續往右移動' },
    { code: ':/resize {W=a+10}', title: '調整大小', detail: '按住 W 時增加寬度' },
    { code: ':/button {W1=*方塊*}', title: '生成物件', detail: '按下 W 生成一個執行期物件' },
    { code: ':/button {W1=*方塊*=@模板}', title: '複製模板', detail: '從場景節點模板建立執行期副本' },
    { code: ':/damage {W1=10}', title: '造成傷害', detail: '按下 W 對目標造成 10 點傷害' },
    { code: ':/heal {W1=10}', title: '恢復生命', detail: '按下 W 恢復 10 點生命' },
    { code: ':/stop {W1=@玩家}', title: '停止 JS', detail: '按下 W 停止指定節點的 JS' }
  ];
  const lowCodeTemplates = [
    { code: ';:/move @玩家\n<\n  {W=y+5}\n  {A=x+5}\n  {S=y-5}\n  {D=x-5}\n>', title: '移動組件上下文', detail: '同一個區塊共用 move 與目標' },
    { code: ';:/move @玩家 {W=<>}\n<\n  x+5\n  y+5\n>', title: '多動作觸發', detail: '按 W 同時執行多行動作' },
    { code: ';: @玩家\n<\n  /move {W=y+5}\n  /resize {A=a+10}\n>', title: '共用目標', detail: '多個完整指令繼承外層目標' }
  ];
  let suggestionIndexes = { command: 0, low: 0 };

  const SCRIPT_LANGUAGE_LABELS = Object.freeze({ javascript: 'JavaScript', csharp: 'C#', cpp: 'C++', python: 'Python' });
  function getScriptEditingObject() {
    const id = global.__plumeScriptEditingId ?? selectedObjId;
    return typeof findObject === 'function' ? findObject(id) : null;
  }
  function setScriptLanguageStatus(message, isError = false) {
    const status = document.getElementById('scriptLanguageStatus');
    if (!status) return;
    status.textContent = String(message || '');
    status.classList.toggle('error', !!isError);
  }
  function updateScriptLanguageControls(obj = getScriptEditingObject()) {
    const current = document.getElementById('scriptLanguageCurrent');
    const nodeName = document.getElementById('scriptLanguageNodeName');
    const target = document.getElementById('scriptLanguageTarget');
    const restore = document.getElementById('scriptLanguageRestoreButton');
    const systemButton = document.getElementById('scriptLanguageSystemButton');
    const aiButton = document.getElementById('scriptLanguageAIButton');
    if (!obj) {
      if (current) current.textContent = '—';
      if (nodeName) nodeName.textContent = '尚未選取節點';
      if (target) target.disabled = true;
      if (restore) restore.disabled = true;
      if (systemButton) systemButton.disabled = true;
      if (aiButton) aiButton.disabled = true;
      setScriptLanguageStatus('請先選取場景中的節點，才能轉換該節點的程式語言。');
      return;
    }
    const language = global.PlumeScriptLanguage?.normalizeLanguage?.(obj.scriptLanguage || 'javascript') || 'javascript';
    obj.scriptLanguage = language;
    if (current) current.textContent = SCRIPT_LANGUAGE_LABELS[language] || language;
    if (nodeName) nodeName.textContent = String(obj.name || '未命名節點');
    if (target) { target.disabled = false; target.value = language; }
    if (restore) restore.disabled = !Array.isArray(obj.scriptLanguageBackups) || obj.scriptLanguageBackups.length === 0;
    if (systemButton) systemButton.disabled = false;
    if (aiButton) aiButton.disabled = false;
    setScriptLanguageStatus('轉換前會自動備份目前程式碼；每個節點最多保留最近五份備份。系統轉換可離線使用。');
  }
  function setScriptLanguageBusy(busy) {
    for (const id of ['scriptLanguageTarget', 'scriptLanguageSystemButton', 'scriptLanguageAIButton', 'scriptLanguageRestoreButton', 'scriptEditor']) {
      const control = document.getElementById(id);
      if (control) control.disabled = !!busy;
    }
    if (!busy) {
      const obj = getScriptEditingObject();
      const target = document.getElementById('scriptLanguageTarget');
      const systemButton = document.getElementById('scriptLanguageSystemButton');
      const aiButton = document.getElementById('scriptLanguageAIButton');
      const restore = document.getElementById('scriptLanguageRestoreButton');
      if (target) target.disabled = !obj;
      if (systemButton) systemButton.disabled = !obj;
      if (aiButton) aiButton.disabled = !obj;
      if (restore) restore.disabled = !Array.isArray(obj?.scriptLanguageBackups) || obj.scriptLanguageBackups.length === 0;
    }
  }
  function createScriptLanguageBackup(obj, language) {
    const hasContent = !!String(obj.scriptText || '').trim() || Object.values(obj.scriptLifecycle || {}).some(value => String(value || '').trim());
    if (!hasContent) return;
    const backups = Array.isArray(obj.scriptLanguageBackups) ? obj.scriptLanguageBackups : [];
    backups.push({ language, scriptText: String(obj.scriptText || ''), scriptLifecycle: { ...(obj.scriptLifecycle || {}) }, savedAt: new Date().toISOString() });
    obj.scriptLanguageBackups = backups.slice(-5);
  }
  function collectScriptLanguageConversion(obj, target) {
    const converter = global.PlumeScriptLanguage;
    if (!converter) throw new Error('系統轉換器尚未載入，請重新整理 PlumeCore。');
    const sourceLanguage = converter.normalizeLanguage(obj.scriptLanguage || 'javascript');
    const scriptText = converter.convert(obj.scriptText || '', sourceLanguage, target).code;
    const scriptLifecycle = {};
    for (const hook of ['onStart', 'onFixedUpdate', 'onStop']) {
      const source = String(obj.scriptLifecycle?.[hook] || '');
      scriptLifecycle[hook] = source ? converter.convert(source, sourceLanguage, target).code : '';
    }
    validateScriptLanguageCode(scriptText, target);
    for (const hook of Object.keys(scriptLifecycle)) if (scriptLifecycle[hook]) validateScriptLanguageCode(scriptLifecycle[hook], target);
    return { scriptText, scriptLifecycle };
  }
  function validateScriptLanguageCode(source, language) {
    const converter = global.PlumeScriptLanguage;
    if (!converter) throw new Error('系統轉換器尚未載入。');
    const javascript = converter.toJavaScript(source, language);
    if (String(source || '').trim()) new Function('self', 'dt', 'Input', 'canvas', 'log', 'gameObjects', 'Physics', javascript);
    return javascript;
  }
  function applyScriptLanguageConversion(obj, target, converted, method) {
    const sourceLanguage = obj.scriptLanguage || 'javascript';
    createScriptLanguageBackup(obj, sourceLanguage);
    obj.scriptText = converted.scriptText;
    obj.scriptLifecycle = converted.scriptLifecycle;
    obj.scriptLanguage = target;
    const editor = document.getElementById('scriptEditor');
    if (editor) editor.value = obj.scriptText;
    global.compileScript?.(obj);
    global.markProjectDirty?.();
    global.refreshHierarchy?.();
    updateScriptLanguageControls(obj);
    setScriptLanguageStatus(method + '轉換完成：' + SCRIPT_LANGUAGE_LABELS[sourceLanguage] + ' → ' + SCRIPT_LANGUAGE_LABELS[target] + '。原始碼已備份；執行時會轉成 PlumeCore JavaScript 執行格式。');
    global.log?.('已將「' + obj.name + '」的腳本從 ' + SCRIPT_LANGUAGE_LABELS[sourceLanguage] + ' 轉換為 ' + SCRIPT_LANGUAGE_LABELS[target] + '，並保留原始碼備份。', 'sys');
  }
  function convertScriptLanguageSystem() {
    const obj = getScriptEditingObject();
    const target = document.getElementById('scriptLanguageTarget')?.value;
    if (!obj || !target) return;
    try {
      const normalizedTarget = global.PlumeScriptLanguage.normalizeLanguage(target);
      if (normalizedTarget === (obj.scriptLanguage || 'javascript')) { setScriptLanguageStatus('目前程式已是選取的語言，無須轉換。'); return; }
      const converted = collectScriptLanguageConversion(obj, normalizedTarget);
      applyScriptLanguageConversion(obj, normalizedTarget, converted, '系統');
    } catch (error) {
      setScriptLanguageStatus('系統轉換未完成：' + error.message + '。可改用 PlumeCoreAI 協助，或先保留原始程式碼。', true);
      global.log?.('系統程式語言轉換未完成：' + error.message, 'error');
    }
  }
  async function convertScriptLanguageAI() {
    const obj = getScriptEditingObject();
    const target = document.getElementById('scriptLanguageTarget')?.value;
    const converter = global.PlumeScriptLanguage;
    const ai = global.PlumeCoreAI;
    if (!obj || !target) return;
    if (!converter || typeof ai?.convertScriptLanguage !== 'function') { setScriptLanguageStatus('PlumeCoreAI 轉換介面尚未載入，請重新整理 PlumeCore。', true); return; }
    let sourceLanguage, normalizedTarget;
    try {
      sourceLanguage = converter.normalizeLanguage(obj.scriptLanguage || 'javascript');
      normalizedTarget = converter.normalizeLanguage(target);
    } catch (error) { setScriptLanguageStatus('程式語言設定無效：' + error.message, true); return; }
    if (normalizedTarget === sourceLanguage) { setScriptLanguageStatus('目前程式已是選取的語言，無須轉換。'); return; }
    setScriptLanguageBusy(true);
    setScriptLanguageStatus('PlumeCoreAI 正在分析目前節點程式碼…');
    try {
      const scriptText = String(obj.scriptText || '').trim() ? await ai.convertScriptLanguage(obj.scriptText, sourceLanguage, normalizedTarget) : '';
      const scriptLifecycle = {};
      for (const hook of ['onStart', 'onFixedUpdate', 'onStop']) {
        const source = String(obj.scriptLifecycle?.[hook] || '');
        scriptLifecycle[hook] = source ? await ai.convertScriptLanguage(source, sourceLanguage, normalizedTarget) : '';
      }
      if (getScriptEditingObject()?.id !== obj.id) throw new Error('目前選取的節點已切換，為避免覆蓋其他節點，這次轉換未套用。');
      validateScriptLanguageCode(scriptText, normalizedTarget);
      for (const hook of Object.keys(scriptLifecycle)) if (scriptLifecycle[hook]) validateScriptLanguageCode(scriptLifecycle[hook], normalizedTarget);
      applyScriptLanguageConversion(obj, normalizedTarget, { scriptText, scriptLifecycle }, 'AI');
    } catch (error) {
      setScriptLanguageStatus('AI 轉換未完成：' + error.message + '。原始程式碼沒有變更。', true);
      global.log?.('PlumeCoreAI 程式語言轉換失敗：' + error.message, 'error');
    } finally {
      setScriptLanguageBusy(false);
    }
  }
  function restoreScriptLanguageBackup() {
    const obj = getScriptEditingObject();
    const backups = Array.isArray(obj?.scriptLanguageBackups) ? obj.scriptLanguageBackups : [];
    if (!obj || !backups.length) { setScriptLanguageStatus('目前沒有可還原的程式碼備份。', true); return; }
    const backup = backups.pop();
    obj.scriptLanguageBackups = backups;
    createScriptLanguageBackup(obj, obj.scriptLanguage || 'javascript');
    obj.scriptText = String(backup.scriptText || '');
    obj.scriptLifecycle = { ...(backup.scriptLifecycle || {}) };
    obj.scriptLanguage = global.PlumeScriptLanguage.normalizeLanguage(backup.language || 'javascript');
    const editor = document.getElementById('scriptEditor');
    if (editor) editor.value = obj.scriptText;
    global.compileScript?.(obj);
    global.markProjectDirty?.();
    global.refreshHierarchy?.();
    updateScriptLanguageControls(obj);
    setScriptLanguageStatus('已還原 ' + (SCRIPT_LANGUAGE_LABELS[obj.scriptLanguage] || obj.scriptLanguage) + ' 原始碼；目前版本已另存為備份，可再次還原。');
    global.log?.('已還原「' + obj.name + '」的程式碼備份。', 'sys');
  }
  const PROJECT_SCRIPT_HOOKS = ['onStart', 'onFixedUpdate', 'onStop'];
  const PROJECT_SCRIPT_BACKUP_LIMIT = 5;
  let lastProjectScriptLanguagePreview = null;

  function projectScriptLanguageLabel(language) {
    return SCRIPT_LANGUAGE_LABELS[language] || language || 'JavaScript';
  }
  function projectScriptLanguageObjects() {
    return (Array.isArray(gameObjects) ? gameObjects : []).filter(obj => obj && !obj.__runtimeGenerated);
  }
  function projectScriptLanguageSignature(objects = projectScriptLanguageObjects()) {
    return JSON.stringify(objects.map(obj => [
      String(obj.id), String(obj.scriptLanguage || ''), String(obj.scriptText || ''),
      PROJECT_SCRIPT_HOOKS.map(hook => String(obj.scriptLifecycle?.[hook] || ''))
    ]));
  }
  function getProjectScriptLanguageInfo() {
    const meta = global.PlumeProjectMeta || {};
    const converter = global.PlumeScriptLanguage;
    const objects = projectScriptLanguageObjects();
    const coded = objects.filter(obj => String(obj.scriptText || '').trim() ||
      PROJECT_SCRIPT_HOOKS.some(hook => String(obj.scriptLifecycle?.[hook] || '').trim()));
    const languages = new Set();
    for (const obj of coded) {
      try { languages.add(converter?.normalizeLanguage?.(obj.scriptLanguage || meta.scriptLanguage || 'javascript') || 'javascript'); }
      catch (_) { languages.add('javascript'); }
    }
    const languageList = Array.from(languages);
    return {
      language: languageList.length === 1 ? languageList[0] : (meta.scriptLanguage || 'javascript'),
      mixed: languageList.length > 1 || !!meta.scriptLanguageMixed,
      languages: languageList,
      codedNodes: coded.length,
      totalNodes: objects.length
    };
  }
  function setProjectScriptLanguageStatus(message, isError = false) {
    const status = document.getElementById('scriptLanguageStatus');
    if (!status) return;
    status.textContent = String(message || '');
    status.classList.toggle('error', !!isError);
  }
  function clearProjectScriptLanguagePreview() {
    lastProjectScriptLanguagePreview = null;
    const apply = document.getElementById('scriptLanguageSystemButton');
    if (apply) apply.disabled = true;
    updateProjectScriptLanguagePreviewDetails(null);
    const info = getProjectScriptLanguageInfo();
    setProjectScriptLanguageStatus(info.mixed
      ? '偵測到舊專案包含多種節點語言。預檢會讀取每個節點目前的語言，再統一轉換到目標語言。'
      : '選擇目標語言後，先執行預檢；預檢會檢查所有節點程式碼與生命週期腳本。');
  }
  function updateProjectScriptLanguageControls() {
    const meta = global.PlumeProjectMeta || {};
    const info = getProjectScriptLanguageInfo();
    const current = document.getElementById('scriptLanguageCurrent');
    const nodeCount = document.getElementById('scriptLanguageNodeName');
    const target = document.getElementById('scriptLanguageTarget');
    const apply = document.getElementById('scriptLanguageSystemButton');
    const restore = document.getElementById('scriptLanguageRestoreButton');
    const ai = document.getElementById('scriptLanguageAIButton');
    if (current) {
      current.textContent = info.mixed
        ? (info.languages.length ? '混合：' + info.languages.map(projectScriptLanguageLabel).join('、') : '混合語言（舊專案）')
        : projectScriptLanguageLabel(info.language || meta.scriptLanguage || 'javascript');
    }
    if (nodeCount) nodeCount.textContent = info.codedNodes + ' / ' + info.totalNodes;
    if (target && !target.value) target.value = meta.scriptLanguage || 'javascript';
    if (apply && !lastProjectScriptLanguagePreview) apply.disabled = true;
    if (restore) restore.disabled = !Array.isArray(meta.scriptLanguageBackups) || meta.scriptLanguageBackups.length === 0;
    if (ai) ai.disabled = typeof global.PlumeCoreAI?.convertScriptLanguage !== 'function';
    if (!lastProjectScriptLanguagePreview) {
      setProjectScriptLanguageStatus(info.mixed
        ? '這是舊版混合語言專案。轉換前會保留整份程式碼快照；任何一段失敗都會中止整批轉換。'
        : '語言設定屬於整個專案，包含所有房間、全域物件與新建立的節點。命令語言與全域底層代碼不會被轉換。');
    }
  }
  function makeProjectScriptLanguageSnapshot() {
    const meta = global.PlumeProjectMeta || {};
    return {
      language: meta.scriptLanguage || 'javascript',
      mixed: !!meta.scriptLanguageMixed,
      profile: meta.scriptLanguageProfile ? JSON.parse(JSON.stringify(meta.scriptLanguageProfile)) : null,
      templateManifest: meta.templateManifest ? JSON.parse(JSON.stringify(meta.templateManifest)) : null,
      savedAt: new Date().toISOString(),
      nodes: projectScriptLanguageObjects().map(obj => ({
        id: obj.id,
        name: String(obj.name || '未命名節點'),
        language: obj.scriptLanguage || meta.scriptLanguage || 'javascript',
        scriptText: String(obj.scriptText || ''),
        scriptLifecycle: Object.fromEntries(PROJECT_SCRIPT_HOOKS.map(hook => [hook, String(obj.scriptLifecycle?.[hook] || '')]))
      }))
    };
  }
  function restoreProjectScriptLanguageSnapshot(snapshot) {
    if (!snapshot || !Array.isArray(snapshot.nodes)) throw new Error('專案程式碼備份格式無效。');
    const byId = new Map(projectScriptLanguageObjects().map(obj => [String(obj.id), obj]));
    for (const saved of snapshot.nodes) {
      const obj = byId.get(String(saved.id));
      if (!obj) continue;
      obj.scriptText = String(saved.scriptText || '');
      obj.scriptLifecycle = Object.fromEntries(PROJECT_SCRIPT_HOOKS.map(hook => [hook, String(saved.scriptLifecycle?.[hook] || '')]));
      obj.scriptLanguage = global.PlumeScriptLanguage.normalizeLanguage(saved.language || snapshot.language || 'javascript');
    }
    const meta = global.PlumeProjectMeta || (global.PlumeProjectMeta = {});
    meta.scriptLanguage = global.PlumeScriptLanguage.normalizeLanguage(snapshot.language || 'javascript');
    meta.scriptLanguageMixed = !!snapshot.mixed;
    meta.scriptLanguageProfile = global.PlumeScriptLanguage.normalizeProjectProfile(
      { ...(snapshot.profile || {}), language: meta.scriptLanguage }, meta.scriptLanguage
    );
    if (Object.prototype.hasOwnProperty.call(snapshot, 'templateManifest')) {
      meta.templateManifest = snapshot.templateManifest ? JSON.parse(JSON.stringify(snapshot.templateManifest)) : null;
    }
    for (const obj of projectScriptLanguageObjects()) global.compileScript?.(obj);
    meta.scriptLanguageMixed = getProjectScriptLanguageInfo().mixed;
  }
  function validateProjectScriptLanguageCode(source, language) {
    const converter = global.PlumeScriptLanguage;
    const javascript = converter.toJavaScript(source, language);
    if (String(source || '').trim()) new Function('self', 'dt', 'Input', 'canvas', 'log', 'gameObjects', 'Physics', javascript);
    return javascript;
  }
  function collectProjectScriptLanguageConversion(target) {
    const converter = global.PlumeScriptLanguage;
    if (!converter) throw new Error('程式語言轉換器尚未載入。');
    const entries = [];
    const errors = [];
    let scriptBlocks = 0;
    let convertedBlocks = 0;
    const objects = projectScriptLanguageObjects();
    for (const obj of objects) {
      let sourceLanguage;
      try {
        sourceLanguage = converter.normalizeLanguage(obj.scriptLanguage || global.PlumeProjectMeta?.scriptLanguage || 'javascript');
      } catch (error) {
        errors.push({ node: String(obj.name || obj.id || '未命名節點'), field: '語言設定', message: error.message });
        continue;
      }
      const sourceFields = {
        scriptText: String(obj.scriptText || ''),
        ...Object.fromEntries(PROJECT_SCRIPT_HOOKS.map(hook => [hook, String(obj.scriptLifecycle?.[hook] || '')]))
      };
      const convertedFields = {};
      let failed = false;
      for (const [fieldName, source] of Object.entries(sourceFields)) {
        if (source.trim()) {
          scriptBlocks++;
          if (sourceLanguage !== target) convertedBlocks++;
        }
        try {
          const converted = source.trim()
            ? (sourceLanguage === target ? source : converter.convert(source, sourceLanguage, target).code)
            : '';
          validateProjectScriptLanguageCode(converted, target);
          convertedFields[fieldName] = converted;
        } catch (error) {
          failed = true;
          const displayField = fieldName === 'scriptText' ? '主程式' : fieldName;
          errors.push({ node: String(obj.name || obj.id || '未命名節點'), field: displayField, message: error.message });
        }
      }
      if (!failed) {
        entries.push({
          id: obj.id,
          name: String(obj.name || '未命名節點'),
          sourceLanguage,
          beforeScriptText: sourceFields.scriptText,
          beforeScriptLifecycle: Object.fromEntries(PROJECT_SCRIPT_HOOKS.map(hook => [hook, sourceFields[hook]])),
          scriptText: convertedFields.scriptText || '',
          scriptLifecycle: Object.fromEntries(PROJECT_SCRIPT_HOOKS.map(hook => [hook, convertedFields[hook] || '']))
        });
      }
    }
    const codedNodes = objects.filter(obj =>
      String(obj.scriptText || '').trim() ||
      PROJECT_SCRIPT_HOOKS.some(hook => String(obj.scriptLifecycle?.[hook] || '').trim())).length;
    return { entries, errors, scriptBlocks, convertedBlocks, totalNodes: objects.length, codedNodes };
  }
  function applyProjectScriptLanguageEntries(target, entries, method) {
    const meta = global.PlumeProjectMeta || (global.PlumeProjectMeta = {});
    const before = makeProjectScriptLanguageSnapshot();
    const previousBackups = Array.isArray(meta.scriptLanguageBackups) ? meta.scriptLanguageBackups.slice() : [];
    const nextBackupHistory = previousBackups.concat([before]).slice(-PROJECT_SCRIPT_BACKUP_LIMIT);
    try {
      const byId = new Map(projectScriptLanguageObjects().map(obj => [String(obj.id), obj]));
      for (const entry of entries) {
        const obj = byId.get(String(entry.id));
        if (!obj) throw new Error('轉換期間節點「' + entry.name + '」已不存在，整批操作已取消。');
        obj.scriptText = entry.scriptText;
        obj.scriptLifecycle = { ...entry.scriptLifecycle };
        obj.scriptLanguage = target;
      }
      meta.scriptLanguage = target;
      meta.scriptLanguageMixed = false;
      meta.scriptLanguageProfile = global.PlumeScriptLanguage.createProjectProfile(target);
      if (meta.templateManifest?.scripting) {
        meta.templateManifest.scripting = global.PlumeScriptLanguage.createTemplateScripting(target);
      }
      meta.scriptLanguageBackups = nextBackupHistory;
      for (const obj of projectScriptLanguageObjects()) {
        global.compileScript?.(obj);
        if (obj.runtime?.error) throw new Error('節點「' + obj.name + '」編譯失敗：' + obj.runtime.error);
      }
    } catch (error) {
      restoreProjectScriptLanguageSnapshot(before);
      meta.scriptLanguageBackups = previousBackups;
      throw error;
    }
    const editorObject = getScriptEditingObject();
    const editor = document.getElementById('scriptEditor');
    if (editor && editorObject) editor.value = editorObject.scriptText || '';
    lastProjectScriptLanguagePreview = null;
    global.markProjectDirty?.();
    global.refreshHierarchy?.();
    updateProjectScriptLanguageControls();
    const label = projectScriptLanguageLabel(target);
    setProjectScriptLanguageStatus(method + '整批轉換完成：所有房間與全域物件已統一為 ' + label + '。整批原始碼已備份，可使用「還原上次整批轉換」復原。');
    global.log?.('全專案節點程式碼已統一轉換為 ' + label + '；命令與底層代碼保持不變。', 'sys');
  }
  function updateProjectScriptLanguagePreviewDetails(preview) {
    const output = document.getElementById('scriptLanguagePreviewDetails');
    if (!output) return;
    if (!preview) {
      output.textContent = '尚未產生轉換預覽。';
      return;
    }
    const rows = [];
    for (const entry of preview.entries || []) {
      rows.push('【' + entry.name + '】 ' + projectScriptLanguageLabel(entry.sourceLanguage || 'javascript') + ' → ' + projectScriptLanguageLabel(preview.target));
      const pairs = [['主程式', entry.beforeScriptText || '', entry.scriptText || ''],
        ...PROJECT_SCRIPT_HOOKS.map(hook => [hook, entry.beforeScriptLifecycle?.[hook] || '', entry.scriptLifecycle?.[hook] || ''])];
      for (const [label, before, after] of pairs) {
        if (!String(before).trim() && !String(after).trim()) continue;
        rows.push('--- ' + label + ' / 原始碼 ---');
        rows.push(before || '（空白）');
        rows.push('--- ' + label + ' / 轉換後 ---');
        rows.push(after || '（空白）');
      }
      rows.push('');
    }
    output.textContent = rows.join('\n') || '沒有需要轉換的程式碼；套用後仍會統一專案預設語言。';
  }
  function previewProjectScriptLanguageConversion() {
    const target = document.getElementById('scriptLanguageTarget')?.value;
    if (!target) return;
    try {
      const normalizedTarget = global.PlumeScriptLanguage.normalizeLanguage(target);
      const result = collectProjectScriptLanguageConversion(normalizedTarget);
      if (result.errors.length) {
        lastProjectScriptLanguagePreview = null;
        const apply = document.getElementById('scriptLanguageSystemButton');
        if (apply) apply.disabled = true;
        updateProjectScriptLanguagePreviewDetails(null);
        const details = result.errors.slice(0, 6).map(item => '「' + item.node + '」/' + item.field + '：' + item.message).join('；');
        const remaining = result.errors.length > 6 ? '；另有 ' + (result.errors.length - 6) + ' 項錯誤' : '';
        setProjectScriptLanguageStatus('預檢失敗，共 ' + result.errors.length + ' 項問題；專案完全未修改。' + details + remaining, true);
        return;
      }
      lastProjectScriptLanguagePreview = {
        method: '系統',
        target: normalizedTarget,
        signature: projectScriptLanguageSignature(),
        entries: result.entries,
        scriptBlocks: result.scriptBlocks,
        codedNodes: result.codedNodes,
        totalNodes: result.totalNodes
      };
      updateProjectScriptLanguagePreviewDetails(lastProjectScriptLanguagePreview);
      const apply = document.getElementById('scriptLanguageSystemButton');
      if (apply) apply.disabled = false;
      setProjectScriptLanguageStatus('系統預檢通過：將統一 ' + result.totalNodes + ' 個節點（其中 ' + result.codedNodes + ' 個節點含程式碼），檢查 ' + result.scriptBlocks + ' 段主程式／生命週期腳本；需轉換 ' + result.convertedBlocks + ' 段。尚未修改專案，可展開下方預覽檢查結果。');
    } catch (error) {
      lastProjectScriptLanguagePreview = null;
      updateProjectScriptLanguagePreviewDetails(null);
      setProjectScriptLanguageStatus('預檢未完成：' + error.message + '。專案完全未修改。', true);
    }
  }
  function applyProjectScriptLanguagePreview() {
    const target = document.getElementById('scriptLanguageTarget')?.value;
    if (!target) return;
    const normalizedTarget = global.PlumeScriptLanguage.normalizeLanguage(target);
    if (!lastProjectScriptLanguagePreview || lastProjectScriptLanguagePreview.target !== normalizedTarget ||
        lastProjectScriptLanguagePreview.signature !== projectScriptLanguageSignature()) {
      lastProjectScriptLanguagePreview = null;
      const apply = document.getElementById('scriptLanguageSystemButton');
      if (apply) apply.disabled = true;
      setProjectScriptLanguageStatus('程式碼在預覽後發生變動，這份預覽已失效。請重新執行系統或 AI 預覽。', true);
      return;
    }
    try {
      applyProjectScriptLanguageEntries(normalizedTarget, lastProjectScriptLanguagePreview.entries, lastProjectScriptLanguagePreview.method || '系統');
    } catch (error) {
      setProjectScriptLanguageStatus('整批轉換失敗：' + error.message + '。已回復轉換前的程式碼。', true);
      global.log?.('全專案程式語言轉換失敗：' + error.message, 'error');
    }
  }
  function convertProjectScriptLanguageSystem() {
    applyProjectScriptLanguagePreview();
  }
  async function convertProjectScriptLanguageAI() {
    const target = document.getElementById('scriptLanguageTarget')?.value;
    const ai = global.PlumeCoreAI;
    const converter = global.PlumeScriptLanguage;
    if (!target || typeof ai?.convertScriptLanguage !== 'function') {
      setProjectScriptLanguageStatus('PlumeCoreAI 尚未設定可用的程式碼轉換模型。', true);
      return;
    }
    let normalizedTarget;
    try { normalizedTarget = converter.normalizeLanguage(target); }
    catch (error) { setProjectScriptLanguageStatus('目標語言設定錯誤：' + error.message, true); return; }
    const objects = projectScriptLanguageObjects();
    const signature = projectScriptLanguageSignature(objects);
    const entries = [];
    const sourceCounts = { blocks: 0, codedNodes: 0 };
    setProjectScriptLanguageBusy(true);
    lastProjectScriptLanguagePreview = null;
    try {
      for (let index = 0; index < objects.length; index++) {
        const obj = objects[index];
        const sourceLanguage = converter.normalizeLanguage(obj.scriptLanguage || global.PlumeProjectMeta?.scriptLanguage || 'javascript');
        const convertField = async source => {
          const value = String(source || '');
          if (!value.trim()) return '';
          sourceCounts.blocks++;
          if (sourceLanguage === normalizedTarget) {
            validateProjectScriptLanguageCode(value, normalizedTarget);
            return value;
          }
          const output = await ai.convertScriptLanguage(value, sourceLanguage, normalizedTarget);
          validateProjectScriptLanguageCode(output, normalizedTarget);
          return output;
        };
        const scriptText = await convertField(obj.scriptText);
        const scriptLifecycle = {};
        for (const hook of PROJECT_SCRIPT_HOOKS) scriptLifecycle[hook] = await convertField(obj.scriptLifecycle?.[hook]);
        entries.push({
          id: obj.id, name: String(obj.name || '未命名節點'), sourceLanguage,
          beforeScriptText: String(obj.scriptText || ''),
          beforeScriptLifecycle: Object.fromEntries(PROJECT_SCRIPT_HOOKS.map(hook => [hook, String(obj.scriptLifecycle?.[hook] || '')])),
          scriptText, scriptLifecycle
        });
        if (String(obj.scriptText || '').trim() || PROJECT_SCRIPT_HOOKS.some(hook => String(obj.scriptLifecycle?.[hook] || '').trim())) sourceCounts.codedNodes++;
        setProjectScriptLanguageStatus('AI 正在產生整批轉換預覽：已處理 ' + (index + 1) + ' / ' + objects.length + ' 個節點；目前尚未修改專案。');
      }
      if (signature !== projectScriptLanguageSignature()) throw new Error('轉換期間專案程式碼發生變動，為避免覆蓋新內容，本次預覽已取消。');
      lastProjectScriptLanguagePreview = {
        method: 'AI',
        target: normalizedTarget,
        signature,
        entries,
        scriptBlocks: sourceCounts.blocks,
        codedNodes: sourceCounts.codedNodes,
        totalNodes: objects.length
      };
      updateProjectScriptLanguagePreviewDetails(lastProjectScriptLanguagePreview);
      setProjectScriptLanguageStatus('AI 預覽完成：' + sourceCounts.blocks + ' 段程式碼、' + sourceCounts.codedNodes + ' 個節點已轉換並通過語法檢查。尚未修改專案；展開下方內容檢查後，按「套用整批轉換」。');
    } catch (error) {
      lastProjectScriptLanguagePreview = null;
      updateProjectScriptLanguagePreviewDetails(null);
      setProjectScriptLanguageStatus('AI 整批預覽未完成：' + error.message + '。原始專案保持不變。', true);
      global.log?.('AI 全專案程式語言預覽失敗：' + error.message, 'error');
    } finally {
      setProjectScriptLanguageBusy(false);
      updateProjectScriptLanguageControls();
      if (lastProjectScriptLanguagePreview) {
        const apply = document.getElementById('scriptLanguageSystemButton');
        if (apply) apply.disabled = false;
      }
    }
  }
  function setProjectScriptLanguageBusy(busy) {
    for (const id of ['scriptLanguageTarget', 'scriptLanguagePreviewButton', 'scriptLanguageSystemButton', 'scriptLanguageAIButton', 'scriptLanguageRestoreButton']) {
      const control = document.getElementById(id);
      if (control) control.disabled = !!busy || (id === 'scriptLanguageSystemButton' && !lastProjectScriptLanguagePreview);
    }
  }
  function restoreProjectScriptLanguageBackup() {
    const meta = global.PlumeProjectMeta || (global.PlumeProjectMeta = {});
    const backups = Array.isArray(meta.scriptLanguageBackups) ? meta.scriptLanguageBackups.slice() : [];
    if (!backups.length) {
      setProjectScriptLanguageStatus('目前沒有可還原的全專案程式碼備份。', true);
      return;
    }
    const backup = backups.pop();
    const current = makeProjectScriptLanguageSnapshot();
    try {
      restoreProjectScriptLanguageSnapshot(backup);
      meta.scriptLanguageBackups = backups.concat([current]).slice(-PROJECT_SCRIPT_BACKUP_LIMIT);
      lastProjectScriptLanguagePreview = null;
      const editorObject = getScriptEditingObject();
      const editor = document.getElementById('scriptEditor');
      if (editor && editorObject) editor.value = editorObject.scriptText || '';
      global.markProjectDirty?.();
      global.refreshHierarchy?.();
      updateProjectScriptLanguageControls();
      setProjectScriptLanguageStatus('已還原上一次全專案程式碼轉換；剛才的版本也已保留，可再次切換回去。');
      global.log?.('已還原上一次全專案程式語言轉換。', 'sys');
    } catch (error) {
      setProjectScriptLanguageStatus('備份還原失敗：' + error.message, true);
    }
  }
  function openScriptEditor() {
    const obj = typeof findObject === 'function' ? findObject(selectedObjId) : null;
    if (!obj) return;
    global.__plumeScriptEditingId = obj.id;
    const modal = document.getElementById('scriptModal');
    const editor = document.getElementById('scriptEditor');
    editor.value = obj.scriptText || '';
    document.getElementById('scriptModalTitle').textContent = '節點程式碼 — ' + obj.name;
    updateProjectScriptLanguageControls();
    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
    setTimeout(() => editor.focus(), 20);
  }
  function closeScriptEditor() {
    if (typeof updateScript === 'function') updateScript();
    const modal = document.getElementById('scriptModal');
    if (modal) { modal.classList.remove('open'); modal.setAttribute('aria-hidden', 'true'); }
    global.__plumeScriptEditingId = null;
  }
  function updateCommandText() {
    const obj = typeof findObject === 'function' ? findObject(selectedObjId) : null;
    if (!obj) return;
    const commandInput = document.getElementById('commandEditor');
    const normalizedCommand = commandInput.value.replace(/[\r\n]+/g, ' ').trim();
    if (commandInput.value !== normalizedCommand) commandInput.value = normalizedCommand;
    const commandChanged = obj.commandText !== normalizedCommand;
    obj.commandText = normalizedCommand;
    if (commandChanged && global.PlumePriority) global.PlumePriority.clearConflicts('指令內容已修改');
    obj.__commandErrorShown = false;
    const results = global.PlumeCommands.validate(obj.commandText);
    const hint = document.getElementById('commandHint');
    if (hint) {
      hint.textContent = !obj.commandText ? '每個組件一行指令；Ctrl+Space 可開啟語法範例。' : results.length ? results.map(e => `第 ${e.line} 行，第 ${e.column} 欄：${e.message} 建議：${e.suggestion || ''}`).join('；') : '✔ 指令語法正確';
      hint.classList.toggle('error', results.length > 0);
    }
    renderSuggestions('command', obj.commandText, false);
    if (typeof markProjectDirty === 'function') markProjectDirty();
  }
  function toggleLowLevelEditor() {
    const drawer = document.getElementById('bottomCodeDrawer');
    const button = document.getElementById('lowCodeToggle');
    if (!drawer || !button) return;
    const opening = !drawer.classList.contains('open');
    drawer.classList.toggle('open', opening);
    button.innerHTML = opening ? '↓ 底層代碼' : '↑ 底層代碼';
    button.setAttribute('aria-expanded', String(opening));
    if (opening) {
      const editor = document.getElementById('lowCodeEditor');
      editor.value = global.PlumeLowCode.getText();
      setTimeout(() => editor.focus(), 180);
    }
  }
  function updateLowLevelCode() {
    const editor = document.getElementById('lowCodeEditor');
    if (!editor) return;
    const code = editor.value;
    global.PlumeProjectMeta ||= {};
    const codeChanged = global.PlumeProjectMeta.lowLevelCode !== code;
    global.PlumeProjectMeta.lowLevelCode = code;
    if (codeChanged && global.PlumePriority) global.PlumePriority.clearConflicts('底層代碼已修改');
    if (lowCodeDebounce) clearTimeout(lowCodeDebounce);
    lowCodeDebounce = setTimeout(() => global.PlumeLowCode.setText(code, true), 250);
    if (typeof markProjectDirty === 'function') markProjectDirty();
  }
  function loadLowLevelUI() {
    const value = global.PlumeProjectMeta?.lowLevelCode || '';
    global.PlumeLowCode.load(value);
    const editor = document.getElementById('lowCodeEditor');
    if (editor) editor.value = value;
  }
  function editActionMap() {
    const map = global.PlumeComponentSystem?.actionMap || {};
    const lines = Object.entries(map).map(([name, key]) => `${name}=${key}`).join('\n');
    const input = prompt('編輯全專案 Action Map（每行一組 動作=按鍵）\n例如：Skill1=Q\nSkill2=E', lines);
    if (input === null) return;
    const next = {};
    for (const raw of input.split(/\r?\n/)) {
      const line = raw.trim(); if (!line) continue;
      const eq = line.indexOf('=');
      if (eq <= 0 || !line.slice(eq + 1).trim()) { alert(`格式錯誤：${raw}\n請使用 動作=按鍵`); return; }
      next[line.slice(0, eq).trim()] = line.slice(eq + 1).trim();
    }
    Object.keys(global.PlumeComponentSystem.actionMap).forEach(key => delete global.PlumeComponentSystem.actionMap[key]);
    Object.assign(global.PlumeComponentSystem.actionMap, next);
    if (global.PlumePriority) global.PlumePriority.clearConflicts('Action Map 已修改');
    if (typeof markProjectDirty === 'function') markProjectDirty();
    if (typeof log === 'function') log('全專案 Action Map 已更新。', 'sys');
  }

  function chooseProjectIcon() {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = 'image/png,image/jpeg,image/webp,image/*';
    input.onchange = () => {
      const file = input.files && input.files[0]; if (!file) return;
      if (file.size > 8 * 1024 * 1024) { alert('圖示圖片建議小於 8 MB。'); return; }
      const reader = new FileReader();
      reader.onload = () => {
        global.PlumeProjectMeta ||= {};
        global.PlumeProjectMeta.iconData = String(reader.result);
        global.PlumeProjectMeta.iconName = file.name;
        selectedIconFileName = file.name;
        const preview = document.getElementById('projectIconPreview');
        if (preview) { preview.src = reader.result; preview.style.display = 'block'; }
        const label = document.getElementById('projectIconLabel');
        if (label) label.textContent = `已選擇：${file.name}`;
        if (typeof markProjectDirty === 'function') markProjectDirty();
        if (typeof log === 'function') log('已記錄專案桌面圖示。實際替換 EXE 圖示需使用 Windows 資源編輯工具。', 'sys');
      };
      reader.readAsDataURL(file);
    };
    input.click();
  }

  function renderSuggestions(kind, query = '', force = false) {
    const isLow = kind === 'low';
    const box = document.getElementById(isLow ? 'lowCodeSuggestions' : 'commandSuggestions');
    if (!box) return;
    const templates = isLow ? lowCodeTemplates : commandTemplates;
    const text = String(query || '').trim();
    if (!force && text && !(text === ':' || text === '/' || text === ';' || /^:?\/[A-Za-z_-]*$/.test(text))) { box.classList.remove('open'); box.innerHTML = ''; return; }
    const filtered = force || !text ? templates : templates.filter(item => item.code.toLowerCase().startsWith(text.toLowerCase()));
    box.innerHTML = '';
    if (!filtered.length) { box.classList.remove('open'); return; }
    filtered.forEach((item, index) => {
      const button = document.createElement('button'); button.type = 'button'; button.className = `code-suggestion${index === suggestionIndexes[kind] ? ' active' : ''}`;
      const code = document.createElement('span'); code.textContent = item.code;
      const detail = document.createElement('small'); detail.textContent = `${item.title} — ${item.detail}`;
      button.append(code, detail);
      button.onclick = () => applySuggestion(kind, item.code);
      box.appendChild(button);
    });
    box.classList.add('open');
    suggestionIndexes[kind] = Math.min(suggestionIndexes[kind], filtered.length - 1);
    box.dataset.count = String(filtered.length);
  }
  function applySuggestion(kind, code) {
    const isLow = kind === 'low';
    const editor = document.getElementById(isLow ? 'lowCodeEditor' : 'commandEditor');
    if (!editor) return;
    editor.value = code;
    editor.focus(); editor.setSelectionRange(code.length, code.length);
    if (isLow) updateLowLevelCode(); else updateCommandText();
    const box = document.getElementById(isLow ? 'lowCodeSuggestions' : 'commandSuggestions');
    if (box) box.classList.remove('open');
  }
  function handleSuggestionKey(event, kind) {
    const isLow = kind === 'low';
    const editor = document.getElementById(isLow ? 'lowCodeEditor' : 'commandEditor');
    const box = document.getElementById(isLow ? 'lowCodeSuggestions' : 'commandSuggestions');
    const templates = isLow ? lowCodeTemplates : commandTemplates;
    const open = box?.classList.contains('open');
    if (event.ctrlKey && event.code === 'Space') {
      event.preventDefault(); suggestionIndexes[kind] = 0; renderSuggestions(kind, editor.value, true); return;
    }
    if (!open) { if (!isLow && event.key === 'Enter') event.preventDefault(); return; }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const count = Number(box.dataset.count || templates.length);
      suggestionIndexes[kind] = (suggestionIndexes[kind] + (event.key === 'ArrowDown' ? 1 : count - 1)) % count;
      renderSuggestions(kind, editor.value, true); return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      const items = [...box.querySelectorAll('.code-suggestion')];
      const selected = items[suggestionIndexes[kind]];
      if (selected) selected.click();
      return;
    }
    if (event.key === 'Escape') box.classList.remove('open');
  }
  function handleCommandAutocomplete(event) { handleSuggestionKey(event, 'command'); }
  function handleLowCodeAutocomplete(event) { handleSuggestionKey(event, 'low'); }
  global.openScriptEditor = openScriptEditor;
  global.previewProjectScriptLanguageConversion = previewProjectScriptLanguageConversion;
  global.clearProjectScriptLanguagePreview = clearProjectScriptLanguagePreview;
  global.convertProjectScriptLanguageSystem = convertProjectScriptLanguageSystem;
  global.applyProjectScriptLanguagePreview = applyProjectScriptLanguagePreview;
  global.convertProjectScriptLanguageAI = convertProjectScriptLanguageAI;
  global.restoreProjectScriptLanguageBackup = restoreProjectScriptLanguageBackup;
  global.updateProjectScriptLanguageControls = updateProjectScriptLanguageControls;
  global.getProjectScriptLanguageInfo = getProjectScriptLanguageInfo;
  global.updateScriptLanguageControls = updateScriptLanguageControls;
  global.closeScriptEditor = closeScriptEditor;
  global.updateCommandText = updateCommandText;
  global.handleCommandAutocomplete = handleCommandAutocomplete;
  global.handleLowCodeAutocomplete = handleLowCodeAutocomplete;
  global.toggleLowLevelEditor = toggleLowLevelEditor;
  global.updateLowLevelCode = updateLowLevelCode;
  global.loadLowLevelUI = loadLowLevelUI;
  global.chooseProjectIcon = chooseProjectIcon;
  global.editActionMap = editActionMap;
})(window);
