'use strict';
(() => {
  const api = window.plumeBuilder;
  const $ = id => document.getElementById(id);
  const state = { game: null, icon: null, steamDll: null, building: false };

  function addLog(message) {
    const log = $('buildLog');
    const current = log.textContent.trim();
    log.textContent = (current ? current + '\n' : '') + String(message);
    log.scrollTop = log.scrollHeight;
  }
  function setGame(info) {
    state.game = info;
    $('gameFileName').textContent = info ? info.name : '將遊戲 HTML 拖曳到這裡';
    $('gameFileMeta').textContent = info
      ? '檔案大小：' + (info.size / 1024 / 1024).toFixed(2) + ' MB'
      : '或按下方按鈕選擇由 PlumeCore 匯出的檔案';
    $('buildButton').disabled = !info || state.building;
    const steamPanel = $('steamBuildPanel');
    const steamEnabled = !!(info && info.steam && info.steam.enabled);
    steamPanel.hidden = !steamEnabled;
    if (steamEnabled) {
      $('steamAppId').textContent = info.steam.appId || '未設定（請回編輯器補上 App ID）';
      $('steamDllName').textContent = state.steamDll ? state.steamDll.name : '尚未選擇 steam_api64.dll';
    }
    if (info && !$('gameName').dataset.manual) {
      $('gameName').value = info.name.replace(/\.html?$/i, '').replace(/-WindowsBuild$/i, '');
    }
  }
  function setBusy(busy) {
    state.building = busy;
    $('buildButton').disabled = busy || !state.game;
    $('buildButton').textContent = busy ? '正在建置…' : '開始建置 Windows EXE';
  }
  async function chooseGame() {
    try {
      const info = await api.selectGame();
      if (info) { setGame(info); addLog('已載入遊戲：' + info.name); }
    } catch (error) { addLog('讀取失敗：' + error.message); }
  }
  async function registerDroppedFile(file) {
    if (!file) return;
    try {
      const filePath = api.getPathForFile(file);
      if (!filePath) throw new Error('無法讀取拖入檔案的本機路徑。');
      const info = await api.registerDroppedGame(filePath);
      setGame(info);
      addLog('已載入拖曳遊戲：' + info.name);
    } catch (error) { addLog('讀取失敗：' + error.message); }
  }
  async function startBuild() {
    if (!state.game || state.building) return;
    setBusy(true);
    $('buildLog').textContent = '';
    addLog('正在驗證設定…');
    try {
      const result = await api.buildGame({
        gameName: $('gameName').value.trim(),
        version: $('gameVersion').value.trim(),
        target: $('target').value,
        width: $('windowWidth').value,
        height: $('windowHeight').value,
        fullscreen: $('fullscreen').checked
      });
      if (result && result.ok) addLog('完成。請確認上方輸出位置。');
      else if (result && result.error) addLog('建置中止：' + result.error);
    } catch (error) { addLog('建置失敗：' + error.message); }
    finally { setBusy(false); }
  }

  $('chooseGameButton').addEventListener('click', chooseGame);
  $('chooseSteamDllButton').addEventListener('click', async () => {
    try {
      const info = await api.selectSteamDll();
      if (!info) return;
      state.steamDll = info;
      $('steamDllName').textContent = info.name + ' · ' + (info.size / 1024 / 1024).toFixed(2) + ' MB';
      addLog('已驗證 Steamworks x64 DLL：' + info.name);
    } catch (error) { addLog('Steamworks DLL 選取失敗：' + error.message); }
  });
  $('chooseIconButton').addEventListener('click', async () => {
    try {
      const info = await api.selectIcon();
      if (!info) return;
      state.icon = info;
      $('iconName').textContent = info.name;
      addLog('已設定 Windows 圖示：' + info.name);
    } catch (error) { addLog('圖示選取失敗：' + error.message); }
  });
  $('chooseOutputButton').addEventListener('click', async () => {
    try {
      const location = await api.selectOutput();
      if (location) $('outputPath').textContent = location;
    } catch (error) { addLog('選取輸出位置失敗：' + error.message); }
  });
  $('openOutputButton').addEventListener('click', () => api.openOutput().catch(error => addLog(error.message)));
  $('buildButton').addEventListener('click', startBuild);
  $('clearLogButton').addEventListener('click', () => { $('buildLog').textContent = '紀錄已清除。'; });
  $('gameName').addEventListener('input', () => { $('gameName').dataset.manual = 'true'; });

  const dropZone = $('dropZone');
  dropZone.addEventListener('dragover', event => { event.preventDefault(); dropZone.classList.add('dragging'); });
  dropZone.addEventListener('dragleave', () => dropZone.classList.remove('dragging'));
  dropZone.addEventListener('drop', event => {
    event.preventDefault();
    dropZone.classList.remove('dragging');
    registerDroppedFile(event.dataTransfer && event.dataTransfer.files[0]);
  });
  dropZone.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); chooseGame(); }
  });

  api.onLog(addLog);
  api.onDone(payload => {
    setBusy(false);
    if (payload && Array.isArray(payload.artifacts)) payload.artifacts.forEach(item => addLog('輸出：' + item));
  });
  api.onError(payload => { setBusy(false); if (payload && payload.message) addLog(payload.message); });
  api.initialize().then(info => {
    $('outputPath').textContent = info.outputDirectory;
    $('nodeStatus').textContent = '偵測到 ' + info.nodeVersion + '。建置要求 Node.js 22+；Steamworks 要求 22.18+。';
    if (!/^v(2[2-9]|[3-9]\d)\./.test(info.nodeVersion)) $('nodeStatus').textContent += ' 目前版本可能過舊，請更新 Node.js。';
  }).catch(error => { $('nodeStatus').textContent = '讀取環境失敗：' + error.message; });
})();
