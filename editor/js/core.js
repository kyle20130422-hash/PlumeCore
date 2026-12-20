function plumeExpandedViewportSize(baseWidth, baseHeight, screenWidth, screenHeight) {
  const width = Math.max(1, Number(baseWidth) || 520);
  const height = Math.max(1, Number(baseHeight) || 340);
  const viewWidth = Math.max(1, Number(screenWidth) || width);
  const viewHeight = Math.max(1, Number(screenHeight) || height);
  const aspect = viewWidth / viewHeight;
  // Keep the base logical camera exact (16:9); non-matching displays expand the
  // visible world rather than stretching objects or introducing letterbox bars.
  if (aspect > width / height) return { width: Math.max(width, height * aspect), height };
  return { width, height: Math.max(height, width / aspect) };
}

const HUB_URL_PARAMS = new URLSearchParams(window.location.search);
const HUB_PROJECT_ID = String(HUB_URL_PARAMS.get('project') || window.__PLUME_HUB_PROJECT_ID__ || '');
const HUB_PROJECT_NAME = String(HUB_URL_PARAMS.get('name') || '');
const HUB_PROJECT_ENGINE_TYPE = String(HUB_URL_PARAMS.get('engine') || '').toLowerCase() === '3d' ? '3d' : '2d';
const PROJECT_STORAGE_KEY = HUB_PROJECT_ID ? `PlumeCore.autosave.v11.${HUB_PROJECT_ID}` : 'PlumeCore.autosave.v11';
const IS_NWJS = (typeof nw !== 'undefined' && nw.App);
    const ENGINE_VERSION = '12.6.22';
    const PROJECT_VERSION = 9; // 專案 JSON 格式維持 v9，採可選欄位向下相容。
    const EMBEDDED_GAME_MARKER = 'PLUMECORE_SINGLE_EXE_V1\n';
    let startupProjectData = (window.__PC_BROWSER_GAME_DATA__ && Array.isArray(window.__PC_BROWSER_GAME_DATA__.objects)) ? window.__PC_BROWSER_GAME_DATA__ : null;
    let isGameMode = !!startupProjectData;
    let embeddedProjectData = null;
    window.PlumeProjectMeta = window.PlumeProjectMeta || { name: HUB_PROJECT_NAME || '我的 PlumeCore 專案', engineType: HUB_PROJECT_ENGINE_TYPE, iconData: '', lowLevelCode: '', scriptLanguage: 'javascript', scriptLanguageMixed: false, scriptLanguageBackups: [], templateManifest: null };
    if (HUB_PROJECT_ID) window.PlumeProjectMeta.engineType = HUB_PROJECT_ENGINE_TYPE;
    if (HUB_PROJECT_NAME && (!window.PlumeProjectMeta.name || window.PlumeProjectMeta.name === '我的 PlumeCore 專案')) window.PlumeProjectMeta.name = HUB_PROJECT_NAME;

    function readEmbeddedGameData() {
      if (!IS_NWJS) return null;
      try {
        const fs = require('fs'), path = require('path');
        const roots = [nw.App.startPath, process.cwd(), path.dirname(process.execPath)].filter(Boolean);
        for (const root of roots) {
          const file = path.join(root, '__plume_game_data__.json');
          if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
        }
        // 直接從 EXE 尾端的 package.nw ZIP 讀取，避免依賴 ZIP 虛擬檔案系統是否可見。
        if (window.PlumeArchive) {
          const packed = window.PlumeArchive.readFromExecutable(process.execPath, '__plume_game_data__.json');
          if (packed) return JSON.parse(packed.toString('utf8'));
        }
        // 舊版測試包的附加資料格式，保留相容讀取。
        const bin = fs.readFileSync(process.execPath);
        const marker = Buffer.from(EMBEDDED_GAME_MARKER, 'utf8');
        const pos = bin.lastIndexOf(marker);
        if (pos >= 0 && pos + marker.length + 4 <= bin.length) {
          const length = bin.readUInt32LE(pos + marker.length);
          const start = pos + marker.length + 4;
          if (length > 0 && start + length <= bin.length) return JSON.parse(bin.slice(start, start + length).toString('utf8'));
        }
      } catch (error) { return null; }
      return null;
    }

    function readEmbeddedProjectData() {
      if (!IS_NWJS) return null;
      try {
        const fs = require('fs'), path = require('path');
        const roots = [nw.App.startPath, process.cwd(), path.dirname(process.execPath)].filter(Boolean);
        for (const root of roots) {
          const file = path.join(root, '__plume_project_data__.json');
          if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
        }
        if (window.PlumeArchive) {
          const packed = window.PlumeArchive.readFromExecutable(process.execPath, '__plume_project_data__.json');
          if (packed) return JSON.parse(packed.toString('utf8'));
        }
      } catch (error) { return null; }
      return null;
    }

    if (IS_NWJS) {
      const args = nw.App.argv || [];
      for (const arg of args) {
        if (arg && String(arg).toLowerCase().endsWith('.json')) {
          window.__PC_STARTUP_FILE__ = arg;
          isGameMode = true;
          break;
        }
      }
      if (!isGameMode) {
        startupProjectData = readEmbeddedGameData();
        if (startupProjectData) isGameMode = true;
        else embeddedProjectData = readEmbeddedProjectData();
      }
    }

    const canvas = document.getElementById('gameCanvas');
    // Preserve the original camera size as a baseline. Windows/ZIP exports expand the
    // logical viewport to the screen aspect ratio instead of stretching or letterboxing it.
    const GAME_BASE_LOGICAL_WIDTH = Math.max(1, Number(canvas.getAttribute('width')) || 520);
    const GAME_BASE_LOGICAL_HEIGHT = Math.max(1, Number(canvas.getAttribute('height')) || 340);
    const GAME_EXPORT_VIEWPORT = window.__PC_BROWSER_GAME_META__?.viewport || null;
    const GAME_INITIAL_LOGICAL_SIZE = GAME_EXPORT_VIEWPORT?.mode === 'expand'
      ? plumeExpandedViewportSize(GAME_BASE_LOGICAL_WIDTH, GAME_BASE_LOGICAL_HEIGHT, window.innerWidth, window.innerHeight)
      : (!GAME_EXPORT_VIEWPORT ? plumeExpandedViewportSize(GAME_BASE_LOGICAL_WIDTH, GAME_BASE_LOGICAL_HEIGHT, 16, 9) : { width: GAME_BASE_LOGICAL_WIDTH, height: GAME_BASE_LOGICAL_HEIGHT });
    let GAME_LOGICAL_WIDTH = GAME_INITIAL_LOGICAL_SIZE.width;
    let GAME_LOGICAL_HEIGHT = GAME_INITIAL_LOGICAL_SIZE.height;
    // 固定 Full HD backing store；邏輯視野依 16:9 或匯出視窗比例擴展，避免非等比拉伸。
    const GAME_RENDER_WIDTH = 1920;
    const GAME_RENDER_HEIGHT = 1080;
    canvas.dataset.plumeLogicalWidth = String(GAME_LOGICAL_WIDTH);
    canvas.dataset.plumeLogicalHeight = String(GAME_LOGICAL_HEIGHT);
    canvas.width = GAME_RENDER_WIDTH;
    canvas.height = GAME_RENDER_HEIGHT;
    const ctx = canvas.getContext('2d');
    const consoleBox = document.getElementById('console-box');
    const consoleWrapper = document.getElementById('console-wrapper');
    const consoleStatus = document.getElementById('console-status');
    const contextMenu = document.getElementById('context-menu');

    let gameObjects = [];
    let projectDirty = false;
    let autoSaveTimer = null;
    let autoSaveClosing = false;
    let selectedObjId = null;
    let appearanceColorSampling = false;
    let plumeAIInspectorSelected = false;
    let isPlaying = false;
    let animationId = null;
    let playSnapshot = null;
    let playRoomSnapshot = null;
    let playRenderSettingsSnapshot = null;
    let showGrid = true;
    let physicsDebugEnabled = false;
    const physicsDebugCandidatePairs = new Map();
    const physicsDebugContactPairs = new Map();
    const keys = {};
    const physicalKeyStates = new Set();
    const virtualKeySources = new Map();
    function normalizeInputKey(key) {
      const raw = String(key ?? '');
      if (raw === ' ') return ' ';
      const value = raw.trim();
      if (!value) return '';
      if (value.toLowerCase() === 'space') return ' ';
      if (/^key[a-z]$/i.test(value)) return value.slice(3).toLowerCase();
      return value.toLowerCase();
    }
    function inputKeyAliases(key) {
      const normalized = normalizeInputKey(key);
      if (!normalized) return [];
      const aliases = [normalized, normalized.toUpperCase()];
      if (normalized === ' ') aliases.push('Space', 'space');
      else if (normalized.startsWith('arrow')) {
        const direction = normalized.slice(5);
        aliases.push('Arrow' + direction.charAt(0).toUpperCase() + direction.slice(1));
      } else if (/^[a-z]$/.test(normalized)) aliases.push('Key' + normalized.toUpperCase());
      else if (normalized === 'shift') aliases.push('Shift');
      else if (normalized === 'control') aliases.push('Control');
      else if (normalized === 'alt') aliases.push('Alt');
      return [...new Set(aliases)];
    }
    function refreshInputKey(key) {
      const normalized = normalizeInputKey(key);
      if (!normalized) return;
      const pressed = physicalKeyStates.has(normalized) || !!virtualKeySources.get(normalized)?.size;
      inputKeyAliases(normalized).forEach(alias => { keys[alias] = pressed; });
    }
    function setPhysicalInput(event, pressed) {
      [event?.key, event?.code].filter(Boolean).forEach(key => {
        keys[String(key)] = !!pressed;
        const normalized = normalizeInputKey(key);
        if (!normalized) return;
        if (pressed) physicalKeyStates.add(normalized);
        else physicalKeyStates.delete(normalized);
        refreshInputKey(normalized);
      });
    }
    function setVirtualInput(key, pressed, sourceId = 'touch') {
      const normalized = normalizeInputKey(key);
      if (!normalized) return false;
      let sources = virtualKeySources.get(normalized);
      if (!sources) { sources = new Set(); virtualKeySources.set(normalized, sources); }
      const source = String(sourceId || 'touch');
      if (pressed) sources.add(source);
      else sources.delete(source);
      if (!sources.size) virtualKeySources.delete(normalized);
      refreshInputKey(normalized);
      return true;
    }
    function clearVirtualInputSource(sourceId) {
      const source = String(sourceId || 'touch');
      for (const [key, sources] of virtualKeySources) {
        sources.delete(source);
        if (!sources.size) virtualKeySources.delete(key);
        refreshInputKey(key);
      }
    }
    function clearVirtualInputs() {
      const all = [...virtualKeySources.keys()];
      virtualKeySources.clear();
      all.forEach(refreshInputKey);
    }
    window.PlumeInput = Object.freeze({
      setVirtualKey: setVirtualInput,
      clearVirtualSource: clearVirtualInputSource,
      clearVirtualInputs,
      isPressed: key => !!keys[key] || !!keys[String(key).toLowerCase()] || !!keys[String(key).toUpperCase()],
      getPressedKeys: () => [...new Set([...physicalKeyStates, ...virtualKeySources.keys()])]
    });

    let cameraX = 0, cameraY = 0;
    let cameraZoom = 1.0;
    let editorCameraZoom = 1.0;
    let gameCameraZoom = 1.0;
    let worldWidth = 0, worldHeight = 0;
    let renderSettings = PlumeLighting.defaultSettings();
    let postProcessSettings = PlumePostProcess.defaults();
    const MOUSE_CURSOR_PRESETS = new Set(['default','pointer','crosshair','move','grab','grabbing','wait','help','text','not-allowed','zoom-in','zoom-out','cell','copy']);
    function normalizeMouseCursorSettings(raw) {
      const value = raw && typeof raw === 'object' ? raw : {};
      const cursorType = MOUSE_CURSOR_PRESETS.has(value.cursorType) || value.cursorType === 'custom' ? value.cursorType : 'default';
      const imageData = typeof value.imageData === 'string' && value.imageData.startsWith('data:image/png;base64,') ? value.imageData : '';
      return { cursorType, hidden: !!value.hidden, imageData, hotspotX: Math.max(0, Math.min(31, Math.round(Number(value.hotspotX) || 0))), hotspotY: Math.max(0, Math.min(31, Math.round(Number(value.hotspotY) || 0))) };
    }
    let mouseCursorSettings = normalizeMouseCursorSettings(null);
    function applyMouseCursorSettings(forceDefault = false) {
      const active = isPlaying || isGameMode;
      if (!active && !forceDefault) return;
      const settings = normalizeMouseCursorSettings(mouseCursorSettings);
      let cursor = 'default';
      if (active && settings.hidden) cursor = 'none';
      else if (active && settings.cursorType === 'custom' && settings.imageData) cursor = 'url("' + settings.imageData + '") ' + settings.hotspotX + ' ' + settings.hotspotY + ', auto';
      else if (active && settings.cursorType !== 'custom') cursor = settings.cursorType;
      ['canvasStage','gameCanvas','postProcessCanvas','uiCanvas','threeDCanvas'].forEach(id => {
        const target = document.getElementById(id);
        if (target) target.style.cursor = cursor;
      });
    }
    function syncMouseCursorUI() {
      const type = document.getElementById('mouseCursorType'), hidden = document.getElementById('mouseCursorHidden');
      const hotspotX = document.getElementById('mouseCursorHotspotX'), hotspotY = document.getElementById('mouseCursorHotspotY');
      const preview = document.getElementById('mouseCursorPreview'), status = document.getElementById('mouseCursorImageStatus');
      if (type) type.value = mouseCursorSettings.cursorType;
      if (hidden) hidden.checked = mouseCursorSettings.hidden;
      if (hotspotX) hotspotX.value = mouseCursorSettings.hotspotX;
      if (hotspotY) hotspotY.value = mouseCursorSettings.hotspotY;
      if (preview) { preview.src = mouseCursorSettings.imageData || ''; preview.hidden = !mouseCursorSettings.imageData; }
      if (status) status.textContent = mouseCursorSettings.imageData ? '已載入自訂游標 PNG（32 × 32）' : '尚未上傳自訂圖案';
    }
    function updateMouseCursorSettings() {
      mouseCursorSettings = normalizeMouseCursorSettings({
        cursorType: document.getElementById('mouseCursorType')?.value || 'default',
        hidden: !!document.getElementById('mouseCursorHidden')?.checked,
        imageData: mouseCursorSettings.imageData,
        hotspotX: document.getElementById('mouseCursorHotspotX')?.value,
        hotspotY: document.getElementById('mouseCursorHotspotY')?.value
      });
      syncMouseCursorUI(); applyMouseCursorSettings(); markProjectDirty();
    }
    function uploadMouseCursorImage(event) {
      const file = event?.target?.files?.[0];
      if (event?.target) event.target.value = '';
      if (!file) return;
      if (!String(file.type || '').startsWith('image/')) { alert('請選擇圖片檔。'); return; }
      if (file.size > 2 * 1024 * 1024) { alert('游標圖片不可超過 2 MB。'); return; }
      const reader = new FileReader();
      reader.onload = () => {
        const image = new Image();
        image.onload = () => {
          const bitmap = document.createElement('canvas'); bitmap.width = 32; bitmap.height = 32;
          const scale = Math.min(32 / image.width, 32 / image.height);
          const width = Math.max(1, image.width * scale), height = Math.max(1, image.height * scale);
          const context = bitmap.getContext('2d');
          context.clearRect(0, 0, 32, 32);
          context.drawImage(image, (32 - width) / 2, (32 - height) / 2, width, height);
          mouseCursorSettings.imageData = bitmap.toDataURL('image/png');
          mouseCursorSettings.cursorType = 'custom';
          syncMouseCursorUI(); applyMouseCursorSettings(); markProjectDirty();
        };
        image.onerror = () => alert('游標圖片無法解碼。');
        image.src = String(reader.result || '');
      };
      reader.onerror = () => alert('無法讀取游標圖片。');
      reader.readAsDataURL(file);
    }
    function toggleMouseCursorPanel() {
      const panel = document.getElementById('mouseCursorPanel');
      document.getElementById('cameraPanel')?.classList.remove('open');
      document.getElementById('lightingPanel')?.classList.remove('open');
      document.getElementById('screenEffectsPanel')?.classList.remove('open');
      panel?.classList.toggle('open'); syncMouseCursorUI();
    }

    let isDragging = false;
    let isResizing = false;
    let isPanning = false;
    let panStart = { x: 0, y: 0 };
    let panStartCamera = { x: 0, y: 0 };
    let panMoved = false;
    let dragTargetId = null;
    let dragOffset = { x: 0, y: 0 };
    let resizeHandle = null;
    let resizeStartMouse = { x: 0, y: 0 };
    let resizeStartObj = null;

    let treeDraggingId = null;

    const HANDLE_SIZE = 8;
    const MIN_SIZE = 10;
    const GRID_SIZE = 10;
    const SNAP_SIZE = 10;
    // Runtime lookup caches: keep the authoring data model as a flat array,
    // but avoid repeated O(n) find/filter calls during play mode.
    let objectById = new Map();
    let childrenByParentId = new Map();
    const CAM_STEP = 30;
    const ZOOM_MIN = 0.2;
    const ZOOM_MAX = 5.0;

    function markProjectDirty() { if (!isGameMode && !isPlaying) projectDirty = true; }
    function wrapCanvasText(ctx, value, maxWidth, enabled = true) {
      const paragraphs = String(value ?? '').replace(/\r\n?/g, '\n').split('\n');
      const width = Math.max(1, Number(maxWidth) || 1);
      const lines = [];
      for (const paragraph of paragraphs) {
        if (!enabled || !paragraph || typeof ctx.measureText !== 'function') {
          lines.push(paragraph);
          continue;
        }
        let line = '';
        for (const character of Array.from(paragraph)) {
          const candidate = line + character;
          if (line && ctx.measureText(candidate).width > width) {
            lines.push(line);
            line = character;
          } else line = candidate;
        }
        lines.push(line);
      }
      return lines;
    }
    window.markProjectDirty = markProjectDirty;
    window.__plumeIsPlaying = () => !!isPlaying || !!isGameMode;

    function getProjectData() {
      const objects = gameObjects.filter(obj => !obj.__runtimeGenerated).map(obj => {
        normalizeObjectDimensions(obj);
        const clean = {};
        for (const [key, value] of Object.entries(obj)) {
          if (key.startsWith('_') || key.startsWith('__') || key === 'runtime' ||
              ['vx','vy','isGrounded','_prevJumpPressed'].includes(key) || typeof value === 'function') continue;
          if (value instanceof Set || value instanceof Map) continue;
          clean[key] = value;
        }
        clean.scriptText = obj.scriptText || '';
        clean.commandText = obj.commandText || '';
        return clean;
      });
      const savedRooms = typeof RoomSystem !== 'undefined' ? RoomSystem.serialize() : [];
      const activeRoom = typeof RoomSystem !== 'undefined' ? RoomSystem.getCurrentRoom() : null;
      const activeEngineType = activeRoom?.mode === '3d' ? '3d' : '2d';
      const projectScriptLanguage = window.PlumeScriptLanguage?.normalizeLanguage?.(window.PlumeProjectMeta?.scriptLanguage || 'javascript') || 'javascript';
      const contentLanguages = new Set(objects
        .filter(obj => String(obj.scriptText || '').trim() || Object.values(obj.scriptLifecycle || {}).some(value => String(value || '').trim()))
        .map(obj => window.PlumeScriptLanguage?.normalizeLanguage?.(obj.scriptLanguage || projectScriptLanguage) || projectScriptLanguage));
      const scriptLanguageMixed = contentLanguages.size > 1 || !!window.PlumeProjectMeta?.scriptLanguageMixed;
      return {
        name: window.PlumeProjectMeta?.name || '我的 PlumeCore 專案',
        scriptLanguage: projectScriptLanguage,
        scriptLanguageMixed,
        scriptLanguageProfile: window.PlumeScriptLanguage?.createProjectProfile?.(projectScriptLanguage, ENGINE_VERSION) || { language: projectScriptLanguage, profileId: 'plumecore-portable-v1', profileVersion: 1, apiVersion: 1, minEngineVersion: ENGINE_VERSION },
        scriptLanguageBackups: Array.isArray(window.PlumeProjectMeta?.scriptLanguageBackups) ? window.PlumeProjectMeta.scriptLanguageBackups.slice(-5) : [],
        templateManifest: window.PlumeProjectMeta?.templateManifest ? JSON.parse(JSON.stringify(window.PlumeProjectMeta.templateManifest)) : null,
        engineType: activeEngineType,
        version: PROJECT_VERSION,
        exportedAt: new Date().toISOString(),
        rooms: savedRooms,
        activeRoomId: typeof RoomSystem !== 'undefined' ? RoomSystem.activeRoomId() : 'room-1',
        lowLevelCode: window.PlumeProjectMeta?.lowLevelCode ?? (typeof PlumeLowCode !== 'undefined' ? PlumeLowCode.getText() : ''),
        iconData: window.PlumeProjectMeta?.iconData || '',
        iconName: window.PlumeProjectMeta?.iconName || '',
        renderSettings: PlumeLighting.normalizeSettings(renderSettings),
        mouseCursorSettings: normalizeMouseCursorSettings(mouseCursorSettings),
        cameraSettings: { editorZoom: editorCameraZoom, gameZoom: gameCameraZoom },
        postProcessSettings: PlumePostProcess.normalizeSettings(postProcessSettings),
        actionMap: typeof PlumeComponentSystem !== 'undefined' ? PlumeComponentSystem.actionMap : {},
        engineSuite: window.PlumeEngineSuite?.serialize?.() || null,
        networking: window.PlumeNetwork?.serialize?.() || null,
        worldStreaming: window.PlumeWorldStreaming?.serialize?.() || null,
        battleCatsAssets: window.PlumeBattleCatsAnimation?.getAssetManifest?.() || null,
        threeDScene: activeRoom?.mode === '3d' ? (activeRoom.threeDScene || window.PlumeCore3D?.serialize?.() || null) : null,
        objects
      };
    }

    function getAutoSavePath() {
      if (!IS_NWJS) return null;
      const path = require('path');
      const exeBase = path.basename(process.execPath, path.extname(process.execPath));
      return path.join(path.dirname(process.execPath), 'Project', exeBase, 'autosave.json');
    }
    function saveAutoProjectSync(force = false) {
      if (isGameMode || (!projectDirty && !force)) return false;
      try {
        const data = getProjectData();
        const json = JSON.stringify(data);
        if (IS_NWJS) {
          const fs = require('fs'), path = require('path');
          const file = getAutoSavePath();
          fs.mkdirSync(path.dirname(file), { recursive: true });
          const temp = file + '.tmp';
          fs.writeFileSync(temp, json, 'utf8');
          fs.renameSync(temp, file);
        } else {
          // Browser版優先寫入 IndexedDB，避免大型圖片／影片資料被 localStorage 約 5MB 限制擋住。
          if (window.PlumeCoreBrowserStore) {
            window.PlumeCoreBrowserStore.set(PROJECT_STORAGE_KEY, json).catch(error => {
              projectDirty = true;
              if (!isGameMode) log(`瀏覽器資料庫儲存失敗：${error.message}`, 'warn');
            });
          }
          // 小型快照保留在 localStorage，供舊版本回復與瀏覽器資料庫不可用時作為備援。
          try { if (json.length <= 1800000) localStorage.setItem(PROJECT_STORAGE_KEY, json); } catch (_) {}
          if (window.PlumeHubProjectBridge && HUB_PROJECT_ID) {
            window.PlumeHubProjectBridge.save(json).catch(error => {
              if (window.PlumeHubProjectBridge) console.warn('Hub 專案資料同步失敗：', error);
            });
          }
        }
        projectDirty = false;
        return true;
      } catch (error) {
        if (!isGameMode) log(`自動儲存失敗：${error.message}`, 'warn');
        return false;
      }
    }
    async function restoreAutoProject() {
      if (isGameMode) return false;
      try {
        const candidates = [];
        let text = null;
        if (IS_NWJS) {
          const fs = require('fs'), file = getAutoSavePath();
          if (fs.existsSync(file)) text = fs.readFileSync(file, 'utf8');
        } else {
          if (window.PlumeCoreBrowserStore) {
            try { text = await window.PlumeCoreBrowserStore.get(PROJECT_STORAGE_KEY); } catch (_) {}
          }
          text = text || localStorage.getItem(PROJECT_STORAGE_KEY) || (!HUB_PROJECT_ID ? (localStorage.getItem('PlumeCore.autosave.v10') || localStorage.getItem('PlumeCore.autosave.v9')) : null);
        }
        if (text) {
          const localData = JSON.parse(text);
          if (localData && Array.isArray(localData.objects)) candidates.push({ data: localData, source: 'browser' });
        }
        if (embeddedProjectData && Array.isArray(embeddedProjectData.objects)) candidates.push({ data: embeddedProjectData, source: 'embedded' });
        if (!IS_NWJS && HUB_PROJECT_ID && window.PlumeHubProjectBridge) {
          const hubData = await window.PlumeHubProjectBridge.load();
          if (hubData && Array.isArray(hubData.objects)) candidates.push({ data: hubData, source: 'hub-folder' });
        }
        candidates.sort((a, b) => String(b.data.exportedAt || '').localeCompare(String(a.data.exportedAt || '')));
        const best = candidates[0];
        if (best) {
          loadProject(best.data); projectDirty = false;
          const label = best.source === 'hub-folder' ? '已從 Hub 專案資料夾還原最近同步的資料。' :
            (best.source === 'embedded' ? '已載入 Hub 專案內嵌的初始資料。' : '已還原上次自動儲存的專案。');
          log(label, 'sys');
          return true;
        }
        return false;
      } catch (error) { log(`自動儲存還原失敗：${error.message}`, 'warn'); }
      return false;
    }
    window.PlumeCoreSaveNow = () => saveAutoProjectSync(true);
    if (HUB_PROJECT_ID && typeof BroadcastChannel === 'function') {
      const hubProjectChannel = new BroadcastChannel('PlumeCoreHubProjects');
      hubProjectChannel.addEventListener('message', event => {
        const message = event.data;
        if (!message || message.type !== 'rename-project' || String(message.projectId) !== HUB_PROJECT_ID || !String(message.name || '').trim()) return;
        window.PlumeProjectMeta.name = String(message.name).trim();
        markProjectDirty();
        saveAutoProjectSync(true);
        log(`Hub 已同步專案名稱：「${window.PlumeProjectMeta.name}」。`, 'sys');
      });
    }
    function setupAutoSave() {
      if (autoSaveTimer) clearInterval(autoSaveTimer);
      autoSaveTimer = setInterval(() => saveAutoProjectSync(false), 3000);
      if (IS_NWJS && !isGameMode) {
        try {
          nw.Window.get().on('close', function () {
            if (autoSaveClosing) { this.close(true); return; }
            autoSaveClosing = true;
            saveAutoProjectSync(true);
            this.close(true);
          });
        } catch (error) { /* 舊版 NW.js 仍可由 beforeunload 觸發備援儲存 */ }
      }
      window.addEventListener('beforeunload', () => saveAutoProjectSync(true));
      document.addEventListener('input', event => {
        if (event.target && !event.target.closest('#console-box')) markProjectDirty();
      });
      document.addEventListener('change', () => markProjectDirty());
      window.addEventListener('mouseup', () => { if (isDragging || isResizing) markProjectDirty(); });
    }

    let audioUnlocked = false;
    function tryUnlockAudio() {
      if (!audioUnlocked) {
        audioUnlocked = true;
        log('🔊 音訊已解鎖', 'sys');
      }
    }
    window.addEventListener('click', tryUnlockAudio);
    window.addEventListener('keydown', tryUnlockAudio);
    window.addEventListener('touchstart', tryUnlockAudio);

    function log(msg, type = 'info') {
      if (isGameMode) return;
      const cls = 'log-' + type;
      const prefix = type === 'error' ? '❌' : (type === 'warn' ? '⚠️' : (type === 'sys' ? '·' : '>'));
      const line = document.createElement('div');
      line.className = cls;
      line.textContent = `${prefix} ${String(msg)}`;
      consoleBox.appendChild(line);
      consoleBox.scrollTop = consoleBox.scrollHeight;
      if (type === 'error') {
        consoleWrapper.classList.add('has-error');
        consoleStatus.textContent = '❌ 有錯誤';
      }
    }
    // 讓獨立解析器、組件系統及優先級仲裁器共用同一個編輯器 Console。
    window.log = log;

    function rebuildObjectIndex() {
      objectById = new Map();
      childrenByParentId = new Map();
      for (const obj of gameObjects) {
        objectById.set(String(obj.id), obj);
        const parentKey = obj.parentId == null ? '__root__' : String(obj.parentId);
        let list = childrenByParentId.get(parentKey);
        if (!list) {
          list = [];
          childrenByParentId.set(parentKey, list);
        }
        list.push(obj);
      }
    }

    function findObject(id) {
      if (id == null) return null;
      return objectById.get(String(id)) || null;
    }

    function getChildren(parentId) {
      return childrenByParentId.get(parentId == null ? '__root__' : String(parentId)) || [];
    }
    function clearConsole() {
      consoleBox.innerHTML = '';
      consoleWrapper.classList.remove('has-error');
      consoleStatus.textContent = '✔ 系統正常';
    }

    // ============================================================
    //  ⭐ 世界系統（多邊界支援）
    // ============================================================

    function findAllWorlds() {
      const result = [];
      const worldObjects = typeof RoomSystem !== 'undefined' ? RoomSystem.visibleObjects(gameObjects) : gameObjects;
      for (const obj of worldObjects) {
        const has = getChildren(obj.id).some(c => c.nodeType === 'world_bounds');
        if (!has) continue;
        const pos = getGlobalPos(obj);
        result.push({
          node: obj,
          x: pos.x,
          y: pos.y,
          width: obj.width,
          height: obj.height
        });
      }
      return result;
    }

    function getWorldsBoundingBox() {
      const worlds = findAllWorlds();
      if (worlds.length === 0) return null;
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const w of worlds) {
        if (w.x < minX) minX = w.x;
        if (w.y < minY) minY = w.y;
        if (w.x + w.width > maxX) maxX = w.x + w.width;
        if (w.y + w.height > maxY) maxY = w.y + w.height;
      }
      return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
    }

    function getBoundRect() {
      const worlds = findAllWorlds();
      if (worlds.length === 0) {
        // 房間即使沒有自訂 world_bounds，也必須使用自己的世界座標偏移。
        const offset = typeof RoomSystem !== 'undefined'
          ? RoomSystem.getOffset(RoomSystem.effectiveRoomId())
          : { x: 0, y: 0 };
        return { x: Number(offset.x) || 0, y: Number(offset.y) || 0, width: GAME_LOGICAL_WIDTH, height: GAME_LOGICAL_HEIGHT };
      }
      if (worlds.length === 1) return worlds[0];
      return getWorldsBoundingBox();
    }

    function findWorldBounds() {
      const worlds = findAllWorlds();
      return worlds.length > 0 ? worlds[0].node : null;
    }

    function getWorldSize() {
      const rect = getBoundRect();
      return { width: rect.width, height: rect.height };
    }

    function clampCamera() {
      const rect = getBoundRect();
      const viewW = GAME_LOGICAL_WIDTH / cameraZoom;
      const viewH = GAME_LOGICAL_HEIGHT / cameraZoom;
      if (rect.width <= viewW) cameraX = rect.x - (viewW - rect.width) / 2;
      else cameraX = Math.max(rect.x, Math.min(cameraX, rect.x + rect.width - viewW));
      if (rect.height <= viewH) cameraY = rect.y - (viewH - rect.height) / 2;
      else cameraY = Math.max(rect.y, Math.min(cameraY, rect.y + rect.height - viewH));
    }

    function parseParticleTrigger(str) {
      if (str === undefined || str === null) return { type: 'none', duration: 0 };
      str = String(str).trim();
      if (!str) return { type: 'none', duration: 0 };

      let duration = 0;
      let mainPart = str;
      const durMatch = str.match(/\[(\d+(?:\.\d+)?)\]\s*$/);
      if (durMatch) {
        duration = parseFloat(durMatch[1]);
        mainPart = str.substring(0, str.lastIndexOf('[')).trim();
      }

      if (/^\[Touch\s+the\s+wall\s*\(.+\)\]$/i.test(mainPart)) {
        const nameMatch = mainPart.match(/\(([^)]+)\)/);
        return { type: 'touchWallNamed', wallName: nameMatch ? nameMatch[1].trim() : '', duration };
      }
      if (/^\[Touch\s+the\s+wall\]$/i.test(mainPart)) return { type: 'touchWall', duration };
      if (/^\[Touch\]$/i.test(mainPart)) return { type: 'touchWorld', duration };
      if (mainPart.length === 1 && /[A-Za-z]/.test(mainPart)) {
        return { type: 'key', key: mainPart.toUpperCase(), duration };
      }
      return { type: 'none', duration };
    }

    function getParticleContactTransition(emitter, parent, trigger) {
      if (window.PlumeContactEvents?.getTransitionsFor) {
        const worldOnly = trigger.type === 'touchWorld';
        const transitions = window.PlumeContactEvents.getTransitionsFor(parent.id, {
          sources: worldOnly ? ['world'] : ['physics', 'tilemap'],
          wallContact: true,
          otherName: trigger.type === 'touchWallNamed' ? trigger.wallName : undefined
        });
        const contacts = new Map(transitions.current.map(contact => [contact.otherId, contact.otherName]));
        return { fired: contacts.size > 0, entered: transitions.entered.length > 0, active: contacts.size > 0 };
      }
      let contacts = new Map();
      if (trigger.type === 'touchWorld') {
        const sides = parent._touchingWorldSides instanceof Set
          ? parent._touchingWorldSides
          : (parent._touchingWorld ? ['world'] : []);
        contacts = new Map(Array.from(sides, side => [String(side), String(side)]));
      } else {
        const wallContacts = parent._touchingWallContacts instanceof Map
          ? parent._touchingWallContacts
          : new Map();
        if (trigger.type === 'touchWallNamed') {
          contacts = new Map(Array.from(wallContacts.entries())
            .filter(([, wallName]) => String(wallName) === String(trigger.wallName)));
        } else {
          contacts = new Map(wallContacts);
        }
      }

      const stateKey = trigger.type === 'touchWallNamed'
        ? trigger.type + ':' + String(trigger.wallName)
        : trigger.type;
      if (!emitter._previousParticleContactSets) emitter._previousParticleContactSets = Object.create(null);
      const previous = emitter._previousParticleContactSets[stateKey] || new Set();
      const transition = window.PlumeParticleContactEvents.diff(contacts.keys(), previous);
      emitter._previousParticleContactSets[stateKey] = transition.current;
      return {
        fired: contacts.size > 0,
        entered: transition.entered.size > 0,
        active: contacts.size > 0
      };
    }

    function checkParticleTrigger(emitter, parent) {
      const trigger = parseParticleTrigger(emitter.particleTrigger);
      if (trigger.type === 'none') return { fired: false, entered: false, active: false, trigger };

      if (trigger.type === 'key') {
        const k = trigger.key;
        const claimed = typeof PlumeComponentSystem !== 'undefined' && PlumeComponentSystem.isKeyClaimed(parent.id, k);
        const pressed = !claimed && (keys[k] || keys[k.toLowerCase()]);
        return { fired: pressed, entered: !!pressed && emitter._wasTriggered !== true, active: pressed, trigger };
      }
      if (trigger.type === 'touchWorld' || trigger.type === 'touchWall' || trigger.type === 'touchWallNamed') {
        return { ...getParticleContactTransition(emitter, parent, trigger), trigger };
      }
      return { fired: false, entered: false, active: false, trigger };
    }

    function loadProject(data) {
      if (!data || typeof data !== 'object') { log('專案格式錯誤', 'error'); return; }
      if (!Array.isArray(data.objects)) { log('專案格式錯誤：缺少 objects 陣列', 'error'); return; }
      if (data.templateManifest) {
        try {
          if (!window.PlumeTemplateSystem) throw new Error('範本相容性模組尚未載入。');
          const preparedTemplate = window.PlumeTemplateSystem.prepareProject(data, data.templateManifest, { engineVersion: ENGINE_VERSION });
          data = preparedTemplate.project;
          log('範本語言相容檢查通過：' + preparedTemplate.sourceLanguage + ' → ' + preparedTemplate.targetLanguage + '。', 'sys');
        } catch (error) {
          log('範本匯入已中止：' + error.message, 'error');
          return;
        }
      }
      const normalizeImportedScriptLanguage = value => {
        try { return window.PlumeScriptLanguage?.normalizeLanguage?.(value || 'javascript') || String(value || 'javascript'); }
        catch (_) { return 'javascript'; }
      };
      const declaredScriptLanguage = data.scriptLanguage || data.templateManifest?.scripting?.language || data.scriptLanguageProfile?.language || '';
      const normalizedDeclaredScriptLanguage = declaredScriptLanguage ? normalizeImportedScriptLanguage(declaredScriptLanguage) : '';
      const importedScriptLanguages = new Set(data.objects.filter(raw => raw && typeof raw === 'object' &&
        (String(raw.scriptText || '').trim() || Object.values(raw.scriptLifecycle || {}).some(value => String(value || '').trim())))
        .map(raw => normalizeImportedScriptLanguage(raw.scriptLanguage || normalizedDeclaredScriptLanguage || 'javascript')));
      const defaultScriptLanguage = normalizedDeclaredScriptLanguage || (importedScriptLanguages.size === 1 ? importedScriptLanguages.values().next().value : 'javascript');
      const importedScriptLanguageMixed = importedScriptLanguages.size > 1 ||
        (normalizedDeclaredScriptLanguage && Array.from(importedScriptLanguages).some(language => language !== normalizedDeclaredScriptLanguage));
      window.PlumeBattleCatsAnimation?.setAssetManifest?.(data.battleCatsAssets || null);

      gameObjects.forEach(obj => {
        if (obj.nodeType === 'appearance' && obj._videoEl) {
          try { obj._videoEl.pause(); obj._videoEl.src = ''; } catch(e){}
        }
      });

      const loaded = [];
      let skipped = 0;
      for (const raw of data.objects) {
        if (typeof raw !== 'object' || raw === null) { skipped++; continue; }
        const nodeType = typeof raw.nodeType === 'string' ? raw.nodeType : 'rect';
        const obj = {
          id: (typeof raw.id === 'number' || typeof raw.id === 'string') ? raw.id : Date.now() + Math.random(),
          parentId: raw.parentId !== undefined ? raw.parentId : null,
          name: typeof raw.name === 'string' ? raw.name : 'Node',
          nodeType,
          x: typeof raw.x === 'number' ? raw.x : 0,
          y: typeof raw.y === 'number' ? raw.y : 0,
          width: typeof raw.width === 'number' ? raw.width : 40,
          height: typeof raw.height === 'number' ? raw.height : 40,
          color: typeof raw.color === 'string' ? raw.color : '#47a3ff',
          material: ['rect','shape_rect','shape_text','shape_sprite'].includes(nodeType) ? PlumeLighting.normalizeMaterial(raw.material) : undefined,
          vx: 0, vy: 0, isGrounded: false, _prevJumpPressed: false,
          locked: !!raw.locked,
          visible: raw.visible !== false,
          clickTrigger: !!raw.clickTrigger,
          cameraOffsetX: typeof raw.cameraOffsetX === 'number' ? raw.cameraOffsetX : 0,
          cameraOffsetY: typeof raw.cameraOffsetY === 'number' ? raw.cameraOffsetY : 0,
          cameraZoomMultiplier: typeof raw.cameraZoomMultiplier === 'number' ? raw.cameraZoomMultiplier : 1,
          scriptText: typeof raw.scriptText === 'string' ? raw.scriptText : '',
          scriptLanguage: normalizeImportedScriptLanguage(raw.scriptLanguage || defaultScriptLanguage),
          scriptLifecycle: {
            onStart: typeof raw.scriptLifecycle?.onStart === 'string' ? raw.scriptLifecycle.onStart : '',
            onFixedUpdate: typeof raw.scriptLifecycle?.onFixedUpdate === 'string' ? raw.scriptLifecycle.onFixedUpdate : '',
            onStop: typeof raw.scriptLifecycle?.onStop === 'string' ? raw.scriptLifecycle.onStop : ''
          },
          scriptLanguageBackups: Array.isArray(raw.scriptLanguageBackups) ? raw.scriptLanguageBackups.slice(-5) : [],
          commandText: typeof raw.commandText === 'string' ? raw.commandText : '',
          roomId: typeof raw.roomId === 'string' ? raw.roomId : null,
          isGlobal: !!raw.isGlobal,
          renderLayer: Number.isFinite(Number(raw.renderLayer)) ? Number(raw.renderLayer) : 0,
          runtime: { onUpdate: null, error: null }
        };
        if (raw.battleCatsAnimation && window.PlumeBattleCatsAnimation) {
          obj.battleCatsAnimation = window.PlumeBattleCatsAnimation.normalize(raw.battleCatsAnimation);
          obj._pcBattleCatsAnimation = null;
        }
        normalizeObjectDimensions(obj);
        if (nodeType === 'wasd') Object.assign(obj, PlumeComponentSystem.createDefaults('wasd', { speed: typeof raw.speed === 'number' ? raw.speed : 200, moveLeft: raw.moveLeft || 'A', moveRight: raw.moveRight || 'D', moveUp: raw.moveUp || 'W', moveDown: raw.moveDown || 'S' }));
        if (nodeType === 'gravity') obj.gravity = typeof raw.gravity === 'number' ? raw.gravity : 700;
        if (nodeType === 'jump') Object.assign(obj, PlumeComponentSystem.createDefaults('jump', { jumpForce: typeof raw.jumpForce === 'number' ? raw.jumpForce : 350, jumpKeys: raw.jumpKeys || 'Space,W,ArrowUp' }));
        if (nodeType === 'bounce') {
          obj.speedX = typeof raw.speedX === 'number' ? raw.speedX : 100;
          obj.speedY = typeof raw.speedY === 'number' ? raw.speedY : 0;
        }
        if (nodeType === 'shape_text') {
          obj.text = typeof raw.text === 'string' ? raw.text : '新文字';
          obj.size = typeof raw.size === 'number' ? raw.size : 16;
          obj.textWrap = raw.textWrap !== false;
        }
        if (nodeType === 'shape_sprite') {
          obj.srcData = typeof raw.srcData === 'string' ? raw.srcData : '';
          obj._imgEl = null;
        }
        if (Array.isArray(raw.detailShapes)) obj.detailShapes = raw.detailShapes.map(shape => ({
          ...shape,
          material: PlumeLighting.normalizeMaterial(shape.material || raw.material),
          appearanceData: typeof shape.appearanceData === 'string' ? shape.appearanceData : '',
          appearanceType: shape.appearanceType === 'video' ? 'video' : 'image',
          colorReplace: PlumeColorReplace.normalize(shape.colorReplace),
          appearanceFit: ['cover','contain','stretch'].includes(shape.appearanceFit) ? shape.appearanceFit : 'cover'
        }));
        if (raw.customShape && typeof raw.customShape === 'object') obj.customShape = JSON.parse(JSON.stringify(raw.customShape));
        if (nodeType === 'tilemap' && window.PlumeEngineSuite) {
          obj.tilemapData = raw.tilemapData && typeof raw.tilemapData === 'object' ? JSON.parse(JSON.stringify(raw.tilemapData)) : {};
          window.PlumeEngineSuite.normalizeTilemapObject(obj);
          obj.renderLayer = Number.isFinite(Number(raw.renderLayer)) ? Number(raw.renderLayer) : -100;
        }
        if (nodeType === 'light_point') Object.assign(obj, PlumeLighting.normalizePointLight(raw));
        if (PlumeComponentSystem.has(nodeType)) Object.assign(obj, PlumeComponentSystem.createDefaults(nodeType, raw));
        if (nodeType === 'particle') {
          obj.particleMode = raw.particleMode === 'continuous' ? 'continuous' : 'burst';
          obj.particleTrigger = typeof raw.particleTrigger === 'string' ? raw.particleTrigger : 'W';
          obj.particleShape = (raw.particleShape === 'circle' || raw.particleShape === 'triangle') ? raw.particleShape : 'square';
          obj.particleCount = typeof raw.particleCount === 'number' ? raw.particleCount : 15;
          obj.particleSpeed = typeof raw.particleSpeed === 'number' ? raw.particleSpeed : 150;
          obj.particleLifetime = typeof raw.particleLifetime === 'number' ? raw.particleLifetime : 0.8;
          obj.particleSize = typeof raw.particleSize === 'number' ? raw.particleSize : 4;
          obj.particleColor = typeof raw.particleColor === 'string' ? raw.particleColor : '#ffaa00';
          obj.particleInterval = typeof raw.particleInterval === 'number' ? raw.particleInterval : 0.5;
          obj.particleOrigin = raw.particleOrigin === 'custom' ? 'custom' : 'center';
          obj.particleOriginX = typeof raw.particleOriginX === 'number' ? raw.particleOriginX : 0;
          obj.particleOriginY = typeof raw.particleOriginY === 'number' ? raw.particleOriginY : 0;
          obj._particles = [];
          obj._wasTriggered = false;
          obj._previousParticleContactSets = Object.create(null);
          obj._lastEmitTime = 0;
          obj._emitStartTime = undefined;
        }
        if (nodeType === 'appearance') {
          obj.appCode = typeof raw.appCode === 'string' ? raw.appCode : '[]';
          obj.appKey = typeof raw.appKey === 'string' ? raw.appKey : '';
          obj.appDuration = typeof raw.appDuration === 'number' ? raw.appDuration : 0;
          obj.srcType = raw.srcType === 'video' ? 'video' : 'image';
          obj.srcData = typeof raw.srcData === 'string' ? raw.srcData : '';
          obj.colorReplace = PlumeColorReplace.normalize(raw.colorReplace);
          obj.videoSound = !!raw.videoSound;
          obj.videoVolume = typeof raw.videoVolume === 'number' ? raw.videoVolume : 1.0;
          window.PlumeAppearanceAudio?.normalize?.(obj);
          obj._wasPressed = false;
          obj._activeUntil = 0;
          obj._lastTriggerTime = 0;
          obj._imgEl = null;
          obj._videoEl = null;
        }
        if (typeof PlumeComponentSystem !== 'undefined' && PlumeComponentSystem.has(nodeType)) Object.assign(obj, PlumeComponentSystem.createDefaults(nodeType, raw));
        loaded.push(obj);
      }

      gameObjects = loaded;
      if (typeof compileScript === 'function') loaded.forEach(obj => compileScript(obj));
      window.PlumeEngineSuite?.load?.(data.engineSuite || {});
      window.PlumeNetwork?.load?.(data.networking || {});
      window.PlumeWorldStreaming?.load?.(data.worldStreaming || {});
      renderSettings = PlumeLighting.normalizeSettings(data.renderSettings);
      mouseCursorSettings = normalizeMouseCursorSettings(data.mouseCursorSettings);
      postProcessSettings = PlumePostProcess.normalizeSettings(data.postProcessSettings);
      editorCameraZoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, Number(data.cameraSettings?.editorZoom) || 1));
      gameCameraZoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, Number(data.cameraSettings?.gameZoom) || 1));
      cameraZoom = editorCameraZoom;
      syncLightingUI();
      syncScreenEffectsUI();
      syncCameraZoomUI();
      syncMouseCursorUI();
      applyMouseCursorSettings();
      if (typeof PlumePriority !== 'undefined') PlumePriority.clearConflicts('已載入另一份專案');
      if (typeof RoomSystem !== 'undefined') {
        RoomSystem.load(data.rooms, data.activeRoomId, data.engineType === '3d' ? '3d' : '2d', data.threeDScene || null);
        const byId = new Map(gameObjects.map(obj => [String(obj.id), obj]));
        // 載入專案時也維持父節點的全域／房間設定，避免子組件脫離父節點所在空間。
        for (const obj of gameObjects) {
          let parent = obj.parentId != null ? byId.get(String(obj.parentId)) : null;
          const visited = new Set();
          while (parent && !visited.has(String(parent.id))) {
            visited.add(String(parent.id));
            if (parent.isGlobal) obj.isGlobal = true;
            if (!obj.roomId && parent.roomId) obj.roomId = parent.roomId;
            parent = parent.parentId != null ? byId.get(String(parent.parentId)) : null;
          }
        }
        gameObjects.forEach(obj => { if (!obj.roomId) obj.roomId = RoomSystem.activeRoomId(); });
        RoomSystem.syncSelector();
      }
      const restoredRoomMode = typeof RoomSystem !== 'undefined' && RoomSystem.getCurrentRoom()?.mode === '3d' ? '3d' : '2d';
      window.PlumeProjectMeta = {
        name: HUB_PROJECT_NAME || data.name || '我的 PlumeCore 專案',
        engineType: restoredRoomMode,
        iconData: data.iconData || '',
        iconName: data.iconName || '',
        lowLevelCode: data.lowLevelCode || '',
        scriptLanguage: defaultScriptLanguage,
        scriptLanguageMixed: !!data.scriptLanguageMixed || !!importedScriptLanguageMixed,
        scriptLanguageProfile: window.PlumeScriptLanguage?.normalizeProjectProfile?.({ ...(data.scriptLanguageProfile || {}), language: defaultScriptLanguage }, defaultScriptLanguage) || { language: defaultScriptLanguage, profileId: 'plumecore-portable-v1', profileVersion: 1, apiVersion: 1, minEngineVersion: ENGINE_VERSION },
        scriptLanguageBackups: Array.isArray(data.scriptLanguageBackups) ? data.scriptLanguageBackups.slice(-5) : [],
        templateManifest: data.templateManifest && typeof data.templateManifest === 'object' ? JSON.parse(JSON.stringify(data.templateManifest)) : null
      };
      if (typeof PlumeComponentSystem !== 'undefined') {
        // 匯入不同專案時必須完整替換 Action Map，不能殘留上一個專案的自訂按鍵。
        Object.keys(PlumeComponentSystem.actionMap).forEach(key => delete PlumeComponentSystem.actionMap[key]);
        if (data.actionMap && typeof data.actionMap === 'object') Object.assign(PlumeComponentSystem.actionMap, data.actionMap);
      }
      if (typeof PlumeLowCode !== 'undefined') PlumeLowCode.load(data.lowLevelCode || '');
      if (typeof loadLowLevelUI === 'function') loadLowLevelUI();
      const iconPreview = document.getElementById('projectIconPreview');
      if (iconPreview) { iconPreview.src = data.iconData || ''; iconPreview.style.display = data.iconData ? 'inline-block' : 'none'; }
      rebuildObjectIndex();
      selectedObjId = null;
      refreshHierarchy();
      selectGameObject(null);
      if (window.PlumeCore3D) {
        const room3DData = typeof RoomSystem !== 'undefined' ? RoomSystem.getCurrentRoom()?.threeDScene : null;
        if (window.PlumeProjectMeta.engineType === '3d') {
          if (room3DData) window.PlumeCore3D.load(room3DData);
          else if (data.threeDScene) window.PlumeCore3D.load(data.threeDScene);
          else window.PlumeCore3D.clearScene?.();
          window.PlumeCore3D.toggleMode?.(true);
        } else {
          window.PlumeCore3D.toggleMode?.(false);
        }
      }
      cameraX = 0; cameraY = 0; cameraZoom = editorCameraZoom;
      clampCamera();
      renderScene();
      if (!isGameMode) clearConsole();
      projectDirty = false;
      log(`已載入專案「${data.name || '未命名'}」，共 ${loaded.length} 個物件${skipped > 0 ? `（跳過 ${skipped} 個無效項）` : ''}`, 'sys');
    }

    // 開啟 JSON 專案：支援從舊版 PlumeCore 匯出的專案轉移到目前版本。
    function openProject() {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.json,.zip,.plumetemplate,application/json,application/zip';
      input.style.display = 'none';

      input.onchange = async event => {
        const file = event.target.files && event.target.files[0];
        input.remove();
        if (!file) return;
        const isTemplateZip = /\.zip$/i.test(file.name) || /\.plumetemplate$/i.test(file.name) ||
          file.type === 'application/zip' || file.type === 'application/x-zip-compressed';

        try {
          if (isTemplateZip) {
            if (!window.PlumeTemplateSystem?.importArchive) {
              throw new Error('範本 ZIP 匯入模組尚未載入，請重新整理 PlumeCore。');
            }
            const currentLanguage = window.PlumeScriptLanguage?.normalizeLanguage?.(
              window.PlumeProjectMeta?.scriptLanguage || 'javascript'
            ) || 'javascript';
            let imported = await window.PlumeTemplateSystem.importArchive(file, {
              engineVersion: ENGINE_VERSION,
              targetLanguage: currentLanguage
            });
            if (imported.sourceLanguage !== imported.targetLanguage) {
              const convert = confirm(
                '這個範本使用 ' + imported.sourceLanguage +
                '，目前工作區的程式語言是 ' + imported.targetLanguage +
                '。是否先將所有節點程式碼轉換成目前語言？\n\n' +
                '選擇「確定」：轉換後匯入。\n選擇「取消」：保留範本原本語言。'
              );
              if (!convert) {
                imported = await window.PlumeTemplateSystem.importArchive(file, {
                  engineVersion: ENGINE_VERSION,
                  targetLanguage: imported.sourceLanguage
                });
              }
            }
            if (!confirm(
              '即將匯入範本「' + (imported.manifest.name || file.name) + '」。\n' +
              '程式語言：' + imported.sourceLanguage + ' → ' + imported.targetLanguage + '\n' +
              '已還原素材：' + imported.restoredAssetCount + ' 個\n\n' +
              '目前編輯中的場景將被替換，是否繼續？'
            )) return;
            if (isPlaying) togglePlay();
            loadProject(imported.project);
            log(
              '已匯入範本「' + (imported.manifest.name || file.name) + '」：' +
              imported.fileCount + ' 個檔案、' + imported.restoredAssetCount +
              ' 個素材；程式語言 ' + imported.sourceLanguage + ' → ' + imported.targetLanguage + '。',
              'sys'
            );
            return;
          }

          const reader = new FileReader();
          reader.onload = loadEvent => {
            try {
              const data = JSON.parse(loadEvent.target.result);
              if (!data || typeof data !== 'object' || !Array.isArray(data.objects)) {
                throw new Error('這不是有效的 PlumeCore 專案 JSON（缺少 objects 陣列）。');
              }
              if (Number.isFinite(data.version) && data.version > PROJECT_VERSION) {
                throw new Error('此專案使用 v' + data.version + ' 格式，目前引擎支援至 v' + PROJECT_VERSION + '。請使用較新的 PlumeCore 開啟，以免遺失專案資料。');
              }
              if (!confirm('即將開啟「' + file.name + '」。\n目前編輯中的場景將被替換，是否繼續？')) return;
              if (isPlaying) togglePlay();
              loadProject(data);
              log('已開啟專案檔案：' + file.name, 'sys');
            } catch (error) {
              log('開啟專案失敗：' + error.message, 'error');
              alert('開啟專案失敗：\n\n' + error.message);
            }
          };
          reader.onerror = () => {
            const message = '讀取 JSON 檔案失敗。';
            log(message, 'error');
            alert(message);
          };
          reader.readAsText(file, 'UTF-8');
        } catch (error) {
          log('開啟範本失敗：' + error.message, 'error');
          alert('開啟範本失敗：\n\n' + error.message);
        }
      };

      document.body.appendChild(input);
      input.click();
    }

    function downloadProject() {
      try {
        const data = getProjectData();
        const json = JSON.stringify(data, null, 2);
        const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        const cleanName = String(data.name || 'PlumeCore_Project').replace(/[\\/:*?"<>|]/g, '_');
        a.href = url; a.download = `${cleanName}.json`;
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        projectDirty = false;
        log(`已下載專案 JSON，共 ${data.objects.length} 個場景節點；房間、指令及底層代碼已一併保存。`, 'sys');
      } catch (error) { log(`JSON 匯出失敗：${error.message}`, 'error'); alert(error.message); }
    }

    function dataUrlToPngBuffer(dataUrl) {
      if (!dataUrl || !/^data:image\//.test(dataUrl)) return null;
      return Buffer.from(dataUrl.split(',')[1] || '', 'base64');
    }
    function makeIcoFromPng(pngBuffer) {
      const header = Buffer.alloc(22);
      header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(1, 4);
      header.writeUInt8(0, 6); header.writeUInt8(0, 7); header.writeUInt8(0, 8); header.writeUInt8(0, 9);
      header.writeUInt16LE(1, 10); header.writeUInt16LE(32, 12);
      header.writeUInt32LE(pngBuffer.length, 14); header.writeUInt32LE(22, 18);
      return Buffer.concat([header, pngBuffer]);
    }

    function applyExeIcon(outputExe, icoBuffer, sourceRoot, fs, path, child) {
      if (!icoBuffer) return false;
      const rceditCandidates = [
        path.join(sourceRoot, 'tools', 'rcedit.exe'),
        path.join(path.dirname(process.execPath), 'tools', 'rcedit.exe'),
        path.join(path.dirname(process.execPath), 'rcedit.exe')
      ];
      const rceditPath = rceditCandidates.find(file => fs.existsSync(file));
      const icoPath = path.join(require('os').tmpdir(), `plumecore-icon-${Date.now()}.ico`);
      try {
        fs.writeFileSync(icoPath, icoBuffer);
        if (rceditPath) {
          const result = child.spawnSync(rceditPath, [outputExe, '--set-icon', icoPath], { windowsHide: true });
          return result.status === 0;
        }
        // 內附 PowerShell Win32 資源寫入器，不必另外下載 rcedit。
        const scriptCandidates = [
          path.join(sourceRoot, 'tools', 'Set-ExeIcon.ps1'),
          path.join(path.dirname(process.execPath), 'tools', 'Set-ExeIcon.ps1')
        ];
        const scriptPath = scriptCandidates.find(file => fs.existsSync(file));
        if (scriptPath && process.platform === 'win32') {
          const result = child.spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath, '-ExePath', outputExe, '-IcoPath', icoPath], { windowsHide: true, encoding: 'utf8' });
          if (result.status !== 0 && typeof log === 'function') log(`EXE 圖示更新失敗：${result.stderr || result.stdout || '未知錯誤'}`, 'warn');
          return result.status === 0;
        }
        return false;
      } finally {
        try { fs.unlinkSync(icoPath); } catch (_) {}
      }
    }
    function imageDataToPng(dataUrl) {
      return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          try {
            const canvasIcon = document.createElement('canvas');
            canvasIcon.width = 256; canvasIcon.height = 256;
            const c = canvasIcon.getContext('2d');
            c.clearRect(0, 0, 256, 256);
            const scale = Math.min(256 / img.width, 256 / img.height);
            const w = img.width * scale, h = img.height * scale;
            c.drawImage(img, (256 - w) / 2, (256 - h) / 2, w, h);
            resolve(dataUrlToPngBuffer(canvasIcon.toDataURL('image/png')));
          } catch (error) { reject(error); }
        };
        img.onerror = () => reject(new Error('圖示圖片無法解碼'));
        img.src = dataUrl;
      });
    }
    function crc32(buffer) {
      let crc = 0xffffffff;
      for (let i = 0; i < buffer.length; i++) {
        crc ^= buffer[i];
        for (let j = 0; j < 8; j++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
      }
      return (crc ^ 0xffffffff) >>> 0;
    }
    function buildZip(entries) {
      const zlib = require('zlib');
      const localParts = [], centralParts = [];
      let offset = 0;
      const now = new Date();
      const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | Math.floor(now.getSeconds() / 2);
      const dosDate = ((Math.max(1980, now.getFullYear()) - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
      for (const entry of entries) {
        const name = Buffer.from(entry.name.replace(/\\/g, '/'), 'utf8');
        const raw = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(String(entry.data), 'utf8');
        const compressed = zlib.deflateRawSync(raw, { level: 9 });
        const crc = crc32(raw);
        const local = Buffer.alloc(30);
        local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6);
        local.writeUInt16LE(8, 8); local.writeUInt16LE(dosTime, 10); local.writeUInt16LE(dosDate, 12);
        local.writeUInt32LE(crc, 14); local.writeUInt32LE(compressed.length, 18); local.writeUInt32LE(raw.length, 22);
        local.writeUInt16LE(name.length, 26); local.writeUInt16LE(0, 28);
        localParts.push(local, name, compressed);
        const central = Buffer.alloc(46);
        central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6);
        central.writeUInt16LE(0x0800, 8); central.writeUInt16LE(8, 10); central.writeUInt16LE(dosTime, 12); central.writeUInt16LE(dosDate, 14);
        central.writeUInt32LE(crc, 16); central.writeUInt32LE(compressed.length, 20); central.writeUInt32LE(raw.length, 24);
        central.writeUInt16LE(name.length, 28); central.writeUInt16LE(0, 30); central.writeUInt16LE(0, 32);
        central.writeUInt16LE(0, 34); central.writeUInt16LE(0, 36); central.writeUInt32LE(0, 38); central.writeUInt32LE(offset, 42);
        centralParts.push(central, name);
        offset += local.length + name.length + compressed.length;
      }
      const centralDir = Buffer.concat(centralParts);
      const end = Buffer.alloc(22);
      end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(0, 4); end.writeUInt16LE(0, 6);
      end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
      end.writeUInt32LE(centralDir.length, 12); end.writeUInt32LE(offset, 16); end.writeUInt16LE(0, 20);
      return Buffer.concat([...localParts, centralDir, end]);
    }
    function collectAppFiles(root, fs, path) {
      const entries = [];
      const skipDirs = new Set(['.git', 'Project', 'node_modules', 'tools', 'tests', '__pycache__']);
      function walk(dir, relative = '') {
        for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
          if (skipDirs.has(item.name) || item.name.startsWith('.')) continue;
          const full = path.join(dir, item.name);
          const rel = relative ? path.join(relative, item.name) : item.name;
          if (item.isDirectory()) walk(full, rel);
          else if (item.isFile() && !/\.(exe|dll|pdb|tmp|log)$/i.test(item.name) && item.name !== 'package.nw') {
            entries.push({ name: rel.replace(/\\/g, '/'), data: fs.readFileSync(full) });
          }
        }
      }
      walk(root);
      return entries;
    }

    async function exportProjectExe() {
      if (!IS_NWJS) { alert('建立專案專用 EXE 需要在 NW.js 桌面版執行。'); return; }
      const projectName = String(window.PlumeProjectMeta?.name || 'PlumeCore 專案').trim() || 'PlumeCore 專案';
      const cleanName = projectName.replace(/[\\/:*?"<>|]/g, '_');
      const input = document.createElement('input');
      input.type = 'file'; input.setAttribute('nwsaveas', `${cleanName}.exe`); input.style.display = 'none';
      document.body.appendChild(input);
      input.onchange = async () => {
        const outputPath = input.value; input.remove(); if (!outputPath) return;
        try {
          const fs = require('fs'), path = require('path'), child = require('child_process');
          const outputExe = outputPath.toLowerCase().endsWith('.exe') ? outputPath : `${outputPath}.exe`;
          if (path.resolve(outputExe) === path.resolve(process.execPath)) throw new Error('不能覆蓋目前正在執行的 EXE。');
          const sourceRoot = nw.App.startPath || process.cwd();
          const entries = collectAppFiles(sourceRoot, fs, path);
          if (!entries.some(e => e.name === 'index.html') || !entries.some(e => e.name === 'js/core.js')) throw new Error('找不到完整的 PlumeCore 多檔案程式目錄。');
          const projectData = getProjectData();
          entries.push({ name: '__plume_project_data__.json', data: Buffer.from(JSON.stringify(projectData), 'utf8') });
          let manifest = { name: `plumecore-${Date.now()}`, main: 'index.html', window: {} };
          const manifestEntry = entries.find(e => e.name === 'package.json');
          if (manifestEntry) { try { manifest = { ...manifest, ...JSON.parse(manifestEntry.data.toString('utf8')) }; } catch (_) {} }
          manifest.main = 'index.html';
          manifest.window = { ...(manifest.window || {}), title: `${projectName} — PlumeCore`, toolbar: false };
          let icoBuffer = fs.existsSync(path.join(sourceRoot, 'assets', 'plumecore.ico'))
            ? fs.readFileSync(path.join(sourceRoot, 'assets', 'plumecore.ico')) : null;
          if (window.PlumeProjectMeta?.iconData) {
            const png = await imageDataToPng(window.PlumeProjectMeta.iconData);
            icoBuffer = makeIcoFromPng(png);
            manifest.window.icon = 'assets/project-icon.ico';
            entries.push({ name: 'assets/project-icon.ico', data: icoBuffer });
          }
          if (manifestEntry) manifestEntry.data = Buffer.from(JSON.stringify(manifest, null, 2), 'utf8');
          else entries.push({ name: 'package.json', data: Buffer.from(JSON.stringify(manifest, null, 2), 'utf8') });
          // 先替換 PE 圖示，再附加 ZIP，避免資源編輯工具改寫 EXE 時破壞尾端封裝資料。
          fs.copyFileSync(process.execPath, outputExe);
          const iconApplied = applyExeIcon(outputExe, icoBuffer, sourceRoot, fs, path, child);
          fs.appendFileSync(outputExe, buildZip(entries));
          let message = `已建立專案專用 PlumeCore EXE：\n${outputExe}\n\n此 EXE 內含目前專案 JSON 與 PlumeCore 編輯器。後續編輯會自動儲存在該 EXE 同資料夾的 Project\\${path.basename(outputExe, '.exe')}\\autosave.json。`;
          if (icoBuffer && !iconApplied) message += '\n\n已內嵌視窗圖示；Windows 檔案圖示更新工具未成功執行；請確認 tools/Set-ExeIcon.ps1 可用，或提供 rcedit.exe 後重新建立。';
          alert(message); log(`已建立專案專用 EXE：${outputExe}`, 'sys');
        } catch (error) { alert(`建立專案 EXE 失敗：${error.message}`); log(`建立專案 EXE 失敗：${error.message}`, 'error'); }
      };
      input.click();
    }

    async function exportGame() {
      if (!IS_NWJS) {
        alert('單一 EXE 匯出需要在 NW.js 桌面版執行。');
        return;
      }
      const gameName = prompt('請輸入遊戲名稱：', 'My Game');
      if (!gameName || !gameName.trim()) return;
      const cleanName = gameName.trim().replace(/[\\/:*?"<>|]/g, '_');
      const input = document.createElement('input');
      input.type = 'file'; input.setAttribute('nwsaveas', cleanName + '.exe'); input.style.display = 'none';
      document.body.appendChild(input);
      input.onchange = async () => {
        const targetExePath = input.value; input.remove(); if (!targetExePath) return;
        try {
          const fs = require('fs'), path = require('path'), child = require('child_process');
          const outputExe = targetExePath.toLowerCase().endsWith('.exe') ? targetExePath : targetExePath + '.exe';
          const selfExe = process.execPath;
          if (path.resolve(selfExe) === path.resolve(outputExe)) { alert('不能覆蓋正在執行的 PlumeCore！'); return; }

          const sourceRoot = (nw.App && nw.App.startPath) ? nw.App.startPath : process.cwd();
          const data = getProjectData(); data.name = cleanName; data.isExportedGame = true;
          const entries = collectAppFiles(sourceRoot, fs, path);
          if (!entries.some(e => e.name === 'index.html') || !entries.some(e => e.name === 'js/core.js')) {
            throw new Error(`找不到完整的 PlumeCore 多檔案專案。\n目前讀取位置：${sourceRoot}\n請確認 index.html、css/ 與 js/ 位於同一個專案資料夾。`);
          }
          entries.push({ name: '__plume_game_data__.json', data: Buffer.from(JSON.stringify(data), 'utf8') });
          const manifestEntry = entries.find(e => e.name === 'package.json');
          let manifest = { name: cleanName.toLowerCase().replace(/[^a-z0-9_-]/g, '-'), main: 'index.html', window: {} };
          if (manifestEntry) { try { manifest = { ...manifest, ...JSON.parse(manifestEntry.data.toString('utf8')) }; } catch (_) {} }
          manifest.name = cleanName.toLowerCase().replace(/[^a-z0-9_-]/g, '-') || 'plumecore-game';
          manifest.main = 'index.html';
          manifest.window = { ...(manifest.window || {}), title: cleanName, toolbar: false };

          let icoBuffer = fs.existsSync(path.join(sourceRoot, 'assets', 'plumecore.ico'))
            ? fs.readFileSync(path.join(sourceRoot, 'assets', 'plumecore.ico')) : null;
          if (window.PlumeProjectMeta.iconData) {
            try {
              const png = await imageDataToPng(window.PlumeProjectMeta.iconData);
              icoBuffer = makeIcoFromPng(png);
              manifest.window.icon = 'assets/game-icon.ico';
              entries.push({ name: 'assets/game-icon.ico', data: icoBuffer });
            } catch (iconErr) { log(`遊戲圖示轉換失敗：${iconErr.message}`, 'warn'); }
          }
          if (manifestEntry) manifestEntry.data = Buffer.from(JSON.stringify(manifest, null, 2), 'utf8');
          else entries.push({ name: 'package.json', data: Buffer.from(JSON.stringify(manifest, null, 2), 'utf8') });

          const packageNw = buildZip(entries);
          fs.copyFileSync(selfExe, outputExe);
          // 先修改 PE 圖示，再附加 ZIP，以保留 EXE 尾端的完整 package.nw。
          const iconApplied = applyExeIcon(outputExe, icoBuffer, sourceRoot, fs, path, child);
          // NW.js 支援將 package.nw ZIP 直接附加在 nw.exe 後面。
          fs.appendFileSync(outputExe, packageNw);
          let message = `✅ 單一 EXE 遊戲已匯出！\n\n${outputExe}\n\nNW.js 執行環境、引擎、遊戲場景、JS、指令、底層代碼與資源已打包在同一個 EXE 中。`;
          if (icoBuffer && !iconApplied) message += '\n\n遊戲視窗可使用自訂 icon；Windows 檔案總管的 EXE 圖示更新未成功；請檢查 tools/Set-ExeIcon.ps1 的執行權限或使用 rcedit.exe。';
          alert(message);
          log(`已封裝單檔遊戲 EXE：${outputExe}`, 'sys');
        } catch (error) {
          alert('單一 EXE 匯出失敗：' + error.message);
          log(`單一 EXE 匯出失敗：${error.message}`, 'error');
        }
      };
      input.click();
    }

    window.addEventListener('keydown', e => {
      if (isGameMode) {
        setPhysicalInput(e, true);
        if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault();
        }
        return;
      }

      setPhysicalInput(e, true);
      if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        const target = e.target;
        if (target.tagName !== 'INPUT' && target.tagName !== 'TEXTAREA') e.preventDefault();
      }
      const isInputFocused = document.activeElement &&
        (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA');

      if (e.key === 'F2' && !isInputFocused) { e.preventDefault(); renameSelectedNode(); return; }
      if (e.key === 'Escape') { selectGameObject(null); return; }
      if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) { e.preventDefault(); downloadProject(); return; }
      if ((e.ctrlKey || e.metaKey) && (e.key === 'o' || e.key === 'O') && !isInputFocused) { e.preventDefault(); openProject(); return; }
      if ((e.key === 'Delete' || e.key === 'Backspace') && !isInputFocused && selectedObjId) {
        e.preventDefault(); deleteSelectedObject(); return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === 'd' || e.key === 'D')) {
        if (!isInputFocused && selectedObjId) { e.preventDefault(); duplicateSelectedObject(); return; }
      }

      if (!isInputFocused && !isPlaying) {
        const arrows = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
        if (arrows.includes(e.key)) {
          const obj = findObject(selectedObjId);
          const canMoveObj = obj && !obj.locked && (
            obj.nodeType === 'rect' || obj.nodeType === 'shape_rect' ||
            obj.nodeType === 'shape_text' || obj.nodeType === 'shape_sprite'
          );
          if (canMoveObj) {
            e.preventDefault();
            const step = e.shiftKey ? SNAP_SIZE : 1;
            if (e.key === 'ArrowUp') obj.y -= step;
            if (e.key === 'ArrowDown') obj.y += step;
            if (e.key === 'ArrowLeft') obj.x -= step;
            if (e.key === 'ArrowRight') obj.x += step;
            document.getElementById('propX').value = obj.x;
            document.getElementById('propY').value = obj.y;
            renderScene();
          } else {
            e.preventDefault();
            const step = CAM_STEP / cameraZoom;
            if (e.key === 'ArrowUp') cameraY -= step;
            if (e.key === 'ArrowDown') cameraY += step;
            if (e.key === 'ArrowLeft') cameraX -= step;
            if (e.key === 'ArrowRight') cameraX += step;
            clampCamera();
            renderScene();
          }
        }
      }
    });
    window.addEventListener('keyup', e => {
      setPhysicalInput(e, false);
      if (isGameMode) return;
    });
    const clearTouchInputs = () => { window.PlumeUISystem?.clearTouchInput?.(); clearVirtualInputs(); };
    window.addEventListener('blur', clearTouchInputs);
    document.addEventListener('visibilitychange', () => { if (document.hidden) clearTouchInputs(); });
    window.addEventListener('mousedown', e => { if (e.button === 0) keys.MouseLeft = true; if (e.button === 2) keys.MouseRight = true; });
    window.addEventListener('mouseup', e => { if (e.button === 0) keys.MouseLeft = false; if (e.button === 2) keys.MouseRight = false; });

    document.addEventListener('click', () => contextMenu.style.display = 'none');
    document.addEventListener('contextmenu', (e) => {
      if (isGameMode) return;
      if (!e.target.closest('#context-menu') && !e.target.closest('.tree-item')) {
        contextMenu.style.display = 'none';
      }
    });

    canvas.addEventListener('wheel', (e) => {
      if (isPlaying || isGameMode) {
        const visibleObjects = typeof RoomSystem !== 'undefined' ? RoomSystem.visibleObjects(gameObjects) : gameObjects;
        if (window.PlumeUISystem?.handleWheel?.(e, canvas, visibleObjects)) {
          e.preventDefault();
          renderScene();
        }
        return;
      }
      e.preventDefault();
      const factor = e.deltaY > 0 ? 0.9 : 1.1;
      applyCameraZoom(cameraZoom * factor, true);
    }, { passive: false });

    canvas.addEventListener('click', (e) => {
      if (!isPlaying && !isGameMode) return;
      if (window.PlumeUISystem?.handleClick(e, canvas, (typeof RoomSystem !== 'undefined' ? RoomSystem.visibleObjects(gameObjects) : gameObjects))) { e.preventDefault(); return; }
      if (e.button !== 0) return;
      const wm = getWorldMouse(e);
      for (let i = gameObjects.length - 1; i >= 0; i--) {
        const obj = gameObjects[i];
        if (!obj.visible) continue;
        if (obj.nodeType !== 'rect' && obj.nodeType !== 'shape_rect') continue;
        const teleportComponents = getChildren(obj.id).filter(child => child.nodeType === 'click_teleport' && child.enabled !== false);
        if (!obj.clickTrigger && teleportComponents.length === 0) continue;
        const pos = getGlobalPos(obj);
        if (wm.x >= pos.x && wm.x <= pos.x + obj.width && wm.y >= pos.y && wm.y <= pos.y + obj.height) {
          if (obj.clickTrigger && obj.runtime && obj.runtime.onUpdate) {
            try {
              obj.runtime.onUpdate.call(obj, obj, 0, Input, canvas, log, gameObjects, window.PlumePhysics);
            } catch(err) {
              if (!obj.runtime.error) {
                obj.runtime.error = err.message;
                log('[' + obj.name + '] 點擊腳本錯誤: ' + err.message, 'error');
                refreshHierarchy();
              }
            }
          }
          teleportComponents.forEach(component => executeClickTeleport(component, obj));
          break;
        }
      }
    });

    const Input = {
      isKeyPressed: key => {
        const raw = String(key ?? '');
        const normalized = raw.toLowerCase() === 'space' ? ' ' : raw;
        return !!keys[raw] || !!keys[normalized] || !!keys[raw.toLowerCase()] || !!keys[raw.toUpperCase()];
      },
      isAnyPressed: (...list) => list.some(k => Input.isKeyPressed(k))
    };
    window.PlumeInput = Input;

    function inputForNode(nodeId, allowClaimed = false) {
      const canRead = key => allowClaimed || !window.PlumeComponentSystem?.isKeyClaimed(nodeId, key);
      return {
        isKeyPressed: key => canRead(key) && Input.isKeyPressed(key),
        isAnyPressed: (...list) => list.some(key => canRead(key) && Input.isKeyPressed(key))
      };
    }

    function getGlobalPos(obj) {
      let gx = obj.x, gy = obj.y;
      let curr = obj;
      let safety = 0;
      while (curr.parentId && safety < 100) {
        curr = findObject(curr.parentId);
        if (curr) { gx += curr.x; gy += curr.y; }
        else break;
        safety++;
      }
      // 全域物件本身使用世界座標，不應隨目前房間的偏移量跳動。
      const roomOffset = typeof RoomSystem !== 'undefined' && !obj.isGlobal ? RoomSystem.getOffset(obj.roomId) : { x: 0, y: 0 };
      return { x: gx + roomOffset.x, y: gy + roomOffset.y };
    }
    window.getGlobalPos = getGlobalPos;
    const runtimeSpatialIndex = window.PlumeSpatialIndex?.create?.({ cellSize: 256, maxEntries: 200000, maxCellsPerEntry: 1024 }) || null;
    window.PlumePhysics = window.PlumePhysicsQuery?.createSceneQuery({
      getObjects: () => gameObjects,
      getGlobalPos,
      spatialIndex: runtimeSpatialIndex,
      shouldUseSpatialIndex: () => gameObjects.length >= 256
    }) || null;
    // Build once at startup; large projects refresh after each fixed simulation step.
    window.PlumePhysics?.refreshSpatialIndex?.();

    // 大世界卸載／還原使用的內部橋接；不暴露給遊戲腳本。
    window.__plumeWorldRuntime = {
      getObjects: () => gameObjects,
      getGlobalPos,
      removeObjects(ids) {
        const remove = new Set((ids || []).map(id => String(id)));
        for (const id of remove) window.PlumePhysics?.removeSpatialIndexObject?.(id);
        gameObjects = gameObjects.filter(obj => !remove.has(String(obj.id)));
        rebuildObjectIndex();
      },
      restoreObjects(rawObjects) {
        const existing = new Set(gameObjects.map(obj => String(obj.id)));
        for (const raw of rawObjects || []) {
          if (!raw || raw.id == null || existing.has(String(raw.id))) continue;
          const obj = { ...raw };
          obj.runtime = { onUpdate: null, error: null };
          obj.vx = Number(obj.vx) || 0;
          obj.vy = Number(obj.vy) || 0;
          obj.isGrounded = !!obj.isGrounded;
          obj._touchingWall = false;
          obj._touchingWorld = false;
          obj._touchingWallNames = new Set();
          if (obj.nodeType === 'shape_sprite') obj._imgEl = null;
          if (obj.nodeType === 'appearance') {
            obj._imgEl = null; obj._videoEl = null;
            obj._wasPressed = false; obj._activeUntil = 0; obj._lastTriggerTime = 0;
          }
          if (obj.nodeType === 'particle') {
            obj._particles = []; obj._wasTriggered = false; obj._previousParticleContactSets = Object.create(null); obj._lastEmitTime = 0;
            obj._emitStartTime = undefined;
          }
          gameObjects.push(obj);
          window.PlumePhysics?.updateSpatialIndexObject?.(obj);
          existing.add(String(obj.id));
          if (typeof compileScript === 'function') compileScript(obj);
        }
        rebuildObjectIndex();
      }
    };

    function getCollisionPolygon(obj, options = {}) {
      const colliders = getChildren(obj.id).filter(c => c.nodeType === 'wall_collider' || c.nodeType === 'char_collider' || c.nodeType === 'box_collider');
      const requestedCollider = options.collider && colliders.includes(options.collider) ? options.collider : null;
      const collider = requestedCollider || (options.solidOnly || obj.objectType !== 'Trigger'
        ? (colliders.find(c => !c.isTrigger) || colliders[0])
        : (colliders.find(c => c.isTrigger) || colliders[0]));
      let shape = collider?.customShape || null;
      if (!shape && Array.isArray(obj.detailShapes) && obj.detailShapes.length && window.PlumeShapeGeometry) {
        shape = PlumeShapeGeometry.shapeFromPrimitives(obj.detailShapes, obj.width, obj.height);
      }
      shape ||= window.PlumeShapeGeometry?.defaultRect();
      const localPoints = window.PlumeShapeGeometry.sampleShape(shape, obj.width, obj.height, 12);
      const convex = window.PlumeShapeGeometry.convexHull(localPoints);
      const pos = getGlobalPos(obj);
      return convex.map(point => ({ x: pos.x + point.x, y: pos.y + point.y }));
    }
    window.getCollisionPolygon = getCollisionPolygon;

    function recordTriggerColliderContacts(objects, scope) {
      const entries = [];
      const colliderTypes = new Set(['wall_collider', 'char_collider', 'box_collider']);
      const contactTolerance = 0.25;
      for (const object of objects || []) {
        if (!object || object.visible === false) continue;
        const colliders = getChildren(object.id).filter(component => colliderTypes.has(component.nodeType));
        let sensors = colliders.filter(component => component.isTrigger);
        if (object.objectType === 'Trigger' && !sensors.length) sensors = [colliders[0] || null];
        const solids = object.objectType === 'Trigger' ? [] : colliders.filter(component => !component.isTrigger);
        for (const [sensor, list] of [[true, sensors], [false, solids]]) {
          for (const collider of list) {
            const polygon = getCollisionPolygon(object, { collider });
            const bounds = window.PlumeShapeGeometry?.bounds(polygon);
            if (!bounds || polygon.length < 3) continue;
            entries.push({
              object, collider, sensor, polygon,
              bounds: {
                x: bounds.x - contactTolerance,
                y: bounds.y - contactTolerance,
                width: bounds.width + contactTolerance * 2,
                height: bounds.height + contactTolerance * 2
              }
            });
          }
        }
      }
      if (!entries.some(entry => entry.sensor) || entries.length < 2) return 0;
      const pairs = window.PlumeEngineSuite?.buildCollisionPairs
        ? window.PlumeEngineSuite.buildCollisionPairs(entries, entry => entry.bounds)
        : entries.flatMap((_, i) => entries.slice(i + 1).map((__, offset) => [i, i + 1 + offset]));
      let contacts = 0;
      for (const [i, j] of pairs) {
        const A = entries[i], B = entries[j];
        if (!A.sensor && !B.sensor) continue;
        if (window.PlumeCollisionFilter && !window.PlumeCollisionFilter.canCollide(A.collider || A.object, B.collider || B.object)) continue;
        if (String(A.object.id) === String(B.object.id)) continue;
        if (A.object.parentId === B.object.id || B.object.parentId === A.object.id) continue;
        const hit = window.PlumeShapeGeometry?.sat(A.polygon, B.polygon, { contactTolerance });
        if (!hit) continue;
        for (const [sensor, other, normal] of [
          ...(A.sensor ? [[A, B, hit.axis]] : []),
          ...(B.sensor ? [[B, A, { x: -hit.axis.x, y: -hit.axis.y }]] : [])
        ]) {
          window.PlumeContactEvents?.record({
            aId: sensor.object.id, bId: other.object.id,
            aName: sensor.object.name, bName: other.object.name,
            source: 'trigger_collider',
            channelId: sensor.collider?.id || 'object-trigger',
            sensor: true, wallContact: false,
            normal, depth: hit.depth
          }, scope);
          contacts++;
        }
      }
      return contacts;
    }

    function recordPhysicsDebugPair(target, aId, bId) {
      if (!target || aId == null || bId == null || String(aId) === String(bId)) return;
      const left = String(aId), right = String(bId);
      const key = left < right ? left + '|' + right : right + '|' + left;
      target.set(key, { aId: left, bId: right });
    }

    const SCRIPT_ARGUMENTS = ['self', 'dt', 'Input', 'canvas', 'log', 'gameObjects', 'Physics'];
    const SCRIPT_HOOKS = ['onStart', 'onFixedUpdate', 'onStop'];
    function compileScript(obj) {
      obj.runtime = obj.runtime || {};
      obj.runtime.error = null;
      obj.runtime.onUpdate = null;
      obj.runtime.lifecycle = {};
      obj.runtime.started = false;
      try {
        obj.scriptLanguage = window.PlumeScriptLanguage
          ? window.PlumeScriptLanguage.normalizeLanguage(obj.scriptLanguage || 'javascript')
          : String(obj.scriptLanguage || 'javascript');
      } catch (error) {
        obj.runtime.error = error.message;
        log('[' + obj.name + '] 不支援的程式語言：' + error.message, 'error');
        return;
      }
      obj.scriptLifecycle = obj.scriptLifecycle && typeof obj.scriptLifecycle === 'object' ? obj.scriptLifecycle : {};
      for (const hook of SCRIPT_HOOKS) obj.scriptLifecycle[hook] = String(obj.scriptLifecycle[hook] || '');
      const toRuntimeJavaScript = source => {
        if (obj.scriptLanguage === 'javascript') return String(source || '');
        if (!window.PlumeScriptLanguage) throw new Error('程式語言轉換模組尚未載入，無法執行非 JavaScript 腳本。');
        return window.PlumeScriptLanguage.toJavaScript(source, obj.scriptLanguage);
      };
      try {
        if (obj.scriptText && obj.scriptText.trim()) obj.runtime.onUpdate = new Function(...SCRIPT_ARGUMENTS, toRuntimeJavaScript(obj.scriptText));
      } catch (error) {
        obj.runtime.error = error.message;
        log('[' + obj.name + '] 腳本轉換／編譯錯誤: ' + error.message, 'error');
      }
      for (const hook of SCRIPT_HOOKS) {
        const source = obj.scriptLifecycle[hook];
        if (!source.trim()) continue;
        try { obj.runtime.lifecycle[hook] = new Function(...SCRIPT_ARGUMENTS, toRuntimeJavaScript(source)); }
        catch (error) {
          obj.runtime.error = obj.runtime.error || error.message;
          log('[' + obj.name + '] ' + hook + ' 腳本轉換／編譯錯誤: ' + error.message, 'error');
        }
      }
    }
    function invokeScriptHook(obj, hook, delta = 0) {
      const callback = obj?.runtime?.lifecycle?.[hook];
      if (typeof callback !== 'function') return true;
      try {
        callback.call(obj, obj, delta, inputForNode(obj.id), canvas, log, gameObjects, window.PlumePhysics);
        return true;
      } catch (error) {
        obj.runtime.error = error.message;
        log(`[${obj.name}] ${hook} 腳本執行錯誤: ${error.message}`, 'error');
        refreshHierarchy();
        return false;
      }
    }
    function invokeAllScriptHooks(hook, delta = 0) {
      for (const obj of gameObjects) invokeScriptHook(obj, hook, delta);
    }
    function setScriptLifecycle(objectId, hooks = {}) {
      const obj = findObject(objectId);
      if (!obj) return false;
      obj.scriptLifecycle = Object.assign({}, obj.scriptLifecycle || {}, Object.fromEntries(
        SCRIPT_HOOKS.map(key => [key, String(hooks[key] ?? obj.scriptLifecycle?.[key] ?? '')])
      ));
      compileScript(obj);
      markProjectDirty();
      return true;
    }
    window.compileScript = compileScript;
    window.setScriptLifecycle = setScriptLifecycle;

    window.__plumeTriggerNodeScript = function (id) {
      const target = findObject(id);
      if (!target || !target.runtime || !target.runtime.onUpdate) return false;
      try { target.runtime.onUpdate.call(target, target, 0, inputForNode(target.id, true), canvas, log, gameObjects, window.PlumePhysics); return true; }
      catch (error) {
        target.runtime.error = error.message;
        log(`[${target.name}] 按鍵觸發 JS 錯誤：${error.message}`, 'error');
        refreshHierarchy();
        return false;
      }
    };

    function findCameraFollow() {
      const list = typeof RoomSystem !== 'undefined' ? RoomSystem.visibleObjects(gameObjects) : gameObjects;
      for (const obj of list) {
        const children = getChildren(obj.id);
        const cam = children.find(c => c.nodeType === 'camera_follow');
        if (cam) return { target: obj, comp: cam };
      }
      return null;
    }

    function focusGameCamera(target, component = null) {
      if (!target) return false;
      const pos = getGlobalPos(target);
      const multiplier = Number(component?.cameraZoomMultiplier) || 1;
      cameraZoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, gameCameraZoom * multiplier));
      const viewW = GAME_LOGICAL_WIDTH / cameraZoom, viewH = GAME_LOGICAL_HEIGHT / cameraZoom;
      cameraX = pos.x + (Number(target.width) || 0) / 2 - viewW / 2 + (parseFloat(component?.cameraOffsetX) || 0);
      cameraY = pos.y + (Number(target.height) || 0) / 2 - viewH / 2 + (parseFloat(component?.cameraOffsetY) || 0);
      clampCamera();
      return true;
    }

    window.__plumeOnRoomChanged = (previousRoom, nextRoom, transition = {}) => {
      if (isPlaying || isGameMode) {
        const camera = findCameraFollow();
        const target = camera?.target || transition.actor || null;
        if (target) focusGameCamera(target, camera?.comp || null);
        else {
          const previousOffset = typeof RoomSystem !== 'undefined' ? RoomSystem.getOffset(previousRoom?.id) : { x: 0, y: 0 };
          const nextOffset = typeof RoomSystem !== 'undefined' ? RoomSystem.getOffset(nextRoom?.id) : { x: 0, y: 0 };
          cameraZoom = gameCameraZoom;
          cameraX += (nextOffset.x || 0) - (previousOffset.x || 0);
          cameraY += (nextOffset.y || 0) - (previousOffset.y || 0);
          clampCamera();
        }
      } else {
        // 編輯模式的工作區由目前房間決定；每個房間可獨立使用 2D 或 3D。
        const use3D = nextRoom?.mode === '3d';
        if (window.PlumeCore3D) {
          if (use3D) {
            if (nextRoom.threeDScene) window.PlumeCore3D.load(nextRoom.threeDScene);
            else window.PlumeCore3D.clearScene?.();
            window.PlumeCore3D.toggleMode?.(true);
          } else window.PlumeCore3D.toggleMode?.(false);
        }
        if (window.PlumeProjectMeta) window.PlumeProjectMeta.engineType = use3D ? '3d' : '2d';
        cameraZoom = editorCameraZoom;
        const bounds = getBoundRect();
        cameraX = bounds.x + (bounds.width - GAME_LOGICAL_WIDTH / cameraZoom) / 2;
        cameraY = bounds.y + (bounds.height - GAME_LOGICAL_HEIGHT / cameraZoom) / 2;
        clampCamera();
      }
    };

    function init() {
      rebuildObjectIndex();
      const player = createNewObject(null, 'rect', 'Player', 80, 180, 40, 40, '#00e676');
      createNewObject(player.id, 'wasd', 'WASD控制器');
      createNewObject(player.id, 'wall_collider', '碰撞箱');
      createNewObject(player.id, 'gravity', '重力組件');
      createNewObject(player.id, 'jump', '跳躍組件');

      const spark = createNewObject(player.id, 'particle', '火花粒子');
      spark.particleMode = 'burst';
      spark.particleTrigger = '[Touch the wall]';
      spark.particleColor = '#ffcc00';
      spark.particleShape = 'square';

      const wall = createNewObject(null, 'rect', 'Wall', 280, 220, 120, 30, '#ff9800');
      createNewObject(wall.id, 'wall_collider', '碰撞箱');

      const floor = createNewObject(null, 'rect', 'Floor', 0, 310, 520, 30, '#555555');
      createNewObject(floor.id, 'wall_collider', '碰撞箱');

      const worldNode = createNewObject(null, 'rect', 'World', 0, 0, 520, 340, '#2a2a3a');
      worldNode.visible = false;
      createNewObject(worldNode.id, 'world_bounds', '世界邊界');

      selectGameObject(player.id);
      renderScene();
      if (typeof RoomSystem !== 'undefined') RoomSystem.syncSelector();
      if (typeof loadLowLevelUI === 'function') loadLowLevelUI();
      syncLightingUI();
      syncScreenEffectsUI();
      syncCameraZoomUI();
      setupAutoSave();
      restoreAutoProject().catch(error => log(`專案還原失敗：${error.message}`, 'warn'));
      log(`PlumeCore2D v${ENGINE_VERSION} 已初始化；組件編輯、材質、2D 光照與既有系統均已載入。`, 'sys');
    }

    function createNewObject(parentId=null, nodeType='rect', name='Node', x=0, y=0, w=40, h=40, color='#47a3ff') {
      if (typeof PlumePriority !== 'undefined') PlumePriority.clearConflicts('場景物件／組件結構已修改');
      const obj = {
        id: Date.now() + Math.random(),
        parentId, name, nodeType, x, y, width: w, height: h, color,
        objectType: nodeType === 'rect' ? (String(name).toLowerCase() === 'player' ? 'Player' : 'Object') : undefined,
        material: ['rect','shape_rect','shape_text','shape_sprite'].includes(nodeType) ? PlumeLighting.defaultMaterial() : undefined,
        vx: 0, vy: 0, isGrounded: false, _prevJumpPressed: false,
        locked: false, visible: true, clickTrigger: false,
        cameraOffsetX: 0, cameraOffsetY: 0, cameraZoomMultiplier: 1.0,
        scriptText: '', scriptLanguage: window.PlumeScriptLanguage?.normalizeLanguage?.(window.PlumeProjectMeta?.scriptLanguage || 'javascript') || 'javascript',
        commandText: '', scriptLifecycle: { onStart: '', onFixedUpdate: '', onStop: '' }, scriptLanguageBackups: [],
        roomId: null, isGlobal: false, runtime: { onUpdate: null, lifecycle: {}, error: null },
        _touchingWorld: false, _touchingWall: false, _touchingWallNames: new Set()
      };
      if (nodeType === 'wasd') Object.assign(obj, PlumeComponentSystem.createDefaults('wasd'));
      if (nodeType === 'gravity') Object.assign(obj, PlumeComponentSystem.createDefaults('gravity'));
      if (nodeType === 'jump') Object.assign(obj, PlumeComponentSystem.createDefaults('jump'));
      if (PlumeComponentSystem.has(nodeType)) Object.assign(obj, PlumeComponentSystem.createDefaults(nodeType));
      if (nodeType === 'bounce') { obj.speedX = 100; obj.speedY = 0; }
      if (nodeType === 'camera_follow' || nodeType === 'light_point') { obj.width = 20; obj.height = 20; }
      if (nodeType === 'light_point') Object.assign(obj, PlumeLighting.defaultPointLight());
      if (nodeType === 'shape_text') {
        obj.text = '新文字';
        obj.size = 16;
        obj.width = 240;
        obj.height = 80;
        obj.textWrap = true;
        obj.color = '#ffffff';
      }
      if (nodeType === 'shape_sprite') {
        obj.srcData = '';
        obj._imgEl = null;
        obj.width = 40;
        obj.height = 40;
      }
      if (nodeType === 'particle') {
        obj.particleMode = 'burst';
        obj.particleTrigger = 'W';
        obj.particleShape = 'square';
        obj.particleCount = 15;
        obj.particleSpeed = 150;
        obj.particleLifetime = 0.8;
        obj.particleSize = 4;
        obj.particleColor = '#ffaa00';
        obj.particleInterval = 0.5;
        obj.particleOrigin = 'center';
        obj.particleOriginX = 0;
        obj.particleOriginY = 0;
        obj.width = 20;
        obj.height = 20;
        obj._particles = [];
        obj._wasTriggered = false;
        obj._previousParticleContactSets = Object.create(null);
        obj._lastEmitTime = 0;
        obj._emitStartTime = undefined;
      }
      if (nodeType === 'appearance') {
        obj.colorReplace = PlumeColorReplace.normalize(null);
        obj.appCode = '[]';
        obj.appKey = '';
        obj.appDuration = 0;
        obj.srcType = 'image';
        obj.srcData = '';
        obj.videoSound = false;
        obj.videoVolume = 1.0;
        window.PlumeAppearanceAudio?.normalize?.(obj);
        obj._wasPressed = false;
        obj._activeUntil = 0;
        obj._lastTriggerTime = 0;
        obj._imgEl = null;
        obj._videoEl = null;
      }
      if (typeof RoomSystem !== 'undefined') RoomSystem.applyNewObject(obj, parentId);
      gameObjects.push(obj);
      rebuildObjectIndex();
      window.PlumePhysics?.updateSpatialIndexObject?.(obj);
      refreshHierarchy();
      markProjectDirty();
      renderScene();
      return obj;
    }

    function escapeHtml(value) {
      return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    function refreshHierarchy() {
      rebuildObjectIndex();
      const treeContainer = document.getElementById('object-tree');
      treeContainer.innerHTML = '';

      // Use property handlers instead of addEventListener here. refreshHierarchy()
      // can run frequently, and assigning handlers prevents listener accumulation.
      treeContainer.ondragover = (e) => {
        if (e.target === treeContainer) {
          e.preventDefault();
          treeContainer.classList.add('drop-root');
        }
      };
      treeContainer.ondragleave = (e) => {
        if (e.target === treeContainer) treeContainer.classList.remove('drop-root');
      };
      treeContainer.ondrop = (e) => {
        if (e.target === treeContainer) {
          e.preventDefault();
          treeContainer.classList.remove('drop-root');
          if (treeDraggingId) {
            reparentObject(treeDraggingId, null);
            treeDraggingId = null;
          }
        }
      };

      function buildTree(parentId, depth = 0) {
        const children = getChildren(parentId).filter(obj => !obj.__runtimeGenerated && (typeof RoomSystem === 'undefined' || RoomSystem.visible(obj)));
        children.forEach(obj => {
          const item = document.createElement('div');
          item.className = `tree-item ${obj.id === selectedObjId ? 'selected' : ''}`;
          item.style.paddingLeft = `${depth * 15 + 8}px`;
          item.draggable = true;
          item.dataset.id = obj.id;

          const isWorldNode = getChildren(obj.id).some(c => c.nodeType === 'world_bounds');

          let icon = '📦';
          if (obj.nodeType === 'wall_collider' || obj.nodeType === 'char_collider') icon = '🧱';
          if (obj.nodeType === 'wasd') icon = '🎮';
          if (obj.nodeType === 'gravity') icon = '⚓';
          if (obj.nodeType === 'jump') icon = '🐆';
          if (obj.nodeType === 'bounce') icon = '⚡';
          if (obj.nodeType === 'world_bounds') icon = '🗺️';
          if (obj.nodeType === 'camera_follow') icon = '🎥';
          if (obj.nodeType === 'appearance') icon = obj.srcData ? '🖼️' : '🎨';
          if (obj.nodeType === 'shape_text') icon = '📝';
          if (obj.nodeType === 'shape_sprite') icon = obj.srcData ? '🖼️' : '📷';
          if (obj.nodeType === 'shape_rect') icon = '■';
          if (obj.nodeType === 'particle') icon = '✨';
          if (obj.nodeType === 'light_point') icon = '☀️';
          if (obj.nodeType === 'ui_canvas') icon = '▤';
          if (obj.nodeType === 'ui_panel') icon = '▱';
          if (obj.nodeType === 'ui_text') icon = 'T';
          if (obj.nodeType === 'ui_button') icon = '▣';
          if (obj.nodeType === 'ui_timer') icon = '◷';
          if (obj.nodeType === 'ui_health_bar') icon = '♥';
          if (obj.nodeType === 'ui_random_number') icon = '⚄';
          if (obj.nodeType === 'ui_progress_bar') icon = '▰';
          if (obj.nodeType === 'ui_checkbox') icon = '☑';
          if (obj.nodeType === 'ui_slider') icon = '━';
          if (isWorldNode) icon = '🌍';

          const scriptTag = obj.scriptText && obj.scriptText.trim() ? ' 📜' : '';
          const commandTag = obj.commandText && obj.commandText.trim() ? ' ⌘' : '';
          const roomTag = obj.isGlobal ? ' 🌐' : ''; 
          const errTag = obj.runtime && obj.runtime.error ? ' ❗' : '';
          const lockTag = obj.locked ? '<span class="tag-locked">🔒</span>' : '';
          const hiddenTag = !obj.visible ? '<span class="tag-hidden">👁‍🗨</span>' : '';
          const specialTag = (obj.nodeType === 'world_bounds' || obj.nodeType === 'camera_follow' || obj.nodeType === 'light_point') ? '<span class="tag-special">★</span>' : '';
          const worldTag = isWorldNode ? '<span class="tag-special">WORLD</span>' : '';
          const appTag = obj.nodeType === 'appearance' ? `<span class="tag-special">${obj.appCode || '[]'}</span>` : '';
          const soundTag = (obj.nodeType === 'appearance' && (obj.videoSound || obj.audioData)) ? ' 🔊' : '';
          const subAppTag = (obj.nodeType === 'appearance' && isSubAppearance(obj)) ? ' 🎬' : '';
          const originTag = (obj.nodeType === 'particle' && obj.particleOrigin === 'custom') ? ' 📍' : '';
          const clickTag = (obj.clickTrigger && (obj.nodeType === 'rect' || obj.nodeType === 'shape_rect')) ? ' 🖱️' : '';

          const safeName = escapeHtml(obj.name);
          const safeAppCode = escapeHtml(obj.appCode || '[]');
          const safeAppTag = obj.nodeType === 'appearance' ? `<span class="tag-special">${safeAppCode}</span>` : '';
          item.innerHTML = `${depth > 0 ? '└─ ' : ''}${icon} ${safeName}${scriptTag}${commandTag}${roomTag}${errTag}${specialTag}${worldTag}${safeAppTag}${soundTag}${subAppTag}${originTag}${clickTag}${lockTag}${hiddenTag}`;

          item.onclick = (e) => { e.stopPropagation(); selectGameObject(obj.id); };
          item.oncontextmenu = (e) => {
            e.preventDefault(); e.stopPropagation();
            selectGameObject(obj.id);
            showContextMenu(e.clientX, e.clientY, obj.name);
          };

          item.addEventListener('dragstart', (e) => {
            e.stopPropagation();
            treeDraggingId = obj.id;
            item.classList.add('dragging');
            e.dataTransfer.effectAllowed = 'move';
            try { e.dataTransfer.setData('text/plain', String(obj.id)); } catch(_) {}
          });
          item.addEventListener('dragend', () => {
            item.classList.remove('dragging');
            treeDraggingId = null;
            document.querySelectorAll('.tree-item').forEach(el => {
              el.classList.remove('drop-target', 'drop-before', 'drop-after');
            });
            treeContainer.classList.remove('drop-root');
          });
          item.addEventListener('dragover', (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (!treeDraggingId || String(treeDraggingId) === String(obj.id)) return;
            if (isDescendantOf(obj.id, treeDraggingId)) return;

            const rect = item.getBoundingClientRect();
            const ratio = (e.clientY - rect.top) / rect.height;

            item.classList.remove('drop-before', 'drop-after', 'drop-target');
            if (ratio < 0.3) {
              item.classList.add('drop-before');
              item.dataset.dropMode = 'before';
            } else if (ratio > 0.7) {
              item.classList.add('drop-after');
              item.dataset.dropMode = 'after';
            } else {
              item.classList.add('drop-target');
              item.dataset.dropMode = 'inside';
            }
            e.dataTransfer.dropEffect = 'move';
          });
          item.addEventListener('dragleave', () => {
            item.classList.remove('drop-target', 'drop-before', 'drop-after');
          });
          item.addEventListener('drop', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const mode = item.dataset.dropMode || 'inside';
            item.classList.remove('drop-target', 'drop-before', 'drop-after');
            if (!treeDraggingId || String(treeDraggingId) === String(obj.id)) return;
            if (isDescendantOf(obj.id, treeDraggingId)) {
              log('⚠️ 不能拖到自己的子孫節點下', 'warn');
              return;
            }
            if (mode === 'inside') {
              reparentObject(treeDraggingId, obj.id);
            } else {
              reorderObject(treeDraggingId, obj.id, mode);
            }
            treeDraggingId = null;
          });

          treeContainer.appendChild(item);
          buildTree(obj.id, depth + 1);
        });
      }
      buildTree(null);
      const aiItem = document.getElementById('plumeAIHierarchyItem');
      if (aiItem) aiItem.classList.toggle('selected', !!plumeAIInspectorSelected);
    }

    function isDescendantOf(targetId, sourceId) {
      let curr = findObject(targetId);
      let safety = 0;
      while (curr && curr.parentId && safety < 100) {
        if (String(curr.parentId) === String(sourceId)) return true;
        curr = findObject(curr.parentId);
        safety++;
      }
      return false;
    }

    function reparentObject(sourceId, newParentId) {
      const obj = findObject(sourceId);
      if (!obj) return;
      if (newParentId === null) {
        const oldGlobal = getGlobalPos(obj);
        obj.x = oldGlobal.x;
        obj.y = oldGlobal.y;
        obj.parentId = null;
      } else {
        const newParent = findObject(newParentId);
        if (!newParent) return;
        const oldGlobal = getGlobalPos(obj);
        const newParentGlobal = getGlobalPos(newParent);
        obj.x = oldGlobal.x - newParentGlobal.x;
        obj.y = oldGlobal.y - newParentGlobal.y;
        obj.parentId = newParentId;
      }
      refreshHierarchy();
      renderScene();
      log(`已重新指派「${obj.name}」的父物件`, 'sys');
    }

    function reorderObject(sourceId, targetId, position) {
      const source = findObject(sourceId);
      const target = findObject(targetId);
      if (!source || !target) return;
      if (String(source.id) === String(target.id)) return;

      const oldGlobal = getGlobalPos(source);
      const newParentId = target.parentId || null;
      if (newParentId === null) {
        source.x = oldGlobal.x;
        source.y = oldGlobal.y;
        source.parentId = null;
      } else {
        const newParent = findObject(newParentId);
        if (newParent) {
          const newParentGlobal = getGlobalPos(newParent);
          source.x = oldGlobal.x - newParentGlobal.x;
          source.y = oldGlobal.y - newParentGlobal.y;
          source.parentId = newParentId;
        }
      }

      const toMoveIds = new Set();
      const stack = [sourceId];
      while (stack.length) {
        const cur = stack.pop();
        toMoveIds.add(String(cur));
        getChildren(cur).forEach(child => {
          stack.push(child.id);
        });
      }

      const moved = [];
      for (let i = gameObjects.length - 1; i >= 0; i--) {
        if (toMoveIds.has(String(gameObjects[i].id))) {
          moved.unshift(gameObjects[i]);
          gameObjects.splice(i, 1);
        }
      }

      const targetIdx = gameObjects.findIndex(o => String(o.id) === String(targetId));
      if (targetIdx === -1) {
        gameObjects.push(...moved);
        return;
      }
      const insertIdx = (position === 'before') ? targetIdx : targetIdx + 1;
      gameObjects.splice(insertIdx, 0, ...moved);

      refreshHierarchy();
      renderScene();
      log(`已調整「${source.name}」的優先度`, 'sys');
    }

    function showContextMenu(x, y, name) {
      document.getElementById('menuTitle').textContent = `[${name}] 即時選項`;
      const menuWidth = 250, menuHeight = 500;
      let posX = x, posY = y;
      if (posX + menuWidth > window.innerWidth) posX = window.innerWidth - menuWidth - 5;
      if (posY + menuHeight > window.innerHeight) posY = window.innerHeight - menuHeight - 5;
      contextMenu.style.left = `${posX}px`;
      contextMenu.style.top = `${posY}px`;
      contextMenu.style.display = 'block';
    }

    function parseAppCode(obj) {
      const code = obj.appCode || '[]';
      const match = code.match(/^\[([A-Za-z]?)(\d+(?:\.\d+)?)?\]$/);
      if (!match) {
        obj.appKey = '';
        obj.appDuration = 0;
        return false;
      }
      obj.appKey = match[1] || '';
      obj.appDuration = match[2] ? parseFloat(match[2]) : 0;
      return true;
    }

    function hideAllProps() {
      const ids = ['props-main-group', 'props-shapetext-group', 'props-shapesprite-group',
                   'props-wasd-group', 'props-gravity-group', 'props-jump-group',
                   'props-bounce-group', 'props-particle-group',
                   'props-collider-group', 'props-camera-group',
                   'props-worldbounds-group', 'props-appearance-group', 'props-material-group', 'props-light-group', 'props-ui-edit-group', 'props-extension-group'];
      ids.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.style.display = 'none';
      });
    }

    function updateWasdModeTip(obj) {
      const parentId = obj.parentId;
      const siblings = getChildren(parentId);
      const hasGravity = siblings.some(c => c.nodeType === 'gravity');
      const hasJump = siblings.some(c => c.nodeType === 'jump');
      const tip = document.getElementById('wasdModeTip');
      if (hasGravity || hasJump) {
        tip.textContent = '模式：平台跳躍（左右移動）';
        tip.style.color = '#81c784';
      } else {
        tip.textContent = '模式：俯視自由（上下左右）';
        tip.style.color = '#4ec9b0';
      }
    }

    function updateWorldBoundsInfo() {
      const el = document.getElementById('worldBoundsInfo');
      if (!el) return;
      const worlds = findAllWorlds();
      if (worlds.length === 0) {
        el.textContent = '🌍 目前無世界（使用 canvas 尺寸）';
      } else if (worlds.length === 1) {
        const w = worlds[0];
        el.textContent = `🌍 世界數：1（${w.width}×${w.height} @ ${Math.round(w.x)},${Math.round(w.y)}）`;
      } else {
        const bb = getWorldsBoundingBox();
        el.textContent = `🌍 世界數：${worlds.length}（總範圍 ${bb.width}×${bb.height}）`;
      }
    }

    function syncMaterialControls(raw, prefix) {
      const m = PlumeLighting.normalizeMaterial(raw);
      const set = (name, value) => { const el = document.getElementById(prefix + name); if (el) el.value = value; };
      set('Model',m.model); set('Opacity',m.opacity); set('Roughness',m.roughness); set('Metallic',m.metallic);
      set('Reflectivity',m.reflectivity); set('Ior',m.ior); set('Refraction',m.refraction); set('Transmission',m.transmission);
      set('Frost',m.frost); set('Thickness',m.thickness); set('Tint',m.tint); set('Emission',m.emission); set('EmissionColor',m.emissionColor);
      set('GlowRadius',m.glowRadius); set('Clearcoat',m.clearcoat); set('ClearcoatRoughness',m.clearcoatRoughness); set('MirrorBlur',m.mirrorBlur);
      set('DistortionX',m.distortionX); set('DistortionY',m.distortionY); set('Blend',m.blendMode);
      const shadow = document.getElementById(prefix + 'CastsShadow'); if (shadow) shadow.checked = m.castsShadow;
      const labels = {
        Opacity:`${Math.round(m.opacity*100)}%`, Roughness:`${Math.round(m.roughness*100)}%`, Metallic:`${Math.round(m.metallic*100)}%`,
        Reflectivity:`${Math.round(m.reflectivity*100)}%`, Ior:m.ior.toFixed(2), Refraction:`${Math.round(m.refraction*100)}%`,
        Transmission:`${Math.round(m.transmission*100)}%`, Frost:`${Math.round(m.frost*100)}%`, Thickness:m.thickness.toFixed(2), Emission:m.emission.toFixed(2),
        GlowRadius:`${Math.round(m.glowRadius)}px`, Clearcoat:`${Math.round(m.clearcoat*100)}%`, ClearcoatRoughness:`${Math.round(m.clearcoatRoughness*100)}%`, MirrorBlur:m.mirrorBlur.toFixed(1),
        DistortionX:m.distortionX.toFixed(1), DistortionY:m.distortionY.toFixed(1)
      };
      for (const [key,value] of Object.entries(labels)) {
        const el=document.getElementById(prefix+key+'Val'); if(el) el.textContent=value;
      }
      return m;
    }

    function readMaterialControls(prefix, previous) {
      const number = (name, fallback) => { const el=document.getElementById(prefix+name); const n=el?parseFloat(el.value):NaN; return Number.isFinite(n)?n:fallback; };
      const value = name => document.getElementById(prefix+name)?.value;
      const check = name => !!document.getElementById(prefix+name)?.checked;
      return PlumeLighting.normalizeMaterial({
        ...(previous||{}), model:value('Model'), opacity:number('Opacity',1), roughness:number('Roughness',0.55),
        metallic:number('Metallic',0), reflectivity:number('Reflectivity',0), ior:number('Ior',1.45),
        refraction:number('Refraction',0), transmission:number('Transmission',0), frost:number('Frost',0), thickness:number('Thickness',0.15), tint:value('Tint'),
        emission:number('Emission',0), emissionColor:value('EmissionColor'), glowRadius:number('GlowRadius',12),
        clearcoat:number('Clearcoat',0), clearcoatRoughness:number('ClearcoatRoughness',0.25), mirrorBlur:number('MirrorBlur',0), distortionX:number('DistortionX',0),
        distortionY:number('DistortionY',0), castsShadow:check('CastsShadow'), blendMode:value('Blend')
      });
    }

    function selectPlumeCoreAI() {
      plumeAIInspectorSelected = true;
      selectedObjId = null;
      refreshHierarchy();
      const content = document.getElementById('inspector-content');
      const empty = document.getElementById('inspector-empty');
      const panel = document.getElementById('plumeAIModal');
      const header = document.getElementById('inspectorPanelHeader');
      if (content) content.style.display = 'none';
      if (empty) empty.style.display = 'none';
      if (panel) { panel.style.display = 'flex'; panel.setAttribute('aria-hidden', 'false'); }
      if (header) header.textContent = '✦ PlumeCoreAI';
      if (window.PlumeCoreAI) {
        window.PlumeCoreAI.refreshContext();
        setTimeout(() => document.getElementById('plumeAIInput')?.focus(), 0);
      }
    }

    function selectGameObject(id) {
      plumeAIInspectorSelected = false;
      const aiPanel = document.getElementById('plumeAIModal');
      if (aiPanel) { aiPanel.style.display = 'none'; aiPanel.setAttribute('aria-hidden', 'true'); }
      const panelHeader = document.getElementById('inspectorPanelHeader');
      if (panelHeader) panelHeader.textContent = '屬性檢查器';
      selectedObjId = id;
      refreshHierarchy();
      const obj = findObject(id);

      const content = document.getElementById('inspector-content');
      const empty = document.getElementById('inspector-empty');

      if (!obj) { document.getElementById('uiDynamicInspectorFields')?.replaceChildren(); content.style.display = 'none'; empty.style.display = 'block'; document.getElementById('commandGroup').style.display='none'; document.getElementById('props-extension-group').style.display='none'; const detailButton=document.getElementById('detailOpenBtn'); if(detailButton) detailButton.style.display='none'; return; }

      content.style.display = 'flex'; empty.style.display = 'none';
      document.getElementById('propName').value = obj.name;
      document.getElementById('propIsGlobal').checked = !!obj.isGlobal;
      if (obj.nodeType === 'rect') {
        obj.objectType = ['Player', 'Object', 'Trigger'].includes(obj.objectType) ? obj.objectType : (String(obj.name).toLowerCase() === 'player' ? 'Player' : 'Object');
        if (obj.objectType === 'Trigger') ensureTriggerDefinition(obj);
      }
      const definitionSelect = document.getElementById('propObjectDefinition');
      if (definitionSelect) {
        definitionSelect.value = obj.objectType || 'Object';
        definitionSelect.parentElement.style.display = obj.nodeType === 'rect' ? 'flex' : 'none';
      }
      renderGlobalRoomScope(obj);

      const typeNames = {
        'rect': '主物件 (Rect)', 'shape_rect': '子矩形', 'wall_collider': '碰撞箱',
        'char_collider': '碰撞箱', 'wasd': 'WASD 控制組件', 'gravity': '重力組件',
        'jump': '跳躍組件', 'bounce': '邊界彈跳組件', 'world_bounds': '世界邊界組件',
        'camera_follow': '攝影機跟隨組件', 'appearance': '外觀組件',
        'shape_text': '子文字', 'shape_sprite': '子物品 (精靈)',
        'particle': '粒子系統', 'light_point': '2D 點光源',
        'ui_canvas': 'UI 畫布', 'ui_panel': 'UI 面板', 'ui_text': 'UI 文字', 'ui_button': 'UI 按鈕',
        'ui_timer': 'UI 計時器', 'ui_health_bar': 'UI 血條', 'ui_random_number': 'UI 隨機數字',
        'ui_progress_bar': 'UI 進度條', 'ui_checkbox': 'UI 勾選框', 'ui_slider': 'UI 滑桿'
      };
      document.getElementById('propNodeTypeTip').textContent = `類型：${typeNames[obj.nodeType] || (PlumeComponentSystem.has(obj.nodeType) ? PlumeComponentSystem.label(obj.nodeType) : obj.nodeType)}`;

      hideAllProps();

      if (obj.nodeType === 'rect' || obj.nodeType === 'shape_rect') {
        document.getElementById('props-main-group').style.display = 'flex';
        document.getElementById('propX').value = obj.x;
        document.getElementById('propY').value = obj.y;
        document.getElementById('propW').value = obj.width;
        document.getElementById('propH').value = obj.height;
        document.getElementById('propColor').value = obj.color;
        document.getElementById('propClickTrigger').checked = !!obj.clickTrigger;
        const editTriggerButton = document.getElementById('editTriggerColliderBtn');
        const triggerHint = document.getElementById('triggerColliderHint');
        if (editTriggerButton) editTriggerButton.style.display = obj.objectType === 'Trigger' ? 'block' : 'none';
        if (triggerHint) triggerHint.style.display = obj.objectType === 'Trigger' ? 'block' : 'none';
      } else if (obj.nodeType === 'shape_text') {
        document.getElementById('props-shapetext-group').style.display = 'flex';
        document.getElementById('propSTX').value = obj.x;
        document.getElementById('propSTY').value = obj.y;
        document.getElementById('propSTW').value = obj.width || 240;
        document.getElementById('propSTH').value = obj.height || 80;
        document.getElementById('propSTText').value = obj.text || '';
        document.getElementById('propSTTextWrap').checked = obj.textWrap !== false;
        document.getElementById('propSTSize').value = obj.size || 16;
        document.getElementById('propSTColor').value = obj.color || '#ffffff';
      } else if (obj.nodeType === 'shape_sprite') {
        document.getElementById('props-shapesprite-group').style.display = 'flex';
        document.getElementById('propSSX').value = obj.x;
        document.getElementById('propSSY').value = obj.y;
        document.getElementById('propSSW').value = obj.width;
        document.getElementById('propSSH').value = obj.height;
        updateSpritePreview(obj);
      } else if (obj.nodeType === 'wasd') {
        document.getElementById('props-wasd-group').style.display = 'flex';
        document.getElementById('propWasdSpeed').value = obj.speed || 200;
        document.getElementById('propMoveLeft').value = obj.moveLeft || 'A';
        document.getElementById('propMoveRight').value = obj.moveRight || 'D';
        document.getElementById('propMoveUp').value = obj.moveUp || 'W';
        document.getElementById('propMoveDown').value = obj.moveDown || 'S';
        updateWasdModeTip(obj);
      } else if (obj.nodeType === 'gravity') {
        document.getElementById('props-gravity-group').style.display = 'flex';
        document.getElementById('propGravity').value = obj.gravity || 700;
      } else if (obj.nodeType === 'jump') {
        document.getElementById('props-jump-group').style.display = 'flex';
        document.getElementById('propJumpForce').value = obj.jumpForce || 350;
        document.getElementById('propJumpKeys').value = obj.jumpKeys || 'Space,W,ArrowUp';
      } else if (obj.nodeType === 'bounce') {
        document.getElementById('props-bounce-group').style.display = 'flex';
        document.getElementById('propBounceX').value = obj.speedX || 0;
        document.getElementById('propBounceY').value = obj.speedY || 0;
      } else if (obj.nodeType === 'particle') {
        document.getElementById('props-particle-group').style.display = 'flex';
        document.getElementById('propParticleMode').value = obj.particleMode || 'burst';
        document.getElementById('propParticleTrigger').value = obj.particleTrigger ?? 'W';
        document.getElementById('propParticleShape').value = obj.particleShape || 'square';
        document.getElementById('propParticleCount').value = obj.particleCount || 15;
        document.getElementById('propParticleSpeed').value = obj.particleSpeed || 150;
        document.getElementById('propParticleLifetime').value = obj.particleLifetime || 0.8;
        document.getElementById('propParticleSize').value = obj.particleSize || 4;
        document.getElementById('propParticleColor').value = obj.particleColor || '#ffaa00';
        document.getElementById('propParticleInterval').value = obj.particleInterval || 0.5;
        document.getElementById('propParticleOrigin').value = obj.particleOrigin || 'center';
        document.getElementById('propParticleOriginX').value = obj.particleOriginX || 0;
        document.getElementById('propParticleOriginY').value = obj.particleOriginY || 0;
        updateParticleModeUI(obj);
      } else if (obj.nodeType === 'wall_collider' || obj.nodeType === 'char_collider') {
        document.getElementById('props-collider-group').style.display = 'flex';
      } else if (obj.nodeType === 'camera_follow') {
        document.getElementById('props-camera-group').style.display = 'flex';
        document.getElementById('propCamOffX').value = obj.cameraOffsetX || 0;
        document.getElementById('propCamOffY').value = obj.cameraOffsetY || 0;
        document.getElementById('propCamZoom').value = obj.cameraZoomMultiplier || 1;
      } else if (obj.nodeType === 'world_bounds') {
        document.getElementById('props-worldbounds-group').style.display = 'flex';
        updateWorldBoundsInfo();
      } else if (obj.nodeType === 'appearance') {
        document.getElementById('props-appearance-group').style.display = 'flex';
        document.getElementById('propAppCode').value = obj.appCode || '[]';
        document.getElementById('propAppSrcType').value = obj.srcType || 'image';
        const soundSection = document.getElementById('videoSoundSection');
        if (obj.srcType === 'video') {
          soundSection.style.display = 'flex';
          document.getElementById('propVideoSound').checked = !!obj.videoSound;
          const vol = obj.videoVolume ?? 1.0;
          document.getElementById('propVideoVolume').value = vol;
          document.getElementById('propVideoVolumeVal').textContent = Math.round(vol * 100) + '%';
        } else {
          soundSection.style.display = 'none';
        }
        syncAppearanceColorReplaceControls(obj);
        updateAppearancePreview(obj);
        syncAppearanceAudioControls(obj);
        updateAppParsedHint(obj);
      }

      const materialTypes = ['rect', 'shape_rect', 'shape_text', 'shape_sprite'];
      if (materialTypes.includes(obj.nodeType)) {
        obj.material = PlumeLighting.normalizeMaterial(obj.material);
        document.getElementById('props-material-group').style.display = 'flex';
        syncMaterialControls(obj.material,'propMaterial');
      }
      if (obj.nodeType === 'light_point') {
        const light = PlumeLighting.normalizePointLight(obj);
        Object.assign(obj, light);
        document.getElementById('props-light-group').style.display = 'flex';
        document.getElementById('propLightX').value = obj.x || 0;
        document.getElementById('propLightY').value = obj.y || 0;
        document.getElementById('propLightColor').value = light.lightColor;
        document.getElementById('propLightRadius').value = light.lightRadius;
        document.getElementById('propLightRadiusVal').textContent = `${Math.round(light.lightRadius)}`;
        document.getElementById('propLightIntensity').value = light.lightIntensity;
        document.getElementById('propLightIntensityVal').textContent = `${Math.round(light.lightIntensity * 100)}%`;
        document.getElementById('propLightEnabled').checked = light.lightEnabled;
      }

      if (window.PlumeUISystem?.isUIObject(obj)) { document.getElementById('props-ui-edit-group').style.display = 'flex'; window.PlumeUISystem.renderInspector?.(obj); }

      const commandGroup = document.getElementById('commandGroup');
      const visualOnlyNodes = ['rect', 'shape_rect', 'shape_text', 'shape_sprite'];
      commandGroup.style.display = visualOnlyNodes.includes(obj.nodeType) ? 'none' : 'flex';
      document.getElementById('commandEditor').value = obj.commandText || '';
      document.getElementById('commandHint').textContent = obj.commandText ? (PlumeCommands.validate(obj.commandText).length ? '⚠ 指令語法需要修正' : '✔ 指令語法正確') : '每個組件一行指令；可用 /move、/resize、/button、/stop。';
      document.getElementById('scriptEditor').value = obj.scriptText || '';
      const detailButton = document.getElementById('detailOpenBtn');
      if (detailButton) detailButton.style.display = (obj.nodeType === 'rect' || obj.nodeType === 'shape_rect') ? 'block' : 'none';
      PlumeComponentSystem.renderInspector(obj);
      updateLockButton();
      updateVisibleButton();
      renderScene();
    }

    function updateParticleModeUI(obj) {
      const triggerRow = document.getElementById('particle-trigger-row');
      const intervalRow = document.getElementById('particle-interval-row');
      if (obj.particleMode === 'continuous') {
        triggerRow.style.display = 'flex';
        intervalRow.style.display = 'flex';
      } else {
        triggerRow.style.display = 'flex';
        intervalRow.style.display = 'none';
      }
      // ⭐ 自訂偏移欄位的顯示/隱藏
      const originRow = document.getElementById('particle-origin-row');
      const originYRow = document.getElementById('particle-origin-y-row');
      if (obj.particleOrigin === 'custom') {
        originRow.style.display = 'flex';
        originYRow.style.display = 'flex';
      } else {
        originRow.style.display = 'none';
        originYRow.style.display = 'none';
      }
    }

    function updateSpritePreview(obj) {
      const box = document.getElementById('ss-preview');
      if (!obj.srcData) { box.textContent = '尚未上傳圖片'; return; }
      box.innerHTML = `<img src="${obj.srcData}">`;
    }

    function updateAppParsedHint(obj) {
      const key = obj.appKey || '預設';
      const dur = obj.appDuration > 0 ? `${obj.appDuration} 秒` : '無限';
      document.getElementById('app-parsed').textContent = `鍵=${key}, 時間=${dur}`;
    }

    function syncAppearanceColorReplaceControls(obj) {
      const settings = PlumeColorReplace.normalize(obj?.colorReplace);
      const set = (id, value) => { const input = document.getElementById(id); if (input) input.value = value; };
      const enabled = document.getElementById('propAppColorReplaceEnabled');
      if (enabled) enabled.checked = settings.enabled;
      set('propAppSourceColor', settings.sourceColor); set('propAppTargetColor', settings.targetColor);
      set('propAppColorStrength', settings.strength); set('propAppTargetOpacity', settings.targetOpacity);
      const strength = document.getElementById('propAppColorStrengthValue');
      const opacity = document.getElementById('propAppTargetOpacityValue');
      if (strength) strength.textContent = Math.round(settings.strength) + '%';
      if (opacity) opacity.textContent = Math.round(settings.targetOpacity) + '%';
    }

    function updateAppearanceColorReplace() {
      const obj = findObject(selectedObjId);
      if (!obj || obj.nodeType !== 'appearance') return false;
      const enabled = document.getElementById('propAppColorReplaceEnabled');
      const source = document.getElementById('propAppSourceColor');
      const target = document.getElementById('propAppTargetColor');
      const strength = document.getElementById('propAppColorStrength');
      const opacity = document.getElementById('propAppTargetOpacity');
      if (!enabled || !source || !target || !strength || !opacity) return false;
      obj.colorReplace = PlumeColorReplace.normalize({
        enabled: enabled.checked, sourceColor: source.value, targetColor: target.value,
        strength: Number(strength.value), targetOpacity: Number(opacity.value)
      });
      syncAppearanceColorReplaceControls(obj);
      [obj._imgEl, obj._videoEl].forEach(media => { if (media) PlumeColorReplace.clearCache(media); });
      markProjectDirty();
      if (!isPlaying) renderScene();
      return true;
    }
    const appearanceColorReplaceControlIds = new Set([
      'propAppColorReplaceEnabled','propAppSourceColor','propAppTargetColor',
      'propAppColorStrength','propAppTargetOpacity'
    ]);
    const handleAppearanceColorReplaceInput = event => {
      if (appearanceColorReplaceControlIds.has(event.target?.id)) updateAppearanceColorReplace();
    };
    document.addEventListener('input', handleAppearanceColorReplaceInput);
    document.addEventListener('change', handleAppearanceColorReplaceInput);

    function toggleAppearanceColorSampling() {
      const obj = findObject(selectedObjId);
      if (!obj || obj.nodeType !== 'appearance' || !obj.srcData) { log('請先上傳圖片或影片，再使用滴管取色。', 'warn'); return; }
      appearanceColorSampling = !appearanceColorSampling;
      const box = document.getElementById('app-preview');
      const button = document.getElementById('appearanceSampleColorButton');
      if (box) box.classList.toggle('sampling', appearanceColorSampling);
      if (button) { button.classList.toggle('active', appearanceColorSampling); button.textContent = appearanceColorSampling ? '現在點擊上方圖片／影片取原色' : '滴管：從上方圖片／影片取色'; }
    }

    function sampleAppearanceColorFromPreview(event) {
      if (!appearanceColorSampling) return;
      const media = event.target?.closest?.('img,video');
      if (!media) return;
      const sampled = PlumeColorReplace.sampleFromElement(media, event.clientX, event.clientY);
      if (!sampled) { log('無法讀取這個位置的顏色，請點擊圖片或影片的實際畫面。', 'warn'); return; }
      const obj = findObject(selectedObjId);
      if (!obj || obj.nodeType !== 'appearance') return;
      obj.colorReplace = PlumeColorReplace.normalize({ ...obj.colorReplace, enabled: true, sourceColor: sampled });
      appearanceColorSampling = false;
      syncAppearanceColorReplaceControls(obj);
      const box = document.getElementById('app-preview');
      const button = document.getElementById('appearanceSampleColorButton');
      if (box) box.classList.remove('sampling');
      if (button) { button.classList.remove('active'); button.textContent = '滴管：從上方圖片／影片取色'; }
      markProjectDirty(); renderScene();
      log('已取樣原始顏色 ' + sampled + '；顏色替換已啟用。', 'sys');
      event.preventDefault(); event.stopPropagation();
    }

    function updateAppearancePreview(obj) {
      const box = document.getElementById('app-preview');
      if (!box) return;
      box.onclick = sampleAppearanceColorFromPreview;
      if (!obj.srcData) { box.textContent = '尚未上傳檔案'; box.classList.remove('sampling'); return; }
      const tag = obj.srcType === 'video' ? 'VIDEO' : 'IMG';
      const current = box.firstElementChild;
      if (current && current.tagName === tag && current.getAttribute('src') === obj.srcData) return;
      if (obj.srcType === 'video') {
        box.innerHTML = `<video src="${obj.srcData}" muted autoplay loop playsinline></video>`;
      } else {
        box.innerHTML = `<img src="${obj.srcData}">`;
      }
    }

    function updateLockButton() {
      const obj = findObject(selectedObjId);
      const btn = document.getElementById('lockBtn');
      if (!btn || !obj) return;
      if (obj.locked) { btn.textContent = '🔒 已鎖定'; btn.classList.add('active'); }
      else { btn.textContent = '🔓 未鎖定'; btn.classList.remove('active'); }
    }

    function updateVisibleButton() {
      const obj = findObject(selectedObjId);
      const btn = document.getElementById('visibleBtn');
      if (!btn || !obj) return;
      if (obj.visible) { btn.textContent = '👁 可見'; btn.classList.remove('active'); }
      else { btn.textContent = '👁‍🗨 隱藏'; btn.classList.add('active'); }
    }

    function toggleLock() {
      const obj = findObject(selectedObjId);
      if (!obj) return;
      obj.locked = !obj.locked;
      updateLockButton();
      refreshHierarchy();
    }

    function toggleVisible() {
      const obj = findObject(selectedObjId);
      if (!obj) return;
      obj.visible = !obj.visible;
      updateVisibleButton();
      refreshHierarchy();
      renderScene();
    }

    function renderGlobalRoomScope(obj) {
      const group = document.getElementById('globalRoomScopeGroup');
      const options = document.getElementById('globalRoomScopeOptions');
      const hint = document.getElementById('globalRoomScopeHint');
      if (!group || !options) return;

      // Keep the room-scope controls visible so the feature is discoverable.
      // They are disabled until the selected object is marked as global.
      group.style.display = 'flex';
      options.replaceChildren();

      const hasRoomSystem = typeof RoomSystem !== 'undefined';
      const rooms = hasRoomSystem ? RoomSystem.getRooms() : [];
      const isGlobal = !!obj?.isGlobal;
      if (hint) {
        hint.textContent = isGlobal
          ? '勾選此全域物件要出現的房間；未勾選的房間不會顯示此物件。'
          : '先勾選上方「全域物件」以啟用房間範圍；目前選項會先以停用狀態顯示。';
      }

      if (!hasRoomSystem) {
        const message = document.createElement('div');
        message.className = 'hint';
        message.textContent = '房間系統尚未載入。';
        options.appendChild(message);
        return;
      }

      const selected = new Set(Array.isArray(obj?.globalRoomIds)
        ? obj.globalRoomIds
        : rooms.map(room => room.id));

      if (!rooms.length) {
        const empty = document.createElement('div');
        empty.className = 'hint';
        empty.textContent = '目前沒有可選房間。';
        options.appendChild(empty);
        return;
      }

      rooms.forEach(room => {
        const label = document.createElement('label');
        label.className = 'global-room-option';
        if (!isGlobal) label.classList.add('is-disabled');

        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.checked = selected.has(room.id);
        checkbox.disabled = !isGlobal;
        checkbox.addEventListener('change', () => {
          const current = findObject(selectedObjId);
          if (!current || !current.isGlobal) return;

          const next = new Set(Array.isArray(current.globalRoomIds)
            ? current.globalRoomIds
            : RoomSystem.getRooms().map(item => item.id));
          if (checkbox.checked) next.add(room.id);
          else next.delete(room.id);

          RoomSystem.setObjectGlobalRooms(current, [...next]);
          refreshHierarchy();
          renderScene();
          renderGlobalRoomScope(current);
        });

        const roomName = document.createElement('span');
        roomName.textContent = room.name;
        label.append(checkbox, roomName);
        options.appendChild(label);
      });
    }

    function ensureTriggerDefinition(obj) {
      if (!obj || obj.nodeType !== 'rect') return;
      let collider = getChildren(obj.id).find(child => ['wall_collider', 'char_collider'].includes(child.nodeType));
      if (!collider) {
        collider = createNewObject(obj.id, 'wall_collider', '觸發範圍', 0, 0, obj.width, obj.height, '#ff9800');
        collider.definitionManaged = true;
      }
      collider.isTrigger = true;
      collider.definitionManaged = true;
      let area = getChildren(obj.id).find(child => child.nodeType === 'trigger_area');
      if (!area) {
        area = createNewObject(obj.id, 'trigger_area', '觸發區域');
        area.definitionManaged = true;
      }
      area.enabled = true;
      area.triggerMode = area.triggerMode || 'enter';
      area.eventName = area.eventName || 'AreaTriggered';
    }

    function updateObjectDefinition() {
      const obj = findObject(selectedObjId);
      const select = document.getElementById('propObjectDefinition');
      if (!obj || obj.nodeType !== 'rect' || !select) return;
      const next = ['Player', 'Object', 'Trigger'].includes(select.value) ? select.value : 'Object';
      obj.objectType = next;
      if (next === 'Trigger') {
        ensureTriggerDefinition(obj);
      } else {
        getChildren(obj.id).forEach(child => {
          if (child.definitionManaged && ['wall_collider', 'char_collider'].includes(child.nodeType)) child.isTrigger = false;
          if (child.definitionManaged && child.nodeType === 'trigger_area') child.enabled = false;
        });
      }
      const editButton = document.getElementById('editTriggerColliderBtn');
      const triggerHint = document.getElementById('triggerColliderHint');
      if (editButton) editButton.style.display = next === 'Trigger' ? 'block' : 'none';
      if (triggerHint) triggerHint.style.display = next === 'Trigger' ? 'block' : 'none';
      markProjectDirty();
      refreshHierarchy();
      renderScene();
    }

    function updateCommonProps() {
      const obj = findObject(selectedObjId);
      if (!obj) return;
      const nextName = document.getElementById('propName').value;
      if (obj.name !== nextName && typeof PlumePriority !== 'undefined') PlumePriority.clearConflicts('物件名稱／目標解析已修改');
      obj.name = nextName;
      const globalValue = document.getElementById('propIsGlobal').checked;
      if (typeof RoomSystem !== 'undefined') RoomSystem.setObjectGlobal(obj, globalValue);
      else obj.isGlobal = globalValue;
      renderGlobalRoomScope(obj);
      refreshHierarchy();
      markProjectDirty();
    }

    function updateCurrentObj() {
      const obj = findObject(selectedObjId);
      if (!obj) return;
      if (obj.nodeType === 'rect' || obj.nodeType === 'shape_rect') {
        obj.x = parseFloat(document.getElementById('propX').value) || 0;
        obj.y = parseFloat(document.getElementById('propY').value) || 0;
        obj.width = parseFloat(document.getElementById('propW').value);
        obj.height = parseFloat(document.getElementById('propH').value);
        normalizeObjectDimensions(obj);
        obj.color = document.getElementById('propColor').value;
        obj.clickTrigger = document.getElementById('propClickTrigger').checked;
        refreshHierarchy();
        if (findAllWorlds().some(w => w.node.id === obj.id)) updateWorldBoundsInfo();
      } else if (obj.nodeType === 'shape_text') {
        obj.x = parseFloat(document.getElementById('propSTX').value) || 0;
        obj.y = parseFloat(document.getElementById('propSTY').value) || 0;
        obj.width = parseFloat(document.getElementById('propSTW').value) || 240;
        obj.height = parseFloat(document.getElementById('propSTH').value) || 80;
        normalizeObjectDimensions(obj);
        obj.text = document.getElementById('propSTText').value;
        obj.textWrap = document.getElementById('propSTTextWrap').checked;
        obj.size = parseFloat(document.getElementById('propSTSize').value) || 16;
        obj.color = document.getElementById('propSTColor').value;
      } else if (obj.nodeType === 'shape_sprite') {
        obj.x = parseFloat(document.getElementById('propSSX').value) || 0;
        obj.y = parseFloat(document.getElementById('propSSY').value) || 0;
        obj.width = parseFloat(document.getElementById('propSSW').value);
        obj.height = parseFloat(document.getElementById('propSSH').value);
        normalizeObjectDimensions(obj);
      }
      markProjectDirty();
      if (!isPlaying) renderScene();
    }

    function updateMaterialModel() {
      const obj=findObject(selectedObjId);
      if(!obj || !['rect','shape_rect','shape_text','shape_sprite'].includes(obj.nodeType)) return;
      const type=document.getElementById('propMaterialModel')?.value || 'standard';
      obj.material=PlumeMaterialCore.applyPreset(type,obj.material);
      syncMaterialControls(obj.material,'propMaterial');
      markProjectDirty(); if(!isPlaying) renderScene();
    }

    function updateMaterialProps() {
      const obj = findObject(selectedObjId);
      if (!obj || !['rect','shape_rect','shape_text','shape_sprite'].includes(obj.nodeType)) return;
      obj.material = readMaterialControls('propMaterial',obj.material);
      syncMaterialControls(obj.material,'propMaterial');
      markProjectDirty();
      if (!isPlaying) renderScene();
    }

    function updateComponentProp() {
      const obj = findObject(selectedObjId);
      if (!obj) return;
      if (typeof PlumePriority !== 'undefined') PlumePriority.clearConflicts('組件設定已修改');

      if (obj.nodeType === 'wasd') {
        obj.speed = parseFloat(document.getElementById('propWasdSpeed').value) || 200;
        obj.moveLeft = document.getElementById('propMoveLeft').value || 'A';
        obj.moveRight = document.getElementById('propMoveRight').value || 'D';
        obj.moveUp = document.getElementById('propMoveUp').value || 'W';
        obj.moveDown = document.getElementById('propMoveDown').value || 'S';
      }
      else if (obj.nodeType === 'gravity') obj.gravity = parseFloat(document.getElementById('propGravity').value) || 700;
      else if (obj.nodeType === 'jump') { obj.jumpForce = parseFloat(document.getElementById('propJumpForce').value) || 350; obj.jumpKeys = document.getElementById('propJumpKeys').value || 'Space,W,ArrowUp'; }
      else if (obj.nodeType === 'bounce') {
        obj.speedX = parseFloat(document.getElementById('propBounceX').value) || 0;
        obj.speedY = parseFloat(document.getElementById('propBounceY').value) || 0;
      }
      else if (obj.nodeType === 'camera_follow') {
        obj.cameraOffsetX = parseFloat(document.getElementById('propCamOffX').value) || 0;
        obj.cameraOffsetY = parseFloat(document.getElementById('propCamOffY').value) || 0;
        obj.cameraZoomMultiplier = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, parseFloat(document.getElementById('propCamZoom').value) || 1));
      }
      else if (obj.nodeType === 'particle') {
        obj.particleMode = document.getElementById('propParticleMode').value;
        obj.particleTrigger = document.getElementById('propParticleTrigger').value;
        obj.particleShape = document.getElementById('propParticleShape').value || 'square';
        obj.particleCount = parseFloat(document.getElementById('propParticleCount').value) || 15;
        obj.particleSpeed = parseFloat(document.getElementById('propParticleSpeed').value) || 150;
        obj.particleLifetime = parseFloat(document.getElementById('propParticleLifetime').value) || 0.8;
        obj.particleSize = parseFloat(document.getElementById('propParticleSize').value) || 4;
        obj.particleColor = document.getElementById('propParticleColor').value;
        obj.particleInterval = parseFloat(document.getElementById('propParticleInterval').value) || 0.5;
        obj.particleOrigin = document.getElementById('propParticleOrigin').value || 'center';
        obj.particleOriginX = parseFloat(document.getElementById('propParticleOriginX').value) || 0;
        obj.particleOriginY = parseFloat(document.getElementById('propParticleOriginY').value) || 0;
        updateParticleModeUI(obj);
        refreshHierarchy();
      }
      else if (obj.nodeType === 'light_point') {
        obj.x = Number(document.getElementById('propLightX').value) || 0;
        obj.y = Number(document.getElementById('propLightY').value) || 0;
        Object.assign(obj, PlumeLighting.normalizePointLight({
          lightColor: document.getElementById('propLightColor').value,
          lightRadius: parseFloat(document.getElementById('propLightRadius').value),
          lightIntensity: parseFloat(document.getElementById('propLightIntensity').value),
          lightEnabled: document.getElementById('propLightEnabled').checked
        }));
        document.getElementById('propLightRadiusVal').textContent = `${Math.round(obj.lightRadius)}`;
        document.getElementById('propLightIntensityVal').textContent = `${Math.round(obj.lightIntensity * 100)}%`;
      }
      else if (obj.nodeType === 'appearance') {
        obj.appCode = document.getElementById('propAppCode').value || '[]';
        obj.srcType = document.getElementById('propAppSrcType').value || 'image';
        obj.videoSound = document.getElementById('propVideoSound').checked;
        obj.videoVolume = parseFloat(document.getElementById('propVideoVolume').value);
        if (isNaN(obj.videoVolume)) obj.videoVolume = 1.0;
        document.getElementById('propVideoVolumeVal').textContent = Math.round(obj.videoVolume * 100) + '%';
        obj.audioAutoplay = !!document.getElementById('propAppearanceAudioAutoplay')?.checked;
        obj.audioLoop = !!document.getElementById('propAppearanceAudioLoop')?.checked;
        obj.audioVolume = Math.max(0, Math.min(1, Number(document.getElementById('propAppearanceAudioVolume')?.value ?? obj.audioVolume ?? 1)));
        const audioVolumeLabel = document.getElementById('propAppearanceAudioVolumeValue');
        if (audioVolumeLabel) audioVolumeLabel.textContent = Math.round(obj.audioVolume * 100) + '%';
        obj.colorReplace = PlumeColorReplace.normalize({
          enabled: document.getElementById('propAppColorReplaceEnabled').checked,
          sourceColor: document.getElementById('propAppSourceColor').value,
          targetColor: document.getElementById('propAppTargetColor').value,
          strength: Number(document.getElementById('propAppColorStrength').value),
          targetOpacity: Number(document.getElementById('propAppTargetOpacity').value)
        });
        syncAppearanceColorReplaceControls(obj);

        if (obj._videoEl) {
          const shouldHaveSound = isPlaying && obj.videoSound && audioUnlocked;
          if (shouldHaveSound) {
            obj._videoEl.muted = false;
            obj._videoEl.volume = obj.videoVolume;
          } else {
            obj._videoEl.muted = true;
          }
        }

        const ok = parseAppCode(obj);
        if (!ok) {
          document.getElementById('app-parsed').textContent = '⚠️ 代碼格式錯誤';
        } else {
          updateAppParsedHint(obj);
        }
        updateAppearancePreview(obj);
        refreshHierarchy();
      }
      markProjectDirty();
      if (!isPlaying) renderScene();
    }

    function updateScript() {
      const editingId = window.__plumeScriptEditingId ?? selectedObjId;
      const obj = findObject(editingId);
      if (!obj) return;
      const newScript = document.getElementById('scriptEditor').value;
      if (newScript !== obj.scriptText) {
        if (typeof PlumePriority !== 'undefined') PlumePriority.clearConflicts('節點 JS 已修改');
        obj.scriptText = newScript;
        compileScript(obj);
        refreshHierarchy();
        markProjectDirty();
      }
    }

    function syncAppearanceAudioControls(obj) {
      if (!obj || obj.nodeType !== 'appearance') return;
      window.PlumeAppearanceAudio?.normalize?.(obj);
      const name = document.getElementById('appearanceAudioName');
      const preview = document.getElementById('appearanceAudioPreviewButton');
      const stop = document.getElementById('appearanceAudioStopButton');
      const clear = document.getElementById('appearanceAudioClearButton');
      const autoplay = document.getElementById('propAppearanceAudioAutoplay');
      const loop = document.getElementById('propAppearanceAudioLoop');
      const volume = document.getElementById('propAppearanceAudioVolume');
      const volumeValue = document.getElementById('propAppearanceAudioVolumeValue');
      if (name) name.textContent = obj.audioName ? '已附加音效：' + obj.audioName : '尚未附加音效';
      const hasAudio = !!obj.audioData;
      if (preview) preview.disabled = !hasAudio;
      if (stop) stop.disabled = !hasAudio;
      if (clear) clear.disabled = !hasAudio;
      if (autoplay) autoplay.checked = !!obj.audioAutoplay;
      if (loop) loop.checked = !!obj.audioLoop;
      if (volume) volume.value = String(obj.audioVolume);
      if (volumeValue) volumeValue.textContent = Math.round(obj.audioVolume * 100) + '%';
    }

    function attachAppearanceAudioFile(obj, file) {
      const helper = window.PlumeAppearanceAudio;
      if (!helper) {
        log('音訊上傳模組尚未載入，請重新整理編輯器。', 'error');
        return;
      }
      helper.readFile(file).then(dataUrl => {
        helper.attach(obj, file, dataUrl);
        syncAppearanceAudioControls(obj);
        markProjectDirty();
        refreshHierarchy();
        log('已將音效附加到外觀組件：' + (obj.audioName || file.name), 'sys');
      }).catch(error => {
        if (typeof window.alert === 'function') window.alert('音效上傳失敗：' + error.message);
      });
    }

    function uploadAppearanceAudio() {
      const obj = findObject(selectedObjId);
      if (!obj || obj.nodeType !== 'appearance') return;
      const helper = window.PlumeAppearanceAudio;
      if (!helper) { log('音訊上傳模組尚未載入。', 'error'); return; }
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = helper.ACCEPT;
      input.onchange = event => {
        const file = event.target?.files?.[0];
        if (file) attachAppearanceAudioFile(obj, file);
        if (event.target) event.target.value = '';
      };
      input.click();
    }

    function previewAppearanceAudio() {
      const obj = findObject(selectedObjId);
      if (!obj || obj.nodeType !== 'appearance' || !obj.audioData) return false;
      try {
        if (!window.PlumeAudio?.play) throw new Error('音訊播放模組尚未載入。');
        window.PlumeAudio.play(obj.audioData, {
          volume: Math.max(0, Math.min(1, Number(obj.audioVolume) || 0)),
          loop: false,
          bus: 'sfx',
          key: 'appearance-audio-preview-' + obj.id
        });
        return true;
      } catch (error) {
        if (typeof window.alert === 'function') window.alert('音效試播失敗：' + error.message);
        return false;
      }
    }

    function stopAppearanceAudio() {
      const obj = findObject(selectedObjId);
      if (!obj) return false;
      const previewStopped = !!window.PlumeAudio?.stop?.('appearance-audio-preview-' + obj.id);
      const runtimeStopped = !!window.PlumeAudio?.stop?.('appearance-audio-' + obj.id);
      return previewStopped || runtimeStopped;
    }

    function clearAppearanceAudio() {
      const obj = findObject(selectedObjId);
      if (!obj || obj.nodeType !== 'appearance') return false;
      stopAppearanceAudio();
      obj.audioData = '';
      obj.audioName = '';
      syncAppearanceAudioControls(obj);
      markProjectDirty();
      refreshHierarchy();
      return true;
    }

    function uploadAppearanceFile() {
      const obj = findObject(selectedObjId);
      if (!obj || obj.nodeType !== 'appearance') return;
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*,video/*,' + (window.PlumeAppearanceAudio?.ACCEPT || 'audio/*');
      input.onchange = (e) => {
        const file = e.target?.files?.[0];
        if (!file) return;
        if (window.PlumeAppearanceAudio?.isAudioFile?.(file)) {
          attachAppearanceAudioFile(obj, file);
          if (e.target) e.target.value = '';
          return;
        }
        const mime = String(file.type || '').toLowerCase();
        const extension = String(file.name || '').split('.').pop().toLowerCase();
        const inferredVideo = ['mp4', 'webm', 'mov', 'm4v', 'ogv', 'mkv'].includes(extension);
        const inferredImage = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif', 'svg', 'bmp', 'ico'].includes(extension);
        const isVideo = mime.startsWith('video/') || (!mime && inferredVideo);
        const isImage = mime.startsWith('image/') || (!mime && inferredImage);
        if (!isImage && !isVideo) {
          if (typeof window.alert === 'function') window.alert('請選擇圖片、影片或音訊檔案。');
          return;
        }
        const reader = new FileReader();
        reader.onload = (evt) => {
          if (obj._videoEl) {
            try { obj._videoEl.pause(); obj._videoEl.src = ''; } catch(e){}
            obj._videoEl = null;
          }
          obj._imgEl = null;
          obj.srcData = evt.target.result;
          obj.srcType = isVideo ? 'video' : 'image';
          document.getElementById('propAppSrcType').value = obj.srcType;
          const soundSection = document.getElementById('videoSoundSection');
          soundSection.style.display = obj.srcType === 'video' ? 'flex' : 'none';
          updateAppearancePreview(obj);
          refreshHierarchy();
          renderScene();
          log(`已載入外觀檔案：${file.name}`, 'sys');
        };
        reader.onerror = () => {
          if (typeof window.alert === 'function') window.alert('無法讀取外觀檔案。');
        };
        reader.readAsDataURL(file);
        if (e.target) e.target.value = '';
      };
      input.click();
    }

    function uploadSpriteFile() {
      const obj = findObject(selectedObjId);
      if (!obj || obj.nodeType !== 'shape_sprite') return;
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*';
      input.onchange = (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (evt) => {
          obj.srcData = evt.target.result;
          obj._imgEl = null;
          updateSpritePreview(obj);
          refreshHierarchy();
          renderScene();
          log(`已載入精靈圖片：${file.name}`, 'sys');
        };
        reader.readAsDataURL(file);
      };
      input.click();
    }

    function addNodeComponent(type) {
      if (!selectedObjId) return;
      if (typeof PlumePriority !== 'undefined') PlumePriority.clearConflicts('組件結構已修改');
      const parent = findObject(selectedObjId);
      if (!parent) return;
      const names = {
        'wall_collider': '碰撞箱', 'char_collider': '碰撞箱',
        'wasd': 'WASD控制器', 'gravity': '重力組件',
        'jump': '跳躍組件', 'bounce': '邊界彈跳', 'shape_rect': '子矩形',
        'shape_text': '子文字', 'shape_sprite': '子物品',
        'particle': '粒子系統',
        'world_bounds': '世界邊界', 'camera_follow': '攝影機跟隨',
        'appearance': '外觀', 'light_point': '2D 點光源',
        'gravity_inversion': '重力反轉組件', 'life': '生命組件', 'damage': '傷害組件', 'projectile': '投射物組件',
        'skill': '技能組件', 'timer': '計時器組件', 'random': '隨機組件', 'trigger_area': '觸發區域組件',
        'status_effect': '狀態效果組件', 'state_machine': '狀態機組件', 'object_pool': '物件池組件', 'audio': '音效組件', 'room_portal': '房間傳送組件'
      };
      const needSmallSize = ['world_bounds', 'camera_follow', 'appearance', 'particle', 'shape_text', 'light_point'];
      const isSmall = needSmallSize.includes(type);
      createNewObject(selectedObjId, type, names[type] || type, 0, 0,
        isSmall ? 20 : parent.width,
        isSmall ? 20 : parent.height,
        parent.color);

      if (type === 'world_bounds') {
        const worlds = findAllWorlds();
        log(`🌍「${parent.name}」已設為世界 #${worlds.length}（${parent.width}×${parent.height}）`, 'sys');
        updateWorldBoundsInfo();
      }
      else if (type === 'camera_follow') log(`攝影機將跟隨「${parent.name}」`, 'sys');
      else if (type === 'appearance') log(`已為「${parent.name}」新增外觀${parent.nodeType === 'appearance' ? '（子外觀 🎬）' : ''}`, 'sys');
      else if (type === 'particle') log(`已為「${parent.name}」新增粒子系統`, 'sys');
      else if (type === 'shape_text') log(`已為「${parent.name}」新增子文字`, 'sys');
      else if (type === 'shape_sprite') log(`已為「${parent.name}」新增子物品`, 'sys');
      else if (type === 'wasd') { if (selectedObjId) selectGameObject(selectedObjId); }
      markProjectDirty();
    }

    function renameSelectedNode() {
      const obj = findObject(selectedObjId);
      if (!obj) return;
      const newName = prompt("請輸入新名稱:", obj.name);
      if (newName) { if (typeof PlumePriority !== 'undefined') PlumePriority.clearConflicts('物件名稱／目標解析已修改'); obj.name = newName; refreshHierarchy(); selectGameObject(obj.id); }
    }

    function focusScriptEditor() { openScriptEditor(); }

    function deleteSelectedObject() {
      if (!selectedObjId) return;
      if (typeof PlumePriority !== 'undefined') PlumePriority.clearConflicts('物件或組件已刪除');
      const obj = findObject(selectedObjId);
      if (!obj) return;
      function getIdsToDelete(id) {
        let ids = [id];
        gameObjects.filter(o => o.parentId === id).forEach(child => { ids = ids.concat(getIdsToDelete(child.id)); });
        return ids;
      }
      const toDelete = getIdsToDelete(selectedObjId);
      gameObjects.forEach(o => {
        if (toDelete.includes(o.id) && o.nodeType === 'appearance' && o._videoEl) {
          try { o._videoEl.pause(); o._videoEl.src = ''; } catch(e){}
        }
      });
      gameObjects = gameObjects.filter(o => !toDelete.includes(o.id));
      selectedObjId = null;
      selectGameObject(null);
      refreshHierarchy();
      renderScene();
      log(`已刪除「${obj.name}」`, 'sys');
    }

    function duplicateSelectedObject() {
      if (typeof PlumePriority !== 'undefined') PlumePriority.clearConflicts('場景物件已複製');
      const obj = findObject(selectedObjId);
      if (!obj) return;
      const idMap = new Map();
      function collectAll(rootId) {
        const result = [rootId];
        gameObjects.filter(c => c.parentId === rootId).forEach(child => { result.push(...collectAll(child.id)); });
        return result;
      }
      const allIds = collectAll(obj.id);
      allIds.forEach(oldId => idMap.set(oldId, Date.now() + Math.random()));

      allIds.forEach(oldId => {
        const source = gameObjects.find(o => o.id === oldId);
        let newParentId = source.parentId;
        if (idMap.has(source.parentId)) newParentId = idMap.get(source.parentId);
        const newObj = {
          ...source,
          id: idMap.get(oldId),
          parentId: newParentId,
          x: oldId === obj.id ? source.x + 20 : source.x,
          y: oldId === obj.id ? source.y + 20 : source.y,
          vx: 0, vy: 0, isGrounded: false, _prevJumpPressed: false,
          runtime: { onUpdate: null, error: null },
          _touchingWorld: false, _touchingWall: false, _touchingWallNames: new Set()
        };
        if (newObj.nodeType === 'appearance') {
          newObj._imgEl = null;
          newObj._videoEl = null;
          newObj._wasPressed = false;
          newObj._activeUntil = 0;
          newObj._lastTriggerTime = 0;
        }
        if (newObj.nodeType === 'particle') {
          newObj._particles = [];
          newObj._wasTriggered = false;
          newObj._previousParticleContactSets = Object.create(null);
          newObj._lastEmitTime = 0;
          newObj._emitStartTime = undefined;
        }
        if (newObj.nodeType === 'shape_sprite') {
          newObj._imgEl = null;
        }
        gameObjects.push(newObj);
      });

      const newRootId = idMap.get(obj.id);
      selectGameObject(newRootId);
      refreshHierarchy();
      renderScene();
      log(`已複製「${obj.name}」`, 'sys');
    }

    function getCanvasMouse(e) {
      const rect = canvas.getBoundingClientRect();
      const scaleX = GAME_LOGICAL_WIDTH / rect.width;
      const scaleY = GAME_LOGICAL_HEIGHT / rect.height;
      return { x: (e.clientX - rect.left) * scaleX, y: (e.clientY - rect.top) * scaleY };
    }

    function getWorldMouse(e) {
      const c = getCanvasMouse(e);
      return { x: c.x / cameraZoom + cameraX, y: c.y / cameraZoom + cameraY };
    }

    function executeClickTeleport(component, triggerObject) {
      if (!component || component.enabled === false || !triggerObject || typeof RoomSystem === 'undefined') return false;
      const roots = gameObjects.filter(item => item.parentId == null && item.nodeType === 'rect' && item.objectType !== 'Trigger');
      const targetName = String(component.targetName || '').trim();
      const actor = targetName
        ? roots.find(item => item.name === targetName)
        : (roots.find(item => item.objectType === 'Player') || roots.find(item => String(item.name).toLowerCase() === 'player'));
      if (!actor) { log('[' + triggerObject.name + '] 點擊傳送失敗：找不到 Player「' + targetName + '」。', 'warn'); return false; }

      let destinationRoomId = String(actor.roomId || RoomSystem.activeRoomId());
      let destinationX = Number(component.destinationX) || 0;
      let destinationY = Number(component.destinationY) || 0;
      if (component.destinationMode === 'object') {
        const destinationName = String(component.destinationObjectName || '').trim();
        const destination = destinationName ? roots.find(item => item.name === destinationName && item.id !== actor.id) : null;
        if (!destination) { log('[' + triggerObject.name + '] 點擊傳送失敗：請指定有效的目的物件。', 'warn'); return false; }
        destinationRoomId = destination.isGlobal ? String(actor.roomId || RoomSystem.activeRoomId()) : String(destination.roomId || RoomSystem.activeRoomId());
        const worldPosition = getGlobalPos(destination);
        const roomOffset = RoomSystem.getOffset(destinationRoomId);
        destinationX = worldPosition.x - roomOffset.x + (Number(component.offsetX) || 0);
        destinationY = worldPosition.y - roomOffset.y + (Number(component.offsetY) || 0);
      } else destinationRoomId = String(component.destinationRoomId || actor.roomId || RoomSystem.activeRoomId());

      const success = RoomSystem.teleportActor(actor, {
        roomId: destinationRoomId, x: destinationX, y: destinationY,
        preserveVelocity: component.preserveVelocity === true, reason: 'click-teleport'
      });
      if (!success) {
        log('[' + triggerObject.name + '] 點擊傳送失敗：目的房間不存在或尚未載入（手動卸載的房間不可直接進入）。', 'warn');
        return false;
      }
      log('已點擊傳送「' + actor.name + '」至「' + destinationRoomId + '」(' + Math.round(destinationX) + ', ' + Math.round(destinationY) + ')。', 'sys');
      return true;
    }

    function getHandles(obj) {
      const pos = getGlobalPos(obj);
      const x = pos.x, y = pos.y, w = obj.width, h = obj.height;
      return {
        nw: { x: x, y: y }, n: { x: x + w/2, y: y }, ne: { x: x + w, y: y },
        e: { x: x + w, y: y + h/2 }, se: { x: x + w, y: y + h },
        s: { x: x + w/2, y: y + h }, sw: { x: x, y: y + h }, w: { x: x, y: y + h/2 }
      };
    }

    function hitHandle(wx, wy) {
      if (!selectedObjId) return null;
      const obj = findObject(selectedObjId);
      if (!obj || obj.locked) return null;
      if (obj.nodeType !== 'rect' && obj.nodeType !== 'shape_rect' &&
          obj.nodeType !== 'shape_text' && obj.nodeType !== 'shape_sprite') return null;
      const handles = getHandles(obj);
      const hitRange = HANDLE_SIZE / cameraZoom;
      const order = ['nw', 'ne', 'se', 'sw', 'n', 'e', 's', 'w'];
      for (const name of order) {
        const h = handles[name];
        if (Math.abs(wx - h.x) <= hitRange && Math.abs(wy - h.y) <= hitRange) return name;
      }
      return null;
    }

    function hitTest(wx, wy) {
      for (let i = gameObjects.length - 1; i >= 0; i--) {
        const obj = gameObjects[i];
        if (obj.nodeType !== 'rect' && obj.nodeType !== 'shape_rect' &&
            obj.nodeType !== 'shape_text' && obj.nodeType !== 'shape_sprite') continue;
        if (!obj.visible) continue;
        const pos = getGlobalPos(obj);
        if (wx >= pos.x && wx <= pos.x + obj.width && wy >= pos.y && wy <= pos.y + obj.height) return obj;
      }
      return null;
    }

    function handleCursor(handle) {
      const map = {
        nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize',
        n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize'
      };
      return map[handle] || 'default';
    }

    canvas.addEventListener('mousedown', (e) => {
      if (isGameMode) return;
      if (isPlaying) return;
      if (e.button !== 0) return;
      const wm = getWorldMouse(e);
      const cm = getCanvasMouse(e);

      const handleHit = hitHandle(wm.x, wm.y);
      if (handleHit) {
        const obj = findObject(selectedObjId);
        isResizing = true; resizeHandle = handleHit;
        resizeStartMouse = { x: wm.x, y: wm.y };
        resizeStartObj = { x: obj.x, y: obj.y, width: obj.width, height: obj.height };
        canvas.style.cursor = handleCursor(handleHit);
        e.preventDefault(); return;
      }

      const hit = hitTest(wm.x, wm.y);
      if (hit) {
        selectGameObject(hit.id);
        if (hit.locked) return;
        isDragging = true; dragTargetId = hit.id;
        const pos = getGlobalPos(hit);
        dragOffset.x = wm.x - pos.x; dragOffset.y = wm.y - pos.y;
        canvas.style.cursor = 'grabbing';
        e.preventDefault();
      } else {
        isPanning = true;
        panStart = { x: cm.x, y: cm.y };
        panStartCamera = { x: cameraX, y: cameraY };
        panMoved = false;
        canvas.style.cursor = 'grabbing';
        e.preventDefault();
      }
    });

    canvas.addEventListener('mousemove', (e) => {
      if (isGameMode) return;
      if (isPlaying) return;
      const wm = getWorldMouse(e);
      const cm = getCanvasMouse(e);

      if (isResizing && resizeHandle) {
        const obj = findObject(selectedObjId);
        if (!obj) return;
        const dx = wm.x - resizeStartMouse.x, dy = wm.y - resizeStartMouse.y;
        let newX = resizeStartObj.x, newY = resizeStartObj.y;
        let newW = resizeStartObj.width, newH = resizeStartObj.height;
        if (resizeHandle.includes('w')) { newX = resizeStartObj.x + dx; newW = resizeStartObj.width - dx; }
        else if (resizeHandle.includes('e')) { newW = resizeStartObj.width + dx; }
        if (resizeHandle.includes('n')) { newY = resizeStartObj.y + dy; newH = resizeStartObj.height - dy; }
        else if (resizeHandle.includes('s')) { newH = resizeStartObj.height + dy; }

        if (e.shiftKey) {
          newX = Math.round(newX / SNAP_SIZE) * SNAP_SIZE;
          newY = Math.round(newY / SNAP_SIZE) * SNAP_SIZE;
          newW = Math.round(newW / SNAP_SIZE) * SNAP_SIZE;
          newH = Math.round(newH / SNAP_SIZE) * SNAP_SIZE;
        }
        if (newW < MIN_SIZE) { if (resizeHandle.includes('w')) newX = resizeStartObj.x + resizeStartObj.width - MIN_SIZE; newW = MIN_SIZE; }
        if (newH < MIN_SIZE) { if (resizeHandle.includes('n')) newY = resizeStartObj.y + resizeStartObj.height - MIN_SIZE; newH = MIN_SIZE; }

        obj.x = Math.round(newX); obj.y = Math.round(newY);
        obj.width = Math.round(newW); obj.height = Math.round(newH);
        normalizeObjectDimensions(obj);
        if (obj.nodeType === 'shape_text') {
          document.getElementById('propSTX').value = obj.x;
          document.getElementById('propSTY').value = obj.y;
        } else if (obj.nodeType === 'shape_sprite') {
          document.getElementById('propSSX').value = obj.x;
          document.getElementById('propSSY').value = obj.y;
          document.getElementById('propSSW').value = obj.width;
          document.getElementById('propSSH').value = obj.height;
        } else {
          document.getElementById('propX').value = obj.x;
          document.getElementById('propY').value = obj.y;
          document.getElementById('propW').value = obj.width;
          document.getElementById('propH').value = obj.height;
        }
        if (findAllWorlds().some(w => w.node.id === obj.id)) updateWorldBoundsInfo();
        canvas.style.cursor = handleCursor(resizeHandle);
        renderScene(); return;
      }

      if (isDragging && dragTargetId) {
        const obj = gameObjects.find(o => o.id === dragTargetId);
        if (!obj) return;
        const pos = getGlobalPos(obj);
        const parentOffsetX = pos.x - obj.x, parentOffsetY = pos.y - obj.y;
        let newX = wm.x - dragOffset.x - parentOffsetX;
        let newY = wm.y - dragOffset.y - parentOffsetY;
        if (e.shiftKey) {
          newX = Math.round(newX / SNAP_SIZE) * SNAP_SIZE;
          newY = Math.round(newY / SNAP_SIZE) * SNAP_SIZE;
        }
        obj.x = Math.round(newX); obj.y = Math.round(newY);
        if (selectedObjId === obj.id) {
          if (obj.nodeType === 'shape_text') {
            document.getElementById('propSTX').value = obj.x;
            document.getElementById('propSTY').value = obj.y;
          } else if (obj.nodeType === 'shape_sprite') {
            document.getElementById('propSSX').value = obj.x;
            document.getElementById('propSSY').value = obj.y;
          } else {
            document.getElementById('propX').value = obj.x;
            document.getElementById('propY').value = obj.y;
          }
        }
        if (findAllWorlds().some(w => w.node.id === obj.id)) updateWorldBoundsInfo();
        renderScene(); return;
      }

      if (isPanning) {
        const dx = (cm.x - panStart.x) / cameraZoom;
        const dy = (cm.y - panStart.y) / cameraZoom;
        if (Math.abs(dx) > 2 || Math.abs(dy) > 2) panMoved = true;
        cameraX = panStartCamera.x - dx;
        cameraY = panStartCamera.y - dy;
        clampCamera();
        renderScene(); return;
      }

      const handleHit = hitHandle(wm.x, wm.y);
      if (handleHit) { canvas.style.cursor = handleCursor(handleHit); return; }
      const hit = hitTest(wm.x, wm.y);
      if (hit && hit.locked) canvas.style.cursor = 'not-allowed';
      else canvas.style.cursor = 'grab';
    });

    window.addEventListener('mouseup', () => {
      if (isGameMode) return;
      if (isDragging || isResizing) {
        isDragging = false; isResizing = false;
        dragTargetId = null; resizeHandle = null;
        canvas.style.cursor = 'default';
      }
      if (isPanning) {
        if (!panMoved) selectGameObject(null);
        isPanning = false; canvas.style.cursor = 'default';
      }
    });

    canvas.addEventListener('pointerdown', e => {
      if ((!isPlaying && !isGameMode) || !window.PlumeUISystem) return;
      const objects = typeof RoomSystem !== 'undefined' ? RoomSystem.visibleObjects(gameObjects) : gameObjects;
      if (window.PlumeUISystem.handlePointerDown(e, canvas, objects)) {
        e.preventDefault();
        try { canvas.setPointerCapture?.(e.pointerId); } catch (_) {}
      }
    });
    window.addEventListener('pointermove', e => {
      if ((!isPlaying && !isGameMode) || !window.PlumeUISystem) return;
      const objects = typeof RoomSystem !== 'undefined' ? RoomSystem.visibleObjects(gameObjects) : gameObjects;
      if (window.PlumeUISystem.handlePointerMove(e, canvas, objects)) renderScene();
    });
    window.addEventListener('pointerup', e => window.PlumeUISystem?.handlePointerUp(e));
    window.addEventListener('pointercancel', e => window.PlumeUISystem?.handlePointerCancel?.(e));

    function toggleGrid() {
      showGrid = !showGrid;
      document.getElementById('gridToggle').classList.toggle('active', showGrid);
      renderScene();
    }

    function togglePhysicsDebug(force) {
      if (isGameMode) return false;
      physicsDebugEnabled = typeof force === 'boolean' ? force : !physicsDebugEnabled;
      if (physicsDebugEnabled) {
        physicsDebugCandidatePairs.clear();
        physicsDebugContactPairs.clear();
      }
      const button = document.getElementById('physicsDebugToggle');
      if (button) {
        button.classList.toggle('active', physicsDebugEnabled);
        button.setAttribute('aria-pressed', physicsDebugEnabled ? 'true' : 'false');
        button.textContent = physicsDebugEnabled ? '☑ 物理除錯' : '⌗ 物理除錯';
      }
      renderScene();
      return physicsDebugEnabled;
    }

    function syncCameraZoomUI() {
      const readout = document.getElementById('cameraZoomReadout');
      const editorInput = document.getElementById('editorCameraZoom');
      const editorValue = document.getElementById('editorCameraZoomVal');
      const gameInput = document.getElementById('gameCameraZoom');
      const gameValue = document.getElementById('gameCameraZoomVal');
      if (readout) readout.textContent = `${Math.round(cameraZoom * 100)}%`;
      if (editorInput) editorInput.value = editorCameraZoom;
      if (editorValue) editorValue.textContent = `${Math.round(editorCameraZoom * 100)}%`;
      if (gameInput) gameInput.value = gameCameraZoom;
      if (gameValue) gameValue.textContent = `${Math.round(gameCameraZoom * 100)}%`;
    }
    function applyCameraZoom(nextZoom, persist = !isPlaying) {
      const oldZoom = cameraZoom;
      const newZoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, Number(nextZoom) || 1));
      if (Math.abs(newZoom - oldZoom) < 0.0001) {
        if (persist && !isPlaying) editorCameraZoom = newZoom;
        syncCameraZoomUI();
        return;
      }
      const centerX = cameraX + (GAME_LOGICAL_WIDTH / 2) / oldZoom;
      const centerY = cameraY + (GAME_LOGICAL_HEIGHT / 2) / oldZoom;
      cameraZoom = newZoom;
      cameraX = centerX - (GAME_LOGICAL_WIDTH / 2) / newZoom;
      cameraY = centerY - (GAME_LOGICAL_HEIGHT / 2) / newZoom;
      if (persist && !isPlaying) { editorCameraZoom = newZoom; markProjectDirty(); }
      else if (isPlaying) { gameCameraZoom = newZoom; markProjectDirty(); }
      clampCamera(); syncCameraZoomUI(); renderScene();
    }
    function adjustCameraZoom(factor) { applyCameraZoom(cameraZoom * Number(factor || 1), !isPlaying); }
    function updateEditorCameraZoom() {
      const input = document.getElementById('editorCameraZoom');
      const next = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, parseFloat(input?.value) || 1));
      applyCameraZoom(next, true);
    }
    function updateGameCameraZoom() {
      const input = document.getElementById('gameCameraZoom');
      gameCameraZoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, parseFloat(input?.value) || 1));
      syncCameraZoomUI(); markProjectDirty();
      if (isPlaying) applyCameraZoom(gameCameraZoom, false);
    }
    function resetGameCameraZoom() {
      gameCameraZoom = 1;
      syncCameraZoomUI(); markProjectDirty();
      if (isPlaying) applyCameraZoom(1, false);
    }
    function toggleCameraPanel() {
      document.getElementById('cameraPanel')?.classList.toggle('open');
      document.getElementById('lightingPanel')?.classList.remove('open');
      document.getElementById('screenEffectsPanel')?.classList.remove('open');
    }
    function resetCamera() {
      cameraX = 0; cameraY = 0;
      if (isPlaying) { gameCameraZoom = 1; cameraZoom = 1; }
      else { editorCameraZoom = 1; cameraZoom = 1; }
      clampCamera(); syncCameraZoomUI(); markProjectDirty(); renderScene();
    }

    function normalizeObjectDimensions(obj) {
      if (!obj || typeof obj !== 'object') return;
      if (!Number.isFinite(obj.width)) obj.width = MIN_SIZE;
      if (!Number.isFinite(obj.height)) obj.height = MIN_SIZE;
      obj.width = Math.max(MIN_SIZE, obj.width);
      obj.height = Math.max(MIN_SIZE, obj.height);
    }

    function saveSnapshot() {
      playRoomSnapshot = typeof RoomSystem !== 'undefined' ? { rooms: RoomSystem.serialize(), activeRoomId: RoomSystem.activeRoomId() } : null;
      playRenderSettingsSnapshot = { ...renderSettings };
      // Snapshot only runtime-resettable state; do not share mutable Set/runtime
      // objects with the live scene while Play mode is mutating them.
      playSnapshot = gameObjects.map(obj => ({
        ...obj,
        runtime: { onUpdate: null, error: null },
        _touchingWorld: false,
        _touchingWall: false,
        _touchingWallNames: new Set(),
        _particles: obj.nodeType === 'particle' ? [] : obj._particles,
        _wasTriggered: false,
        _previousParticleContactSets: Object.create(null),
        _lastEmitTime: 0,
        _emitStartTime: undefined,
        _wasPressed: false,
        _activeUntil: 0,
        _lastTriggerTime: 0,
        _imgEl: null,
        _videoEl: null
      }));
    }

    function restoreSnapshot() {
      if (!playSnapshot) return;
      gameObjects.forEach(obj => {
        if (obj.nodeType === 'appearance' && obj._videoEl) {
          try { obj._videoEl.pause(); } catch(e){}
        }
      });
      gameObjects = playSnapshot.map(obj => {
        const newObj = { ...obj };
        if (newObj.nodeType === 'appearance') {
          newObj._wasPressed = false;
          newObj._activeUntil = 0;
          newObj._lastTriggerTime = 0;
          newObj._imgEl = null;
          newObj._videoEl = null;
        }
        if (newObj.nodeType === 'particle') {
          newObj._particles = [];
          newObj._wasTriggered = false;
          newObj._previousParticleContactSets = Object.create(null);
          newObj._lastEmitTime = 0;
          newObj._emitStartTime = undefined;
        }
        if (newObj.nodeType === 'shape_sprite') {
          newObj._imgEl = null;
        }
        newObj._touchingWorld = false;
        newObj._touchingWall = false;
        newObj._touchingWallNames = new Set();
        return newObj;
      });
      rebuildObjectIndex();
      if (playRenderSettingsSnapshot) { renderSettings = PlumeLighting.normalizeSettings(playRenderSettingsSnapshot); syncLightingUI(); }
      if (playRoomSnapshot && typeof RoomSystem !== 'undefined') {
        RoomSystem.load(playRoomSnapshot.rooms, playRoomSnapshot.activeRoomId);
        RoomSystem.syncSelector();
      }
      gameObjects.forEach(obj => compileScript(obj));
      refreshHierarchy();
      if (selectedObjId && !gameObjects.find(o => o.id === selectedObjId)) {
        selectedObjId = null; selectGameObject(null);
      } else {
        const current = findObject(selectedObjId);
        if (current) selectGameObject(current.id);
      }
    }

    function isSubAppearance(app) {
      if (!app || app.nodeType !== 'appearance') return false;
      if (!app.parentId) return false;
      const parent = findObject(app.parentId);
      return !!(parent && parent.nodeType === 'appearance');
    }

    function getActiveSubAppearance(app, now) {
      const children = getChildren(app.id).filter(c => c.nodeType === 'appearance');
      if (children.length === 0) return null;

      let best = null, bestTime = -1;
      for (const child of children) {
        if (!child.appKey) continue;
        if (child._activeUntil > now && (child._lastTriggerTime || 0) > bestTime) {
          bestTime = child._lastTriggerTime;
          best = child;
        }
      }
      if (best) {
        const deeper = getActiveSubAppearance(best, now);
        return deeper || best;
      }
      return null;
    }

    function getAppearanceMedia(app) {
      if (!app.srcData) return null;
      if (app.srcType === 'video') {
        if (!app._videoEl) {
          app._videoEl = document.createElement('video');
          app._videoEl.src = app.srcData;
          app._videoEl.playsInline = true;
          app._videoEl.muted = true;
        }

        const now = performance.now();
        const isDefault = !app.appKey;
        const isActive = isDefault || (app._activeUntil > now);

        if (!isPlaying || !isActive) {
          if (!app._videoEl.paused) {
            try { app._videoEl.pause(); } catch(e){}
          }
          app._videoEl.muted = true;
        } else {
          app._videoEl.loop = isSubAppearance(app) ? false : (app.appDuration === 0);
          if (app._videoEl.paused) app._videoEl.play().catch(()=>{});

          const shouldHaveSound = app.videoSound && audioUnlocked;
          if (shouldHaveSound) {
            if (app._videoEl.muted) app._videoEl.muted = false;
            const vol = Math.max(0, Math.min(1, app.videoVolume ?? 1));
            if (Math.abs(app._videoEl.volume - vol) > 0.01) app._videoEl.volume = vol;
          } else {
            if (!app._videoEl.muted) app._videoEl.muted = true;
          }
        }

        if (app._videoEl.readyState >= 2) return app._videoEl;
        return null;
      } else {
        if (!app._imgEl) {
          app._imgEl = new Image();
          app._imgEl.src = app.srcData;
        }
        if (app._imgEl.complete && app._imgEl.naturalWidth > 0) return app._imgEl;
        return null;
      }
    }

    function updateAppearances(objectList = null) {
      const now = performance.now();
      const activeObjects = Array.isArray(objectList) ? objectList :
        (typeof RoomSystem !== 'undefined' ? RoomSystem.visibleObjects(gameObjects) : gameObjects);
      activeObjects.forEach(obj => {
        if (obj.nodeType !== 'appearance') return;
        if (!obj.appKey) return;
        const key = obj.appKey;
        const keyClaimed = typeof PlumeComponentSystem !== 'undefined' && PlumeComponentSystem.isKeyClaimed(obj.parentId, key);
        const isPressed = !keyClaimed && (keys[key] || keys[key.toLowerCase()] || keys[key.toUpperCase()]);

        if (isPressed && !obj._wasPressed) {
          if (obj.appDuration > 0) {
            obj._activeUntil = now + obj.appDuration * 1000;
          } else {
            obj._activeUntil = Infinity;
          }
          obj._lastTriggerTime = now;
          if (obj.srcType === 'video' && obj._videoEl) {
            try { obj._videoEl.currentTime = 0; } catch(e){}
          }
        }
        obj._wasPressed = isPressed;

        if (obj.srcType === 'video' && obj._videoEl) {
          if (isSubAppearance(obj) && obj._videoEl.ended) {
            obj._activeUntil = 0;
            obj._lastTriggerTime = 0;
          }

          const hasExpired = obj._activeUntil &&
                             obj._activeUntil !== Infinity &&
                             obj._activeUntil <= now;
          if (hasExpired && !obj._videoEl.paused) {
            try { obj._videoEl.pause(); } catch(e){}
            obj._videoEl.muted = true;
          }
        }
      });
    }

    function getActiveAppearance(parentObj) {
      const apps = getChildren(parentObj.id).filter(c => c.nodeType === 'appearance');
      if (apps.length === 0) return null;
      const now = performance.now();

      let best = null, bestTime = -1;
      for (const app of apps) {
        if (!app.appKey) continue;
        if (app._activeUntil > now && (app._lastTriggerTime || 0) > bestTime) {
          bestTime = app._lastTriggerTime;
          best = app;
        }
      }

      if (best) {
        const sub = getActiveSubAppearance(best, now);
        return sub || best;
      }

      const defaultApp = apps.find(a => !a.appKey);
      if (defaultApp) {
        const sub = getActiveSubAppearance(defaultApp, now);
        return sub || defaultApp;
      }
      return null;
    }

    // ⭐ spawnParticles：支援 particleOrigin 'center' / 'custom'
    function spawnParticles(emitter) {
      const parent = findObject(emitter.parentId);
      if (!parent) return;
      const parentPos = getGlobalPos(parent);

      let cx, cy;
      if (emitter.particleOrigin === 'custom') {
        cx = parentPos.x + (emitter.particleOriginX || 0);
        cy = parentPos.y + (emitter.particleOriginY || 0);
      } else {
        cx = parentPos.x + parent.width / 2;
        cy = parentPos.y + parent.height / 2;
      }

      for (let i = 0; i < emitter.particleCount; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = emitter.particleSpeed * (0.35 + Math.random() * 1.2);
        emitter._particles.push({
          x: cx,
          y: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life: emitter.particleLifetime,
          maxLife: emitter.particleLifetime,
          size: emitter.particleSize * (0.7 + Math.random() * 0.6)
        });
      }
    }

    function updateParticles(delta, objectList = null) {
      const activeObjects = Array.isArray(objectList) ? objectList :
        (typeof RoomSystem !== 'undefined' ? RoomSystem.visibleObjects(gameObjects) : gameObjects);
      activeObjects.forEach(obj => {
        if (obj.nodeType !== 'particle') return;
        const parent = findObject(obj.parentId);
        if (!parent) return;

        const trig = checkParticleTrigger(obj, parent);

        if (obj.particleMode === 'burst') {
          if (trig.entered) spawnParticles(obj);
          obj._wasTriggered = trig.fired;
        } else if (obj.particleMode === 'continuous') {
          let isActive = false;
          if (trig.trigger.type === 'none') {
            isActive = true;
            if (obj._emitStartTime === undefined) obj._emitStartTime = performance.now();
          } else {
            if (trig.fired && !obj._wasTriggered) obj._emitStartTime = performance.now();
            obj._wasTriggered = trig.fired;
            if (obj._emitStartTime !== undefined) isActive = true;
          }

          if (isActive && trig.trigger.duration > 0 && obj._emitStartTime !== undefined) {
            const elapsed = (performance.now() - obj._emitStartTime) / 1000;
            if (elapsed >= trig.trigger.duration) {
              isActive = false;
              obj._emitStartTime = undefined;
            }
          }

          if (isActive) {
            obj._lastEmitTime = (obj._lastEmitTime || 0) + delta;
            if (obj._lastEmitTime >= (obj.particleInterval || 0.5)) {
              obj._lastEmitTime = 0;
              spawnParticles(obj);
            }
          }
        }

        const gravChild = getChildren(obj.id).find(o => o.nodeType === 'gravity');
        const g = gravChild ? (gravChild.gravity || 700) : 0;

        for (let i = obj._particles.length - 1; i >= 0; i--) {
          const p = obj._particles[i];
          if (g !== 0) p.vy += g * delta;
          p.x += p.vx * delta;
          p.y += p.vy * delta;
          p.life -= delta;
          if (p.life <= 0) obj._particles.splice(i, 1);
        }
      });
    }

    function processNodeBehaviors(delta, simulationRoomId = null) {
      const boundRect = getBoundRect();
      const allVisibleObjects = typeof RoomSystem !== 'undefined' ? RoomSystem.visibleObjects(gameObjects) : gameObjects;
      const worldSimulationScope = !!window.PlumeWorldStreaming?.isInSimulationScope?.();
      const contactScope = simulationRoomId != null ? 'room:' + String(simulationRoomId) : (worldSimulationScope ? 'world-streaming' : 'active');
      window.PlumeContactEvents?.beginStep();
      window.PlumeContactEvents?.beginContacts(contactScope);
      if (physicsDebugEnabled && !simulationRoomId && !worldSimulationScope) {
        physicsDebugCandidatePairs.clear();
        physicsDebugContactPairs.clear();
      }
      if (window.PlumeUISystem && !worldSimulationScope) PlumeUISystem.tick(allVisibleObjects, delta, !!(isPlaying || isGameMode));
      const sceneObjects = allVisibleObjects.filter(obj => !window.PlumeUISystem?.isUIObject(obj));
      const scopedObjects = window.PlumeWorldStreaming?.filterSimulationObjects?.(sceneObjects) || sceneObjects;
      const priorityScope = simulationRoomId || (typeof RoomSystem !== 'undefined' ? RoomSystem.activeRoomId() : 'project');
      if (typeof PlumePriority !== 'undefined') PlumePriority.beginFrame(gameObjects, priorityScope);
      if (typeof PlumeComponentSystem !== 'undefined') PlumeComponentSystem.prepareKeyClaims?.();
      if (typeof PlumeLowCode !== 'undefined' && !worldSimulationScope && !(typeof RoomSystem !== 'undefined' && RoomSystem.isInactiveTick())) {
        if (typeof PlumePriority !== 'undefined') PlumePriority.withSource('底層代碼', () => PlumeLowCode.tick());
        else PlumeLowCode.tick();
      }
      if (typeof PlumeComponentSystem !== 'undefined') {
        if (typeof PlumePriority !== 'undefined') PlumePriority.withSource('組件', () => PlumeComponentSystem.tick(delta));
        else PlumeComponentSystem.tick(delta);
      }
      worldWidth = boundRect.width;
      worldHeight = boundRect.height;

      scopedObjects.forEach(obj => {
        obj._contactMoveIntent = { x: 0, y: 0 };
        obj._touchingWorld = false;
        obj._touchingWall = false;
        obj._touchingWallContacts = new Map();
        obj._touchingWorldSides = new Set();
        if (!obj._touchingWallNames) obj._touchingWallNames = new Set();
        else obj._touchingWallNames.clear();
      });

      if (!worldSimulationScope) {
        const cam = findCameraFollow();
        if (cam) {
          const pos = getGlobalPos(cam.target);
          const offX = parseFloat(cam.comp.cameraOffsetX) || 0;
          const offY = parseFloat(cam.comp.cameraOffsetY) || 0;
          cameraZoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, gameCameraZoom * (Number(cam.comp.cameraZoomMultiplier) || 1)));
          const viewW = GAME_LOGICAL_WIDTH / cameraZoom;
          const viewH = GAME_LOGICAL_HEIGHT / cameraZoom;
          cameraX = pos.x + cam.target.width / 2 - viewW / 2 + offX;
          cameraY = pos.y + cam.target.height / 2 - viewH / 2 + offY;
          clampCamera();
        } else { cameraZoom = gameCameraZoom; cameraX = 0; cameraY = 0; }
      }

      if (typeof PlumePriority !== 'undefined') PlumePriority.withSource('組件', () => updateAppearances(scopedObjects));
      else updateAppearances(scopedObjects);

      const runComponentLayer = () => {
        scopedObjects.forEach(obj => {
          if (obj.runtime?.serverAuthoritative) {
            // A Colyseus authoritative room owns this Player's position; do not predict movement locally.
            obj._contactMoveIntent = { x: 0, y: 0 };
            obj.vx = 0;
            obj.vy = 0;
            return;
          }
          const children = getChildren(obj.id);
          const wasdComp = children.find(c => c.nodeType === 'wasd');
          if (wasdComp) {
            const speed = wasdComp.speed || 200;
            const hasGravity = children.some(c => c.nodeType === 'gravity');
            const hasJump = children.some(c => c.nodeType === 'jump');
            const platformMode = hasGravity || hasJump;
            const rightPressed = !PlumeComponentSystem.isKeyClaimed(obj.id, wasdComp.moveRight || 'D') && Input.isAnyPressed(wasdComp.moveRight || 'D');
            const leftPressed = !PlumeComponentSystem.isKeyClaimed(obj.id, wasdComp.moveLeft || 'A') && Input.isAnyPressed(wasdComp.moveLeft || 'A');
            const moveX = rightPressed ? 1 : leftPressed ? -1 : 0;
            obj._contactMoveIntent = { x: moveX * speed, y: 0 };
            if (rightPressed) obj.vx = speed;
            else if (leftPressed) obj.vx = -speed;
            else obj.vx = 0;
            if (!platformMode) {
              const downPressed = !PlumeComponentSystem.isKeyClaimed(obj.id, wasdComp.moveDown || 'S') && Input.isAnyPressed(wasdComp.moveDown || 'S');
              const upPressed = !PlumeComponentSystem.isKeyClaimed(obj.id, wasdComp.moveUp || 'W') && Input.isAnyPressed(wasdComp.moveUp || 'W');
              const moveY = downPressed ? 1 : upPressed ? -1 : 0;
              obj._contactMoveIntent.y = moveY * speed;
              if (downPressed) obj.vy = speed;
              else if (upPressed) obj.vy = -speed;
              else obj.vy = 0;
            }
          }
        });

        scopedObjects.forEach(obj => {
          if (obj.runtime?.serverAuthoritative) return;
          const children = getChildren(obj.id);
          const gravComp = children.find(c => c.nodeType === 'gravity');
          if (gravComp) {
            const g = PlumeComponentSystem.gravityFor(obj, gravComp);
            obj.vy = (obj.vy || 0) + g * delta;
            if (obj.vy > 900) obj.vy = 900;
          }
        });

        scopedObjects.forEach(obj => {
          if (obj.runtime?.serverAuthoritative) { obj._prevJumpPressed = false; return; }
          const children = getChildren(obj.id);
          const jumpComp = children.find(c => c.nodeType === 'jump');
          if (jumpComp) {
            const force = jumpComp.jumpForce || 350;
            const jumpKeys = String(jumpComp.jumpKeys || 'Space,W,ArrowUp').split(',').map(k => k.trim());
            const jumpPressed = jumpKeys.some(k => !PlumeComponentSystem.isKeyClaimed(obj.id, k) && Input.isKeyPressed(k));
            if (jumpPressed && !obj._prevJumpPressed && obj.isGrounded) {
              const gravityComponent = children.find(c => c.nodeType === 'gravity');
              const gravityDirection = gravityComponent ? PlumeComponentSystem.gravityFor(obj, gravityComponent) : 700;
              obj.vy = gravityDirection >= 0 ? -force : force;
              obj.isGrounded = false;
            }
            obj._prevJumpPressed = jumpPressed;
          } else { obj._prevJumpPressed = false; }
        });

        scopedObjects.forEach(obj => {
          if (obj.runtime?.serverAuthoritative) return;
          const children = getChildren(obj.id);
          const hasPhysics = children.some(c => c.nodeType === 'gravity' || c.nodeType === 'wasd');
          if (hasPhysics) {
            const vx = Number(obj.vx) || 0, vy = Number(obj.vy) || 0;
            if (vx !== 0) obj.x += vx * delta;
            if (vy !== 0) obj.y += vy * delta;
          }
        });
      };
      if (typeof PlumePriority !== 'undefined') PlumePriority.withSource('組件', runComponentLayer);
      else runComponentLayer();

      const runScriptLayer = () => scopedObjects.forEach(obj => {
        if (obj.runtime && obj.runtime.onUpdate) {
          try {
            obj.runtime.onUpdate.call(obj, obj, delta, inputForNode(obj.id), canvas, log, gameObjects, window.PlumePhysics);
          } catch (e) {
            if (!obj.runtime.error) {
              obj.runtime.error = e.message;
              log(`[${obj.name}] 腳本執行錯誤: ${e.message}`, 'error');
              refreshHierarchy();
            }
          }
        }
        // Lifecycle hooks are independent: an object may use fixed updates without a general onUpdate script.
        invokeScriptHook(obj, 'onFixedUpdate', delta);
      });
      if (typeof PlumePriority !== 'undefined') PlumePriority.withSource('JS', runScriptLayer);
      else runScriptLayer();

      // 依序暫存各層寫入；提交時由優先級系統選出最高層，低層衝突寫入不會生效。
      if (typeof PlumeCommands !== 'undefined') {
        if (typeof PlumePriority !== 'undefined') PlumePriority.withSource('指令', () => PlumeCommands.tick(delta));
        else PlumeCommands.tick(delta);
      }
      if ((!simulationRoomId || worldSimulationScope) && window.PlumeEngineSuite) window.PlumeEngineSuite.tick(delta, scopedObjects, !!(isPlaying || isGameMode));
      const runCollisionLayer = () => {
      const COLLISION_CONTACT_TOLERANCE = 0.25;
      const collidables = [];
      scopedObjects.forEach(obj => {
        // This first server-authority phase only owns position integration; local collision resolution must not rewrite it.
        if (obj.runtime?.serverAuthoritative || obj.objectType === 'Trigger') return;
        const children = getChildren(obj.id);
        const isSolidCollider = c => !c.isTrigger && (c.nodeType === 'wall_collider' || c.nodeType === 'char_collider' || c.nodeType === 'box_collider');
        const hasCollider = children.some(isSolidCollider);
        if (!hasCollider) return;
        const rigidBody = children.find(c => c.nodeType === 'rigid_body');
        const collider = children.find(isSolidCollider);
        const isDynamic = children.some(c => c.nodeType === 'gravity' || c.nodeType === 'wasd' || c.nodeType === 'bounce') || (!!rigidBody && rigidBody.bodyType !== 'static' && rigidBody.enabled !== false);
        const hasWallCollider = children.some(c => !c.isTrigger && (c.nodeType === 'wall_collider' || c.nodeType === 'box_collider'));
        const gravityComponent = children.find(c => c.nodeType === 'gravity');
        const physicsSettings = window.PlumeEngineSuite?.settings?.physics || { gravityX: 0, gravityY: 700 };
        const gravity = gravityComponent
          ? { x: 0, y: PlumeComponentSystem.gravityFor(obj, gravityComponent) }
          : (rigidBody && rigidBody.bodyType !== 'static' && rigidBody.enabled !== false
            ? { x: (Number(physicsSettings.gravityX) || 0) * (Number(rigidBody.gravityScale) || 0), y: (Number(physicsSettings.gravityY) || 0) * (Number(rigidBody.gravityScale) || 0) }
            : { x: 0, y: 0 });
        collidables.push({ obj, isDynamic, hasWallCollider, collider, rigidBody, mass: Math.max(0.01, Number(rigidBody?.mass) || 1), gravity });
      });

      collidables.forEach(c => { c.obj.isGrounded = false; });

      window.PlumeEngineSuite?.resetCollisionStats?.();
      for (let iter = 0; iter < 2; iter++) {
        const pairList = window.PlumeEngineSuite?.buildCollisionPairs
          ? window.PlumeEngineSuite.buildCollisionPairs(collidables, entry => {
              // Broadphase must enclose the exact polygon passed to SAT, not just
              // the parent object's rectangle. Custom/detail colliders can extend
              // outside the object's nominal width and height.
              const polygon = getCollisionPolygon(entry.obj, { solidOnly: true });
              const polygonBounds = window.PlumeShapeGeometry?.bounds(polygon);
              if (polygonBounds) return {
                x: polygonBounds.x - COLLISION_CONTACT_TOLERANCE,
                y: polygonBounds.y - COLLISION_CONTACT_TOLERANCE,
                width: polygonBounds.width + COLLISION_CONTACT_TOLERANCE * 2,
                height: polygonBounds.height + COLLISION_CONTACT_TOLERANCE * 2
              };
              const position = getGlobalPos(entry.obj);
              return {
                x: position.x - COLLISION_CONTACT_TOLERANCE,
                y: position.y - COLLISION_CONTACT_TOLERANCE,
                width: entry.obj.width + COLLISION_CONTACT_TOLERANCE * 2,
                height: entry.obj.height + COLLISION_CONTACT_TOLERANCE * 2
              };
            })
          : collidables.flatMap((_, i) => collidables.slice(i + 1).map((__, offset) => [i, i + 1 + offset]));
        let satTests = 0;
        for (const [i, j] of pairList) {
          const A = collidables[i], B = collidables[j];
          if (A.obj.parentId === B.obj.id || B.obj.parentId === A.obj.id) continue;
          if (window.PlumeCollisionFilter && !window.PlumeCollisionFilter.canCollide(A.collider, B.collider)) continue;
          if (!A.isDynamic && !B.isDynamic) continue;
          let moveA, moveB;
          if (A.isDynamic && B.isDynamic) { moveA = 0.5; moveB = 0.5; }
          else if (A.isDynamic) { moveA = 1; moveB = 0; }
          else { moveA = 0; moveB = 1; }
          if (physicsDebugEnabled) recordPhysicsDebugPair(physicsDebugCandidatePairs, A.obj.id, B.obj.id);
          const polyA = getCollisionPolygon(A.obj, { solidOnly: true });
          const polyB = getCollisionPolygon(B.obj, { solidOnly: true });
          satTests++;
          const hit = window.PlumeShapeGeometry?.sat(polyA, polyB, { contactTolerance: COLLISION_CONTACT_TOLERANCE });
          if (!hit) continue;
          window.PlumeContactEvents?.record({
            aId: A.obj.id, bId: B.obj.id,
            aName: A.obj.name, bName: B.obj.name,
            source: 'physics', wallContact: !!(A.hasWallCollider || B.hasWallCollider),
            normal: { x: hit.axis.x, y: hit.axis.y }, depth: hit.depth
          }, contactScope);
          if (physicsDebugEnabled) recordPhysicsDebugPair(physicsDebugContactPairs, A.obj.id, B.obj.id);
          if (B.hasWallCollider) {
            A.obj._touchingWall = true;
            if (!A.obj._touchingWallNames) A.obj._touchingWallNames = new Set();
            A.obj._touchingWallNames.add(B.obj.name);
            if (!(A.obj._touchingWallContacts instanceof Map)) A.obj._touchingWallContacts = new Map();
            A.obj._touchingWallContacts.set(String(B.obj.id), String(B.obj.name || ''));
          }
          if (A.hasWallCollider) {
            B.obj._touchingWall = true;
            if (!B.obj._touchingWallNames) B.obj._touchingWallNames = new Set();
            B.obj._touchingWallNames.add(A.obj.name);
            if (!(B.obj._touchingWallContacts instanceof Map)) B.obj._touchingWallContacts = new Map();
            B.obj._touchingWallContacts.set(String(A.obj.id), String(A.obj.name || ''));
          }
          const dx = hit.axis.x * hit.depth, dy = hit.axis.y * hit.depth;
          A.obj.x -= dx * moveA; A.obj.y -= dy * moveA;
          B.obj.x += dx * moveB; B.obj.y += dy * moveB;
          if (hit.axis.y > 0.32 && moveA > 0) A.obj.isGrounded = true;
          if (hit.axis.y < -0.32 && moveB > 0) B.obj.isGrounded = true;
          if (window.PlumeContactPhysics) {
            window.PlumeContactPhysics.resolveContactVelocity(A.obj, B.obj, hit.axis, {
              dynamicA: A.isDynamic, dynamicB: B.isDynamic, massA: A.mass, massB: B.mass,
              frictionA: A.collider?.friction, frictionB: B.collider?.friction,
              restitution: Math.max(Number(A.rigidBody?.restitution) || 0, Number(B.rigidBody?.restitution) || 0),
              gravityA: A.gravity, gravityB: B.gravity, delta,
              intentA: A.obj._contactMoveIntent, intentB: B.obj._contactMoveIntent
            });
          } else if (Math.abs(hit.axis.x) > Math.abs(hit.axis.y)) {
            if (moveA > 0) A.obj.vx = 0;
            if (moveB > 0) B.obj.vx = 0;
          } else if (hit.axis.y > 0) {
            if (moveA > 0) { A.obj.vy = Math.min(0, A.obj.vy); A.obj.isGrounded = true; }
            if (moveB > 0) B.obj.vy = Math.max(0, B.obj.vy);
          } else {
            if (moveA > 0) A.obj.vy = Math.max(0, A.obj.vy);
            if (moveB > 0) { B.obj.vy = Math.min(0, B.obj.vy); B.obj.isGrounded = true; }
          }
        }
        window.PlumeEngineSuite?.recordCollisionPass?.(pairList.length, satTests);
      }

      if (!worldSimulationScope) {
      const bx1 = boundRect.x;
      const by1 = boundRect.y;
      const bx2 = boundRect.x + boundRect.width;
      const by2 = boundRect.y + boundRect.height;

      scopedObjects.forEach(obj => {
        const children = getChildren(obj.id);
        const hasPhysics = children.some(c => c.nodeType === 'gravity' || c.nodeType === 'wasd') || children.some(c => c.nodeType === 'rigid_body' && c.bodyType !== 'static' && c.enabled !== false);
        if (!hasPhysics) return;
        const hasBounce = children.some(c => c.nodeType === 'bounce');
        const bounceComp = children.find(c => c.nodeType === 'bounce');
        const worldCollider = children.find(c => ['wall_collider', 'char_collider', 'box_collider'].includes(c.nodeType)) || obj;
        const worldBoundsFilter = { nodeType: 'world_bounds', collisionLayer: 'Environment', collisionMask: 'All' };
        if (window.PlumeCollisionFilter && !window.PlumeCollisionFilter.canCollide(worldCollider, worldBoundsFilter)) return;

        const gpos = getGlobalPos(obj);
        let gx = gpos.x, gy = gpos.y;
        let touched = false;
        const worldSides = new Set();

        if (hasBounce) {
          if (gx < bx1) { gx = bx1; obj.vx = Math.abs(obj.vx || 0) || (bounceComp.speedX || 100); touched = true; worldSides.add('left'); }
          else if (gx + obj.width > bx2) { gx = bx2 - obj.width; obj.vx = -(Math.abs(obj.vx || 0) || (bounceComp.speedX || 100)); touched = true; worldSides.add('right'); }
          if (gy < by1) { gy = by1; obj.vy = Math.abs(obj.vy || 0) || (bounceComp.speedY || 0); touched = true; worldSides.add('top'); }
          else if (gy + obj.height > by2) { gy = by2 - obj.height; obj.vy = -(Math.abs(obj.vy || 0) || (bounceComp.speedY || 0)); touched = true; worldSides.add('bottom'); }
        } else {
          if (gx < bx1) { gx = bx1; obj.vx = 0; touched = true; worldSides.add('left'); }
          else if (gx + obj.width > bx2) { gx = bx2 - obj.width; obj.vx = 0; touched = true; worldSides.add('right'); }
          if (gy < by1) { gy = by1; obj.vy = 0; touched = true; worldSides.add('top'); }
          else if (gy + obj.height > by2) {
            gy = by2 - obj.height; obj.vy = 0; obj.isGrounded = true; touched = true; worldSides.add('bottom');
          }
        }

        if (touched) {
          obj._touchingWorld = true;
          obj._touchingWorldSides = worldSides;
          obj.x += (gx - gpos.x);
          obj.y += (gy - gpos.y);
        }
      });
      }

      };
      if (typeof PlumePriority !== 'undefined') PlumePriority.withSource('組件', runCollisionLayer);
      else runCollisionLayer();
      if (typeof PlumePriority !== 'undefined') PlumePriority.commitFrame();
      if ((!simulationRoomId || worldSimulationScope) && window.PlumeEngineSuite) {
        const collisionObjects = worldSimulationScope ? scopedObjects : allVisibleObjects;
        window.PlumeEngineSuite.resolveTilemapCollisions(scopedObjects, collisionObjects);
        if (physicsDebugEnabled) {
          scopedObjects.forEach(object => {
            if (!(object._touchingWallContacts instanceof Map)) return;
            object._touchingWallContacts.forEach((name, otherId) => recordPhysicsDebugPair(physicsDebugContactPairs, object.id, otherId));
          });
        }
        window.PlumeEngineSuite.afterPhysics(collisionObjects);
      }
      recordTriggerColliderContacts(scopedObjects, contactScope);

      scopedObjects.forEach(object => {
        if (object._touchingWallContacts instanceof Map) {
          object._touchingWallContacts.forEach((name, otherId) => {
            const other = findObject(otherId);
            if (other?.nodeType !== 'tilemap') return;
            window.PlumeContactEvents?.record({
              aId: object.id, bId: other.id,
              aName: object.name, bName: name || other.name,
              source: 'tilemap', wallContact: true
            }, contactScope);
          });
        }
        if (object._touchingWorldSides instanceof Set) {
          object._touchingWorldSides.forEach(side => {
            window.PlumeContactEvents?.record({
              aId: object.id, bId: 'world:' + side,
              aName: object.name, bName: 'World ' + side,
              source: 'world', side, wallContact: true
            }, contactScope);
          });
        }
      });
      window.PlumeContactEvents?.endContacts(contactScope);
      if (!worldSimulationScope && typeof RoomSystem !== 'undefined') RoomSystem.checkPortals();
      updateParticles(delta, scopedObjects);
    }

    function renderScene() {
      syncCanvasLayers();
      const visibleObjects = typeof RoomSystem !== 'undefined' ? RoomSystem.visibleObjects(gameObjects) : gameObjects;
      window.PlumeWorldStreaming?.prepareBlurredSnapshots?.();
      const drawableObjects = visibleObjects.filter(obj =>
        !window.PlumeUISystem?.isUIObject(obj) && !window.PlumeWorldStreaming?.isBlurredObject?.(obj)
      );
      const worldObjects = drawableObjects.sort((a, b) => (Number(a.renderLayer) || 0) - (Number(b.renderLayer) || 0));
      const renderScaleX = canvas.width / GAME_LOGICAL_WIDTH;
      const renderScaleY = canvas.height / GAME_LOGICAL_HEIGHT;
      ctx.setTransform(renderScaleX, 0, 0, renderScaleY, 0, 0);
      ctx.fillStyle = '#121212';
      ctx.fillRect(0, 0, GAME_LOGICAL_WIDTH, GAME_LOGICAL_HEIGHT);

      ctx.save();
      ctx.scale(cameraZoom, cameraZoom);

      const viewW = GAME_LOGICAL_WIDTH / cameraZoom;
      const viewH = GAME_LOGICAL_HEIGHT / cameraZoom;

      if (showGrid && !isPlaying && !isGameMode) {
        ctx.strokeStyle = 'rgba(255,255,255,0.05)';
        ctx.lineWidth = 1 / cameraZoom;
        const worldRight = cameraX + viewW;
        const worldBottom = cameraY + viewH;
        const firstX = Math.floor(cameraX / GRID_SIZE) * GRID_SIZE;
        const firstY = Math.floor(cameraY / GRID_SIZE) * GRID_SIZE;
        for (let wx = firstX; wx <= worldRight; wx += GRID_SIZE) {
          const sx = wx - cameraX;
          ctx.beginPath(); ctx.moveTo(sx, 0); ctx.lineTo(sx, viewH); ctx.stroke();
        }
        for (let wy = firstY; wy <= worldBottom; wy += GRID_SIZE) {
          const sy = wy - cameraY;
          ctx.beginPath(); ctx.moveTo(0, sy); ctx.lineTo(viewW, sy); ctx.stroke();
        }
      }
      if (window.PlumeEngineSuite) window.PlumeEngineSuite.renderTilemaps(ctx, drawableObjects, cameraX, cameraY, !isPlaying && !isGameMode);

      worldObjects.forEach(obj => {
        if (!obj.visible || obj.nodeType === 'light_point') return;
        const visualTypes = ['rect','shape_rect','shape_text','shape_sprite'];
        if (!visualTypes.includes(obj.nodeType)) return;
        const pos = getGlobalPos(obj);
        const sx = pos.x - cameraX;
        const sy = pos.y - cameraY;
        if (sx + obj.width < 0 || sy + obj.height < 0 || sx > viewW || sy > viewH) return;

        const detailShapes = (obj.nodeType === 'rect' || obj.nodeType === 'shape_rect') && Array.isArray(obj.detailShapes) ? obj.detailShapes : null;
        if (detailShapes && detailShapes.length) {
          ctx.save();
          detailShapes.forEach(shape => {
            const x=sx+(Number(shape.x)||0), y=sy+(Number(shape.y)||0);
            const w=Math.max(1,Number(shape.width)||1), h=Math.max(1,Number(shape.height)||1);
            const shapeType=['circle','triangle'].includes(shape.type)?shape.type:'rect';
            const material=PlumeLighting.normalizeMaterial(shape.material || obj.material);
            const needsEffect=['mirror','metal','glass','frosted'].includes(material.model);
            const snapshot=needsEffect ? PlumeMaterialRenderer.capture(canvas) : null;
            ctx.save();
            PlumeLighting.applyMaterial(ctx,{material});
            let drewAppearance=false;
            if (shape.appearanceData) drewAppearance=PlumeMaterialRenderer.drawPrimitiveAppearance(ctx,shape,x,y,w,h,shapeType);
            if (!drewAppearance) {
              ctx.fillStyle=shape.color || obj.color || '#47a3ff';
              PlumeMaterialRenderer.pathFor(ctx,shapeType,x,y,w,h);ctx.fill();
            }
            ctx.restore();
            if (snapshot) PlumeMaterialRenderer.renderEffect(ctx,snapshot,material,{x,y,width:w,height:h},shapeType,cameraZoom * renderScaleX);
          });
          ctx.restore();
          return;
        }

        const material=PlumeLighting.normalizeMaterial(obj.material);
        const needsEffect=['mirror','metal','glass','frosted'].includes(material.model);
        const snapshot=needsEffect ? PlumeMaterialRenderer.capture(canvas) : null;
        ctx.save();
        PlumeLighting.applyMaterial(ctx,obj);
        if (obj.nodeType === 'rect' || obj.nodeType === 'shape_rect') {
          let drewAppearance = false;
          const app = getActiveAppearance(obj);
          if (obj.battleCatsAnimation && window.PlumeBattleCatsAnimation) {
            drewAppearance = window.PlumeBattleCatsAnimation.draw(ctx,obj,sx,sy,app?.appKey || '') || false;
          }
          if (!drewAppearance && app && app.srcData) {
            const media = getAppearanceMedia(app);
            if (media) {
              try {
                const processed = PlumeColorReplace.getProcessedSource(media, app.colorReplace) || media;
                ctx.drawImage(processed,sx,sy,obj.width,obj.height); drewAppearance=true;
              } catch (err) {}
            }
          }
          if (!drewAppearance) { ctx.fillStyle = obj.color;ctx.fillRect(sx,sy,obj.width,obj.height); }
        } else if (obj.nodeType === 'shape_text') {
          const fontSize = Math.max(1, Number(obj.size) || 16);
          ctx.fillStyle = obj.color || '#ffffff';ctx.font = `${fontSize}px sans-serif`;
          ctx.textAlign = 'left';ctx.textBaseline = 'top';
          const lines = wrapCanvasText(ctx, obj.text || '', obj.width, obj.textWrap !== false);
          const lineHeight = fontSize * 1.25;
          lines.forEach((line, index) => ctx.fillText(line, sx, sy + index * lineHeight));
        } else if (obj.nodeType === 'shape_sprite') {
          if (!obj._imgEl && obj.srcData) { obj._imgEl = new Image(); if (/^https?:\/\//i.test(obj.srcData)) obj._imgEl.crossOrigin = 'anonymous'; obj._imgEl.src = obj.srcData; }
          if (obj._imgEl && obj._imgEl.complete && obj._imgEl.naturalWidth > 0) {
            ctx.drawImage(obj._imgEl,sx,sy,obj.width,obj.height);
          } else if (!isGameMode) {
            ctx.fillStyle = 'rgba(244,114,182,0.3)';ctx.fillRect(sx,sy,obj.width,obj.height);
            ctx.strokeStyle = '#f472b6';ctx.lineWidth = 1 / cameraZoom;ctx.setLineDash([4 / cameraZoom,4 / cameraZoom]);
            ctx.strokeRect(sx,sy,obj.width,obj.height);ctx.setLineDash([]);
          }
        }
        ctx.restore();
        if (snapshot) PlumeMaterialRenderer.renderEffect(ctx,snapshot,material,{x:sx,y:sy,width:obj.width,height:obj.height},'rect',cameraZoom * renderScaleX);
      });

      drawableObjects.forEach(obj => {
        if (obj.nodeType !== 'particle') return;
        if (!obj._particles || obj._particles.length === 0) return;
        const shape = obj.particleShape || 'square';
        obj._particles.forEach(p => {
          const alpha = Math.max(0, p.life / p.maxLife);
          ctx.globalAlpha = alpha;
          ctx.fillStyle = obj.particleColor || '#ffaa00';

          const px = p.x - cameraX;
          const py = p.y - cameraY;
          const halfSize = p.size / 2;

          if (shape === 'circle') {
            ctx.beginPath();
            ctx.arc(px, py, halfSize, 0, Math.PI * 2);
            ctx.fill();
          } else if (shape === 'triangle') {
            ctx.beginPath();
            ctx.moveTo(px, py - halfSize);
            ctx.lineTo(px + halfSize, py + halfSize);
            ctx.lineTo(px - halfSize, py + halfSize);
            ctx.closePath();
            ctx.fill();
          } else {
            ctx.fillRect(px - halfSize, py - halfSize, p.size, p.size);
          }
        });
        ctx.globalAlpha = 1;
      });

      if (typeof window.__plumePostDraw === 'function') {
        try { window.__plumePostDraw(ctx, cameraX, cameraY, cameraZoom); }
        catch (err) { log('[postDraw] ' + err.message, 'error'); }
      }

      // 光照獨立合成；未開啟時完全跳過，舊場景維持原本外觀。
      PlumeLighting.renderLightPass(ctx, canvas, worldObjects, getGlobalPos, cameraX, cameraY, cameraZoom * renderScaleX, renderSettings);
      window.PlumeWorldStreaming?.renderBlurred?.(ctx, cameraX, cameraY);
      window.PlumeWorldStreaming?.drawRegionOverlay?.(ctx, cameraX, cameraY);

      if (!isPlaying && !isGameMode) {
        const worlds = findAllWorlds();
        worlds.forEach((w, i) => {
          const sx = w.x - cameraX;
          const sy = w.y - cameraY;
          const isActive = i === 0;
          const hue = (i * 67) % 360;
          ctx.strokeStyle = isActive ? '#4ec9b0' : `hsl(${hue}, 65%, 60%)`;
          ctx.lineWidth = 2 / cameraZoom;
          ctx.setLineDash([8 / cameraZoom, 6 / cameraZoom]);
          ctx.strokeRect(sx, sy, w.width, w.height);
          ctx.setLineDash([]);
          ctx.fillStyle = ctx.strokeStyle;
          ctx.font = `${11 / cameraZoom}px Consolas`;
          ctx.fillText(`🌍 世界 #${i + 1} ${w.node.name} ${w.width}×${w.height}`, sx + 6 / cameraZoom, sy + 16 / cameraZoom);
          ctx.fillStyle = ctx.strokeStyle;
          ctx.fillRect(sx - 3 / cameraZoom, sy - 3 / cameraZoom, 6 / cameraZoom, 6 / cameraZoom);
        });

        if (worlds.length > 1) {
          const bb = getWorldsBoundingBox();
          const sx = bb.x - cameraX, sy = bb.y - cameraY;
          ctx.strokeStyle = 'rgba(255,170,0,0.45)';
          ctx.lineWidth = 1.5 / cameraZoom;
          ctx.setLineDash([2 / cameraZoom, 6 / cameraZoom]);
          ctx.strokeRect(sx, sy, bb.width, bb.height);
          ctx.setLineDash([]);
          ctx.fillStyle = 'rgba(255,170,0,0.65)';
          ctx.font = `${10 / cameraZoom}px Consolas`;
          ctx.fillText(`📦 全域範圍 ${bb.width}×${bb.height}`, sx + 6 / cameraZoom, sy + bb.height - 6 / cameraZoom);
        }

        visibleObjects.forEach(light => {
          if (light.nodeType !== 'light_point' || light.visible === false) return;
          const lightPos = getGlobalPos(light);
          const lx = lightPos.x - cameraX, ly = lightPos.y - cameraY;
          const radius = Math.max(8, Number(light.lightRadius) || 180);
          const color = light.lightEnabled === false ? '#777777' : (light.lightColor || '#fff0c2');
          ctx.save();
          ctx.strokeStyle = color;
          ctx.fillStyle = color;
          ctx.globalAlpha = light.lightEnabled === false ? 0.3 : 0.75;
          ctx.lineWidth = 1.5 / cameraZoom;
          ctx.setLineDash([6 / cameraZoom, 4 / cameraZoom]);
          ctx.beginPath(); ctx.arc(lx, ly, radius, 0, Math.PI * 2); ctx.stroke();
          ctx.setLineDash([]);
          ctx.beginPath(); ctx.arc(lx, ly, 5 / cameraZoom, 0, Math.PI * 2); ctx.fill();
          ctx.font = `${10 / cameraZoom}px Consolas`;
          ctx.fillText(`☀ ${light.name} · ${Math.round(radius)}px`, lx + 9 / cameraZoom, ly - 9 / cameraZoom);
          ctx.restore();
        });

        visibleObjects.forEach(obj => {
          if (obj.nodeType !== 'wall_collider' && obj.nodeType !== 'char_collider') return;
          const parent = findObject(obj.parentId);
          if (!parent || !parent.visible) return;
          const pos = getGlobalPos(parent);
          ctx.strokeStyle = '#ff9800';
          ctx.lineWidth = 1.5 / cameraZoom;
          ctx.setLineDash([4 / cameraZoom, 4 / cameraZoom]);
          const shape = obj.customShape || (Array.isArray(parent.detailShapes) && parent.detailShapes.length
            ? PlumeShapeGeometry.shapeFromPrimitives(parent.detailShapes, parent.width, parent.height)
            : PlumeShapeGeometry.defaultRect());
          const points = PlumeShapeGeometry.sampleShape(shape, parent.width, parent.height, 10);
          if (points.length) {
            ctx.beginPath();
            points.forEach((p, i) => { const x=pos.x+p.x-cameraX, y=pos.y+p.y-cameraY; if (i===0) ctx.moveTo(x,y); else ctx.lineTo(x,y); });
            ctx.closePath(); ctx.stroke();
          }
          ctx.setLineDash([]);
        });

        visibleObjects.forEach(obj => {
          if (obj.id !== selectedObjId) return;
          if (!obj.visible) return;
          if (obj.nodeType !== 'rect' && obj.nodeType !== 'shape_rect' &&
              obj.nodeType !== 'shape_text' && obj.nodeType !== 'shape_sprite') return;
          const pos = getGlobalPos(obj);
          const sx = pos.x - cameraX, sy = pos.y - cameraY;
          ctx.strokeStyle = obj.locked ? '#ff9800' : '#007acc';
          ctx.lineWidth = 2 / cameraZoom;
          const pad = 2 / cameraZoom;
          ctx.strokeRect(sx - pad, sy - pad, obj.width + pad * 2, obj.height + pad * 2);
          if (!obj.locked) {
            const handles = getHandles(obj);
            const hs = HANDLE_SIZE / cameraZoom;
            ctx.fillStyle = '#007acc';
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1 / cameraZoom;
            for (const name in handles) {
              const h = handles[name];
              const hx = h.x - cameraX - hs / 2;
              const hy = h.y - cameraY - hs / 2;
              ctx.fillRect(hx, hy, hs, hs);
              ctx.strokeRect(hx, hy, hs, hs);
            }
          }
        });

        visibleObjects.forEach(obj => {
          if (obj.nodeType !== 'particle') return;
          const parent = findObject(obj.parentId);
          if (!parent) return;
          const pos = getGlobalPos(parent);
          // ⭐ 發射位置預覽：center → 中央（橘），custom → 自訂點（青綠）
          const useCustom = obj.particleOrigin === 'custom';
          const cx = (useCustom
            ? pos.x + (obj.particleOriginX || 0)
            : pos.x + parent.width / 2) - cameraX;
          const cy = (useCustom
            ? pos.y + (obj.particleOriginY || 0)
            : pos.y + parent.height / 2) - cameraY;
          ctx.strokeStyle = useCustom ? '#4ec9b0' : '#ffaa00';
          ctx.lineWidth = 1.5 / cameraZoom;
          ctx.beginPath();
          ctx.arc(cx, cy, 8 / cameraZoom, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(cx - 12/cameraZoom, cy); ctx.lineTo(cx + 12/cameraZoom, cy);
          ctx.moveTo(cx, cy - 12/cameraZoom); ctx.lineTo(cx, cy + 12/cameraZoom);
          ctx.stroke();
        });
      }

      ctx.restore();

      if (!isGameMode) {
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.font = '11px Consolas';
        ctx.fillText(isPlaying ? '● PLAYING' : '○ EDIT MODE (方向鍵移動視角 / 滾輪縮放)', 8, 14);

        const ws = getWorldSize();
        const cam = findCameraFollow();
        const worlds = findAllWorlds();
        ctx.fillStyle = 'rgba(255,255,255,0.3)';
        ctx.font = '10px Consolas';
        const info = `World ${ws.width}×${ws.height} · 世界 ${worlds.length} 個 · Cam (${Math.round(cameraX)}, ${Math.round(cameraY)}) · Zoom ${cameraZoom.toFixed(2)}×` +
          (cam ? ` · 🎥 Follow [${cam.target.name}]` : '') +
          (worlds.length === 0 ? ' · ⚠ 無世界邊界' : '');
        ctx.fillText(info, 8, 28);
      }

      // 畫面特效只套用在遊戲畫面 Canvas；獨立 UI Canvas 最後繪製，因此 UI 不會被 CRT／掃描線等特效污染。
      const postCanvas = document.getElementById('postProcessCanvas');
      const postCtx = postCanvas?.getContext('2d');
      if (postCtx) PlumePostProcess.render(postCtx, postCanvas, canvas, postProcessSettings, !!(isPlaying || isGameMode || postProcessSettings.previewInEditor));
      const uiCanvas = document.getElementById('uiCanvas');
      const uiCtx = uiCanvas?.getContext('2d');
      if (uiCtx && window.PlumeUISystem) {
        const editUI = !isPlaying && !isGameMode;
        PlumeUISystem.render(uiCtx, uiCanvas, visibleObjects, { editMode: editUI });
      }
      if (isPlaying || isGameMode) applyMouseCursorSettings();
      if (uiCtx && window.PlumeEngineSuite) window.PlumeEngineSuite.renderDebugOverlay(uiCtx, uiCanvas, visibleObjects, !!(isPlaying || isGameMode));
      if (uiCtx && uiCanvas) renderPhysicsDebugOverlay(uiCtx, uiCanvas, visibleObjects);
    }

    function renderPhysicsDebugOverlay(overlayCtx, overlayCanvas, visibleObjects) {
      if (!physicsDebugEnabled || isGameMode || !overlayCtx || !overlayCanvas) return;
      const viewWidth = GAME_LOGICAL_WIDTH / cameraZoom;
      const viewHeight = GAME_LOGICAL_HEIGHT / cameraZoom;
      const drawObjects = (visibleObjects || []).filter(object =>
        object && object.visible !== false &&
        !window.PlumeUISystem?.isUIObject(object) &&
        !window.PlumeWorldStreaming?.isBlurredObject?.(object)
      );
      const objectsById = new Map(drawObjects.map(object => [String(object.id), object]));
      const centerOf = object => {
        const position = getGlobalPos(object);
        return { x: position.x + (Number(object.width) || 0) / 2, y: position.y + (Number(object.height) || 0) / 2 };
      };
      let colliderCount = 0, tileCount = 0;
      overlayCtx.save();
      overlayCtx.setTransform(
        overlayCanvas.width / GAME_LOGICAL_WIDTH, 0, 0,
        overlayCanvas.height / GAME_LOGICAL_HEIGHT, 0, 0
      );
      overlayCtx.scale(cameraZoom, cameraZoom);
      overlayCtx.translate(-cameraX, -cameraY);
      overlayCtx.lineJoin = 'round';
      overlayCtx.lineCap = 'round';

      // Broadphase candidates are amber/dotted; SAT-confirmed contacts are green/solid.
      let drawnCandidates = 0;
      physicsDebugCandidatePairs.forEach(pair => {
        if (drawnCandidates >= 400) return;
        const a = objectsById.get(pair.aId), b = objectsById.get(pair.bId);
        if (!a || !b) return;
        const pa = centerOf(a), pb = centerOf(b);
        if (Math.max(pa.x, pb.x) < cameraX || Math.min(pa.x, pb.x) > cameraX + viewWidth ||
            Math.max(pa.y, pb.y) < cameraY || Math.min(pa.y, pb.y) > cameraY + viewHeight) return;
        overlayCtx.beginPath();
        overlayCtx.moveTo(pa.x, pa.y); overlayCtx.lineTo(pb.x, pb.y);
        overlayCtx.strokeStyle = 'rgba(250, 204, 21, .52)';
        overlayCtx.lineWidth = 1 / cameraZoom;
        overlayCtx.setLineDash([4 / cameraZoom, 4 / cameraZoom]);
        overlayCtx.stroke();
        drawnCandidates++;
      });
      let drawnContacts = 0;
      physicsDebugContactPairs.forEach(pair => {
        const a = objectsById.get(pair.aId), b = objectsById.get(pair.bId);
        if (!a || !b) return;
        const pa = centerOf(a), pb = centerOf(b);
        overlayCtx.beginPath();
        overlayCtx.moveTo(pa.x, pa.y); overlayCtx.lineTo(pb.x, pb.y);
        overlayCtx.strokeStyle = 'rgba(74, 222, 128, .95)';
        overlayCtx.lineWidth = 2 / cameraZoom;
        overlayCtx.setLineDash([]);
        overlayCtx.stroke();
        drawnContacts++;
      });

      // Actual collider polygons, including independently-configured child colliders.
      for (const object of drawObjects) {
        if (object.nodeType === 'tilemap') continue;
        const colliders = getChildren(object.id).filter(component =>
          ['wall_collider', 'char_collider', 'box_collider'].includes(component.nodeType)
        );
        if (!colliders.length) continue;
        const contacts = object._touchingWallContacts instanceof Map ? object._touchingWallContacts.size : 0;
        const worldSides = object._touchingWorldSides instanceof Set ? [...object._touchingWorldSides] : [];
        for (const collider of colliders) {
          const polygon = getCollisionPolygon(object, { collider });
          if (!polygon || polygon.length < 3) continue;
          const bounds = window.PlumeShapeGeometry?.bounds(polygon);
          if (bounds && (bounds.x + bounds.width < cameraX || bounds.y + bounds.height < cameraY ||
              bounds.x > cameraX + viewWidth || bounds.y > cameraY + viewHeight)) continue;
          const isTrigger = !!collider.isTrigger || object.objectType === 'Trigger';
          const stroke = isTrigger ? '#fb923c' : (contacts ? '#fb7185' : '#22d3ee');
          overlayCtx.beginPath();
          polygon.forEach((point, index) => {
            if (index === 0) overlayCtx.moveTo(point.x, point.y);
            else overlayCtx.lineTo(point.x, point.y);
          });
          overlayCtx.closePath();
          overlayCtx.fillStyle = isTrigger ? 'rgba(251,146,60,.09)' : 'rgba(34,211,238,.055)';
          overlayCtx.fill();
          overlayCtx.strokeStyle = stroke;
          overlayCtx.lineWidth = (contacts ? 2 : 1.5) / cameraZoom;
          overlayCtx.setLineDash(isTrigger ? [5 / cameraZoom, 3 / cameraZoom] : []);
          overlayCtx.stroke();
          overlayCtx.setLineDash([]);
          const label = (object.name || '物件') + ' · ' + (collider.name || collider.nodeType) + (isTrigger ? ' · Trigger' : '');
          const labelX = bounds ? bounds.x : polygon[0].x;
          const labelY = bounds ? bounds.y : polygon[0].y;
          overlayCtx.font = (9 / cameraZoom) + 'px Consolas, "Microsoft JhengHei", sans-serif';
          overlayCtx.fillStyle = stroke;
          overlayCtx.fillText(label, labelX + 2 / cameraZoom, labelY - 3 / cameraZoom);
          colliderCount++;
        }
        if (worldSides.length) {
          const position = getGlobalPos(object);
          overlayCtx.font = (10 / cameraZoom) + 'px Consolas, "Microsoft JhengHei", sans-serif';
          overlayCtx.fillStyle = '#fbbf24';
          overlayCtx.fillText('WORLD: ' + worldSides.join(', '), position.x, position.y - 7 / cameraZoom);
        }
      }

      // Highlight only visible, solid Tilemap cells to keep large maps inexpensive.
      if (window.PlumeEngineSuite?.normalizeTilemapObject) {
        for (const tilemap of drawObjects.filter(object => object.nodeType === 'tilemap')) {
          const data = window.PlumeEngineSuite.normalizeTilemapObject(tilemap);
          if (!data.collisionEnabled) continue;
          const position = getGlobalPos(tilemap);
          const solidIds = new Set(data.palette.filter(tile => tile.solid).map(tile => tile.id));
          const minCol = Math.max(0, Math.floor((cameraX - position.x) / data.tileWidth));
          const maxCol = Math.min(data.columns - 1, Math.ceil((cameraX + viewWidth - position.x) / data.tileWidth));
          const minRow = Math.max(0, Math.floor((cameraY - position.y) / data.tileHeight));
          const maxRow = Math.min(data.rows - 1, Math.ceil((cameraY + viewHeight - position.y) / data.tileHeight));
          for (let row = minRow; row <= maxRow; row++) {
            for (let col = minCol; col <= maxCol; col++) {
              if (!solidIds.has(data.cells[row * data.columns + col])) continue;
              const x = position.x + col * data.tileWidth, y = position.y + row * data.tileHeight;
              overlayCtx.fillStyle = 'rgba(192,132,252,.09)';
              overlayCtx.fillRect(x, y, data.tileWidth, data.tileHeight);
              overlayCtx.strokeStyle = '#c084fc';
              overlayCtx.lineWidth = 1 / cameraZoom;
              overlayCtx.setLineDash([3 / cameraZoom, 2 / cameraZoom]);
              overlayCtx.strokeRect(x, y, data.tileWidth, data.tileHeight);
              tileCount++;
            }
          }
        }
      }

      // World outlines and contact-side diagnostics.
      for (const world of findAllWorlds()) {
        const node = world.node || {};
        overlayCtx.strokeStyle = 'rgba(96,165,250,.8)';
        overlayCtx.lineWidth = 1.5 / cameraZoom;
        overlayCtx.setLineDash([8 / cameraZoom, 5 / cameraZoom]);
        overlayCtx.strokeRect(world.x, world.y, world.width, world.height);
        overlayCtx.setLineDash([]);
        overlayCtx.font = (10 / cameraZoom) + 'px Consolas, "Microsoft JhengHei", sans-serif';
        overlayCtx.fillStyle = '#93c5fd';
        overlayCtx.fillText('WORLD BOUNDS · ' + (node.name || 'World'), world.x + 3 / cameraZoom, world.y + 12 / cameraZoom);
      }
      overlayCtx.restore();

      // Screen-space legend; this layer is above UI/post-processing and never enters the game render.
      overlayCtx.save();
      overlayCtx.setTransform(1, 0, 0, 1, 0, 0);
      const boxWidth = Math.min(500, Math.max(260, overlayCanvas.width - 24));
      const boxX = Math.max(8, overlayCanvas.width - boxWidth - 12);
      overlayCtx.fillStyle = 'rgba(7, 13, 20, .88)';
      overlayCtx.fillRect(boxX, 12, boxWidth, 66);
      overlayCtx.strokeStyle = 'rgba(96,165,250,.8)';
      overlayCtx.lineWidth = 1;
      overlayCtx.strokeRect(boxX, 12, boxWidth, 66);
      overlayCtx.font = '14px Consolas, "Microsoft JhengHei", sans-serif';
      overlayCtx.fillStyle = '#e5eef5';
      overlayCtx.fillText('物理除錯 · 碰撞形狀 ' + colliderCount + ' · Tilemap 實心格 ' + tileCount, boxX + 12, 32);
      overlayCtx.fillStyle = '#fbbf24';
      overlayCtx.fillText('候選配對 ' + physicsDebugCandidatePairs.size + ' · 顯示 ' + drawnCandidates + (physicsDebugCandidatePairs.size > drawnCandidates ? '（部分）' : ''), boxX + 12, 51);
      overlayCtx.fillStyle = '#86efac';
      overlayCtx.fillText('實際接觸 ' + physicsDebugContactPairs.size + ' · 顯示連線 ' + drawnContacts, boxX + 12, 70);
      overlayCtx.restore();
    }

    // Editor-only diagnostics. Exported/game-mode NW.js instances do not expose this API.
    if (!isGameMode) {
      window.__plumeDebug = Object.freeze({
        getObjects: () => gameObjects,
        findObject: id => findObject(id),
        getChildren: id => getChildren(id),
        getWorlds: () => findAllWorlds(),
        rebuildObjectIndex,
        getPriorityConflicts: () => typeof PlumePriority !== 'undefined' ? PlumePriority.getConflicts() : [],
        getPriorityHistory: () => typeof PlumePriority !== 'undefined' ? PlumePriority.getHistory() : [],
        getRenderSettings: () => ({ ...renderSettings })
      });
    } else {
      try { delete window.__plumeDebug; } catch (e) {}
    }

    function syncLightingUI() {
      const toggle = document.getElementById('lightingToggle');
      const ambient = document.getElementById('ambientIntensity');
      const color = document.getElementById('ambientColor');
      const value = document.getElementById('ambientIntensityVal');
      const shadows = document.getElementById('lightingShadows');
      if (toggle) {
        toggle.classList.toggle('active', !!renderSettings.enabled);
        toggle.textContent = renderSettings.enabled ? '☀ 光照開啟' : '☀ 光照關閉';
      }
      if (ambient) ambient.value = renderSettings.ambientIntensity;
      if (color) color.value = renderSettings.ambientColor;
      if (value) value.textContent = `${Math.round(renderSettings.ambientIntensity * 100)}%`;
      if (shadows) shadows.checked = renderSettings.shadowsEnabled !== false;
    }

    function toggleLighting() {
      renderSettings.enabled = !renderSettings.enabled;
      syncLightingUI();
      markProjectDirty();
      renderScene();
    }

    function toggleLightingPanel() {
      document.getElementById('lightingPanel')?.classList.toggle('open');
      document.getElementById('cameraPanel')?.classList.remove('open');
      document.getElementById('screenEffectsPanel')?.classList.remove('open');
    }

    function updateLightingSettings() {
      renderSettings = PlumeLighting.normalizeSettings({
        enabled: renderSettings.enabled,
        ambientIntensity: parseFloat(document.getElementById('ambientIntensity').value),
        ambientColor: document.getElementById('ambientColor').value,
        shadowsEnabled: document.getElementById('lightingShadows').checked
      });
      syncLightingUI();
      markProjectDirty();
      renderScene();
    }

    function togglePlay() {
      isPlaying = !isPlaying;
      const btn = document.getElementById('playBtn');

      if (isPlaying) {
        btn.textContent = "⏹ Stop (停止並重置)";
        btn.className = "btn-play running";
        canvas.style.cursor = 'default';
        applyMouseCursorSettings();
        clearConsole();
        log('遊戲開始運行！', 'sys');

        // Project-specific globals (e.g. gameStarted / selectedCharacter) belong to the game script,
        // not the engine. The engine only resets its own post-draw hook.
        window.__plumePostDraw = null;

        saveSnapshot();
        window.PlumeWorldStreaming?.resetRuntime?.();
        window.PlumeEngineSuite?.onPlayStart?.(gameObjects);
        window.PlumeNetwork?.onPlayStart?.(gameObjects);
        cameraZoom = gameCameraZoom;
        if (window.PlumeUISystem) { PlumeUISystem.clearTouchInput?.(); PlumeUISystem.resetForPlay(gameObjects); }
        PlumeCommands.reset(); PlumeLowCode.reset();
        gameObjects.filter(obj => !obj.__runtimeGenerated).forEach(obj => compileScript(obj));
        invokeAllScriptHooks('onStart', 0);
        gameObjects.forEach(obj => {
          obj.vx = 0; obj.vy = 0; obj._prevJumpPressed = false;
          obj._touchingWorld = false;
          obj._touchingWall = false;
          if (!obj._touchingWallNames) obj._touchingWallNames = new Set();
          else obj._touchingWallNames.clear();
          if (obj.nodeType === 'appearance') {
            obj._wasPressed = false;
            obj._activeUntil = 0;
            obj._lastTriggerTime = 0;
          }
          if (obj.nodeType === 'particle') {
            obj._particles = [];
            obj._wasTriggered = false;
            obj._previousParticleContactSets = Object.create(null);
            obj._lastEmitTime = 0;
            obj._emitStartTime = undefined;
          }
        });

        const FIXED_DELTA = 1 / 60;
        const MAX_FIXED_STEPS = 5;
        let lastTime = performance.now();
        let fixedAccumulator = 0;
        function loop(now) {
          if (!isPlaying) return;
          const frameDelta = Math.max(0, Math.min((now - lastTime) / 1000, 0.25));
          lastTime = now;
          fixedAccumulator += frameDelta;
          let steps = 0;
          while (fixedAccumulator >= FIXED_DELTA && steps < MAX_FIXED_STEPS) {
            if (gameObjects.length >= 256) window.PlumePhysics?.refreshSpatialIndex?.();
            processNodeBehaviors(FIXED_DELTA);
            window.PlumeCore3D?.step?.(FIXED_DELTA);
            window.PlumeWorldStreaming?.update?.();
            const oldCamX = cameraX, oldCamY = cameraY, oldCamZoom = cameraZoom;
            window.PlumeWorldStreaming?.tickLowFrequency?.(FIXED_DELTA, step => processNodeBehaviors(step));
            RoomSystem.tickInactiveRooms(FIXED_DELTA, (roomId, step) => processNodeBehaviors(step, roomId));
            if (gameObjects.length >= 256) window.PlumePhysics?.refreshSpatialIndex?.();
            cameraX = oldCamX; cameraY = oldCamY; cameraZoom = oldCamZoom;
            fixedAccumulator -= FIXED_DELTA;
            steps++;
          }
          if (fixedAccumulator >= FIXED_DELTA) {
            const dropped = fixedAccumulator - (fixedAccumulator % FIXED_DELTA);
            fixedAccumulator %= FIXED_DELTA;
            window.PlumeEngineSuite?.recordDroppedSimulationTime?.(dropped);
          }
          renderScene();
          animationId = requestAnimationFrame(loop);
        }
        animationId = requestAnimationFrame(loop);

      } else {
        window.PlumeUISystem?.clearTouchInput?.();
        clearVirtualInputs();
        btn.textContent = "▶ Play (播放遊戲)";
        btn.className = "btn-play";
        if (animationId) cancelAnimationFrame(animationId);

        gameObjects.forEach(obj => {
          if (obj.nodeType === 'appearance' && obj._videoEl) {
            try { obj._videoEl.pause(); } catch(e){}
            obj._videoEl.muted = true;
          }
        });

        invokeAllScriptHooks('onStop', 0);
        window.__plumePostDraw = null;
        window.PlumeEngineSuite?.onPlayStop?.();
        window.PlumeNetwork?.onPlayStop?.();
        window.PlumeWorldStreaming?.resetRuntime?.();
        restoreSnapshot();
        applyMouseCursorSettings(true);
        cameraX = 0; cameraY = 0; cameraZoom = editorCameraZoom;
        renderScene();
        log('已回到遊戲初始狀態。', 'sys');
      }
    }

    function openUIEditorForSelection() {
      const obj = findObject(selectedObjId);
      if (!obj || !window.PlumeUISystem?.isUIObject(obj)) { window.PlumeUISystem?.openEditor(null); return; }
      let root = obj, guard = new Set();
      while (root && root.nodeType !== 'ui_canvas' && root.parentId != null && !guard.has(String(root.id))) { guard.add(String(root.id)); root = findObject(root.parentId); }
      window.PlumeUISystem.openEditor(root?.nodeType === 'ui_canvas' ? root.id : null);
    }

    function toggleScreenEffectsPanel() {
      document.getElementById('screenEffectsPanel')?.classList.toggle('open');
      document.getElementById('lightingPanel')?.classList.remove('open');
      document.getElementById('cameraPanel')?.classList.remove('open');
      syncScreenEffectsUI();
    }
    function syncScreenEffectsUI() {
      const enabled = document.getElementById('screenEffectsEnabled');
      const intensity = document.getElementById('screenEffectsIntensity');
      const intensityVal = document.getElementById('screenEffectsIntensityVal');
      const preview = document.getElementById('screenEffectsPreview');
      const list = document.getElementById('screenEffectsList');
      if (enabled) enabled.checked = !!postProcessSettings.enabled;
      if (intensity) intensity.value = postProcessSettings.intensity;
      if (intensityVal) intensityVal.textContent = `${Math.round(postProcessSettings.intensity * 100)}%`;
      if (preview) preview.checked = !!postProcessSettings.previewInEditor;
      const presetSelect = document.getElementById('screenEffectsPreset');
      if (presetSelect && (!postProcessSettings.enabled || !postProcessSettings.effects.some(fx => fx.enabled))) presetSelect.value = 'none';
      if (list) list.textContent = postProcessSettings.enabled && postProcessSettings.effects.some(fx => fx.enabled)
        ? postProcessSettings.effects.map((fx,i) => `${i+1}. ${fx.type} · ${Math.round(fx.intensity*100)}%${fx.enabled?'':'（停用）'}`).join('\n')
        : '原始遊戲畫面：沒有套用任何特效';
    }
    function updateScreenEffectsSettings() {
      postProcessSettings.enabled = !!document.getElementById('screenEffectsEnabled')?.checked;
      postProcessSettings.intensity = Number(document.getElementById('screenEffectsIntensity')?.value ?? 1);
      postProcessSettings.previewInEditor = !!document.getElementById('screenEffectsPreview')?.checked;
      syncScreenEffectsUI(); markProjectDirty(); renderScene();
    }
    function applyScreenEffectPreset() {
      const key = document.getElementById('screenEffectsPreset')?.value || 'none';
      if (key === 'none') { clearScreenEffects(); log('已切換為原始遊戲畫面：不套用任何特效。','sys'); return; }
      const preset = PlumePostProcess.preset(key); if (!preset) return;
      postProcessSettings = PlumePostProcess.normalizeSettings({ ...preset.settings, enabled: true });
      syncScreenEffectsUI(); markProjectDirty(); renderScene();
      log(`已套用畫面特效預設：${preset.name}`,'sys');
    }
    function importScreenEffects() {
      const input = document.getElementById('screenEffectImportInput'); if (!input) return; input.value=''; input.click();
    }
    function handleScreenEffectsImport(event) {
      const file = event.target.files?.[0]; if (!file) return;
      if (file.size > 2 * 1024 * 1024) { alert('特效預設檔不可超過 2 MB。'); return; }
      const reader = new FileReader();
      reader.onload = () => {
        try { postProcessSettings = PlumePostProcess.validateImport(JSON.parse(String(reader.result || ''))); postProcessSettings.enabled = true; syncScreenEffectsUI(); markProjectDirty(); renderScene(); log(`已匯入畫面特效：${file.name}`,'sys'); }
        catch (error) { alert(`匯入畫面特效失敗：${error.message}`); }
      };
      reader.onerror = () => alert('無法讀取畫面特效檔。'); reader.readAsText(file);
    }
    function exportScreenEffects() {
      const data = PlumePostProcess.exportPreset(postProcessSettings, 'PlumeCore 自訂畫面特效');
      const blob = new Blob([JSON.stringify(data,null,2)],{type:'application/json;charset=utf-8'});
      const url = URL.createObjectURL(blob); const a=document.createElement('a'); a.href=url; a.download='PlumeCore.ScreenEffects.json'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(url),1000);
    }
    function clearScreenEffects() {
      postProcessSettings.effects = [];
      postProcessSettings.enabled = false;
      syncScreenEffectsUI();
      markProjectDirty();
      renderScene();
    }

    function resizeExpandedLogicalViewport() {
      if (GAME_EXPORT_VIEWPORT?.mode !== 'expand') return false;
      const next = plumeExpandedViewportSize(GAME_BASE_LOGICAL_WIDTH, GAME_BASE_LOGICAL_HEIGHT, window.innerWidth, window.innerHeight);
      if (next.width === GAME_LOGICAL_WIDTH && next.height === GAME_LOGICAL_HEIGHT) return false;
      const zoom = Math.max(0.0001, cameraZoom);
      const centerX = cameraX + GAME_LOGICAL_WIDTH / (2 * zoom);
      const centerY = cameraY + GAME_LOGICAL_HEIGHT / (2 * zoom);
      GAME_LOGICAL_WIDTH = next.width;
      GAME_LOGICAL_HEIGHT = next.height;
      canvas.dataset.plumeLogicalWidth = String(GAME_LOGICAL_WIDTH);
      canvas.dataset.plumeLogicalHeight = String(GAME_LOGICAL_HEIGHT);
      canvas.width = GAME_RENDER_WIDTH;
      canvas.height = GAME_RENDER_HEIGHT;
      syncCanvasLayers();
      cameraX = centerX - GAME_LOGICAL_WIDTH / (2 * zoom);
      cameraY = centerY - GAME_LOGICAL_HEIGHT / (2 * zoom);
      clampCamera();
      return true;
    }

    function syncCanvasLayers() {
      // canvasStage 的尺寸只能由 CSS／遊戲視窗版面決定，不能反過來讀 gameCanvas.clientWidth
      // 再寫回 stage。來源 canvas 有邊框時 clientWidth 會比 stage 少 2px，舊寫法每幀都縮小 2px，
      // 造成編輯器畫布逐漸塌縮，Play 視窗也會被固定在錯誤尺寸。這裡只同步 backing-store 尺寸。
      const postCanvas = document.getElementById('postProcessCanvas');
      const uiCanvas = document.getElementById('uiCanvas');
      const width = Math.max(1, Number(canvas.width) || 1);
      const height = Math.max(1, Number(canvas.height) || 1);
      [postCanvas, uiCanvas].forEach(layer => {
        if (layer && (layer.width !== width || layer.height !== height)) {
          layer.width = width;
          layer.height = height;
        }
      });
    }

    window.updateMaterialModel = updateMaterialModel;
    window.updateMaterialProps = updateMaterialProps;
    window.updateAppearanceColorReplace = updateAppearanceColorReplace;
    window.uploadAppearanceFile = uploadAppearanceFile;
    window.uploadAppearanceAudio = uploadAppearanceAudio;
    window.previewAppearanceAudio = previewAppearanceAudio;
    window.stopAppearanceAudio = stopAppearanceAudio;
    window.clearAppearanceAudio = clearAppearanceAudio;
    window.createNewObject = createNewObject;
    function removeObjectsByIds(ids) {
      const requested = new Set((Array.isArray(ids) ? ids : [ids]).filter(id => id != null).map(String));
      if (!requested.size) return 0;
      let changed = true;
      while (changed) {
        changed = false;
        for (const object of gameObjects) {
          if (object.parentId != null && requested.has(String(object.parentId)) && !requested.has(String(object.id))) {
            requested.add(String(object.id));
            changed = true;
          }
        }
      }
      for (const object of gameObjects) {
        if (requested.has(String(object.id)) && object.nodeType === 'appearance' && object._videoEl) {
          try { object._videoEl.pause(); object._videoEl.src = ''; } catch (_) {}
        }
      }
      const before = gameObjects.length;
      for (const id of requested) window.PlumePhysics?.removeSpatialIndexObject?.(id);
      gameObjects = gameObjects.filter(object => !requested.has(String(object.id)));
      if (selectedObjId != null && requested.has(String(selectedObjId))) selectedObjId = null;
      rebuildObjectIndex();
      selectGameObject(null);
      refreshHierarchy();
      renderScene();
      return before - gameObjects.length;
    }
    window.__plumeRemoveObjects = removeObjectsByIds;
    window.__plumeGetProjectData = () => JSON.parse(JSON.stringify(getProjectData()));
    window.__plumeFindObject = id => gameObjects.find(object => String(object.id) === String(id)) || null;
    window.__plumeMarkProjectDirty = markProjectDirty;
    window.selectGameObject = selectGameObject;
    window.selectPlumeCoreAI = selectPlumeCoreAI;
    window.addNodeComponent = addNodeComponent;
    window.refreshHierarchy = refreshHierarchy;
    window.renderScene = renderScene;
    window.togglePhysicsDebug = togglePhysicsDebug;
    window.getSelectedObjectId = () => selectedObjId;
    window.__plumeIsPlaying = () => isPlaying;
    window.PlumeScriptLifecycle = Object.freeze({ set: setScriptLifecycle, compile: compileScript });
    window.exportProjectExe = exportProjectExe;
    window.exportGame = exportGame;
    window.openProject = openProject;
    window.downloadProject = downloadProject;
    window.adjustCameraZoom = adjustCameraZoom;
    window.updateEditorCameraZoom = updateEditorCameraZoom;
    window.updateGameCameraZoom = updateGameCameraZoom;
    window.resetGameCameraZoom = resetGameCameraZoom;
    window.toggleCameraPanel = toggleCameraPanel;
    window.openUIEditorForSelection = openUIEditorForSelection;
    window.toggleScreenEffectsPanel = toggleScreenEffectsPanel;
    window.updateScreenEffectsSettings = updateScreenEffectsSettings;
    window.applyScreenEffectPreset = applyScreenEffectPreset;
    window.importScreenEffects = importScreenEffects;
    window.exportScreenEffects = exportScreenEffects;
    window.clearScreenEffects = clearScreenEffects;
    window.toggleMouseCursorPanel = toggleMouseCursorPanel;
    window.updateMouseCursorSettings = updateMouseCursorSettings;
    window.uploadMouseCursorImage = uploadMouseCursorImage;

    // PlumeCoreAI 引擎原始碼存取：僅允許既定模組清單，禁止任意路徑與任意命令。
    let plumeEngineSourceAccess = null;
    function getPlumeEngineSourceAccess() {
      if (!IS_NWJS) throw new Error('引擎原始碼讀寫目前需要 NW.js 桌面環境；瀏覽器模式僅能分析場景資料。');
      if (plumeEngineSourceAccess) return plumeEngineSourceAccess;
      if (!window.PlumeEngineSourceAccess || typeof require !== 'function') throw new Error('引擎原始碼工具模組尚未載入。');
      const fs = require('fs'), path = require('path'), vm = require('vm');
      const candidates = [];
      try { if (typeof nw !== 'undefined' && nw.App?.startPath) candidates.push(path.resolve(nw.App.startPath)); } catch (_) {}
      try { if (typeof __dirname === 'string') candidates.push(path.resolve(__dirname, '..')); } catch (_) {}
      try { if (process.cwd()) candidates.push(path.resolve(process.cwd())); } catch (_) {}
      const rootPath = candidates.find(candidate => fs.existsSync(path.join(candidate, 'index.html')) && fs.existsSync(path.join(candidate, 'js', 'core.js')));
      if (!rootPath) throw new Error('無法定位 PlumeCore 引擎安裝資料夾；請從完整專案資料夾啟動。');
      plumeEngineSourceAccess = window.PlumeEngineSourceAccess.create({ fs, path, vm, rootPath });
      return plumeEngineSourceAccess;
    }

    // PlumeCoreAI 僅透過此受限介面讀取／套用專案資料及白名單引擎原始碼。
    window.PlumeCoreAIHost = Object.freeze({
      getProjectData: () => JSON.parse(JSON.stringify(getProjectData())),
      getSelectedObjectId: () => selectedObjId,
      getSelectedObject: () => {
        const obj = selectedObjId != null ? findObject(selectedObjId) : null;
        if (!obj) return null;
        const clean = {};
        for (const [key, value] of Object.entries(obj)) {
          if (key.startsWith('_') || key.startsWith('__') || key === 'runtime' ||
              ['vx','vy','isGrounded','_prevJumpPressed'].includes(key) || typeof value === 'function' || value instanceof Set || value instanceof Map) continue;
          clean[key] = value;
        }
        return JSON.parse(JSON.stringify(clean));
      },
      getIsPlaying: () => !!(isPlaying || isGameMode),
      selectNode: id => {
        if (isGameMode) throw new Error('遊戲模式不可變更編輯器選取。');
        if (!findObject(id)) throw new Error(`找不到節點 ID：${id}`);
        selectGameObject(id);
        return selectedObjId;
      },
      setPlayMode: playing => {
        if (isGameMode) throw new Error('遊戲模式不可切換 Play。');
        const target = !!playing;
        if (target !== !!isPlaying) togglePlay();
        return isPlaying;
      },
      saveProject: () => {
        if (isGameMode || isPlaying) throw new Error('請先停止 Play，再儲存專案。');
        return saveAutoProjectSync(true);
      },
      getEngineSourceCatalog: () => getPlumeEngineSourceAccess().catalog(),
      readEngineSourceFiles: paths => getPlumeEngineSourceAccess().read(paths),
      previewEngineSourcePatch: patches => {
        if (isGameMode || isPlaying) throw new Error('請先停止 Play，再預覽引擎原始碼修改。');
        return getPlumeEngineSourceAccess().preview(patches);
      },
      applyEngineSourcePatch: patches => {
        if (isGameMode || isPlaying) throw new Error('請先停止 Play，再修改引擎原始碼。');
        return getPlumeEngineSourceAccess().apply(patches);
      },
      undoEngineSourcePatch: () => {
        if (isGameMode || isPlaying) throw new Error('請先停止 Play，再復原引擎原始碼。');
        return getPlumeEngineSourceAccess().undo();
      },
      getEngineInfo: () => ({
        name: 'PlumeCore2D', version: ENGINE_VERSION, projectFormat: PROJECT_VERSION,
        nodeTypes: ['rect','shape_rect','shape_text','shape_sprite','light_point', ...Object.keys(PlumeComponentRegistry || {})],
        componentLabels: Object.fromEntries(Object.entries(PlumeComponentRegistry || {}).map(([key, value]) => [key, value.label]))
      }),
      applyProjectData: data => {
        if (isGameMode || isPlaying) throw new Error('請先停止 Play，再套用 AI 專案修改。');
        if (!data || typeof data !== 'object' || !Array.isArray(data.objects)) throw new Error('AI 修改資料格式不正確。');
        if (data.objects.length > 20000) throw new Error('AI 修改超過 20,000 個節點上限。');
        loadProject(JSON.parse(JSON.stringify(data)));
        markProjectDirty();
        saveAutoProjectSync(true);
        return true;
      }
    });

    document.getElementById('screenEffectImportInput')?.addEventListener('change', handleScreenEffectsImport);
    if (isGameMode) {
      document.body.classList.add('game-mode');
      try {
        let data = startupProjectData;
        if (IS_NWJS) {
          const fs = require('fs');
          data = data || (window.__PC_STARTUP_FILE__ ? JSON.parse(fs.readFileSync(window.__PC_STARTUP_FILE__, 'utf-8')) : null);
        }
        if (!data || !Array.isArray(data.objects)) throw new Error('找不到有效的 PlumeCore 遊戲資料。');
        const exportViewport = window.__PC_BROWSER_GAME_META__?.viewport;
        const useFixedExportViewport = !!(exportViewport && exportViewport.mode === 'fit');
        // Output uses a 1920px-wide render target, but camera/world coordinates stay at their original logical size.
        const requestedRenderWidth = useFixedExportViewport
          ? Math.max(GAME_RENDER_WIDTH, Math.min(8192, Math.round(Number(exportViewport.renderWidth || exportViewport.width) || GAME_RENDER_WIDTH)))
          : GAME_RENDER_WIDTH;
        loadProject(data);
        canvas.width = requestedRenderWidth;
        canvas.height = Math.max(1, Math.round(requestedRenderWidth * GAME_LOGICAL_HEIGHT / GAME_LOGICAL_WIDTH));
        if (typeof syncCanvasLayers === 'function') syncCanvasLayers();
        setTimeout(() => {
          togglePlay();
          try { document.documentElement.requestFullscreen?.(); } catch(e){}
        }, 100);
        window.addEventListener('resize', () => {
          // Regular HTML keeps its fixed viewport. Windows/ZIP builds expand the
          // logical camera view to fill the available aspect ratio without distortion.
          resizeExpandedLogicalViewport();
          syncCanvasLayers();
          renderScene();
        });
      } catch(e) {
        alert('無法載入遊戲檔案：\n\n' + e.message);
      }
    } else {
      init();
    }
