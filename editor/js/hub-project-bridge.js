/* PlumeCore Hub project-folder bridge.
 * The user explicitly authorizes the project root once; autosaves are then mirrored
 * into Project/current-project.json so Hub can snapshot real editor state.
 */
(function (global) {
  'use strict';
  const projectId = String(global.__PLUME_HUB_PROJECT_ID__ || '');
  const DB_NAME = 'PlumeCoreHubProjectBridgeDB';
  const DB_STORE = 'projectHandles';
  const KEY = projectId || 'standalone';
  let directoryHandle = null;
  let writeQueue = Promise.resolve();
  let lastWriteAt = 0;

  function setStatus(message, type = '') {
    const node = document.getElementById('hubProjectSyncStatus');
    if (!node) return;
    node.textContent = message;
    node.className = `hub-project-sync-status ${type}`.trim();
  }
  function openDB() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(DB_STORE)) request.result.createObjectStore(DB_STORE);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  async function dbGet(key) {
    if (global.PlumeHost?.isElectron && KEY === key) {
      const descriptor = await global.PlumeHost.project?.getRoot?.();
      return descriptor ? global.PlumeElectronFS?.fromDescriptor(descriptor) : null;
    }
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, 'readonly');
      const request = tx.objectStore(DB_STORE).get(key);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error);
    });
  }
  async function dbSet(key, value) {
    if (global.PlumeHost?.isElectron && KEY === key) return;
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, 'readwrite');
      tx.objectStore(DB_STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
  async function readJson(dir, name) {
    const file = await (await dir.getFileHandle(name)).getFile();
    return JSON.parse(await file.text());
  }
  async function writeJson(dir, name, value) {
    const handle = await dir.getFileHandle(name, { create: true });
    const writer = await handle.createWritable();
    await writer.write(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }));
    await writer.close();
  }
  async function permission(handle, request = false) {
    let value = await handle.queryPermission({ mode: 'readwrite' });
    if (value !== 'granted' && request) value = await handle.requestPermission({ mode: 'readwrite' });
    return value === 'granted';
  }
  async function connect() {
    if (!projectId) throw new Error('這不是由 PlumeCore Hub 建立的專案副本。');
    const desktopRoot = global.PlumeHost?.isElectron ? await global.PlumeHost.project?.getRoot?.() : null;
    const chosen = desktopRoot
      ? global.PlumeElectronFS.fromDescriptor(desktopRoot)
      : (global.showDirectoryPicker ? await global.showDirectoryPicker({ id: `plumecore-project-${projectId}`, mode: 'readwrite' }) : null);
    if (!chosen) throw new Error('目前無法選擇專案資料夾。');
    const meta = await readJson(chosen, 'plume-project.json');
    if (!meta || meta.format !== 'PlumeCore.HubProject' || String(meta.id) !== projectId) {
      throw new Error('選取的不是這個 Hub 專案的最外層資料夾。請選擇同時包含 Engine、Project、Assets、plume-project.json 的專案資料夾。');
    }
    if (!(await permission(chosen, true))) throw new Error('尚未授予專案資料夾讀寫權限。');
    directoryHandle = chosen;
    if (!global.PlumeHost?.isElectron) await dbSet(KEY, chosen);
    setStatus('已連接專案資料夾', 'connected');
    if (typeof global.PlumeCoreSaveNow === 'function') global.PlumeCoreSaveNow();
    return true;
  }
  async function load() {
    if (!directoryHandle) {
      try { directoryHandle = await dbGet(KEY); } catch (_) { return null; }
    }
    if (!directoryHandle || !(await permission(directoryHandle, false))) return null;
    try {
      const project = await directoryHandle.getDirectoryHandle('Project');
      const data = await readJson(project, 'current-project.json');
      setStatus('已連接 · 專案資料同步中', 'connected');
      return data && Array.isArray(data.objects) ? data : null;
    } catch (_) { return null; }
  }
  async function save(json) {
    if (!projectId || !json) return { saved: false, reason: 'not-hub-project' };
    if (!directoryHandle) {
      try { directoryHandle = await dbGet(KEY); } catch (_) { }
    }
    if (!directoryHandle) {
      setStatus('尚未連接專案資料夾', '');
      return { saved: false, reason: 'not-connected' };
    }
    if (!(await permission(directoryHandle, false))) {
      setStatus('需要重新授權專案資料夾', 'warning');
      return { saved: false, reason: 'permission-required' };
    }
    // Keep the queue usable after a single failed write; a rejected promise must not
    // permanently block every later autosave.
    writeQueue = writeQueue.catch(() => {}).then(async () => {
      const data = typeof json === 'string' ? JSON.parse(json) : json;
      const project = await directoryHandle.getDirectoryHandle('Project', { create: true });
      await writeJson(project, 'current-project.json', data);
      const meta = await readJson(directoryHandle, 'plume-project.json');
      if (!meta || meta.id !== projectId) throw new Error('專案中繼資料不符，已停止同步。');
      meta.updatedAt = new Date().toISOString();
      await writeJson(directoryHandle, 'plume-project.json', meta);
      lastWriteAt = Date.now();
      setStatus('已同步至 Hub 專案資料夾', 'connected');
    }).catch(error => {
      setStatus(`同步失敗：${error.message}`, 'warning');
      throw error;
    });
    await writeQueue;
    return { saved: true, savedAt: lastWriteAt };
  }
  async function initialize() {
    const button = document.getElementById('hubProjectConnectBtn');
    // Browser Hub projects are stored per project ID in IndexedDB; no filesystem folder grant is needed.
    if (!global.PlumeHost?.isElectron && new URLSearchParams(global.location.search).has('project')) {
      if (button) button.hidden = true;
      const status = document.getElementById('hubProjectSyncStatus');
      if (status) status.hidden = true;
      return;
    }
    if (!projectId) {
      if (button) button.hidden = true;
      const status = document.getElementById('hubProjectSyncStatus');
      if (status) status.hidden = true;
      return;
    }
    if (button) button.hidden = false;
    const statusNode = document.getElementById('hubProjectSyncStatus');
    if (statusNode) statusNode.hidden = false;
    try {
      directoryHandle = await dbGet(KEY);
      if (directoryHandle && await permission(directoryHandle, false)) {
        setStatus(global.PlumeHost?.isElectron ? '已由 PlumeCore Hub 自動連接' : '已連接專案資料夾', 'connected');
        if (global.PlumeHost?.isElectron && button) button.hidden = true;
      } else setStatus('尚未連接專案資料夾');
    } catch (_) { setStatus('尚未連接專案資料夾'); }
  }
  global.connectHubProjectFolder = async function () {
    try { await connect(); }
    catch (error) { if (error.name !== 'AbortError') setStatus(`連接失敗：${error.message}`, 'warning'); }
  };
  global.PlumeHubProjectBridge = Object.freeze({ connect, load, save, initialize, isConnected: () => !!directoryHandle });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initialize, { once: true });
  else initialize();
})(window);
