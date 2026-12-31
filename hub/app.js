(() => {
  'use strict';
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const HUB_DB = 'PlumeCoreHubWeb', HUB_STORE = 'settings';
  const ENGINE_DB = 'PlumeCoreBrowser', ENGINE_STORE = 'projects';
  const PROJECT_INDEX_KEY = 'projects-index-v1';
  const PROJECT_RENAME_CHANNEL = typeof BroadcastChannel === 'function' ? new BroadcastChannel('PlumeCoreHubProjects') : null;
  // Supabase Publishable Key is intentionally public. Never place a service_role/secret key here.
  const DEFAULT_SUPABASE_CONFIG = Object.freeze({
    url: 'https://lwoitoddgblhfjapyhym.supabase.co',
    key: 'sb_publishable_fHaTUsXFaE2pN9ZSDIklFA_2WvTlbO3'
  });
  const state = { projects: [], selectedProjectId: null, client: null, authSubscription: null, user: null, config: null, cloud: [], toastTimer: 0 };

  function escapeHtml(value) { return String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  function notify(message, type = '') { const node = $('#toast'); node.textContent = message; node.className = `toast show ${type}`.trim(); clearTimeout(state.toastTimer); state.toastTimer = setTimeout(() => node.className = 'toast', 3200); }
  function setStatus(message) { $('#statusText').textContent = message; }
  function dateLabel(value) { const d = new Date(value); return Number.isFinite(d.getTime()) ? d.toLocaleString('zh-TW',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}) : '尚未修改'; }
  function projectType(project) { return project?.projectType === 'video' || String(project?.engineVersion || '').startsWith('video-') ? 'video' : 'game'; }
  function engineType(project) { return project?.engineType === '3d' ? '3d' : '2d'; }
  function engineLabel(project) { return projectType(project) === 'video' ? 'PlumeCore Video · 影片剪輯' : 'PlumeCore · 遊戲引擎'; }
  function id() { return crypto.randomUUID ? crypto.randomUUID() : `pc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,9)}`; }

  function openDb(name, version, storeName) {
    return new Promise((resolve, reject) => {
      const r = indexedDB.open(name, version);
      r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(storeName)) r.result.createObjectStore(storeName); };
      r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error);
    });
  }
  async function dbValue(name, version, storeName, key, mode = 'readonly', value) {
    const db = await openDb(name, version, storeName);
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode), store = tx.objectStore(storeName);
      const req = mode === 'readwrite' ? (value === undefined ? store.delete(key) : store.put(value, key)) : store.get(key);
      req.onerror = () => reject(req.error); tx.oncomplete = () => resolve(mode === 'readonly' ? req.result : value); tx.onerror = () => reject(tx.error);
    });
  }
  const localGet = key => dbValue(HUB_DB,1,HUB_STORE,key);
  const localSet = (key,value) => dbValue(HUB_DB,1,HUB_STORE,key,'readwrite',value);
  const readProjectData = projectId => dbValue(ENGINE_DB,1,ENGINE_STORE,`PlumeCore.autosave.v11.${projectId}`);
  const writeProjectData = (projectId,data) => dbValue(ENGINE_DB,1,ENGINE_STORE,`PlumeCore.autosave.v11.${projectId}`,'readwrite',JSON.stringify(data));

  async function scanProjectAutosaves() {
    const db = await openDb(ENGINE_DB, 1, ENGINE_STORE);
    return new Promise((resolve, reject) => {
      const tx = db.transaction(ENGINE_STORE, 'readonly');
      const store = tx.objectStore(ENGINE_STORE);
      const keysRequest = store.getAllKeys();
      const valuesRequest = store.getAll();
      let keys = [], values = [];
      keysRequest.onsuccess = () => { keys = keysRequest.result || []; };
      valuesRequest.onsuccess = () => { values = valuesRequest.result || []; };
      tx.oncomplete = () => resolve(keys.map((key, index) => ({ key: String(key), value: values[index] })));
      tx.onerror = () => reject(tx.error || new Error('無法掃描引擎專案存檔。'));
      tx.onabort = () => reject(tx.error || new Error('掃描引擎專案存檔已中止。'));
    });
  }

  async function loadProjects() {
    let indexError = null, scanError = null, saved = [];
    try {
      const index = await localGet(PROJECT_INDEX_KEY);
      if (Array.isArray(index)) saved = index;
    } catch (error) {
      indexError = error;
      console.warn('Hub 專案索引讀取失敗，改用引擎存檔重建。', error);
    }
    const byId = new Map(saved.filter(p => p && p.id).map(p => [String(p.id), p]));
    for (const project of byId.values()) {
      project.projectType = projectType(project);
      if (project.projectType === 'game' && project.engineType !== '3d') project.engineType = '2d';
    }
    let recoveredCount = 0;
    try {
      const records = await scanProjectAutosaves();
      const prefix = 'PlumeCore.autosave.v11.';
      for (const record of records) {
        if (!record.key.startsWith(prefix)) continue;
        try {
          const data = typeof record.value === 'string' ? JSON.parse(record.value) : record.value;
          if (!data || !Array.isArray(data.objects)) continue;
          const projectId = record.key.slice(prefix.length);
          if (!projectId) continue;
          const existing = byId.get(projectId);
          if (existing) {
            // Hub's project index is the authoritative name source. Older editor
            // autosaves may still carry a stale data.name and must not undo a rename.
            existing.updatedAt = data.exportedAt || existing.updatedAt;
            if (data.engineType === '3d') existing.engineType = '3d';
          } else {
            byId.set(projectId, {
              id: projectId,
              name: data.name || '已恢復的 PlumeCore 專案',
              description: '由瀏覽器引擎自動存檔重建',
              createdAt: data.exportedAt || new Date().toISOString(),
              updatedAt: data.exportedAt || new Date().toISOString(),
              engineVersion: '12.6.23',
              projectType: 'game',
              engineType: data.engineType === '3d' ? '3d' : '2d',
              recoveredFromAutosave: true
            });
            recoveredCount++;
          }
        } catch (error) {
          console.warn('略過無法解析的專案存檔：', record.key, error);
        }
      }
    } catch (error) {
      scanError = error;
      console.warn('引擎專案存檔掃描失敗。', error);
    }
    state.projects = [...byId.values()];
    state.projects.sort((a,b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
    try { await localSet(PROJECT_INDEX_KEY,state.projects); }
    catch (error) { console.warn('Hub 專案索引無法更新，但目前仍顯示讀取到的專案。', error); }
    renderProjects();
    updateStorage();
    if (recoveredCount) notify(`已從引擎自動存檔找回 ${recoveredCount} 個專案。`);
    if (indexError && scanError) {
      $('#projectList').hidden = false;
      $('#emptyState').hidden = true;
      $('#projectList').innerHTML = '<div class="empty-loading">專案資料庫暫時無法讀取。你的原始存檔沒有被刪除，請勿清除網站資料。</div>';
      setStatus('專案資料庫讀取失敗');
      notify('專案索引與引擎存檔都無法讀取，原始資料未刪除。','error');
    }
  }
  async function saveProjects() { await localSet(PROJECT_INDEX_KEY,state.projects); renderProjects(); updateStorage(); }
  async function renameProject(projectId, nextName) {
    const project = state.projects.find(item => item.id === projectId);
    const name = String(nextName || '').trim();
    if (!project || !name) return false;
    project.name = name;
    project.updatedAt = new Date().toISOString();
    // Game projects mirror the Hub name into the engine autosave. Video project data lives in its own store.
    if (projectType(project) === 'game') {
      try {
        const raw = await readProjectData(projectId);
        if (raw) {
          const data = typeof raw === 'string' ? JSON.parse(raw) : raw;
          data.name = name;
          data.exportedAt = project.updatedAt;
          await writeProjectData(projectId, data);
        }
      } catch (error) { console.warn('專案名稱已更新，但引擎存檔名稱同步失敗：', error); }
    }
    await saveProjects();
    PROJECT_RENAME_CHANNEL?.postMessage({ type: 'rename-project', projectId, name });
    notify(`專案已重新命名為「${name}」。`);
    return true;
  }
  function setView(name) {
    $$('.nav-item').forEach(b => b.classList.toggle('active',b.dataset.view===name));
    $$('.view').forEach(v => v.classList.toggle('active',v.id===`view-${name}`));
    $('#crumbTitle').textContent = ({projects:'專案管理',engine:'引擎庫',studio:'PlumeCore Studio',storage:'JSON 存放區',export:'匯出中心',cloud:'雲端專案',settings:'設定'})[name] || '專案管理';
    if (name === 'cloud') refreshCloud().catch(e => notify(e.message,'error'));
    updateInspector();
  }
  function updateStorage() {
    $('#projectTotal').textContent = `${state.projects.length} 個專案`;
    $('#storageProjectCount').textContent = state.projects.length;
    $('#storageMini').textContent = `${state.projects.length} 個專案 · IndexedDB`;
    $('#storageCloudState').textContent = state.user ? '已登入' : '尚未登入';
    updateInspector();
  }
  function selectedProject() { return state.projects.find(p => p.id === state.selectedProjectId) || state.projects[0] || null; }
  function updateInspector() {
    const p = selectedProject();
    if (!$('#inspectorProjectName')) return;
    $('#inspectorProjectName').textContent = p ? p.name : '尚未選取專案';
    $('#inspectorProjectDescription').textContent = p ? (p.description || '尚未填寫專案簡介。') : '從專案清單選取項目，查看資訊與快速操作。';
    const isVideo = p && projectType(p) === 'video';
    $('#inspectorEngine').textContent = p ? (isVideo ? '影片剪輯 · PlumeCore Video' : '遊戲引擎 · PlumeCore') : '—';
    $('#inspectorVersion').textContent = p ? (isVideo ? 'Video 0.1.0' : 'Engine 12.6.23') : '—';
    $('#inspectorUpdated').textContent = p ? dateLabel(p.updatedAt) : '—';
    $('#inspectorSaveState').textContent = p ? (p.cloudAt ? '已同步雲端' : '本機 IndexedDB') : '—';
    $('#inspectorOpenBtn').textContent = isVideo ? '開啟剪輯器' : '開啟引擎';
    $('#inspectorOpenBtn').disabled = !p;
    $('#inspectorExportBtn').disabled = !p || isVideo;
    $('#inspectorExportBtn').title = isVideo ? '影片專案封裝匯出尚未加入' : '匯出 JSON';
  }
    function visibleProjects() {
    const q = $('#projectSearch').value.trim().toLocaleLowerCase(), sort = $('#projectSort').value;
    const arr = state.projects.filter(p => !q || `${p.name} ${p.description||''}`.toLocaleLowerCase().includes(q));
    if (sort === 'name') arr.sort((a,b)=>a.name.localeCompare(b.name,'zh-TW'));
    else if (sort === 'created') arr.sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)));
    else arr.sort((a,b)=>String(b.updatedAt).localeCompare(String(a.updatedAt)));
    return arr;
  }
  function renderProjects() {
    const list = visibleProjects();
    if (!state.selectedProjectId && list.length) state.selectedProjectId = list[0].id;
    if (state.selectedProjectId && !state.projects.some(p => p.id === state.selectedProjectId)) state.selectedProjectId = state.projects[0]?.id || null;
    $('#projectList').innerHTML = list.map(p => {
      const selected = p.id === state.selectedProjectId ? ' selected' : '';
      return '<article class="project-row'+selected+'" data-id="'+escapeHtml(p.id)+'" tabindex="0"><div class="project-name"><div class="project-icon">PC</div><div class="project-copy"><strong>'+escapeHtml(p.name)+'</strong><small>'+escapeHtml(p.description || '尚未填寫專案簡介')+'</small></div></div><div class="project-engine">'+escapeHtml(engineLabel(p))+'</div><div class="project-date">'+escapeHtml(dateLabel(p.updatedAt))+'</div><div class="project-size">'+escapeHtml(p.cloudAt ? '已同步雲端' : '本機')+'</div><div class="row-actions"><button class="open" data-action="open">開啟</button><button data-action="more">···</button></div></article>';
    }).join('');
    $('#emptyState').hidden = state.projects.length !== 0;
    $('#projectList').hidden = state.projects.length === 0;
    $('#projectList').querySelectorAll('.project-row').forEach(row => {
      const select = () => { state.selectedProjectId = row.dataset.id; renderProjects(); };
      row.addEventListener('click',event=>{if(!event.target.closest('button'))select();});
      row.addEventListener('keydown',event=>{if((event.key==='Enter'||event.key===' ')&&!event.target.closest('button')){event.preventDefault();select();}});
    });
    $('#projectList').querySelectorAll('[data-action="open"]').forEach(b=>b.addEventListener('click',()=>openEditor(b.closest('[data-id]').dataset.id)));
    $('#projectList').querySelectorAll('[data-action="more"]').forEach(b=>b.addEventListener('click',()=>projectMenu(b.closest('[data-id]').dataset.id,b)));
    updateInspector();
  }
    function projectMenu(projectId,anchor) {
    const p = state.projects.find(x=>x.id===projectId); if (!p) return;
    const isVideo = projectType(p) === 'video';
    const promptText = isVideo
      ? `專案：${p.name}\n輸入 1 重新命名、2 從 Hub 清單移除（影片素材只保存在此瀏覽器）`
      : `專案：${p.name}\n輸入 1 匯出 JSON、2 重新命名、3 同步到雲端、4 從 Hub 清單移除`;
    const choice = prompt(promptText, isVideo ? '1' : '1');
    if (!isVideo && choice==='1') exportProject(projectId).catch(e=>notify(e.message,'error'));
    if (choice===(isVideo?'1':'2')) { const name=prompt('新的專案名稱：',p.name); if(name?.trim())renameProject(projectId,name).catch(e=>notify(e.message,'error')); }
    if (!isVideo && choice==='3') syncProject(projectId).catch(e=>notify(e.message,'error'));
    if (choice===(isVideo?'2':'4') && confirm('從 Hub 清單移除？已儲存的專案媒體資料不會一併刪除。')) { state.projects=state.projects.filter(x=>x.id!==projectId); if(state.selectedProjectId===projectId)state.selectedProjectId=state.projects[0]?.id||null;saveProjects().catch(e=>notify(e.message,'error')); }
  }
  async function createProject() {
    const name=$('#newProjectName').value.trim(), description=$('#newProjectDescription').value.trim();
    const type=$('input[name="projectType"]:checked')?.value === 'video' ? 'video' : 'game';
    if(!name){notify('請輸入專案名稱。','error');return;}
    // Reserve the tab during the original click. Opening only after IndexedDB resolves
    // is treated as an unsolicited popup by browsers and may be blocked.
    const launchWindow = window.open('about:blank','_blank');
    if (launchWindow) launchWindow.opener = null;
    const now=new Date().toISOString();
    const project={id:id(),name,description,projectType:type,engineType:'2d',createdAt:now,updatedAt:now,engineVersion:type==='game'?'12.6.23':'video-0.2.0'};
    state.projects.unshift(project); state.selectedProjectId=project.id;
    try {
      await saveProjects();
      $('#modalBackdrop').hidden=true;
      notify(type==='video'?'已建立影片專案「'+name+'」。':'已建立遊戲專案「'+name+'」。');
      openEditor(project.id, launchWindow);
    } catch (error) {
      if (launchWindow && !launchWindow.closed) launchWindow.close();
      throw error;
    }
  }
  function openEditor(projectId, launchWindow = null) {
    const project=state.projects.find(x=>x.id===projectId); if(!project)return;
    state.selectedProjectId=projectId; updateInspector();
    const isVideo=projectType(project)==='video';
    const baseUrl = new URL('../',location.href);
    const url=new URL(isVideo?'video/':'editor/index.html',baseUrl);
    url.searchParams.set('project',project.id); url.searchParams.set('name',project.name);
    if(!isVideo) url.searchParams.set('engine',engineType(project));
    if (launchWindow && !launchWindow.closed) {
      launchWindow.location.replace(url.href);
    } else {
      const opened = launchWindow ? null : window.open(url.href,'_blank');
      if (!opened) {
        notify('瀏覽器封鎖了新分頁，正在目前分頁開啟專案。');
        location.assign(url.href);
      }
    }
    setStatus(isVideo?'已開啟「'+project.name+'」影片剪輯工作區':'已開啟「'+project.name+'」遊戲引擎');
  }
  async function exportProject(projectId) { const p=state.projects.find(x=>x.id===projectId); if(!p)throw new Error('找不到專案。'); if(projectType(p)==='video')throw new Error('影片專案的素材封裝匯出尚未加入。'); const raw=await readProjectData(projectId); if(!raw)throw new Error('這個專案尚未在編輯器中儲存資料。請先開啟並儲存一次。'); downloadJson(JSON.parse(raw),`${p.name}.json`); }
  function downloadJson(data,filename) { const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000); }
  async function importProject(file) { const data=JSON.parse(await file.text()); if(!data||!Array.isArray(data.objects))throw new Error('JSON 不符合 PlumeCore 專案格式。'); const project={id:id(),name:String(data.name||file.name.replace(/\.json$/i,'')),description:'由 JSON 匯入',createdAt:new Date().toISOString(),updatedAt:data.exportedAt||new Date().toISOString(),engineVersion:'12.6.23',projectType:'game',engineType:data.engineType==='3d'?'3d':'2d'}; await writeProjectData(project.id,data);state.projects.unshift(project);state.selectedProjectId=project.id;await saveProjects();notify(`已匯入「${project.name}」· ${engineType(project)==='3d'?'3D':'2D'} 專案。`); }

  function loadConfig() {
    state.config = DEFAULT_SUPABASE_CONFIG;
    const projectRef = $('#supabaseProjectRef');
    if (projectRef) projectRef.textContent = 'lwoitoddgblhfjapyhym';
  }
  function authErrorMessage(error) {
    const message = String(error?.message || error || '未知錯誤');
    if (message.startsWith('Google 登入尚未啟用。') || message.startsWith('Google 登入回呼網址尚未加入允許清單。')) return message;
    if (/unsupported provider|provider.{0,30}(not enabled|disabled)|not enabled.{0,30}provider/i.test(message)) {
      return 'Google 登入尚未啟用。請先在 Supabase 控制台啟用 Google 提供者，並填入 Google OAuth Client ID 與 Client Secret。';
    }
    if (/redirect.{0,50}(not allowed|allow.?list|invalid)|not.{0,30}redirect/i.test(message)) {
      return 'Google 登入回呼網址尚未加入允許清單。請在 Supabase Auth → URL Configuration 加入 PlumeCore Hub 網址。';
    }
    return `Google 登入／雲端連線失敗：${message}`;
  }
  function handleAuthRedirectError() {
    const params = new URLSearchParams(location.hash.replace(/^#/, ''));
    const error = params.get('error_description') || params.get('error');
    if (!error) return;
    history.replaceState(null, document.title, location.pathname + location.search);
    notify(authErrorMessage(error), 'error');
  }
  function initSupabase() {
    if (!state.config || !window.supabase?.createClient) {
      $('#cloudConfigState').textContent = 'SDK 載入失敗';
      $('#cloudSetupHint').textContent = '無法載入 Supabase SDK。請檢查網路連線後重新整理 Hub。';
      return;
    }
    state.authSubscription?.unsubscribe?.();
    state.client = window.supabase.createClient(state.config.url, state.config.key, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: 'plumecore-hub-auth-token'
      }
    });
    const { data, error } = state.client.auth.onAuthStateChange((_event, session) => {
      state.user = session?.user || null;
      renderAccount();
      if (state.user) {
        Promise.resolve().then(() => refreshCloud().catch(e => notify(authErrorMessage(e), 'error')));
      } else {
        state.cloud = [];
        const cloudList = $('#cloudProjectList');
        if (cloudList) cloudList.innerHTML = '<div class="empty-loading">登入 Google 後即可查看此帳號的雲端專案。</div>';
      }
    });
    if (error) notify(authErrorMessage(error), 'error');
    state.authSubscription = data?.subscription || null;
    $('#cloudConfigState').textContent = '設定已載入';
    $('#cloudSetupHint').textContent = 'Supabase URL 與 Publishable Key 已自動載入。第一次使用前，請完成下方 Google OAuth 設定；完成後即可直接登入，不需要在每台裝置輸入金鑰。';
  }
  function renderAccount() {
    // Keep the real Supabase user ID for ownership/security, but never expose
    // Google profile names, email addresses, or initials in the Hub interface.
    const isSignedIn = Boolean(state.user);
    const anonymousLabel = state.user?.user_metadata?.display_name?.trim() || '匿名';
    $('#accountChip').textContent = isSignedIn ? anonymousLabel : '未登入';
    $('#accountAction').textContent = isSignedIn ? '登出' : 'Google 登入';
    $('#sideAccount').textContent = isSignedIn ? anonymousLabel : '未登入';
    $('#sideAccountSub').textContent = isSignedIn ? '匿名帳號 · 已登入' : '本機模式';
    $('#sideAvatar').textContent = isSignedIn ? '匿' : '?';
    $('#cloudAvatar').textContent = isSignedIn ? '匿' : '?';
    $('#cloudUserName').textContent = isSignedIn ? anonymousLabel : '尚未登入';
    $('#cloudUserEmail').textContent = isSignedIn ? '帳號資訊已隱藏' : '登入後即可同步專案';
    $('#cloudLoginBtn').textContent = isSignedIn ? '登出' : '使用 Google 登入';
    const editNameButton = $('#editAnonymousNameBtn');
    const topEditNameButton = $('#topEditAnonymousNameBtn');
    if (editNameButton) editNameButton.hidden = !isSignedIn;
    if (topEditNameButton) topEditNameButton.hidden = !isSignedIn;
    $('#localStatus').textContent = isSignedIn ? '匿名帳號已登入' : '本機模式';
    updateStorage();
  }
  function openAnonymousNameEditor() {
    if (!state.client || !state.user) {
      notify('請先登入後再修改匿名名稱。', 'error');
      return;
    }
    $('#anonymousNameInput').value = state.user.user_metadata?.display_name?.trim() || '匿名';
    $('#anonymousNameMessage').textContent = '可使用 1～24 個字元；此名稱會同步到你登入的其他裝置。';
    $('#anonymousNameModal').hidden = false;
    $('#anonymousNameInput').focus();
    $('#anonymousNameInput').select();
  }
  function closeAnonymousNameEditor() {
    $('#anonymousNameModal').hidden = true;
  }
  async function saveAnonymousName() {
    if (!state.client || !state.user) throw new Error('登入狀態已失效，請重新登入。');
    const input = $('#anonymousNameInput');
    const nextName = input.value.trim();
    const length = Array.from(nextName).length;
    if (!nextName || length > 24) {
      $('#anonymousNameMessage').textContent = '名稱不可空白，且最多 24 個字元。';
      input.focus();
      throw new Error('匿名名稱不可空白，且最多 24 個字元。');
    }
    const currentName = state.user.user_metadata?.display_name?.trim() || '匿名';
    if (nextName === currentName) {
      closeAnonymousNameEditor();
      return;
    }
    const saveButton = $('#anonymousNameSave');
    saveButton.disabled = true;
    saveButton.textContent = '儲存中…';
    $('#anonymousNameMessage').textContent = '正在儲存匿名名稱…';
    try {
      const { data, error } = await state.client.auth.updateUser({ data: { display_name: nextName } });
      if (error) throw error;
      if (!data?.user) throw new Error('伺服器沒有回傳更新後的帳號資料，請重新整理後確認。');
      state.user = data.user;
      renderAccount();
      closeAnonymousNameEditor();
      notify('匿名名稱已更新，其他裝置登入後也會顯示這個名稱。');
    } catch (error) {
      $('#anonymousNameMessage').textContent = error.message || '儲存失敗，請再試一次。';
      throw error;
    } finally {
      saveButton.disabled = false;
      saveButton.textContent = '儲存名稱';
    }
  }
  async function login() {
    if (!state.client) throw new Error('Supabase 連線尚未就緒，請重新整理 Hub。');
    if (state.user) {
      const { error } = await state.client.auth.signOut();
      if (error) throw error;
      state.user = null;
      state.cloud = [];
      renderAccount();
      $('#cloudProjectList').innerHTML = '<div class="empty-loading">已登出。登入 Google 後即可查看雲端專案。</div>';
      notify('已登出 Google 帳號。');
      return;
    }
    const redirectTo = new URL('./', location.href).href;
    const { error } = await state.client.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo, queryParams: { access_type: 'offline', prompt: 'select_account' } }
    });
    if (error) throw new Error(authErrorMessage(error));
  }
  async function needCloud() { if(!state.client)throw new Error('尚未設定 Supabase 雲端服務。');if(!state.user)throw new Error('請先使用 Google 登入。'); }
  async function refreshCloud() {
    const node=$('#cloudProjectList'); if(!state.client||!state.user){node.innerHTML='<div class="empty-loading">請先設定 Supabase 並登入 Google。</div>';return;}
    await needCloud();const {data,error}=await state.client.from('plumecore_projects').select('project_id,name,description,updated_at').eq('user_id',state.user.id).order('updated_at',{ascending:false});if(error)throw error;state.cloud=data||[];
    node.innerHTML=state.cloud.length?state.cloud.map(p=>`<div class="cloud-row" data-id="${escapeHtml(p.project_id)}"><div class="project-icon">☁</div><div><b>${escapeHtml(p.name)}</b><small>${escapeHtml(p.description||'雲端專案')} · ${escapeHtml(dateLabel(p.updated_at))}</small></div><div class="cloud-actions"><button class="btn" data-action="download">下載到本機</button></div></div>`).join(''):'<div class="empty-loading">尚無雲端專案。可從本機專案的「···」選單同步上去。</div>';
    node.querySelectorAll('[data-action="download"]').forEach(b=>b.addEventListener('click',()=>downloadCloudProject(b.closest('[data-id]').dataset.id).catch(e=>notify(e.message,'error'))));
  }
  async function syncProject(projectId) {
    await needCloud();const p=state.projects.find(x=>x.id===projectId);if(!p)throw new Error('找不到本機專案。');if(projectType(p)==='video')throw new Error('影片專案雲端同步尚未支援；影片素材目前保存在此瀏覽器。');const raw=await readProjectData(projectId);if(!raw)throw new Error('專案尚未產生編輯器存檔。請先開啟專案，儲存後再同步。');
    const data=JSON.parse(raw),payload={user_id:state.user.id,project_id:p.id,name:p.name,description:p.description||'',engine_version:'12.2.15',project_data:data,updated_at:new Date().toISOString()};
    const {error}=await state.client.from('plumecore_projects').upsert(payload,{onConflict:'user_id,project_id'});if(error)throw error;p.cloudAt=payload.updated_at;p.updatedAt=payload.updated_at;await saveProjects();await refreshCloud();notify(`「${p.name}」已同步到雲端。`);setStatus('雲端同步完成');
  }
  async function downloadCloudProject(projectId) {
    await needCloud();const {data,error}=await state.client.from('plumecore_projects').select('project_id,name,description,project_data,updated_at').eq('project_id',projectId).eq('user_id',state.user.id).single();if(error)throw error;if(!data?.project_data)throw new Error('雲端專案沒有有效資料。');
    const downloadedEngineType=data.project_data.engineType==='3d'?'3d':'2d';
    let local=state.projects.find(p=>p.id===projectId);if(local){const existing=await readProjectData(projectId);if(existing&&!confirm(`本機已存在「${local.name}」。

下載將覆蓋此瀏覽器中的專案存檔，建議先匯出 JSON 備份。

確定繼續？`))return;}if(!local){local={id:projectId,name:data.name,description:data.description||'',createdAt:new Date().toISOString(),updatedAt:data.updated_at,engineVersion:'12.6.23',projectType:'game',engineType:downloadedEngineType,cloudAt:data.updated_at};state.projects.unshift(local);}else{local.name=data.name;local.description=data.description||'';local.projectType='game';local.engineType=downloadedEngineType;local.updatedAt=data.updated_at;local.cloudAt=data.updated_at;}
    await writeProjectData(projectId,data.project_data);await saveProjects();notify(`「${data.name}」已下載到本機。`);setStatus('已從雲端還原專案');
  }
  async function exportAll() { const out=[];for(const p of state.projects){let data=null;const raw=await readProjectData(p.id);if(raw)try{data=JSON.parse(raw)}catch(_){}out.push({meta:p,data});}downloadJson({format:'PlumeCore.HubExport',version:1,projects:out},'PlumeCore-Projects-Backup.json'); }

  function updateProjectTypeHint(){const type=$('input[name="projectType"]:checked')?.value;$('#projectTypeHint').textContent=type==='video'?'影片專案會開啟 PlumeCore Video；素材保存在此瀏覽器，雲端同步與影片封裝匯出尚未支援。':'遊戲專案會開啟 PlumeCore 引擎；2D／3D 模式仍由各房間設定。';}
  function openModal(){$('#newProjectName').value='我的 PlumeCore 專案';$('#newProjectDescription').value='';$('#newProjectTypeGame').checked=true;updateProjectTypeHint();$('#modalBackdrop').hidden=false;$('#newProjectName').focus();$('#newProjectName').select();}
  function closeModal(){$('#modalBackdrop').hidden=true;}
  $('#inspectorOpenBtn').addEventListener('click',()=>{const p=selectedProject();if(p)openEditor(p.id);});
  $('#inspectorExportBtn').addEventListener('click',()=>{const p=selectedProject();if(p)exportProject(p.id).catch(e=>notify(e.message,'error'));});
  $$('.nav-item').forEach(b=>b.addEventListener('click',()=>setView(b.dataset.view)));
  $$('input[name="projectType"]').forEach(input=>input.addEventListener('change',updateProjectTypeHint));
  $('#newProjectBtn').addEventListener('click',openModal);$('#emptyCreateBtn').addEventListener('click',openModal);$('#modalClose').addEventListener('click',closeModal);$('#modalCancel').addEventListener('click',closeModal);$('#modalBackdrop').addEventListener('click',e=>{if(e.target===$('#modalBackdrop'))closeModal()});$('#modalCreate').addEventListener('click',()=>createProject().catch(e=>notify(e.message,'error')));$('#newProjectName').addEventListener('keydown',e=>{if(e.key==='Enter')createProject().catch(err=>notify(err.message,'error'))});
  $('#projectSearch').addEventListener('input',renderProjects);$('#projectSort').addEventListener('change',renderProjects);$('#refreshBtn').addEventListener('click',()=>loadProjects().then(()=>notify('專案清單已更新。')).catch(e=>notify(e.message,'error')));
  $('#importProjectBtn').addEventListener('click',()=>$('#importProjectFile').click());$('#importProjectFile').addEventListener('change',e=>{const f=e.target.files?.[0];if(f)importProject(f).catch(err=>notify(err.message,'error'));e.target.value=''});
  $('#launchEngineBtn').addEventListener('click',()=>{const game=state.projects.find(p=>projectType(p)==='game');if(game)openEditor(game.id);else{openModal();$('#newProjectTypeGame').checked=true;updateProjectTypeHint();}});$('#exportAllBtn').addEventListener('click',()=>exportAll().catch(e=>notify(e.message,'error')));
  $('#accountAction').addEventListener('click',()=>login().catch(e=>notify(authErrorMessage(e),'error')));$('#cloudLoginBtn').addEventListener('click',()=>login().catch(e=>notify(authErrorMessage(e),'error')));$('#editAnonymousNameBtn').addEventListener('click',openAnonymousNameEditor);$('#topEditAnonymousNameBtn').addEventListener('click',openAnonymousNameEditor);$('#anonymousNameClose').addEventListener('click',closeAnonymousNameEditor);$('#anonymousNameCancel').addEventListener('click',closeAnonymousNameEditor);$('#anonymousNameModal').addEventListener('click',e=>{if(e.target===$('#anonymousNameModal'))closeAnonymousNameEditor()});$('#anonymousNameSave').addEventListener('click',()=>saveAnonymousName().catch(e=>notify(e.message,'error')));$('#anonymousNameInput').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();saveAnonymousName().catch(err=>notify(err.message,'error'));}if(e.key==='Escape')closeAnonymousNameEditor();});$('#refreshCloudBtn').addEventListener('click',()=>refreshCloud().then(()=>notify('雲端清單已更新。')).catch(e=>notify(authErrorMessage(e),'error')));
  window.__PLUME_HUB_APP_READY__ = true;

  (async()=>{try{loadConfig();await loadProjects();handleAuthRedirectError();initSupabase();setStatus('Hub 已就緒 · 本機專案自動儲存');}catch(e){notify(`Hub 啟動失敗：${e.message}`,'error');}})();
})();
