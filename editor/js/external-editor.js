/* PlumeCore External Code Editor Bridge — opens local workspaces through VS Code's registered URI handler. */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'PlumeCore.externalEditor.settings.v1';
  const DEFAULT_SETTINGS = Object.freeze({ editor: 'vscode', workspacePath: '', relativeFile: '' });
  let memorySettings = { ...DEFAULT_SETTINGS };

  function cleanText(value, maxLength) {
    const text = String(value ?? '').trim();
    if (text.length > maxLength) throw new Error('設定文字過長。');
    if (/[\u0000-\u001f\u007f]/.test(text)) throw new Error('路徑不能包含控制字元。');
    return text.replace(/^"(.*)"$/, '$1').replace(/^'(.*)'$/, '$1');
  }

  function normalizeRelativeFile(value) {
    const raw = cleanText(value, 512).replace(/\\/g, '/');
    if (!raw) return '';
    if (/^(?:[a-z]:\/|\/)/i.test(raw)) throw new Error('指定檔案請填相對路徑，不要填另一個絕對路徑。');
    const segments = raw.split('/').filter(Boolean);
    if (!segments.length || segments.some(segment => segment === '..')) throw new Error('指定檔案路徑不能離開專案資料夾。');
    return segments.filter(segment => segment !== '.').join('/');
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
    } catch (_) {
      // Keep the in-memory copy when storage is unavailable or contains invalid legacy data.
    }
    return { ...memorySettings };
  }

  function saveSettings(raw = {}) {
    const next = normalizeSettings(raw);
    memorySettings = next;
    try { global.localStorage?.setItem(STORAGE_KEY, JSON.stringify(next)); }
    catch (_) { /* The active page can still use the in-memory settings. */ }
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
    if (!document?.body || typeof document.createElement !== 'function') {
      throw new Error('目前執行環境無法開啟外部應用程式。');
    }
    const anchor = document.createElement('a');
    anchor.href = uri;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove?.();
    if (anchor.parentNode) anchor.parentNode.removeChild(anchor);
    return { uri, method: 'browser-protocol' };
  }

  function openWorkspace() {
    const settings = getSettings();
    const path = normalizeAbsolutePath(settings.workspacePath);
    return launch(buildUri(path, true));
  }

  function openRelativeFile() {
    const settings = getSettings();
    const base = normalizeAbsolutePath(settings.workspacePath);
    const relative = normalizeRelativeFile(settings.relativeFile);
    if (!relative) throw new Error('請先填寫要開啟的檔案相對路徑，例如 scripts/player.js。');
    return launch(buildUri(base + '/' + relative, false));
  }

  global.PlumeExternalEditor = Object.freeze({
    getSettings,
    saveSettings,
    normalizeAbsolutePath,
    normalizeRelativeFile,
    buildUri,
    openWorkspace,
    openRelativeFile
  });
})(window);
