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
    'js/material-core.js',
    'js/material-renderer.js',
    'js/lighting-system.js',
    'js/engine-source-access.js',
    'js/editor-panels.js',
    'js/electron-fs-adapter.js',
    'js/hub-project-bridge.js',
    'js/browser-storage.js',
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

  async function exportStandaloneHtml() {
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
      body.querySelectorAll('script').forEach(node => node.remove());
      const logo = body.querySelector('#plumeLogo');
      if (logo && logoData) logo.src = logoData;
      const iconPreview = body.querySelector('#projectIconPreview');
      if (iconPreview) iconPreview.remove();
      const projectLiteral = JSON.stringify(project).replace(/</g, '\\u003c');
      const dataBootstrap = `window.__PC_BROWSER_GAME_DATA__=${projectLiteral};`;
      const embeddedScripts = sources.map(source => `<script>${scriptSafe(source)}</script>`).join('\n');
      const safeCss = css.replace(/<\/style/gi, '<\\/style');
      const html = `<!doctype html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#11131b">
<title>${projectName.replace(/[&<>\"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))}</title>
<style>${safeCss}</style>
<style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#000}body.game-mode #viewport{width:100vw;height:100vh}body.game-mode #canvasStage{width:100vw;height:100vh}body.game-mode #canvasStage canvas{width:100%;height:100%;touch-action:none}body.game-mode #bottomCodeDrawer,body.game-mode #scriptModal,body.game-mode .pc-modal,body.game-mode #context-menu,body.game-mode #colliderEditorModal,body.game-mode #projectIconDialog{display:none!important}</style>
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
      anchor.download = `${projectName}.html`;
      anchor.style.display = 'none';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      if (typeof window.log === 'function') window.log(`已匯出獨立網頁遊戲：${projectName}.html`, 'sys');
      else alert(`已匯出 ${projectName}.html。這是一個自包含的 HTML 遊戲檔，可直接用瀏覽器開啟。`);
    } catch (error) {
      console.error(error);
      alert(`網頁遊戲匯出失敗：${error.message}`);
    } finally {
      if (button) { button.disabled = false; button.textContent = previousText || '🎮 匯出遊戲 (.html)'; }
    }
  }

  window.exportGame = exportStandaloneHtml;
  window.exportProjectExe = () => alert('瀏覽器版不會直接執行本機 EXE 編譯。PlumeCore 目前可匯出獨立 HTML 遊戲；Windows EXE 將由後續可選的建置服務處理，不要求使用者安裝 Electron 或 NW.js。');
  applyBrowserUI();
})();
