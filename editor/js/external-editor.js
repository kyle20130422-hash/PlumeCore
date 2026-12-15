/* PlumeCore External Code Editor Bridge — VS Code launcher and guarded two-way project code sync. */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'PlumeCore.externalEditor.settings.v1';
  const DEFAULT_SETTINGS = Object.freeze({ editor: 'vscode', workspacePath: '', relativeFile: '' });
  let memorySettings = { ...DEFAULT_SETTINGS };
  let workspaceHandle = null;
  const sync = {
    timer: null, running: false, busy: false, conflict: false,
    filePath: '', mode: 'script', objectId: null, lastSyncedText: '',
    onStatus: null, fileHandle: null, pollMs: 900
  };

  function cleanText(value, maxLength) {
    const text = String(value ?? '').trim();
    if (text.length > maxLength) throw new Error('設定文字過長。');
    if (/[\u0000-\u001f\u007f]/.test(text)) throw new Error('路徑不能包含控制字元。');
    return text.replace(/^"(.*)"$/, '$1').replace(/^'(.*)'$/, '$1');
  }
  function normalizeRelativeFile(value) {
    const raw = cleanText(value, 512).replace(/\\/g, '/');
    if (!raw) return '';
    if (/^(?:[a-z]:\/|\/)/i.test(raw)) throw new Error('檔案路徑必須是專案資料夾內的相對路徑。');
    const segments = raw.split('/').filter(Boolean);
    if (!segments.length || segments.some(segment => segment === '..')) throw new Error('指定檔案路徑不能離開專案資料夾。');
    const normalized = segments.filter(segment => segment !== '.').join('/');
    if (/^(?:project\/current-project|plume-project)\.json$/i.test(normalized) || /(?:^|\/)autosave\.json$/i.test(normalized)) throw new Error('這是 PlumeCore 專案自動儲存檔，不能用程式碼同步覆寫。');
    return normalized;
  }
  function normalizeSettings(raw = {}) {
    return {
      editor: 'vscode',
      workspacePath: cleanText(raw.workspacePath, 1024),
      relativeFile: normalizeRelativeFile(raw.relativeFile)
    };
  }
  function getSettings() {
    try {
      const saved = global.localStorage?.getItem(STORAGE_KEY);
      if (saved) memorySettings = normalizeSettings(JSON.parse(saved));
    } catch (_) {}
    return { ...memorySettings };
  }
  function saveSettings(raw = {}) {
    const next = normalizeSettings(raw);
    memorySettings = next;
    try { global.localStorage?.setItem(STORAGE_KEY, JSON.stringify(next)); } catch (_) {}
    return { ...next };
  }
  function normalizeAbsolutePath(value) {
    const raw = cleanText(value, 1024);
    const normalized = raw.replace(/\\/g, '/').replace(/\/+$/, '');
    const isDrivePath = /^[a-z]:\//i.test(normalized);
    const isUnixPath = /^\/(?!\/)/.test(normalized);
    if (!normalized || !(isDrivePath || isUnixPath)) {
      throw new Error('請輸入本機專案資料夾的絕對路徑，例如 C:\\Users\\你的名稱\\Documents\\MyGame。');
    }
    return normalized;
  }
  function buildUri(path, isDirectory = false) {
    const normalized = normalizeAbsolutePath(path);
    const isDrivePath = /^[a-z]:\//i.test(normalized);
    const encoded = normalized.split('/').map((segment, index) => {
      if (isDrivePath && index === 0 && /^[a-z]:$/i.test(segment)) return segment;
      return encodeURIComponent(segment);
    }).join('/');
    return 'vscode://file/' + encoded + (isDirectory ? '/' : '');
  }
  function launch(uri) {
    const shell = global.nw?.Shell;
    if (shell && typeof shell.openExternal === 'function') {
      shell.openExternal(uri);
      return { uri, method: 'native-shell' };
    }
    const document = global.document;
    if (!document?.body || typeof document.createElement !== 'function') throw new Error('目前執行環境無法開啟外部應用程式。');
    const anchor = document.createElement('a');
    anchor.href = uri; anchor.target = '_blank'; anchor.rel = 'noopener noreferrer'; anchor.style.display = 'none';
    document.body.appendChild(anchor); anchor.click(); anchor.remove?.();
    if (anchor.parentNode) anchor.parentNode.removeChild(anchor);
    return { uri, method: 'browser-protocol' };
  }
  function openWorkspace() {
    const settings = getSettings();
    return launch(buildUri(normalizeAbsolutePath(settings.workspacePath), true));
  }
  function openRelativeFile() {
    const settings = getSettings(), base = normalizeAbsolutePath(settings.workspacePath);
    const relative = normalizeRelativeFile(settings.relativeFile);
    if (!relative) throw new Error('請先填寫要開啟的檔案相對路徑，例如 scripts/player.js。');
    return launch(buildUri(base + '/' + relative, false));
  }
  async function ensurePermission(handle, request = true) {
    if (!handle) throw new Error('尚未選擇專案資料夾。');
    let permission = await handle.queryPermission?.({ mode: 'readwrite' });
    if (permission !== 'granted' && request) permission = await handle.requestPermission?.({ mode: 'readwrite' });
    if (permission && permission !== 'granted') throw new Error('尚未授予專案資料夾讀寫權限。');
    return true;
  }
  async function pickWorkspace() {
    if (typeof global.showDirectoryPicker !== 'function') throw new Error('此環境不支援資料夾存取。請使用最新版 Chrome／Edge，或桌面版 PlumeCore。');
    const handle = await global.showDirectoryPicker({ mode: 'readwrite' });
    if (!handle) throw new Error('沒有選擇資料夾。');
    await ensurePermission(handle, true);
    workspaceHandle = handle;
    return { name: handle.name || '已選擇專案資料夾' };
  }
  async function getFileHandle(relativePath, create = false) {
    if (!workspaceHandle) throw new Error('請先按「選擇／授權專案資料夾」。');
    await ensurePermission(workspaceHandle, true);
    const parts = normalizeRelativeFile(relativePath).split('/');
    const fileName = parts.pop();
    let directory = workspaceHandle;
    for (const part of parts) directory = await directory.getDirectoryHandle(part, { create });
    return directory.getFileHandle(fileName, { create });
  }
  async function readHandle(handle) {
    const file = await handle.getFile();
    return String(await file.text());
  }
  async function writeHandle(handle, value) {
    const writer = await handle.createWritable();
    try { await writer.write(String(value)); await writer.close(); }
    catch (error) { try { await writer.abort?.(); } catch (_) {} throw error; }
  }
  function getProjectText(mode, objectId) {
    if (mode === 'global') return String(global.PlumeLowCode?.getText?.() ?? '');
    const object = global.__plumeDebug?.findObject?.(objectId);
    if (!object) throw new Error('找不到同步目標物件；請停止同步後重新選取物件。');
    return String(object[mode === 'command' ? 'commandText' : 'scriptText'] || '');
  }
  function setProjectText(mode, objectId, value) {
    const text = String(value);
    if (mode === 'global') {
      if (!global.PlumeLowCode?.load) throw new Error('全域底層代碼系統尚未載入。');
      global.PlumeLowCode.load(text);
      const editor = global.document?.getElementById('lowCodeEditor');
      if (editor) editor.value = text;
      global.loadLowLevelUI?.();
    } else {
      const object = global.__plumeDebug?.findObject?.(objectId);
      if (!object) throw new Error('找不到同步目標物件。');
      const key = mode === 'command' ? 'commandText' : 'scriptText';
      const normalized = mode === 'command' ? text.replace(/[\r\n]+/g, ' ').trim() : text;
      object[key] = normalized;
      if (mode === 'script') {
        if (String(global.__plumeScriptEditingId ?? global.getSelectedObjectId?.()) === String(objectId)) {
          const editor = global.document?.getElementById('scriptEditor');
          if (editor) editor.value = normalized;
        }
        global.PlumeScriptLifecycle?.compile?.(object);
      } else if (String(global.getSelectedObjectId?.()) === String(objectId)) {
        const editor = global.document?.getElementById('commandEditor');
        if (editor) editor.value = normalized;
        global.updateCommandText?.();
      }
      global.PlumePriority?.clearConflicts?.('外部程式碼同步');
      global.refreshHierarchy?.();
      global.renderScene?.();
    }
    global.markProjectDirty?.();
    return getProjectText(mode, objectId);
  }
  function status(message, type = 'info') {
    try { sync.onStatus?.(String(message), type); } catch (_) {}
  }
  async function prepareFile(relativePath, create = true) {
    const path = normalizeRelativeFile(relativePath);
    if (!path) throw new Error('請填入程式碼檔案相對路徑，例如 scripts/player.js。');
    return getFileHandle(path, create);
  }
  async function exportFile(options = {}) {
    const mode = options.mode || 'script';
    const objectId = options.objectId ?? global.getSelectedObjectId?.();
    const path = normalizeRelativeFile(options.filePath || getSettings().relativeFile);
    const value = getProjectText(mode, objectId);
    const handle = await prepareFile(path, true);
    await writeHandle(handle, value);
    return { path, bytes: new TextEncoder().encode(value).length, text: value };
  }
  async function importFile(options = {}) {
    const mode = options.mode || 'script';
    const objectId = options.objectId ?? global.getSelectedObjectId?.();
    const path = normalizeRelativeFile(options.filePath || getSettings().relativeFile);
    const handle = await prepareFile(path, false);
    const text = await readHandle(handle);
    const applied = setProjectText(mode, objectId, text);
    return { path, text: applied };
  }
  async function syncNow() {
    if (!sync.running || sync.busy || sync.conflict) return { status: sync.conflict ? 'conflict' : 'idle' };
    sync.busy = true;
    try {
      const [fileText, projectText] = await Promise.all([
        readHandle(sync.fileHandle),
        Promise.resolve(getProjectText(sync.mode, sync.objectId))
      ]);
      const fileChanged = fileText !== sync.lastSyncedText;
      const projectChanged = projectText !== sync.lastSyncedText;
      if (fileChanged && projectChanged && fileText !== projectText) {
        sync.conflict = true;
        status('偵測到雙方同時修改。同步已暫停；請選擇「以 PlumeCore 為準」或「以檔案為準」。', 'conflict');
        return { status: 'conflict' };
      }
      if (fileChanged && fileText !== projectText) {
        sync.lastSyncedText = setProjectText(sync.mode, sync.objectId, fileText);
        if (sync.mode === 'command' && sync.lastSyncedText !== fileText) await writeHandle(sync.fileHandle, sync.lastSyncedText);
        status('已把 VS Code 的最新修改匯入 PlumeCore。', 'import');
        return { status: 'imported' };
      }
      if (projectChanged && projectText !== fileText) {
        await writeHandle(sync.fileHandle, projectText);
        sync.lastSyncedText = projectText;
        status('已把 PlumeCore 的最新修改寫入程式碼檔。', 'export');
        return { status: 'exported' };
      }
      sync.lastSyncedText = projectText;
      return { status: 'unchanged' };
    } catch (error) {
      status(error.message || '同步失敗。', 'error');
      return { status: 'error', error };
    } finally { sync.busy = false; }
  }
  async function startSync(options = {}) {
    stopSync();
    const mode = ['script','command','global'].includes(options.mode) ? options.mode : 'script';
    const objectId = mode === 'global' ? null : (options.objectId ?? global.getSelectedObjectId?.());
    if (mode !== 'global' && objectId == null) throw new Error('請先在左側選取要同步程式碼的物件。');
    const filePath = normalizeRelativeFile(options.filePath || getSettings().relativeFile);
    const fileHandle = await prepareFile(filePath, true);
    const existingText = await readHandle(fileHandle);
    const projectText = getProjectText(mode, objectId);
    sync.mode = mode; sync.objectId = objectId; sync.filePath = filePath;
    sync.fileHandle = fileHandle; sync.running = true; sync.conflict = false;
    sync.onStatus = typeof options.onStatus === 'function' ? options.onStatus : null;
    if (options.initialDirection === 'to-project' && existingText.trim()) {
      sync.lastSyncedText = setProjectText(mode, objectId, existingText);
      if (mode === 'command' && sync.lastSyncedText !== existingText) await writeHandle(fileHandle, sync.lastSyncedText);
      status('已以檔案內容初始化同步，開始監看雙向變更。', 'connected');
    } else {
      await writeHandle(fileHandle, projectText);
      sync.lastSyncedText = projectText;
      status(existingText.trim() ? '已用 PlumeCore 內容初始化檔案，開始監看雙向變更。' : '已建立程式碼檔並開始雙向同步。', 'connected');
    }
    sync.timer = global.setInterval(() => { syncNow(); }, sync.pollMs);
    return { running: true, path: filePath, mode, objectId };
  }
  function stopSync() {
    if (sync.timer != null) global.clearInterval?.(sync.timer);
    sync.timer = null; sync.running = false; sync.busy = false;
    sync.fileHandle = null; sync.onStatus = null; sync.conflict = false;
    return true;
  }
  async function resolveConflict(direction) {
    if (!sync.running || !sync.conflict) throw new Error('目前沒有待處理的同步衝突。');
    const fileText = await readHandle(sync.fileHandle);
    const projectText = getProjectText(sync.mode, sync.objectId);
    if (direction === 'file') sync.lastSyncedText = setProjectText(sync.mode, sync.objectId, fileText);
    else if (direction === 'project') {
      await writeHandle(sync.fileHandle, projectText);
      sync.lastSyncedText = projectText;
    } else throw new Error('衝突解決方向無效。');
    sync.conflict = false;
    status(direction === 'file' ? '已採用檔案版本，恢復雙向同步。' : '已採用 PlumeCore 版本，恢復雙向同步。', 'connected');
    return { status: 'resolved', direction };
  }
  function getSyncStatus() {
    return { running: sync.running, conflict: sync.conflict, path: sync.filePath, mode: sync.mode };
  }

  global.PlumeExternalEditor = Object.freeze({
    getSettings, saveSettings, normalizeAbsolutePath, normalizeRelativeFile, buildUri,
    openWorkspace, openRelativeFile, pickWorkspace, hasWorkspace: () => !!workspaceHandle,
    exportFile, importFile, startSync, stopSync, syncNow, resolveConflict, getSyncStatus
  });
})(window);
