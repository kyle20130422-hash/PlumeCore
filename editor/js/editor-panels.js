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
  function openScriptEditor() {
    const obj = typeof findObject === 'function' ? findObject(selectedObjId) : null;
    if (!obj) return;
    global.__plumeScriptEditingId = obj.id;
    const modal = document.getElementById('scriptModal');
    const editor = document.getElementById('scriptEditor');
    editor.value = obj.scriptText || '';
    document.getElementById('scriptModalTitle').textContent = '節點程式碼 — ' + obj.name;
    updateScriptLanguageControls(obj);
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
  global.convertScriptLanguageSystem = convertScriptLanguageSystem;
  global.convertScriptLanguageAI = convertScriptLanguageAI;
  global.restoreScriptLanguageBackup = restoreScriptLanguageBackup;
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
