/* PlumeCore Web Platform — browser UX, offline install and standalone HTML export. */
(() => {
  'use strict';
  const ENGINE_FILES = [
    'js/app-archive.js',
    'js/priority-system.js',
    'js/command-system.js',
    'js/low-level-code.js',
    'js/room-system.js',
    'js/component-system.js',
    'js/ui-system.js',
    'js/post-process-system.js',
    'js/shape-geometry.js',
    'js/contact-physics.js',
    'js/material-core.js',
    'js/color-replace.js',
    'js/material-renderer.js',
    'js/lighting-system.js',
    'js/engine-source-access.js',
    'js/editor-panels.js',
    'js/electron-fs-adapter.js',
    'js/hub-project-bridge.js',
    'js/browser-storage.js',
    'js/engine-suite.js',
    'js/core.js',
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
      body.querySelector('#plume-engine-suite')?.remove();
      body.querySelector('#openEngineSuiteBtn')?.remove();
      body.querySelectorAll('script').forEach(node => node.remove());
      const logo = body.querySelector('#plumeLogo');
      if (logo && logoData) logo.src = logoData;
      const iconPreview = body.querySelector('#projectIconPreview');
      if (iconPreview) iconPreview.remove();
      const projectLiteral = JSON.stringify(project).replace(/</g, '\\u003c');
      const gameCanvas = document.getElementById('gameCanvas');
      const gameMeta = JSON.stringify({
        name: projectName,
        engineVersion: '12.2.8', threeDEngineVersion: '0.3.0',
        target: windowsPackage ? 'windows' : 'web',
        viewport: {
          mode: 'fit',
          width: Math.max(1, Math.round(Number(gameCanvas?.getAttribute('width')) || 520)),
          height: Math.max(1, Math.round(Number(gameCanvas?.getAttribute('height')) || 340))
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
<style id="pc-export-viewport-style">
html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#000}
body.game-mode{display:flex;flex-direction:column;width:100vw;height:100vh;height:100dvh}
body.game-mode main{display:flex;width:100vw;height:100vh;height:100dvh;min-width:0;min-height:0;flex:none;overflow:hidden}
body.game-mode #viewport{display:flex;align-items:center;justify-content:center;width:100vw;height:100vh;height:100dvh;min-width:0;min-height:0;flex:none;overflow:hidden;background:#000}
body.game-mode #canvasStage{width:min(100vw,152.941176vh);width:min(100vw,152.941176dvh);height:auto;aspect-ratio:26 / 17;max-width:100vw;max-height:100vh;max-height:100dvh;flex:none}
body.game-mode #canvasStage canvas{width:100%;height:100%;touch-action:none}
body.game-mode #bottomCodeDrawer,body.game-mode #scriptModal,body.game-mode .pc-modal,body.game-mode #context-menu,body.game-mode #colliderEditorModal,body.game-mode #projectIconDialog{display:none!important}
</style>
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

  function installExportCenter() {
    if (document.getElementById('pcExportCenter')) return;
    const style = document.createElement('style');
    style.textContent =
      '#pcExportCenter[hidden]{display:none!important}' +
      '#pcExportCenter{position:fixed;inset:0;z-index:100000;background:#070a0edb;display:grid;place-items:center;padding:20px;font-family:Segoe UI,"Microsoft JhengHei",sans-serif}' +
      '#pcExportCenter .pc-export-window{width:min(720px,96vw);background:#151c23;border:1px solid #34434e;box-shadow:0 24px 90px #000a;border-radius:7px;color:#dce6ec;overflow:hidden}' +
      '#pcExportCenter .pc-export-head{height:54px;display:flex;align-items:center;justify-content:space-between;padding:0 18px;border-bottom:1px solid #2b3741;background:#19222a}' +
      '#pcExportCenter .pc-export-head strong{font-size:14px;letter-spacing:.3px}' +
      '#pcExportCenter .pc-export-close{width:30px;height:30px;background:#202c35;border:1px solid #3b4a55;color:#aab8c0;border-radius:4px;cursor:pointer}' +
      '#pcExportCenter .pc-export-body{padding:20px}' +
      '#pcExportCenter .pc-export-intro{font-size:11px;line-height:1.7;color:#91a1aa;margin:0 0 16px}' +
      '#pcExportCenter .pc-export-options{display:grid;grid-template-columns:1fr 1fr;gap:12px}' +
      '#pcExportCenter .pc-export-card{min-width:0;background:#10171d;border:1px solid #34434d;border-radius:5px;padding:16px;display:flex;flex-direction:column;gap:10px}' +
      '#pcExportCenter .pc-export-card h3{font-size:13px;margin:0;color:#e2edf2}' +
      '#pcExportCenter .pc-export-card p{font-size:10px;line-height:1.7;color:#8698a3;margin:0;flex:1}' +
      '#pcExportCenter .pc-export-card button{border:1px solid #287a91;background:#15556c;color:#e5f8fc;border-radius:4px;padding:9px 10px;font-size:11px;cursor:pointer}' +
      '#pcExportCenter .pc-export-card button:hover{background:#1a718b}' +
      '#pcExportCenter .pc-export-card.windows{border-color:#326b68}' +
      '#pcExportCenter .pc-export-card.windows button{background:#17685c;border-color:#2b9b89}' +
      '#pcExportCenter .pc-export-foot{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-top:16px;padding-top:14px;border-top:1px solid #2b3741;font-size:10px;color:#83949e}' +
      '#pcExportCenter a{color:#82d9dc;text-decoration:none}' +
      '@media(max-width:620px){#pcExportCenter .pc-export-options{grid-template-columns:1fr}#pcExportCenter .pc-export-body{padding:14px}}';
    document.head.appendChild(style);
    const modal = document.createElement('div');
    modal.id = 'pcExportCenter';
    modal.hidden = true;
    modal.innerHTML =
      '<section class="pc-export-window" role="dialog" aria-modal="true" aria-labelledby="pcExportTitle">' +
      '<header class="pc-export-head"><strong id="pcExportTitle">PlumeCore 匯出中心</strong><button type="button" class="pc-export-close" aria-label="關閉">×</button></header>' +
      '<div class="pc-export-body">' +
      '<p class="pc-export-intro">選擇遊戲輸出平台。HTML 可直接在瀏覽器執行；Windows EXE 會先匯出建置輸入檔，再交由本機 PlumeCore Builder 打包。兩種輸出都保留編輯器 520×340 攝影機視野，依螢幕等比例縮放置中，不會因畫面比例改變可視世界範圍。</p>' +
      '<div class="pc-export-options">' +
      '<article class="pc-export-card"><h3>HTML5 網頁遊戲</h3><p>輸出單一自包含 HTML 檔，可用 Chrome、Edge 開啟，也能放到網站或 GitHub Pages。</p><button type="button" data-export-web>匯出網頁遊戲 (.html)</button></article>' +
      '<article class="pc-export-card windows"><h3>Windows 桌面遊戲</h3><p>匯出專用 HTML 建置輸入檔。接著在 Builder 選擇「單檔可攜 EXE」、「安裝程式 Setup.exe」或「未封裝資料夾」。</p><button type="button" data-export-windows>匯出 Windows 建置檔</button></article>' +
      '</div><div class="pc-export-foot"><span>Windows 打包需要在本機執行 PlumeCore Builder。</span><a href="../builder/" target="_blank" rel="noopener">Builder 安裝與使用說明 ↗</a></div>' +
      '</div></section>';
    document.body.appendChild(modal);
    const close = () => { modal.hidden = true; };
    modal.querySelector('.pc-export-close').addEventListener('click', close);
    modal.addEventListener('click', event => { if (event.target === modal) close(); });
    modal.querySelector('[data-export-web]').addEventListener('click', () => { close(); exportStandaloneHtml({ windows: false }); });
    modal.querySelector('[data-export-windows]').addEventListener('click', () => { close(); exportStandaloneHtml({ windows: true }); });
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
  window.exportProjectExe = () => openExportCenter(true);
  applyBrowserUI();
  installExportCenter();
})();
