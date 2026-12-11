(() => {
  'use strict';
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const HUB_DB = 'PlumeCoreHubWeb', HUB_STORE = 'settings';
  const ENGINE_DB = 'PlumeCoreBrowser', ENGINE_STORE = 'projects';
  const PROJECT_INDEX_KEY = 'projects-index-v1';
  const SUPABASE_CONFIG_KEY = 'supabase-config-v1';
  const state = { projects: [], selectedProjectId: null, client: null, user: null, config: null, cloud: [], templates: [], templatesLoaded: false, templatesLoading: false, toastTimer: 0 };

  function escapeHtml(value) { return String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  function notify(message, type = '') { const node = $('#toast'); node.textContent = message; node.className = `toast show ${type}`.trim(); clearTimeout(state.toastTimer); state.toastTimer = setTimeout(() => node.className = 'toast', 3200); }
  function setStatus(message) { $('#statusText').textContent = message; }
  function dateLabel(value) { const d = new Date(value); return Number.isFinite(d.getTime()) ? d.toLocaleString('zh-TW',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}) : '尚未修改'; }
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
            existing.name = data.name || existing.name;
            existing.updatedAt = data.exportedAt || existing.updatedAt;
          } else {
            byId.set(projectId, {
              id: projectId,
              name: data.name || '已恢復的 PlumeCore 專案',
              description: '由瀏覽器引擎自動存檔重建',
              createdAt: data.exportedAt || new Date().toISOString(),
              updatedAt: data.exportedAt || new Date().toISOString(),
              engineVersion: '11.5.0',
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
  function setView(name) {
    $$('.nav-item').forEach(b => b.classList.toggle('active',b.dataset.view===name));
    $$('.view').forEach(v => v.classList.toggle('active',v.id===`view-${name}`));
    $('#crumbTitle').textContent = ({projects:'專案管理',templates:'範本庫',engine:'引擎庫',storage:'JSON 存放區',export:'匯出中心',cloud:'雲端專案'})[name] || '專案管理';
    if (name === 'templates' && !state.templatesLoaded && !state.templatesLoading) loadTemplateCatalog().catch(e => notify(`範本目錄載入失敗：${e.message}`,'error'));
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
    $('#inspectorEngine').textContent = 'PlumeCore2D';
    $('#inspectorVersion').textContent = p ? 'v' + (p.engineVersion || '11.5.0') : 'v11.5.0';
    $('#inspectorUpdated').textContent = p ? dateLabel(p.updatedAt) : '—';
    $('#inspectorSaveState').textContent = p ? (p.cloudAt ? '已同步雲端' : '本機 IndexedDB') : '—';
    $('#inspectorOpenBtn').disabled = !p;
    $('#inspectorExportBtn').disabled = !p;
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
      return '<article class="project-row'+selected+'" data-id="'+escapeHtml(p.id)+'" tabindex="0"><div class="project-name"><div class="project-icon">PC</div><div class="project-copy"><strong>'+escapeHtml(p.name)+'</strong><small>'+escapeHtml(p.description || '尚未填寫專案簡介')+'</small></div></div><div class="project-engine">PlumeCore2D v'+escapeHtml(p.engineVersion||'11.5.0')+'</div><div class="project-date">'+escapeHtml(dateLabel(p.updatedAt))+'</div><div class="project-size">'+escapeHtml(p.cloudAt ? '已同步雲端' : '本機')+'</div><div class="row-actions"><button class="open" data-action="open">開啟</button><button data-action="more">···</button></div></article>';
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
    const choice = prompt(`專案：${p.name}\n輸入 1 匯出 JSON、2 重新命名、3 同步到雲端、4 從 Hub 清單移除`,'1');
    if (choice==='1') exportProject(projectId).catch(e=>notify(e.message,'error'));
    if (choice==='2') { const name=prompt('新的專案名稱：',p.name); if(name?.trim()){p.name=name.trim();p.updatedAt=new Date().toISOString();saveProjects().catch(e=>notify(e.message,'error'));} }
    if (choice==='3') syncProject(projectId).catch(e=>notify(e.message,'error'));
    if (choice==='4' && confirm('從 Hub 清單移除？瀏覽器中既有的引擎存檔不會被刪除。')) { state.projects=state.projects.filter(x=>x.id!==projectId); if(state.selectedProjectId===projectId)state.selectedProjectId=state.projects[0]?.id||null;saveProjects().catch(e=>notify(e.message,'error')); }
  }
  async function createProject() {
    const name=$('#newProjectName').value.trim(), description=$('#newProjectDescription').value.trim();
    if(!name){notify('請輸入專案名稱。','error');return;}
    const project={id:id(),name,description,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),engineVersion:'11.5.0'};
    state.projects.unshift(project); state.selectedProjectId=project.id; await saveProjects(); $('#modalBackdrop').hidden=true; notify(`已建立「${name}」。`); openEditor(project.id);
  }
  function openEditor(projectId, launchWindow = null) { const project=state.projects.find(x=>x.id===projectId); if(!project)return; state.selectedProjectId=projectId; updateInspector(); const url=new URL('../editor/index.html',location.href); url.searchParams.set('project',project.id); url.searchParams.set('name',project.name); if(launchWindow && !launchWindow.closed) launchWindow.location.href=url.href; else window.open(url.href,'_blank','noopener'); setStatus(`已開啟「${project.name}」編輯器`); }
  async function exportProject(projectId) { const p=state.projects.find(x=>x.id===projectId); const raw=await readProjectData(projectId); if(!p)throw new Error('找不到專案。'); if(!raw)throw new Error('這個專案尚未在編輯器中儲存資料。請先開啟並儲存一次。'); downloadJson(JSON.parse(raw),`${p.name}.json`); }
  function downloadJson(data,filename) { const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000); }
  async function importProject(file) { const data=JSON.parse(await file.text()); if(!data||!Array.isArray(data.objects))throw new Error('JSON 不符合 PlumeCore 專案格式。'); const project={id:id(),name:String(data.name||file.name.replace(/\.json$/i,'')),description:'由 JSON 匯入',createdAt:new Date().toISOString(),updatedAt:data.exportedAt||new Date().toISOString(),engineVersion:'11.5.0'}; await writeProjectData(project.id,data);state.projects.unshift(project);state.selectedProjectId=project.id;await saveProjects();notify(`已匯入「${project.name}」。`); }

  function loadConfig() { try { state.config=JSON.parse(localStorage.getItem('PlumeCore.SupabaseConfig')||'null'); } catch(_) { state.config=null; } $('#supabaseUrl').value=state.config?.url||''; $('#supabaseKey').value=state.config?.key||''; }
  function saveConfig() { const url=$('#supabaseUrl').value.trim().replace(/\/$/,''),key=$('#supabaseKey').value.trim(); if(!/^https:\/\/[\w.-]+\.supabase\.co$/.test(url)||!key){notify('請輸入有效的 HTTPS Supabase URL 與 Publishable Key。','error');return;} state.config={url,key};localStorage.setItem('PlumeCore.SupabaseConfig',JSON.stringify(state.config));initSupabase();notify('雲端連線設定已儲存於此瀏覽器。'); }
  function initSupabase() {
    if(!state.config||!window.supabase?.createClient){$('#cloudConfigState').textContent='尚未設定';return;}
    state.client=window.supabase.createClient(state.config.url,state.config.key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
    state.client.auth.onAuthStateChange((_event,session)=>{state.user=session?.user||null;renderAccount();if(state.user)refreshCloud().catch(e=>notify(e.message,'error'));});
    state.client.auth.getSession().then(({data,error})=>{if(error)throw error;state.user=data.session?.user||null;renderAccount();if(state.user)refreshCloud().catch(e=>console.warn(e));}).catch(e=>notify(`雲端登入狀態讀取失敗：${e.message}`,'error'));
    $('#cloudConfigState').textContent='已設定';$('#cloudSetupHint').textContent='Supabase 連線設定完成。若 Google 登入尚未啟用，請先在 Supabase Auth → Providers 開啟 Google，並設定 OAuth callback。';
  }
  function renderAccount() {
    const email=state.user?.email||''; const label=state.user?.user_metadata?.full_name||email||'未登入';
    $('#accountChip').textContent=state.user?email:'未登入'; $('#accountAction').textContent=state.user?'登出':'Google 登入';
    $('#sideAccount').textContent=label; $('#sideAccountSub').textContent=state.user?'Google 帳號已連接':'本機模式';
    $('#sideAvatar').textContent=state.user?(label[0]||'G').toUpperCase():'?'; $('#cloudAvatar').textContent=state.user?(label[0]||'G').toUpperCase():'?';
    $('#cloudUserName').textContent=state.user?label:'尚未登入'; $('#cloudUserEmail').textContent=email||'登入 Google 後即可同步專案';
    $('#cloudLoginBtn').textContent=state.user?'目前已登入':'使用 Google 登入';
    $('#localStatus').textContent=state.user?'Google 帳號已連接':'本機模式'; updateStorage();
  }
  async function login() {
    if(!state.client)throw new Error('請先在「雲端專案」設定 Supabase URL 與 Publishable Key。');
    if(state.user){const {error}=await state.client.auth.signOut();if(error)throw error;state.user=null;renderAccount();notify('已登出 Google 帳號。');return;}
    const redirectTo=`${location.origin}${location.pathname}`;
    const {error}=await state.client.auth.signInWithOAuth({provider:'google',options:{redirectTo,queryParams:{access_type:'offline',prompt:'consent'}}});if(error)throw error;
  }
  async function needCloud() { if(!state.client)throw new Error('尚未設定 Supabase 雲端服務。');if(!state.user)throw new Error('請先使用 Google 登入。'); }
  async function refreshCloud() {
    const node=$('#cloudProjectList'); if(!state.client||!state.user){node.innerHTML='<div class="empty-loading">請先設定 Supabase 並登入 Google。</div>';return;}
    await needCloud();const {data,error}=await state.client.from('plumecore_projects').select('project_id,name,description,updated_at').order('updated_at',{ascending:false});if(error)throw error;state.cloud=data||[];
    node.innerHTML=state.cloud.length?state.cloud.map(p=>`<div class="cloud-row" data-id="${escapeHtml(p.project_id)}"><div class="project-icon">☁</div><div><b>${escapeHtml(p.name)}</b><small>${escapeHtml(p.description||'雲端專案')} · ${escapeHtml(dateLabel(p.updated_at))}</small></div><div class="cloud-actions"><button class="btn" data-action="download">下載到本機</button></div></div>`).join(''):'<div class="empty-loading">尚無雲端專案。可從本機專案的「···」選單同步上去。</div>';
    node.querySelectorAll('[data-action="download"]').forEach(b=>b.addEventListener('click',()=>downloadCloudProject(b.closest('[data-id]').dataset.id).catch(e=>notify(e.message,'error'))));
  }
  async function syncProject(projectId) {
    await needCloud();const p=state.projects.find(x=>x.id===projectId);if(!p)throw new Error('找不到本機專案。');const raw=await readProjectData(projectId);if(!raw)throw new Error('專案尚未產生編輯器存檔。請先開啟專案，儲存後再同步。');
    const data=JSON.parse(raw),payload={user_id:state.user.id,project_id:p.id,name:p.name,description:p.description||'',engine_version:'11.5.0',project_data:data,updated_at:new Date().toISOString()};
    const {error}=await state.client.from('plumecore_projects').upsert(payload,{onConflict:'user_id,project_id'});if(error)throw error;p.cloudAt=payload.updated_at;p.updatedAt=payload.updated_at;await saveProjects();await refreshCloud();notify(`「${p.name}」已同步到雲端。`);setStatus('雲端同步完成');
  }
  async function downloadCloudProject(projectId) {
    await needCloud();const {data,error}=await state.client.from('plumecore_projects').select('project_id,name,description,project_data,updated_at').eq('project_id',projectId).single();if(error)throw error;if(!data?.project_data)throw new Error('雲端專案沒有有效資料。');
    let local=state.projects.find(p=>p.id===projectId);if(local){const existing=await readProjectData(projectId);if(existing&&!confirm(`本機已存在「${local.name}」。

下載將覆蓋此瀏覽器中的專案存檔，建議先匯出 JSON 備份。

確定繼續？`))return;}if(!local){local={id:projectId,name:data.name,description:data.description||'',createdAt:new Date().toISOString(),updatedAt:data.updated_at,engineVersion:'11.5.0',cloudAt:data.updated_at};state.projects.unshift(local);}else{local.name=data.name;local.description=data.description||'';local.updatedAt=data.updated_at;local.cloudAt=data.updated_at;}
    await writeProjectData(projectId,data.project_data);await saveProjects();notify(`「${data.name}」已下載到本機。`);setStatus('已從雲端還原專案');
  }
  async function exportAll() { const out=[];for(const p of state.projects){let data=null;const raw=await readProjectData(p.id);if(raw)try{data=JSON.parse(raw)}catch(_){}out.push({meta:p,data});}downloadJson({format:'PlumeCore.HubExport',version:1,projects:out},'PlumeCore-Projects-Backup.json'); }

  const TEMPLATE_FILE_PATTERN = /^[a-z0-9-]+\.json$/;
  async function loadTemplateCatalog() {
    state.templatesLoading = true;
    $('#templateLoading').hidden = false;
    $('#templateLoading').textContent = '正在載入官方範本目錄…';
    try {
      const response = await fetch(new URL('templates/index.json', document.baseURI), { cache: 'no-cache' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const catalog = await response.json();
      if (!Array.isArray(catalog) || catalog.length > 50) throw new Error('範本目錄格式不正確。');
      state.templates = catalog.filter(item =>
        item && /^[a-z0-9-]+$/.test(String(item.id || '')) &&
        typeof item.title === 'string' && typeof item.description === 'string' &&
        typeof item.file === 'string' && TEMPLATE_FILE_PATTERN.test(item.file) &&
        Array.isArray(item.features)
      );
      state.templatesLoaded = true;
      renderTemplates();
    } finally {
      state.templatesLoading = false;
    }
  }
  function renderTemplates() {
    const grid = $('#templateGrid');
    $('#templateTotal').textContent = `${state.templates.length} 份範本`;
    $('#templateLoading').hidden = true;
    if (!state.templates.length) {
      grid.innerHTML = '<div class="template-empty">目前沒有可用範本，請稍後重新整理頁面。</div>';
      return;
    }
    grid.innerHTML = state.templates.map(template => `
      <article class="template-card" data-template-id="${escapeHtml(template.id)}">
        <div class="template-card-top">
          <div class="template-icon">${escapeHtml(template.icon || 'PC')}</div>
          <span class="template-badge">${escapeHtml(template.badge || 'STARTER')}</span>
        </div>
        <div class="template-card-heading"><h2>${escapeHtml(template.title)}</h2><span>${escapeHtml(template.category || '範本')}</span></div>
        <p class="template-description">${escapeHtml(template.description)}</p>
        <div class="template-features">${template.features.map(feature => `<span>${escapeHtml(feature)}</span>`).join('')}</div>
        <div class="template-actions">
          <button class="btn btn-primary" type="button" data-template-action="create">使用範本</button>
          <button class="btn" type="button" data-template-action="download">下載 JSON</button>
        </div>
      </article>`).join('');
  }
  function findTemplate(templateId) { return state.templates.find(item => item.id === templateId) || null; }
  async function readTemplate(template) {
    if (!template || !TEMPLATE_FILE_PATTERN.test(template.file)) throw new Error('找不到這份範本。');
    const response = await fetch(new URL(`templates/${template.file}`, document.baseURI), { cache: 'no-cache' });
    if (!response.ok) throw new Error(`範本下載失敗（HTTP ${response.status}）。`);
    const data = await response.json();
    if (!data || !Array.isArray(data.objects) || Number(data.version) !== 9) throw new Error('範本專案格式不相容。');
    return data;
  }
  async function downloadTemplate(templateId) {
    const template = findTemplate(templateId);
    if (!template) throw new Error('找不到這份範本。');
    const data = await readTemplate(template);
    downloadJson(data, `PlumeCore-${template.id}.json`);
    notify(`已下載「${template.title}」範本 JSON。`);
    setStatus(`範本已下載：${template.title}`);
  }
  async function createProjectFromTemplate(templateId, launchWindow = null) {
    const template = findTemplate(templateId);
    if (!template) throw new Error('找不到這份範本。');
    const data = await readTemplate(template);
    const projectId = id(), now = new Date().toISOString();
    data.name = template.title;
    data.exportedAt = now;
    const project = {
      id: projectId, name: template.title, description: template.description,
      createdAt: now, updatedAt: now, engineVersion: '11.5.0', templateId: template.id
    };
    await writeProjectData(projectId, data);
    state.projects.unshift(project);
    state.selectedProjectId = projectId;
    await saveProjects();
    notify(`已從「${template.title}」建立專案。`);
    setStatus(`範本專案已建立：${template.title}`);
    openEditor(projectId, launchWindow);
  }

  function openModal(){$('#newProjectName').value='我的 PlumeCore 專案';$('#newProjectDescription').value='';$('#modalBackdrop').hidden=false;$('#newProjectName').focus();$('#newProjectName').select();}
  function closeModal(){$('#modalBackdrop').hidden=true;}
  $('#inspectorOpenBtn').addEventListener('click',()=>{const p=selectedProject();if(p)openEditor(p.id);});
  $('#inspectorExportBtn').addEventListener('click',()=>{const p=selectedProject();if(p)exportProject(p.id).catch(e=>notify(e.message,'error'));});
  $$('.nav-item').forEach(b=>b.addEventListener('click',()=>setView(b.dataset.view)));
  $('#templateGrid').addEventListener('click',event=>{const button=event.target.closest('[data-template-action]');if(!button)return;const templateId=button.closest('[data-template-id]')?.dataset.templateId;if(!templateId)return;if(button.dataset.templateAction==='download')downloadTemplate(templateId).catch(e=>notify(e.message,'error'));if(button.dataset.templateAction==='create'){const launchWindow=window.open('about:blank','_blank');createProjectFromTemplate(templateId,launchWindow).catch(e=>{if(launchWindow&&!launchWindow.closed)launchWindow.close();notify(e.message,'error');});}});
  $('#newProjectBtn').addEventListener('click',openModal);$('#emptyCreateBtn').addEventListener('click',openModal);$('#modalClose').addEventListener('click',closeModal);$('#modalCancel').addEventListener('click',closeModal);$('#modalBackdrop').addEventListener('click',e=>{if(e.target===$('#modalBackdrop'))closeModal()});$('#modalCreate').addEventListener('click',()=>createProject().catch(e=>notify(e.message,'error')));$('#newProjectName').addEventListener('keydown',e=>{if(e.key==='Enter')createProject().catch(err=>notify(err.message,'error'))});
  window.__PLUME_HUB_APP_READY__ = true;
  $('#projectSearch').addEventListener('input',renderProjects);$('#projectSort').addEventListener('change',renderProjects);$('#refreshBtn').addEventListener('click',()=>loadProjects().then(()=>notify('專案清單已更新。')).catch(e=>notify(e.message,'error')));
  $('#importProjectBtn').addEventListener('click',()=>$('#importProjectFile').click());$('#importProjectFile').addEventListener('change',e=>{const f=e.target.files?.[0];if(f)importProject(f).catch(err=>notify(err.message,'error'));e.target.value=''});
  $('#launchEngineBtn').addEventListener('click',()=>state.projects[0]?openEditor(state.projects[0].id):openModal());$('#exportAllBtn').addEventListener('click',()=>exportAll().catch(e=>notify(e.message,'error')));
  $('#accountAction').addEventListener('click',()=>login().catch(e=>notify(e.message,'error')));$('#cloudLoginBtn').addEventListener('click',()=>login().catch(e=>notify(e.message,'error')));$('#saveCloudConfig').addEventListener('click',saveConfig);$('#refreshCloudBtn').addEventListener('click',()=>refreshCloud().then(()=>notify('雲端清單已更新。')).catch(e=>notify(e.message,'error')));

  (async()=>{try{loadConfig();await loadProjects();initSupabase();setStatus('Hub 已就緒 · 本機專案自動儲存');}catch(e){notify(`Hub 啟動失敗：${e.message}`,'error');}})();
})();
