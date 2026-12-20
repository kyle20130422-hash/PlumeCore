/* PlumeCore Web Platform — browser UX, offline install and standalone HTML export. */
(() => {
  'use strict';
  const ENGINE_FILES = [
    'js/app-archive.js',
    'js/priority-system.js',
    'js/command-system.js',
    'js/low-level-code.js',
    'js/room-system.js',
    'js/world-streaming-system.js',
    'js/collision-filter-system.js',
    'js/contact-event-system.js',
    'js/component-system.js',
    'js/embedded-command-system.js',
    'js/ui-system.js',
    'js/post-process-system.js',
    'js/shape-geometry.js',
    'js/contact-physics.js',
    'js/physics-advanced.js',
    'js/spatial-index.js',
    'js/physics-query.js',
    'js/asset-database.js',
    'js/material-core.js',
    'js/color-replace.js',
    'js/material-renderer.js',
    'js/lighting-system.js',
    'js/engine-source-access.js',
    'js/editor-panels.js',
    'js/electron-fs-adapter.js',
    'js/hub-project-bridge.js',
    'js/browser-storage.js',
    'js/runtime-profiler.js',
    'js/engine-suite.js',
    'js/multiplayer-network.js',
    'js/particle-contact-events.js',
    'js/appearance-audio.js',
    'js/core.js',
    'js/player-map-system.js',
    'js/extension-sdk.js',
    'js/authoring-system.js',
    'js/plumecore-ai.js'
  ];

  function applyBrowserUI() {
    const desktopExeButton = document.querySelector('button[onclick="exportProjectExe()"]');
    if (desktopExeButton) desktopExeButton.hidden = true;
    const hubConnect = document.getElementById('hubProjectConnectBtn');
    if (hubConnect) hubConnect.hidden = true;
    const hubStatus = document.getElementById('hubProjectSyncStatus');
    if (hubStatus) hubStatus.hidden = true;

    const logo = document.querySelector('.logo');
    if (logo && !document.getElementById('browserEditionTag')) {
      const tag = document.createElement('span');
      tag.id = 'browserEditionTag';
      tag.textContent = 'WEB';
      tag.title = 'PlumeCore 瀏覽器原生版';
      tag.style.cssText = 'margin-left:8px;padding:2px 7px;border:1px solid #397b75;border-radius:4px;color:#82ded2;font-size:10px;letter-spacing:.08em;vertical-align:middle;';
      logo.appendChild(tag);
    }

    const installButton = document.getElementById('webInstallBtn');
    let installPrompt = null;
    window.addEventListener('beforeinstallprompt', event => {
      event.preventDefault();
      installPrompt = event;
      if (installButton) installButton.hidden = false;
    });
    installButton?.addEventListener('click', async () => {
      if (!installPrompt) return;
      installButton.disabled = true;
      try {
        await installPrompt.prompt();
        await installPrompt.userChoice;
      } finally {
        installPrompt = null;
        installButton.hidden = true;
        installButton.disabled = false;
      }
    });

    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('../sw.js', { scope: '../' }).catch(error => console.warn('PlumeCore 離線快取註冊失敗：', error));
    }
  }

  function safeFileName(value) {
    return String(value || 'PlumeCore-Game').trim().replace(/[\\/:*?"<>|]+/g, '_').replace(/[. ]+$/g, '') || 'PlumeCore-Game';
  }

  async function readText(path) {
    const response = await fetch(path, { cache: 'no-cache' });
    if (!response.ok) throw new Error(`無法讀取 ${path}（HTTP ${response.status}）`);
    return response.text();
  }

  function scriptSafe(text) {
    // Prevent a project script or asset string containing </script> from terminating the wrapper.
    return String(text).replace(/<\/script/gi, '<\\/script');
  }

  function exportedViewportCss(mode) {
    const common = 'html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#000}';
    const chrome = 'body.game-mode{display:flex;flex-direction:column;width:100vw;height:100vh;height:100dvh;overflow:hidden}body.game-mode main{display:flex;width:100vw;height:100vh;height:100dvh;min-width:0;min-height:0;flex:none;overflow:hidden}body.game-mode #canvasStage canvas{width:100%;height:100%;touch-action:none}body.game-mode #bottomCodeDrawer,body.game-mode #scriptModal,body.game-mode .pc-modal,body.game-mode #context-menu,body.game-mode #colliderEditorModal,body.game-mode #projectIconDialog{display:none!important}';
    if (mode === 'expand') return common + chrome + 'body.game-mode #viewport{display:flex;align-items:stretch;justify-content:stretch;width:100vw;height:100vh;height:100dvh;min-width:0;min-height:0;flex:none;overflow:hidden;background:transparent}body.game-mode #canvasStage{position:relative;width:100vw;height:100vh;height:100dvh;max-width:none;max-height:none;aspect-ratio:auto;flex:none;outline:0;box-shadow:none;background:#121212;overflow:hidden}';
    return common + chrome + 'body.game-mode #viewport{display:flex;align-items:center;justify-content:center;width:100vw;height:100vh;height:100dvh;min-width:0;min-height:0;flex:none;overflow:hidden;background:#000}body.game-mode #canvasStage{width:min(100vw,177.777778vh);width:min(100vw,177.777778dvh);height:auto;aspect-ratio:16 / 9;max-width:100vw;max-height:100vh;max-height:100dvh;flex:none}';
  }

  function resetExportCanvasLayers(body, liveCanvas) {
    const logicalHeight = Math.max(1, Number(liveCanvas?.dataset?.plumeLogicalHeight || liveCanvas?.getAttribute('height')) || 340);
    const logicalWidth = logicalHeight * 16 / 9;
    ['gameCanvas', 'postProcessCanvas', 'uiCanvas'].forEach(id => {
      const layer = body.querySelector('#' + id);
      if (layer) { layer.setAttribute('width', String(logicalWidth)); layer.setAttribute('height', String(logicalHeight)); }
    });
    return { logicalWidth, logicalHeight };
  }

  function zipCrc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      crc ^= bytes[i];
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
    return (crc ^ 0xffffffff) >>> 0;
  }
  async function zipEntryBytes(value) {
    if (value instanceof Uint8Array) return value;
    if (value instanceof ArrayBuffer) return new Uint8Array(value);
    if (value instanceof Blob) return new Uint8Array(await value.arrayBuffer());
    return new TextEncoder().encode(String(value ?? ''));
  }
  function concatZipBytes(chunks, totalLength) {
    const output = new Uint8Array(totalLength); let offset = 0;
    for (const chunk of chunks) { output.set(chunk, offset); offset += chunk.length; }
    return output;
  }
  async function compressZipPayload(bytes) {
    if (!bytes.length) return new Uint8Array(0);
    if (typeof CompressionStream !== 'function' || typeof Response !== 'function') {
      throw new Error('目前瀏覽器不支援 ZIP DEFLATE 壓縮，請使用最新版 Chrome 或 Edge。');
    }
    const run = async format => {
      const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream(format));
      return new Uint8Array(await new Response(stream).arrayBuffer());
    };
    try {
      return await run('deflate-raw');
    } catch (rawError) {
      // Older implementations expose zlib-wrapped DEFLATE only; ZIP needs the raw RFC 1951 stream.
      const wrapped = await run('deflate');
      if (wrapped.length < 6) throw rawError;
      return wrapped.subarray(2, wrapped.length - 4);
    }
  }
  function nestBrowserZipEntries(entries, folderName) {
    const archiveRoot = safeFileName(folderName);
    const nested = [{ name: archiveRoot + '/', data: '' }];
    for (const entry of entries) {
      let relative = String(entry.name || '').replace(/\\/g, '/');
      while (relative.startsWith('/')) relative = relative.slice(1);
      const parts = relative.split('/').filter(part => part && part !== '.' && part !== '..');
      if (!parts.length) throw new Error('ZIP 內含無效檔案路徑：' + entry.name);
      nested.push({ ...entry, name: archiveRoot + '/' + parts.join('/') });
    }
    return nested;
  }
  function decodeBrowserExportDataUrl(value) {
    const input = String(value || '');
    const comma = input.indexOf(',');
    if (!input.startsWith('data:') || comma < 0) throw new Error('無效的媒體 Data URL。');
    const header = input.slice(5, comma);
    const mime = String(header.split(';')[0] || 'application/octet-stream').toLowerCase();
    const payload = input.slice(comma + 1);
    if (/;base64(?:;|$)/i.test(header)) {
      const binary = atob(payload.replace(/\s/g, ''));
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      return { mime, bytes };
    }
    return { mime, bytes: new TextEncoder().encode(decodeURIComponent(payload)) };
  }

  function browserExportAssetFolder(mime) {
    if (mime.startsWith('image/')) return 'images';
    if (mime.startsWith('video/')) return 'videos';
    if (mime.startsWith('audio/')) return 'audio';
    if (/font|woff|truetype|opentype/i.test(mime)) return 'fonts';
    return 'other';
  }

  function browserExportAssetExtension(mime, originalName) {
    const known = {
      'image/png':'png','image/jpeg':'jpg','image/webp':'webp','image/gif':'gif','image/svg+xml':'svg','image/avif':'avif',
      'video/mp4':'mp4','video/webm':'webm','video/ogg':'ogv','video/quicktime':'mov',
      'audio/mpeg':'mp3','audio/mp3':'mp3','audio/wav':'wav','audio/x-wav':'wav','audio/ogg':'ogg','audio/webm':'weba','audio/mp4':'m4a','audio/aac':'aac','audio/flac':'flac',
      'font/woff':'woff','font/woff2':'woff2','application/font-woff':'woff','application/font-woff2':'woff2','application/vnd.ms-fontobject':'eot',
      'application/x-font-ttf':'ttf','application/x-font-opentype':'otf'
    };
    if (known[mime]) return known[mime];
    const match = String(originalName || '').match(/\.([a-z0-9]{1,8})$/i);
    return match ? match[1].toLowerCase() : 'bin';
  }

  function browserExportAssetHash(bytes) {
    let a = 2166136261, b = 0x9e3779b9;
    for (let i = 0; i < bytes.length; i++) {
      a = Math.imul(a ^ bytes[i], 16777619) >>> 0;
      b = Math.imul(b ^ bytes[i], 2246822519) >>> 0;
    }
    return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0');
  }

  function browserExportBytesEqual(a, b) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }

  // Export a copied project with media stored as real files. Source projects retain their
  // original Data URLs, so the editor, old projects and single-file HTML export are unchanged.
  function collectBrowserExportAssets(sourceProject) {
    const project = JSON.parse(JSON.stringify(sourceProject || {}));
    const files = [], manifestAssets = [];
    const byDataUrl = new Map(), bySignature = new Map();
    // Pixel-level color replacement uses Canvas getImageData(). Keep those source media
    // inline so file:// ZIP launches remain origin-clean for recoloring and targetOpacity.
    function collectColorProcessingMedia(root) {
      const dataUrls = new Set();
      const assetIds = new Set();
      const mediaFields = ['srcData', 'appearanceData', 'posterData', 'imageData', 'textureData'];
      const visit = value => {
        if (!value || typeof value !== 'object') return;
        if (Array.isArray(value)) { value.forEach(visit); return; }
        if (value.colorReplace && value.colorReplace.enabled === true) {
          for (const field of mediaFields) {
            const source = value[field];
            if (typeof source === 'string' && source.startsWith('data:')) dataUrls.add(source);
          }
          const assetId = value.assetId ?? value.assetID;
          if (assetId !== undefined && assetId !== null && String(assetId)) assetIds.add(String(assetId));
        }
        for (const [key, child] of Object.entries(value)) {
          if (!/^(?:scriptText|commandText|lowLevelCode|javascript|jsSource|codeText|script|code)$/i.test(key)) visit(child);
        }
      };
      visit(root);
      return { dataUrls, assetIds };
    }

    const mediaKey = /^(?:srcData|imageData|iconData|cursorData|cursorImageData|posterData|fontData|textureData)$/i;
    const codeKey = /^(?:scriptText|commandText|lowLevelCode|javascript|jsSource|codeText|script|code)$/i;
    const colorProcessingMedia = collectColorProcessingMedia(project);

    function register(value, metadata, decoded) {
      if (byDataUrl.has(value)) return byDataUrl.get(value);
      let mime = decoded.mime || String(metadata?.mime || 'application/octet-stream').toLowerCase();
      if (mime === 'application/octet-stream' && metadata?.mime) mime = String(metadata.mime).toLowerCase();
      const folder = browserExportAssetFolder(mime);
      const hash = browserExportAssetHash(decoded.bytes);
      const signature = folder + '|' + mime + '|' + decoded.bytes.length + '|' + hash;
      const candidates = bySignature.get(signature) || [];
      const duplicate = candidates.find(item => browserExportBytesEqual(item.bytes, decoded.bytes));
      if (duplicate) {
        if (metadata?.id && !duplicate.ids.includes(String(metadata.id))) duplicate.ids.push(String(metadata.id));
        if (metadata?.name && !duplicate.names.includes(String(metadata.name))) duplicate.names.push(String(metadata.name));
        const row = manifestAssets.find(item => item.path === duplicate.path);
        if (row) { row.ids = [...duplicate.ids]; row.names = [...duplicate.names]; }
        byDataUrl.set(value, duplicate.path);
        return duplicate.path;
      }
      const extension = browserExportAssetExtension(mime, metadata?.name);
      const prefix = folder === 'images' ? 'image' : folder === 'videos' ? 'video' : folder === 'audio' ? 'audio' : folder === 'fonts' ? 'font' : 'file';
      const suffix = candidates.length ? '-' + (candidates.length + 1) : '';
      const filePath = 'assets/' + folder + '/' + prefix + '-' + hash + suffix + '.' + extension;
      const row = {
        path: filePath, bytes: decoded.bytes, ids: metadata?.id ? [String(metadata.id)] : [],
        names: metadata?.name ? [String(metadata.name)] : [], mime, size: decoded.bytes.length, hash
      };
      candidates.push(row);
      bySignature.set(signature, candidates);
      files.push({ name: filePath, data: decoded.bytes });
      manifestAssets.push({
        id: String(metadata?.id || 'asset-' + manifestAssets.length),
        ids: [...row.ids], name: String(metadata?.name || prefix), names: [...row.names],
        type: folder === 'images' ? 'image' : folder === 'videos' ? 'video' : folder === 'audio' ? 'audio' : folder === 'fonts' ? 'font' : 'other',
        mime, size: decoded.bytes.length, hash, path: filePath
      });
      byDataUrl.set(value, filePath);
      return filePath;
    }

    function visit(value, key, parent, insideCode) {
      if (insideCode) return value;
      if (typeof value === 'string') {
        if (colorProcessingMedia.dataUrls.has(value)) return value;
        if (key === 'data' && parent?.id && colorProcessingMedia.assetIds.has(String(parent.id))) return value;
        if (!value.startsWith('data:')) return value;
        const decoded = decodeBrowserExportDataUrl(value);
        const media = /^(?:image|audio|video)\//i.test(decoded.mime) || /font|woff|truetype|opentype/i.test(decoded.mime);
        const assetRow = key === 'data' && parent && (parent.id || parent.type || parent.mime);
        const binaryAsset = assetRow && !/^text\//i.test(decoded.mime);
        if (!media && !binaryAsset && !mediaKey.test(String(key || ''))) return value;
        const metadata = key === 'audioData' && parent
          ? Object.assign({}, parent, { name: parent.audioName || parent.name || 'appearance-audio' })
          : (parent || {});
        return register(value, metadata, decoded);
      }
      if (Array.isArray(value)) return value.map(item => visit(item, '', null, insideCode));
      if (value && typeof value === 'object') {
        const output = {};
        for (const [childKey, childValue] of Object.entries(value)) {
          output[childKey] = visit(childValue, childKey, value, insideCode || codeKey.test(childKey));
        }
        return output;
      }
      return value;
    }

    const portableProject = visit(project, '', null, false);
    return {
      project: portableProject,
      files,
      manifest: {
        format: 'PlumeCorePortableAssets', version: 1,
        assetCount: manifestAssets.length,
        totalBytes: manifestAssets.reduce((sum, item) => sum + item.size, 0),
        preservedInlineForColorProcessing: colorProcessingMedia.dataUrls.size,
        assets: manifestAssets
      }
    };
  }

  // DEFLATE text/code at export time; retain STORE for assets that do not get smaller.
  async function buildBrowserZip(entries) {
    const encoder = new TextEncoder(), localChunks = [], centralChunks = [];
    let localOffset = 0, centralSize = 0;
    const now = new Date();
    const dosTime = ((now.getHours() & 31) << 11) | ((now.getMinutes() & 63) << 5) | (Math.floor(now.getSeconds() / 2) & 31);
    const dosDate = (((Math.max(1980, now.getFullYear()) - 1980) & 127) << 9) | (((now.getMonth() + 1) & 15) << 5) | (now.getDate() & 31);
    for (const entry of entries) {
      const name = encoder.encode(String(entry.name).replace(/\\/g, '/'));
      const originalData = await zipEntryBytes(entry.data);
      if (originalData.length > 0xffffffff || name.length > 0xffff) throw new Error('ZIP 項目超出格式限制：' + entry.name);
      const directory = String(entry.name).endsWith('/');
      let data = originalData, method = 0;
      if (!directory && originalData.length > 32) {
        const compressed = await compressZipPayload(originalData);
        if (compressed.length < originalData.length) { data = compressed; method = 8; }
      }
      if (data.length > 0xffffffff) throw new Error('ZIP 壓縮後項目超出格式限制：' + entry.name);
      const crc = zipCrc32(originalData);
      const local = new Uint8Array(30 + name.length), lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x0800, true);
      lv.setUint16(8, method, true); lv.setUint16(10, dosTime, true); lv.setUint16(12, dosDate, true);
      lv.setUint32(14, crc, true); lv.setUint32(18, data.length, true); lv.setUint32(22, originalData.length, true);
      lv.setUint16(26, name.length, true); lv.setUint16(28, 0, true); local.set(name, 30);
      localChunks.push(local, data);
      const central = new Uint8Array(46 + name.length), cv = new DataView(central.buffer);
      cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true); cv.setUint16(10, method, true); cv.setUint16(12, dosTime, true); cv.setUint16(14, dosDate, true);
      cv.setUint32(16, crc, true); cv.setUint32(20, data.length, true); cv.setUint32(24, originalData.length, true);
      cv.setUint16(28, name.length, true); cv.setUint16(30, 0, true); cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true); cv.setUint16(36, 0, true); cv.setUint32(38, directory ? 0x10 : 0, true); cv.setUint32(42, localOffset, true);
      central.set(name, 46); centralChunks.push(central);
      localOffset += local.length + data.length; centralSize += central.length;
    }
    if (entries.length > 0xffff || centralSize > 0xffffffff || localOffset > 0xffffffff) throw new Error('ZIP 封裝超出標準 ZIP32 容量。');
    const centralDirectory = concatZipBytes(centralChunks, centralSize);
    const end = new Uint8Array(22), ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true); ev.setUint16(4, 0, true); ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true); ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true); ev.setUint32(16, localOffset, true); ev.setUint16(20, 0, true);
    return new Blob([concatZipBytes(localChunks, localOffset), centralDirectory, end], { type: 'application/zip' });
  }

  async function exportStandaloneHtml(options = {}) {
    const host = window.PlumeCoreAIHost;
    if (!host || typeof host.getProjectData !== 'function') {
      alert('引擎尚未完成初始化，請稍後再匯出。');
      return;
    }
    const button = document.querySelector('button[onclick="exportGame()"]');
    const previousText = button?.textContent;
    if (button) { button.disabled = true; button.textContent = '正在封裝遊戲…'; }
    try {
      const project = host.getProjectData();
      const projectName = safeFileName(project.name);
      const windowsPackage = !!options.windows;
      project.isExportedGame = true;
      const [css, logoBlob, ...sources] = await Promise.all([
        readText('css/editor.css'),
        fetch('assets/plumecore.png').then(r => r.ok ? r.blob() : null),
        ...ENGINE_FILES.map(readText)
      ]);
      let logoData = '';
      if (logoBlob) {
        logoData = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(reader.error || new Error('讀取引擎圖示失敗。'));
          reader.readAsDataURL(logoBlob);
        });
      }

      const body = document.body.cloneNode(true);
      const liveCanvas = document.getElementById('gameCanvas');
      const exportLogical = resetExportCanvasLayers(body, liveCanvas);
      if (windowsPackage) body.querySelector('#bottomCodeDrawer')?.remove();
      body.querySelector('#plume-engine-suite')?.remove();
      body.querySelector('#openEngineSuiteBtn')?.remove();
      body.querySelectorAll('script').forEach(node => node.remove());
      const logo = body.querySelector('#plumeLogo');
      if (logo && logoData) logo.src = logoData;
      const iconPreview = body.querySelector('#projectIconPreview');
      if (iconPreview) iconPreview.remove();
      const projectLiteral = JSON.stringify(project).replace(/</g, '\\u003c');
      const gameCanvas = liveCanvas;
      const gameMeta = JSON.stringify({
        name: projectName,
        engineVersion: '12.6.23', threeDEngineVersion: '0.6.0',
        target: windowsPackage ? 'windows' : 'web',
        viewport: {
          mode: windowsPackage ? 'expand' : 'fit',
          width: 1920,
          aspectRatio: '16:9',
          height: 1080,
          renderWidth: 1920,
          renderHeight: 1080,
          logicalWidth: exportLogical.logicalWidth,
          logicalHeight: exportLogical.logicalHeight,
          baseLogicalWidth: exportLogical.logicalWidth,
          baseLogicalHeight: exportLogical.logicalHeight
        }
      }).replace(/</g, '\\u003c');
      const dataBootstrap = `window.__PC_BROWSER_GAME_DATA__=${projectLiteral};window.__PC_BROWSER_GAME_META__=${gameMeta};`;
      const safeGameName = projectName.replace(/[&<>\"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;'}[c]));
      const exportMeta = `<meta name="pc-export-target" content="${windowsPackage ? 'windows' : 'web'}"><meta name="pc-game-name" content="${safeGameName}">`;
      const embeddedScripts = sources.map(source => `<script>${scriptSafe(source)}</script>`).join('\n');
      const safeCss = css.replace(/<\/style/gi, '<\\/style');
      const html = `<!doctype html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#11131b">
${exportMeta}
<title>${projectName.replace(/[&<>\"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))}</title>
<style>${safeCss}</style>
<style id="pc-export-viewport-style">${exportedViewportCss(windowsPackage ? 'expand' : 'fit')}</style>
</head>
<body>${body.innerHTML}
<script>${dataBootstrap}</script>
${embeddedScripts}
</body>
</html>`;
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `${projectName}${windowsPackage ? '-WindowsBuild' : ''}.html`;
      anchor.style.display = 'none';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      const exportedName = anchor.download;
      if (typeof window.log === 'function') window.log(`已匯出${windowsPackage ? ' Windows 建置輸入檔' : '獨立網頁遊戲'}：${exportedName}`, 'sys');
      else alert(`已匯出 ${exportedName}。${windowsPackage ? '接著使用 PlumeCore Builder 將此檔案打包成 Windows EXE。' : '這是一個自包含的 HTML 遊戲檔，可直接用瀏覽器開啟。'}`);
    } catch (error) {
      console.error(error);
      alert(`網頁遊戲匯出失敗：${error.message}`);
    } finally {
      if (button) { button.disabled = false; button.textContent = previousText || '🎮 匯出遊戲 (.html)'; }
    }
  }


  async function exportBrowserZip() {
    const host = window.PlumeCoreAIHost;
    if (!host || typeof host.getProjectData !== 'function') { alert('引擎尚未完成初始化，請稍後再匯出。'); return; }
    const button = document.querySelector('#pcExportCenter [data-export-browser-zip]');
    if (button) { button.disabled = true; button.textContent = '正在建立 ZIP…'; }
    try {
      const sourceProject = host.getProjectData();
      sourceProject.isExportedGame = true;
      const portableAssets = collectBrowserExportAssets(sourceProject);
      const project = portableAssets.project;
      const projectName = safeFileName(project.name);
      const [css, logoBlob, logoSvgBlob, ...sources] = await Promise.all([
        readText('css/editor.css'),
        fetch('assets/plumecore.png').then(response => response.ok ? response.blob() : null),
        fetch('assets/plumecore.svg').then(response => response.ok ? response.blob() : null).catch(() => null),
        ...ENGINE_FILES.map(readText)
      ]);
      const body = document.body.cloneNode(true);
      body.querySelector('#plume-engine-suite')?.remove();
      body.querySelector('#openEngineSuiteBtn')?.remove();
      body.querySelector('#bottomCodeDrawer')?.remove();
      body.querySelectorAll('script').forEach(node => node.remove());
      body.querySelector('#projectIconPreview')?.remove();
      const liveCanvas = document.getElementById('gameCanvas');
      const { logicalWidth, logicalHeight } = resetExportCanvasLayers(body, liveCanvas);
      const logo = body.querySelector('#plumeLogo');
      if (logo && logoBlob) logo.setAttribute('src', 'assets/plumecore.png');
      const renderWidth = 1920;
      const renderHeight = 1080;
      const projectLiteral = JSON.stringify(project).replace(/</g, '\\u003c');
      const gameMeta = JSON.stringify({
        name: projectName, engineVersion: '12.6.23', threeDEngineVersion: '0.6.0', target: 'web',
        viewport: { mode: 'expand', aspectRatio: '16:9', width: renderWidth, height: renderHeight, renderWidth, renderHeight, logicalWidth, logicalHeight, baseLogicalWidth: logicalWidth, baseLogicalHeight: logicalHeight }
      }).replace(/</g, '\\u003c');
      const projectBootstrap = 'window.__PC_BROWSER_GAME_DATA__=' + projectLiteral + ';\nwindow.__PC_BROWSER_GAME_META__=' + gameMeta + ';\n';
      const scriptTags = ENGINE_FILES.map(path => '<script src="' + path + '"></script>').join('\n');
      const gameName = projectName.replace(/[&<>"]/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[char]));
      const html = [
        '<!doctype html>', '<html lang="zh-Hant">', '<head>',
        '<meta charset="utf-8">', '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">',
        '<meta name="theme-color" content="#11131b">',
        '<meta name="pc-export-target" content="web"><meta name="pc-game-name" content="' + gameName + '">',
        '<link rel="icon" type="image/png" href="assets/plumecore.png">',
        '<link rel="stylesheet" href="css/editor.css">',
        '<title>' + gameName + '</title>',
        '<style id="pc-export-viewport-style">' + exportedViewportCss('expand') + '</style>', '</head>', '<body>', body.innerHTML,
        '<script src="data/project-data.js"></script>', scriptTags, '</body>', '</html>'
      ].join('\\n');
      const entries = [
        { name: 'index.html', data: html },
        { name: 'data/project-data.js', data: projectBootstrap },
        { name: 'css/editor.css', data: css },
        ...ENGINE_FILES.map((path, index) => ({ name: path, data: sources[index] })),
        { name: 'README.txt', data: projectName + '\nPlumeCore 瀏覽器版遊戲\n\n啟動方式：解壓縮 ZIP 後，開啟「' + projectName + '/index.html」。所有檔案都已放在同一個專案資料夾內，請勿拆開。\n\n圖片、影片、音訊、字型等媒體會存放在 assets/ 對應資料夾；assets/manifest.json 是資源索引。資源以原始位元組封裝，不進行有損轉碼。\n\n此版本使用 1920×1080 Full HD 渲染緩衝區，遊戲基準視野為精確 16:9；非 16:9 螢幕會擴展可視世界，不拉伸畫面。' },
        { name: 'assets/' + 'manifest.json', data: JSON.stringify(portableAssets.manifest, null, 2) },
        ...portableAssets.files
      ];
      if (logoBlob) entries.push({ name: 'assets/plumecore.png', data: logoBlob });
      if (logoSvgBlob) entries.push({ name: 'assets/plumecore.svg', data: logoSvgBlob });
      const wasm = await fetch('native/plume_material_core.wasm').then(response => response.ok ? response.blob() : null).catch(() => null);
      if (wasm) entries.push({ name: 'native/plume_material_core.wasm', data: wasm });
      const archiveEntries = nestBrowserZipEntries(entries, projectName);
      const zipBlob = await buildBrowserZip(archiveEntries);
      const url = URL.createObjectURL(zipBlob);
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = projectName + '-Browser.zip'; anchor.style.display = 'none';
      document.body.appendChild(anchor); anchor.click(); anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      const message = '已匯出瀏覽器版 ZIP：' + projectName + '-Browser.zip（' + entries.length + ' 個檔案，DEFLATE 壓縮）。解壓縮後開啟「' + projectName + '/index.html」即可啟動。';
      if (typeof window.log === 'function') window.log(message, 'sys'); else alert(message);
    } catch (error) {
      console.error(error); alert('瀏覽器版 ZIP 匯出失敗：' + error.message);
    } finally {
      if (button) { button.disabled = false; button.textContent = '匯出瀏覽器版 ZIP'; }
    }
  }


  async function exportTemplateZip() {
    const host = window.PlumeCoreAIHost;
    if (!host || typeof host.getProjectData !== 'function') {
      alert('引擎尚未完成初始化，請稍後再建立範本。');
      return;
    }
    const button = document.querySelector('#pcExportCenter [data-export-template]');
    const previousText = button?.textContent;
    if (button) { button.disabled = true; button.textContent = '正在建立範本…'; }
    try {
      if (!window.PlumeTemplateSystem?.createManifest) throw new Error('範本系統尚未載入。');
      const sourceProject = host.getProjectData();
      const nameInput = document.querySelector('#pcExportCenter [data-template-name]');
      const authorInput = document.querySelector('#pcExportCenter [data-template-author]');
      const descriptionInput = document.querySelector('#pcExportCenter [data-template-description]');
      const languageInput = document.querySelector('#pcExportCenter [data-template-language]');
      const templateName = String(nameInput?.value || sourceProject.name || 'PlumeCore 範本').trim().slice(0, 120) || 'PlumeCore 範本';
      if (!languageInput?.value) throw new Error('請先選擇範本使用的程式語言。');
      const metadata = {
        name: templateName,
        author: String(authorInput?.value || '').trim().slice(0, 120),
        description: String(descriptionInput?.value || '').trim().slice(0, 2000),
        scriptingLanguage: languageInput.value
      };
      const portable = collectBrowserExportAssets(sourceProject);
      const project = portable.project;
      project.scriptLanguage = metadata.scriptingLanguage;
      const manifest = window.PlumeTemplateSystem.createManifest(project, metadata, { engineVersion: '12.6.23' });
      const compatibility = window.PlumeTemplateSystem.validateProject(project, manifest, { engineVersion: '12.6.23' });
      if (!compatibility.valid) {
        throw new Error('目前專案尚未符合範本語言規則：' + compatibility.errors.join('；'));
      }
      project.templateManifest = manifest;
      const entries = [
        { name: 'manifest.json', data: JSON.stringify(manifest, null, 2) },
        { name: manifest.projectFile, data: JSON.stringify(project, null, 2) },
        { name: 'assets/' + 'manifest.json', data: JSON.stringify(portable.manifest, null, 2) },
        ...portable.files,
        { name: 'README.txt', data:
          metadata.name + '\nPlumeCore 專案範本\n\n' +
          '匯入方式：在 PlumeCore 編輯器上方選擇「開啟專案／範本」，再選取本 ZIP。\n' +
          '範本包含 manifest.json、project.json 與 assets/ 素材資料夾。匯入時會檢查引擎、API、程式語言及素材完整性。\n' +
          '匯入時只檢查程式語言宣告與專案內容是否一致；PlumeCore 不會自動改寫或轉換任何程式碼。\n\n' +
          '素材以原始位元組保存；啟用像素顏色替換的圖片與影片會繼續保留為內嵌資料，以維持取色與透明度功能。'
        }
      ];
      const archiveEntries = nestBrowserZipEntries(entries, safeFileName(templateName));
      const blob = await buildBrowserZip(archiveEntries);
      if (blob.size > 64 * 1024 * 1024) {
        throw new Error('範本 ZIP 超過 64 MB 匯入上限；請減少大型素材後再匯出。');
      }
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = safeFileName(templateName) + '.plumetemplate.zip';
      anchor.style.display = 'none';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      const message = '已建立 PlumeCore 範本 ZIP：' + anchor.download + '（' + entries.length + ' 個檔案，含 ' + portable.files.length + ' 個外部素材檔）。';
      if (typeof window.log === 'function') window.log(message, 'sys'); else alert(message);
    } catch (error) {
      console.error(error);
      alert('範本 ZIP 建立失敗：' + error.message);
    } finally {
      if (button) { button.disabled = false; button.textContent = previousText || '建立範本 ZIP'; }
    }
  }

  function installExportCenter() {
    if (document.getElementById('pcExportCenter')) return;
    const style = document.createElement('style');
    style.textContent =
      '#pcExportCenter[hidden]{display:none!important}' +
      '#pcExportCenter{position:fixed;inset:0;z-index:100000;background:#070a0edb;display:grid;place-items:center;padding:20px;font-family:Segoe UI,"Microsoft JhengHei",sans-serif}' +
      '#pcExportCenter .pc-export-window{width:min(920px,96vw);background:#151c23;border:1px solid #34434e;box-shadow:0 24px 90px #000a;border-radius:7px;color:#dce6ec;overflow:hidden}' +
      '#pcExportCenter .pc-export-head{height:54px;display:flex;align-items:center;justify-content:space-between;padding:0 18px;border-bottom:1px solid #2b3741;background:#19222a}' +
      '#pcExportCenter .pc-export-head strong{font-size:14px;letter-spacing:.3px}' +
      '#pcExportCenter .pc-export-close{width:30px;height:30px;background:#202c35;border:1px solid #3b4a55;color:#aab8c0;border-radius:4px;cursor:pointer}' +
      '#pcExportCenter .pc-export-body{padding:20px}' +
      '#pcExportCenter .pc-export-intro{font-size:11px;line-height:1.7;color:#91a1aa;margin:0 0 16px}' +
      '#pcExportCenter .pc-export-options{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}' +
      '#pcExportCenter .pc-export-card{min-width:0;background:#10171d;border:1px solid #34434d;border-radius:5px;padding:16px;display:flex;flex-direction:column;gap:10px}' +
      '#pcExportCenter .pc-export-card h3{font-size:13px;margin:0;color:#e2edf2}' +
      '#pcExportCenter .pc-export-card p{font-size:10px;line-height:1.7;color:#8698a3;margin:0;flex:1}' +
      '#pcExportCenter .pc-export-card button{border:1px solid #287a91;background:#15556c;color:#e5f8fc;border-radius:4px;padding:9px 10px;font-size:11px;cursor:pointer}' +
      '#pcExportCenter .pc-export-card button:hover{background:#1a718b}' +
      '#pcExportCenter .pc-export-card.windows{border-color:#326b68}' +
      '#pcExportCenter .pc-export-card.windows button{background:#17685c;border-color:#2b9b89}' +
      '#pcExportCenter .pc-template-meta{display:grid;gap:7px;margin:2px 0 4px}' +
      '#pcExportCenter .pc-template-meta label{display:grid;gap:4px;font-size:10px;color:#9db0bb}' +
      '#pcExportCenter .pc-template-meta input,#pcExportCenter .pc-template-meta textarea{width:100%;box-sizing:border-box;border:1px solid #3a4a55;background:#0d141a;color:#e0eaf0;border-radius:3px;padding:7px;font:11px Segoe UI,"Microsoft JhengHei",sans-serif}' +
      '#pcExportCenter .pc-template-meta textarea{min-height:48px;resize:vertical}' +
      '#pcExportCenter .pc-export-foot{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-top:16px;padding-top:14px;border-top:1px solid #2b3741;font-size:10px;color:#83949e}' +
      '#pcExportCenter a{color:#82d9dc;text-decoration:none}' +
      '@media(max-width:760px){#pcExportCenter .pc-export-options{grid-template-columns:1fr}#pcExportCenter .pc-export-body{padding:14px}}';
    document.head.appendChild(style);
    const modal = document.createElement('div');
    modal.id = 'pcExportCenter';
    modal.hidden = true;
    modal.innerHTML =
      '<section class="pc-export-window" role="dialog" aria-modal="true" aria-labelledby="pcExportTitle">' +
      '<header class="pc-export-head"><strong id="pcExportTitle">PlumeCore 匯出中心</strong><button type="button" class="pc-export-close" aria-label="關閉">×</button></header>' +
      '<div class="pc-export-body">' +
      '<p class="pc-export-intro">選擇輸出格式。HTML 與瀏覽器 ZIP 用於發佈遊戲；PlumeCore 範本 ZIP 用於分享可再次編輯的專案，保留節點、組件、程式碼、房間與素材，可從上方「開啟專案／範本」匯入。</p>' +
      '<div class="pc-export-options">' +
      '<article class="pc-export-card"><h3>HTML5 單檔網頁遊戲</h3><p>輸出單一自包含 HTML 檔，可用 Chrome、Edge 開啟，也能放到網站或 GitHub Pages。</p><button type="button" data-export-web>匯出網頁遊戲 (.html)</button></article>' +
      '<article class="pc-export-card"><h3>瀏覽器版資料夾 ZIP</h3><p>ZIP 會先建立專案名稱資料夾；圖片、影片、音訊與字型改以獨立檔案存放於 assets/，專案資料只保留相對路徑，重複二進位資源只封裝一份；啟用顏色替換的圖片／影片會保留內嵌，以確保 Canvas 像素取色及目標透明度正常。程式碼使用 DEFLATE，媒體不做有損轉碼。解壓後開啟 index.html，遊戲呈現與功能維持相同。</p><button type="button" data-export-browser-zip>匯出瀏覽器版 ZIP</button></article>' +
      '<article class="pc-export-card windows"><h3>Windows 桌面遊戲</h3><p>匯出專用 HTML 建置輸入檔。接著在 Builder 選擇「單檔可攜 EXE」、「安裝程式 Setup.exe」或「未封裝資料夾」。</p><button type="button" data-export-windows>匯出 Windows 建置檔</button></article>' +
      '<article class="pc-export-card"><h3>PlumeCore 專案範本 ZIP</h3><p>輸出可再次編輯的專案範本。上傳者必須標示此專案使用的程式語言；匯入只檢查標記與專案內容，不會改寫程式碼。</p>' +
      '<div class="pc-template-meta"><label>範本名稱<input type="text" maxlength="120" data-template-name></label><label>程式語言<select data-template-language required><option value="javascript">JavaScript</option><option value="csharp">C#</option><option value="cpp">C++</option><option value="python">Python</option></select></label><label>作者<input type="text" maxlength="120" data-template-author placeholder="選填"></label><label>簡介<textarea maxlength="2000" data-template-description placeholder="簡單介紹這個範本"></textarea></label></div>' +
      '<button type="button" data-export-template>建立範本 ZIP</button><small>匯入：關閉此視窗，使用上方「開啟專案／範本」選擇 ZIP。</small></article>' +
      '</div><div class="pc-export-foot"><span>範本 ZIP 不會發布到網站；它是可自行分享的專案套件。</span><a href="../builder/" target="_blank" rel="noopener">Builder 安裝與使用說明 ↗</a></div>' +
      '</div></section>';
    document.body.appendChild(modal);
    const close = () => { modal.hidden = true; };
    modal.querySelector('.pc-export-close').addEventListener('click', close);
    modal.addEventListener('click', event => { if (event.target === modal) close(); });
    modal.querySelector('[data-export-web]').addEventListener('click', () => { close(); exportStandaloneHtml({ windows: false }); });
    modal.querySelector('[data-export-browser-zip]').addEventListener('click', () => { close(); exportBrowserZip(); });
    modal.querySelector('[data-export-windows]').addEventListener('click', () => { close(); exportStandaloneHtml({ windows: true }); });
    modal.querySelector('[data-export-template]').addEventListener('click', exportTemplateZip);
    const templateNameInput = modal.querySelector('[data-template-name]');
    if (templateNameInput && window.PlumeCoreAIHost?.getProjectData) {
      try {
        const project = window.PlumeCoreAIHost.getProjectData();
        templateNameInput.value = String(project.name || '我的 PlumeCore 範本');
        const languageInput = modal.querySelector('[data-template-language]');
        if (languageInput && project.scriptLanguage) languageInput.value = String(project.scriptLanguage);
      } catch (_) {}
    }
    document.addEventListener('keydown', event => { if (event.key === 'Escape' && !modal.hidden) close(); });
  }

  function openExportCenter(focusWindows = false) {
    const modal = document.getElementById('pcExportCenter');
    if (!modal) return;
    modal.hidden = false;
    const target = modal.querySelector(focusWindows ? '[data-export-windows]' : '[data-export-web]');
    if (target) target.focus();
  }

  window.exportGame = () => openExportCenter(false);
  window.exportBrowserZip = exportBrowserZip;
  window.exportTemplateZip = exportTemplateZip;
  window.exportProjectExe = () => openExportCenter(true);
  applyBrowserUI();
  installExportCenter();
})();
