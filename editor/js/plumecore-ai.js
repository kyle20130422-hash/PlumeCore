(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) {
    root.PlumeCoreAI = api;
    if (root.document) {
      if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', api.init, { once: true });
      else api.init();
    }
  }
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this), function () {
  'use strict';

  const STORAGE_KEY = 'plumecore.ai.settings.v1';
  const PERMISSIONS_KEY = 'plumecore.ai.permissions.v1';
  const DEFAULT_PERMISSIONS = Object.freeze({
    readStructure: true, readScripts: false, readLowLevelCode: false, readMaterialsLighting: true,
    editProperties: true, createNodes: true, deleteNodes: false,
    editScripts: false, editLowLevelCode: false, editMaterials: true,
    editRendering: true, reparentNodes: false, operateEngine: false,
    readEngineSource: false, editEngineSource: false
  });
  const MAX_CONTEXT_CHARS = 115000;
  const MAX_PATCH_ACTIONS = 80;
  const MAX_TOOL_ROUNDS = 6;
  const PROVIDER_PRESETS = Object.freeze({
    openai: { label: 'OpenAI 雲端（Responses API）', apiMode: 'responses', endpoint: 'https://api.openai.com/v1/responses', model: 'gpt-6.3-astra', requiresKey: true },
    gemini: { label: 'Google Gemini 雲端', apiMode: 'chat', endpoint: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', model: 'gemini-3.8-flash', requiresKey: true },
    openrouter: { label: 'OpenRouter 多模型雲端', apiMode: 'chat', endpoint: 'https://openrouter.ai/api/v1/chat/completions', model: 'openrouter/auto', requiresKey: true },
    ollama: { label: '本機 Ollama（選用）', apiMode: 'chat', endpoint: 'http://127.0.0.1:11434/v1/chat/completions', model: 'qwen3:8b', requiresKey: false },
    custom: { label: '自訂 OpenAI 相容端點', apiMode: 'chat', endpoint: '', model: '', requiresKey: false }
  });
  const SAFE_PROPERTY_KEYS = new Set([
    'name','x','y','width','height','color','visible','locked','clickTrigger','isGlobal',
    'speed','speedX','speedY','gravity','jumpForce','jumpKeys','moveLeft','moveRight','moveUp','moveDown',
    'text','size','srcType','videoSound','videoVolume','appKey','appCode','appDuration',
    'particleMode','particleTrigger','particleShape','particleCount','particleSpeed','particleLifetime','particleSize','particleColor','particleInterval','particleOrigin','particleOriginX','particleOriginY',
    'maxHP','currentHP','damage','cooldown','duration','charges','currentCharges','skillName','keyOverride','toggleKey',
    'bodyType','mass','gravityScale','drag','friction','restitution','velocityX','velocityY','lightRadius','lightIntensity','lightEnabled',
    'enabled','eventName','triggerMode','min','max','rollOnStart','state','statusName','remaining',
    'lightX','lightY','lightColor','radius','intensity','material','cameraOffsetX','cameraOffsetY'
  ]);
  const FORBIDDEN_KEYS = new Set(['__proto__','prototype','constructor','id','parentId','nodeType','runtime','scriptText','commandText']);

  const SYSTEM_PROMPT = `你是 PlumeCoreAI，PlumeCore2D 專用的遊戲引擎開發助手。你必須先讀取使用者提供的引擎資訊與目前專案資料，再回答。使用繁體中文。\n\n你的工作範圍：場景節點與父子階層、組件、物件屬性、PlumeCore 指令、節點 JavaScript、全專案底層代碼、房間、碰撞輪廓、細部外觀、材質、半透明、點光源與 2D 光影、專案 JSON。不要假裝專案中存在未提供的功能或資料。\n\n專案資料規則：現有 JSON 是唯一事實來源。先查找實際 nodeType、欄位、ID、父子關係和程式碼，再提出建議。引擎專案 JSON 格式目前是 v9；不可擅自改版本。原有架構以 Canvas 2D 為核心，組件工作流程、材質／點光源與光照合成模組分開。\n\n安全規則：不可要求或輸出使用者 API Key、密碼或其他秘密。不要提出刪除整個專案、覆蓋大量節點或任意改動結構的操作，除非使用者明確要求。修改程式碼時先說明用途與風險。節點 JS 和底層代碼可能在遊戲中執行，必須把程式碼內容展示在修改提案中，不可偷偷套用。禁止 eval、任意網路請求、讀取本機檔案、存取憑證或在修改提案中放入外部腳本。你可以呼叫 PlumeCore 引擎工具讀取場景、搜尋節點、選取節點、控制 Play 與儲存；寫入類工具只會建立待確認修改提案，絕不可自行套用。若模型支援 function calling，優先使用工具，不要只描述自己「可以」操作。\n\n若要修改專案，除了自然語言說明外，必須在回答末尾附上一個 JSON 區塊，格式如下：\n\`\`\`plumecore-actions\n{\"plumecore_actions\":[{...}]}\n\`\`\`\n每個操作只可使用以下 type：\n1. {\"type\":\"set_property\",\"node_id\":ID,\"property\":\"欄位名\",\"value\":值}\n2. {\"type\":\"set_node_script\",\"node_id\":ID,\"script\":\"完整 JS 文字\"}\n3. {\"type\":\"set_node_command\",\"node_id\":ID,\"command\":\"完整指令文字\"}\n4. {\"type\":\"create_node\",\"node_type\":\"現有合法 nodeType\",\"name\":\"名稱\",\"parent_id\":ID 或 null,\"properties\":{...}}\n5. {\"type\":\"delete_node\",\"node_id\":ID}\n6. {\"type\":\"reparent_node\",\"node_id\":ID,\"parent_id\":ID 或 null}\n7. {\"type\":\"set_low_level_code\",\"code\":\"完整底層代碼\"}\n8. {\"type\":\"set_project_name\",\"name\":\"專案名稱\"}\n9. {\"type\":\"set_render_settings\",\"settings\":{\"enabled\":true,\"ambientIntensity\":0.3,\"ambientColor\":\"#ffffff\",\"shadowsEnabled\":true}}\n10. {\"type\":\"set_material\",\"node_id\":ID,\"material\":{\"model\":\"glass\",\"opacity\":0.5,\"roughness\":0.2,\"metallic\":0,\"reflectivity\":0.3,\"ior\":1.52,\"refraction\":0.5,\"transmission\":0.8,\"frost\":0,\"thickness\":0.15,\"tint\":\"#ffffff\",\"emission\":0,\"emissionColor\":\"#ffffff\",\"glowRadius\":12,\"clearcoat\":0,\"clearcoatRoughness\":0.25,\"mirrorBlur\":0,\"distortionX\":0,\"distortionY\":0,\"castsShadow\":false,\"blendMode\":\"normal\"}}\n\n不得輸出其他操作類型。若只是解釋、分析或除錯而不需要修改，就不要輸出操作區塊。一次最多 80 個操作。ID 必須取自目前專案，新增節點不必指定 ID。修改前如有不確定欄位，先詢問或提出文字建議，不要猜測。不要輸出其他任何可執行 JSON 區塊。`;

  const ENGINE_SOURCE_PROMPT = `
【引擎原始碼開發模式】只有當使用者要求修改 PlumeCore 引擎本身（例如 core.js、渲染器、組件系統、Inspector、編輯器 UI）時才使用此模式。你會收到引擎模組白名單，以及在「讀取引擎原始碼」權限開啟時才提供的原始碼摘錄。不得假裝看過未提供的檔案或函式。
若要修改引擎原始碼，必須在回答末尾附上：
\`\`\`plumecore-engine-actions
{"plumecore_engine_actions":[{"type":"edit_engine_file","path":"js/lighting-system.js","replacements":[{"find":"完整且唯一的舊程式碼片段（至少 12 字元）","replace":"完整的新程式碼片段"}]}]}
\`\`\`
規則：只可使用 edit_engine_file；path 必須逐字取自白名單；find 必須是收到原始碼中的精確連續片段且只出現一次；每檔最多 12 個替換，每次最多 12 個檔案。優先最小範圍修改，不要整檔覆寫。不可新增任意檔案、執行命令、修改 package.json、修改專案存檔、讀取白名單外檔案或要求本機密碼。若原始碼未出現在上下文，先要求開啟讀取權限或縮小修改範圍。引擎原始碼與場景資料是兩種獨立提案，均需使用者分別確認。修改後提醒重新啟動 PlumeCore。
`;

  let initialized = false;
  let busy = false;
  let chatHistory = [];
  let pendingPatch = null;
  let pendingEnginePatch = null;
  let lastSnapshot = null;
  let lastEngineSourceApply = false;
  let lastContextInfo = null;
  let apiKeyForSession = '';

  const ENGINE_TOOLS = Object.freeze([
    { name: 'engine_command_catalog', description: '讀取 PlumeCore 一次性引擎操作指令目錄，確認允許的 command 與參數。這與遊戲內 PlumeCommands／PlumeLowCode 語法完全獨立。', parameters: { type: 'object', properties: {}, additionalProperties: false } },
    { name: 'engine_execute_command', description: '執行單一 PlumeCore 引擎操作指令。每次只可執行一項 command，parameters 必須符合該指令目錄；專案修改會加入待確認預覽，不會直接寫入。', parameters: { type: 'object', properties: { command: { type: 'string', enum: ['system.catalog','scene.inspect','scene.search','scene.select','node.inspect','node.create','node.add_component','node.update','node.delete','node.reparent','node.set_script','node.set_command','node.set_material','room.list','editor.play','editor.stop','editor.save','editor.lighting.set','suite.stats','suite.tilemap.pathfind','suite.asset.list','project.set_name','project.set_low_level_code','project.set_render_settings','3d.inspect'] }, parameters: { type: 'object' } }, required: ['command','parameters'], additionalProperties: false } },
    { name: 'inspect_scene', description: '讀取目前場景摘要、節點清單與父子階層。', parameters: { type: 'object', properties: {}, additionalProperties: false } },
    { name: 'find_nodes', description: '依名稱、ID 或 nodeType 搜尋場景節點。', parameters: { type: 'object', properties: { query: { type: 'string' }, node_type: { type: 'string' } }, required: ['query'], additionalProperties: false } },
    { name: 'inspect_node', description: '讀取指定節點的屬性及已獲授權的程式碼／材質資料。', parameters: { type: 'object', properties: { node_id: { type: ['string','number'] } }, required: ['node_id'], additionalProperties: false } },
    { name: 'select_node', description: '在 PlumeCore 階層與 Inspector 中選取指定節點。需要「操作編輯器」權限。', parameters: { type: 'object', properties: { node_id: { type: ['string','number'] } }, required: ['node_id'], additionalProperties: false } },
    { name: 'set_play_mode', description: '開始或停止遊戲 Play。開始 Play 會執行專案中的腳本，必須有「操作編輯器」權限。', parameters: { type: 'object', properties: { playing: { type: 'boolean' } }, required: ['playing'], additionalProperties: false } },
    { name: 'save_project', description: '將目前專案寫入 PlumeCore 自動存檔。需要「操作編輯器」權限。', parameters: { type: 'object', properties: {}, additionalProperties: false } },
    { name: 'set_node_property', description: '提出修改節點單一屬性的提案；不會直接寫入，使用者確認後才套用。', parameters: { type: 'object', properties: { node_id: { type: ['string','number'] }, property: { type: 'string' }, value: {} }, required: ['node_id','property','value'], additionalProperties: false } },
    { name: 'create_node', description: '提出新增場景節點或組件的提案；node_type 必須來自引擎已註冊類型。', parameters: { type: 'object', properties: { node_type: { type: 'string' }, name: { type: 'string' }, parent_id: { type: ['string','number','null'] }, properties: { type: 'object' } }, required: ['node_type','name','parent_id'], additionalProperties: false } },
    { name: 'delete_node', description: '提出刪除節點及其子節點的提案；需要刪除權限且使用者確認。', parameters: { type: 'object', properties: { node_id: { type: ['string','number'] } }, required: ['node_id'], additionalProperties: false } },
    { name: 'reparent_node', description: '提出重新設定節點父子階層的提案；使用者確認後才套用。', parameters: { type: 'object', properties: { node_id: { type: ['string','number'] }, parent_id: { type: ['string','number','null'] } }, required: ['node_id','parent_id'], additionalProperties: false } },
    { name: 'set_node_script', description: '提出替換節點 JavaScript 的提案；程式碼會完整顯示供使用者檢查。', parameters: { type: 'object', properties: { node_id: { type: ['string','number'] }, script: { type: 'string' } }, required: ['node_id','script'], additionalProperties: false } },
    { name: 'set_node_command', description: '提出替換節點 PlumeCore 指令的提案；使用者確認後才套用。', parameters: { type: 'object', properties: { node_id: { type: ['string','number'] }, command: { type: 'string' } }, required: ['node_id','command'], additionalProperties: false } },
    { name: 'set_material', description: '提出修改節點材質設定的提案。', parameters: { type: 'object', properties: { node_id: { type: ['string','number'] }, material: { type: 'object' } }, required: ['node_id','material'], additionalProperties: false } },
    { name: 'set_project_name', description: '提出修改專案名稱的提案。', parameters: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'], additionalProperties: false } },
    { name: 'set_low_level_code', description: '提出替換全專案底層代碼的提案；需要「修改全域底層代碼」權限，程式碼會顯示在預覽。', parameters: { type: 'object', properties: { code: { type: 'string' } }, required: ['code'], additionalProperties: false } },
    { name: 'set_render_settings', description: '提出修改全域光影／渲染設定的提案。', parameters: { type: 'object', properties: { settings: { type: 'object' } }, required: ['settings'], additionalProperties: false } }
  ]);

  function safeClone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function getPermissions() {
    let stored = {};
    try { stored = JSON.parse(localStorage.getItem(PERMISSIONS_KEY) || '{}'); } catch (_) {}
    const permissions = { ...DEFAULT_PERMISSIONS };
    for (const key of Object.keys(DEFAULT_PERMISSIONS)) if (typeof stored[key] === 'boolean') permissions[key] = stored[key];
    return permissions;
  }

  function savePermissions(permissions) {
    try { localStorage.setItem(PERMISSIONS_KEY, JSON.stringify(permissions)); } catch (_) {}
  }

  function updatePermission(key, enabled) {
    if (!Object.prototype.hasOwnProperty.call(DEFAULT_PERMISSIONS, key)) return false;
    const permissions = getPermissions();
    permissions[key] = !!enabled;
    savePermissions(permissions);
    const label = byId('plumeAIPermissionCount');
    if (label) label.textContent = `${Object.values(permissions).filter(Boolean).length} 項已授權`;
    if (lastContextInfo) refreshContext();
    if (pendingPatch) setStatus('權限已變更；套用前會重新檢查待確認提案。', false);
    return true;
  }

  function syncPermissionControls() {
    const permissions = getPermissions();
    if (typeof document !== 'undefined') {
      document.querySelectorAll('[data-ai-permission]').forEach(input => {
        const key = input.dataset.aiPermission;
        if (Object.prototype.hasOwnProperty.call(permissions, key)) input.checked = !!permissions[key];
      });
    }
    const label = byId('plumeAIPermissionCount');
    if (label) label.textContent = `${Object.values(permissions).filter(Boolean).length} 項已授權`;
    return permissions;
  }

  function requireEngineOperationPermission() {
    if (!getPermissions().operateEngine) throw new Error('這項操作需要先授權「操作編輯器（選取節點／Play／儲存）」。');
  }

  function permissionsForAction(action) {
    if (!action || typeof action !== 'object') return [];
    switch (action.type) {
      case 'set_property': {
        const property = String(action.property || '');
        if (property === 'material') return ['editMaterials'];
        if (['lightX','lightY','lightColor','lightRadius','lightIntensity','lightEnabled','radius','intensity'].includes(property)) return ['editRendering'];
        return ['editProperties'];
      }
      case 'set_project_name': return ['editProperties'];
      case 'create_node': {
        const required = ['createNodes'];
        if (String(action.node_type || '') === 'light_point') required.push('editRendering');
        if (action.properties && Object.prototype.hasOwnProperty.call(action.properties, 'material')) required.push('editMaterials');
        return required;
      }
      case 'delete_node': return ['deleteNodes'];
      case 'set_node_script': case 'set_node_command': return ['editScripts'];
      case 'set_low_level_code': return ['editLowLevelCode'];
      case 'reparent_node': return ['reparentNodes'];
      case 'set_render_settings': return ['editRendering'];
      case 'set_material': return ['editMaterials'];
      default: return [];
    }
  }

  function assertActionPermissions(actions, permissions = getPermissions()) {
    const labels = {
      editProperties:'修改物件屬性', createNodes:'新增物件／組件', deleteNodes:'刪除物件／組件',
      editScripts:'修改節點 JS／指令', editLowLevelCode:'修改全域底層代碼',
      reparentNodes:'調整物件父子階層', editRendering:'修改光影／渲染設定', editMaterials:'修改材質／半透明',
      operateEngine:'操作編輯器（選取節點／Play／儲存）'
    };
    for (let index = 0; index < actions.length; index++) {
      const missing = permissionsForAction(actions[index]).find(required => !permissions[required]);
      if (missing) throw new Error(`第 ${index + 1} 項操作需要「${labels[missing] || missing}」權限；目前未勾選，因此已封鎖。`);
    }
  }

  function normalizeEndpoint(value) {
    let endpoint = String(value || '').trim().replace(/\/+$/, '');
    if (!endpoint) throw new Error('請輸入 AI API 端點。');
    if (/\/chat\/completions$/i.test(endpoint)) return endpoint;
    if (/\/v1$/i.test(endpoint)) return endpoint + '/chat/completions';
    return endpoint + '/v1/chat/completions';
  }

  // Chrome Local Network Access: HTTPS pages must explicitly declare loopback targets
  // when connecting to Ollama or another service bound to this machine.
  function isLoopbackEndpoint(urlText) {
    try {
      const hostname = new URL(String(urlText || '')).hostname.toLowerCase().replace(/^\[|\]$/g, '');
      if (hostname === 'localhost' || hostname.endsWith('.localhost') || hostname === '::1') return true;
      const octets = hostname.split('.');
      return octets.length === 4 && Number(octets[0]) === 127 &&
        octets.every(part => /^\d+$/.test(part) && Number(part) >= 0 && Number(part) <= 255);
    } catch (_) { return false; }
  }

  function buildBrowserFetchOptions(urlText, headers, body) {
    const options = { method: 'POST', headers, body };
    if (isLoopbackEndpoint(urlText)) {
      options.mode = 'cors';
      options.targetAddressSpace = 'loopback';
    }
    return options;
  }

  async function getLoopbackPermissionState() {
    if (typeof navigator === 'undefined' || !navigator.permissions || typeof navigator.permissions.query !== 'function') return 'unknown';
    try {
      const permission = await navigator.permissions.query({ name: 'loopback-network' });
      return ['granted', 'prompt', 'denied'].includes(permission.state) ? permission.state : 'unknown';
    } catch (_) { return 'unknown'; }
  }

  async function getConnectionTroubleshooting(error, config) {
    const message = String(error?.message || error || '');
    const networkFailure = error?.name === 'TypeError' || /failed to fetch|networkerror|load failed/i.test(message);
    if (config && isLoopbackEndpoint(config.endpoint) && networkFailure) {
      const permissionState = await getLoopbackPermissionState();
      const origin = typeof location !== 'undefined' && location.origin ? location.origin : '目前 PlumeCore Pages 網址';
      const permissionHint = permissionState === 'denied'
        ? 'Chrome 目前已封鎖此網站的「回送網路」權限。請開啟網址列左側的網站資訊／控制項 → 網站設定 →「回送網路」→ 改為「允許」，再重新整理 PlumeCore。'
        : permissionState === 'prompt'
          ? 'Chrome 尚未記住此網站的「回送網路」許可。請再次按「測試連線」，若出現本機網路存取提示，選擇「允許」。'
          : permissionState === 'granted'
            ? 'Chrome 的「回送網路」權限已允許；請接著檢查 Ollama 的 OLLAMA_ORIGINS 是否包含下方網站來源，並確認 Ollama 已在設定變更後重新啟動。'
            : '請在 Chrome 網址列左側的網站設定中，允許此網站使用「回送網路」，再重新整理並測試。';
      return [
        '這是瀏覽器連往本機 AI 服務的網路錯誤，並不代表模型沒有下載成功。',
        permissionHint,
        `Ollama 的 OLLAMA_ORIGINS 必須允許網站來源：${origin}`,
        '修改 OLLAMA_ORIGINS 後，請從 Windows 系統匣完全結束 Ollama，再重新開啟，讓新環境變數生效。',
        '請保留 API 端點為 http://127.0.0.1:11434/v1/chat/completions；API Key 留白。'
      ].join('\n');
    }
    return '請確認服務 API 已啟用、端點、模型 ID、API Key 與網路連線正確。若使用 Ollama，請確認模型已下載且 Ollama 服務正在執行。';
  }

  function loadSavedSettings() {
    const fallback = { provider: 'openai', endpoint: PROVIDER_PRESETS.openai.endpoint, model: PROVIDER_PRESETS.openai.model };
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
      const legacyLocal = !saved.provider && /127\.0\.0\.1|localhost/i.test(String(saved.endpoint || ''));
      const inferred = legacyLocal ? 'openai' : (saved.endpoint ? 'custom' : 'openai');
      const provider = PROVIDER_PRESETS[saved.provider] ? saved.provider : inferred;
      const preset = PROVIDER_PRESETS[provider];
      const migratedToCloud = legacyLocal && provider === 'openai';
      return {
        provider,
        endpoint: migratedToCloud ? preset.endpoint : (typeof saved.endpoint === 'string' && saved.endpoint ? saved.endpoint : preset.endpoint),
        model: migratedToCloud ? preset.model : (typeof saved.model === 'string' && saved.model ? saved.model : preset.model)
      };
    } catch (_) { return fallback; }
  }

  function persistSettings(provider, endpoint, model) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ provider, endpoint, model })); } catch (_) {}
  }

  function applyProviderPreset(provider = byId('plumeAIProvider')?.value) {
    const name = PROVIDER_PRESETS[provider] ? provider : 'custom';
    const preset = PROVIDER_PRESETS[name];
    if (byId('plumeAIProvider')) byId('plumeAIProvider').value = name;
    if (name === 'custom') {
      if (byId('plumeAIEndpoint') && Object.values(PROVIDER_PRESETS).some(item => item.endpoint && item.endpoint === byId('plumeAIEndpoint').value)) byId('plumeAIEndpoint').value = '';
      if (byId('plumeAIModel')) byId('plumeAIModel').value = '';
    } else {
      if (byId('plumeAIEndpoint')) byId('plumeAIEndpoint').value = preset.endpoint;
      if (byId('plumeAIModel')) byId('plumeAIModel').value = preset.model;
    }
    const note = byId('plumeAIProviderNote');
    if (note) note.textContent = name === 'openai'
      ? 'OpenAI 雲端使用 Responses API 與原生工具呼叫；需輸入 API Key。'
      : name === 'gemini'
        ? 'Gemini 透過 Google 的 OpenAI 相容端點連線，支援工具呼叫；需輸入 Gemini API Key。'
        : name === 'openrouter'
          ? 'OpenRouter 可在同一端點切換多家模型；需輸入 OpenRouter API Key。'
          : name === 'ollama'
            ? '本機 Ollama 使用 OpenAI 相容 Chat Completions API；GitHub Pages 連線需要 Chrome「回送網路」權限，並須在 OLLAMA_ORIGINS 允許此網站來源。'
            : '輸入支援 Chat Completions 與 function calling 的 OpenAI 相容 API 端點。';
    const loopbackHelp = byId('plumeAILoopbackHelp');
    if (loopbackHelp) loopbackHelp.hidden = name !== 'ollama';
    persistSettings(name, byId('plumeAIEndpoint')?.value.trim() || '', byId('plumeAIModel')?.value.trim() || '');
    return preset;
  }

  function sanitizeForContext(value, key = '') {
    if (typeof value === 'string') {
      if (/^(iconData|srcData|thumbnail|imageData)$/i.test(key) || /^data:(image|video)\//i.test(value)) {
        return `[資源內容略過；${value.length} 字元，原始資產仍保留在專案中]`;
      }
      return value.length > 18000 ? value.slice(0, 18000) + '\n[此欄位過長，已截斷]' : value;
    }
    if (Array.isArray(value)) return value.map(item => sanitizeForContext(item));
    if (value && typeof value === 'object') {
      const out = {};
      for (const [childKey, childValue] of Object.entries(value)) {
        if (childKey.startsWith('_') || childKey.startsWith('__') || childKey === 'runtime') continue;
        out[childKey] = sanitizeForContext(childValue, childKey);
      }
      return out;
    }
    return value;
  }

  function buildProjectContext(project, selectedId, engineInfo, permissionOverrides) {
    if (!project || !Array.isArray(project.objects)) throw new Error('無法讀取目前專案資料。');
    const permissions = permissionOverrides ? { ...DEFAULT_PERMISSIONS, ...permissionOverrides } : getPermissions();
    const safeProject = sanitizeForContext(project);
    if (!permissions.readStructure) {
      safeProject.objects = [];
      safeProject.rooms = [];
      safeProject.activeRoomId = null;
      safeProject.projectReadRestricted = true;
    }
    if (!permissions.readScripts) {
      for (const obj of safeProject.objects || []) { delete obj.scriptText; delete obj.commandText; }
      safeProject.scriptsReadRestricted = true;
    }
    if (!permissions.readLowLevelCode) {
      delete safeProject.lowLevelCode;
      safeProject.lowLevelCodeReadRestricted = true;
    }
    if (!permissions.readMaterialsLighting) {
      for (const obj of safeProject.objects || []) {
        delete obj.material;
        if (Array.isArray(obj.detailShapes)) obj.detailShapes.forEach(shape => { if (shape && typeof shape === 'object') delete shape.material; });
        for (const key of ['lightX','lightY','lightColor','lightRadius','lightIntensity','lightEnabled','radius','intensity']) delete obj[key];
      }
      delete safeProject.renderSettings;
      safeProject.materialsLightingReadRestricted = true;
    }
    if (!permissions.readStructure) {
      safeProject.name = '[未授權讀取專案名稱]';
    }
    const objects = safeProject.objects || [];
    const sourceObjects = permissions.readStructure ? objects : [];
    const typeCounts = {};
    let scriptCount = 0, commandCount = 0, lightCount = 0;
    for (const obj of sourceObjects) {
      typeCounts[obj.nodeType || 'unknown'] = (typeCounts[obj.nodeType || 'unknown'] || 0) + 1;
      if (obj.scriptText) scriptCount++;
      if (obj.commandText) commandCount++;
      if (obj.nodeType === 'light_point') lightCount++;
    }
    const selected = !permissions.readStructure || selectedId == null ? null : objects.find(obj => String(obj.id) === String(selectedId)) || null;
    let payload = safeProject;
    let serialized = JSON.stringify(payload);
    let omitted = 0;
    if (serialized.length > MAX_CONTEXT_CHARS) {
      const selectedKey = selected ? String(selected.id) : null;
      const ranked = [...objects].sort((a, b) => {
        const score = obj => (String(obj.id) === selectedKey ? 100000 : 0) + (obj.scriptText ? 2000 : 0) + (obj.commandText ? 1000 : 0) + (obj.nodeType === 'light_point' ? 250 : 0) + (obj.parentId == null ? 100 : 0);
        return score(b) - score(a);
      });
      const keep = [];
      for (const obj of ranked) {
        const candidate = { ...payload, objects: [...keep, obj] };
        if (JSON.stringify(candidate).length > MAX_CONTEXT_CHARS - 4000) break;
        keep.push(obj);
      }
      omitted = Math.max(0, objects.length - keep.length);
      payload = { ...payload, objects: keep, aiContextNote: `專案節點數 ${objects.length}；本次因模型上下文長度限制，提供 ${keep.length} 個優先節點（優先保留選取節點、含程式碼節點、光源與根節點），其餘 ${omitted} 個節點未展開。不要對未提供節點提出精確修改。` };
      serialized = JSON.stringify(payload);
    }
    const info = {
      projectName: permissions.readStructure ? (project.name || '未命名專案') : '（未授權讀取）', nodeCount: objects.length,
      roomCount: permissions.readStructure && Array.isArray(project.rooms) ? project.rooms.length : 0,
      scriptCount, commandCount, lightCount, selected,
      typeCounts, contextChars: serialized.length, omitted,
      permissions: safeClone(permissions)
    };
    return {
      info,
      text: [
        '以下是目前 PlumeCore2D 專案的即時資料。請以此 JSON 為準，不得臆測。',
        `引擎資訊：${JSON.stringify(engineInfo || {})}`,
        `選取節點 ID：${selectedId == null ? '無' : selectedId}`,
        `目前權限：${JSON.stringify(permissions)}`,
        `專案摘要：${JSON.stringify({ ...info, selected: selected ? { id: selected.id, name: selected.name, nodeType: selected.nodeType } : null })}`,
        '專案 JSON（依權限過濾）：', serialized
      ].join('\n\n')
    };
  }

  function parseActionDocument(text) {
    const source = String(text || '');
    const blocks = [...source.matchAll(/```(?:plumecore-actions|json)\s*([\s\S]*?)```/gi)].map(match => match[1]);
    for (const block of blocks) {
      try {
        const data = JSON.parse(block.trim());
        const actions = data.plumecore_actions || data.actions;
        if (Array.isArray(actions)) return { actions, source: block };
      } catch (_) {}
    }
    const tag = source.match(/<plumecore-actions>\s*([\s\S]*?)\s*<\/plumecore-actions>/i);
    if (tag) {
      try {
        const data = JSON.parse(tag[1]);
        const actions = data.plumecore_actions || data.actions;
        if (Array.isArray(actions)) return { actions, source: tag[1] };
      } catch (_) {}
    }
    return null;
  }

  function isSafeValue(value, depth = 0) {
    if (depth > 5) return false;
    if (value === null || ['string','number','boolean'].includes(typeof value)) return typeof value !== 'number' || Number.isFinite(value);
    if (Array.isArray(value)) return value.length <= 2000 && value.every(item => isSafeValue(item, depth + 1));
    if (typeof value === 'object') {
      const entries = Object.entries(value);
      return entries.length <= 500 && entries.every(([key, child]) => !FORBIDDEN_KEYS.has(key) && !key.startsWith('__') && isSafeValue(child, depth + 1));
    }
    return false;
  }

  function describeAction(action, project) {
    const find = id => project.objects.find(obj => String(obj.id) === String(id));
    switch (action.type) {
      case 'set_property': return `修改「${find(action.node_id)?.name || action.node_id}」的 ${action.property}`;
      case 'set_node_script': return `更新「${find(action.node_id)?.name || action.node_id}」的節點 JavaScript（${String(action.script || '').length} 字元）`;
      case 'set_node_command': return `更新「${find(action.node_id)?.name || action.node_id}」的 PlumeCore 指令`;
      case 'create_node': return `新增 ${action.node_type} 節點「${action.name || action.node_type}」`;
      case 'delete_node': return `刪除「${find(action.node_id)?.name || action.node_id}」及其子節點`;
      case 'reparent_node': return `重新設定「${find(action.node_id)?.name || action.node_id}」的父節點`;
      case 'set_low_level_code': return `替換全專案底層代碼（${String(action.code || '').length} 字元）`;
      case 'set_project_name': return `將專案命名為「${action.name}」`;
      case 'set_render_settings': return '修改全域材質／光照渲染設定';
      case 'set_material': return `修改「${find(action.node_id)?.name || action.node_id}」的材質設定`;
      default: return `未知操作：${action.type || '未指定'}`;
    }
  }

  function previewPatch(projectData, actionDocument, engineInfo, permissionOverrides) {
    const project = safeClone(projectData);
    const actions = Array.isArray(actionDocument) ? actionDocument : actionDocument?.actions;
    if (!Array.isArray(actions) || actions.length === 0) throw new Error('沒有可套用的修改操作。');
    if (actions.length > MAX_PATCH_ACTIONS) throw new Error(`一次最多允許 ${MAX_PATCH_ACTIONS} 個修改操作。`);
    const permissions = permissionOverrides ? { ...DEFAULT_PERMISSIONS, ...permissionOverrides } : getPermissions();
    assertActionPermissions(actions, permissions);
    const validTypes = new Set((engineInfo?.nodeTypes || ['rect','shape_rect','shape_text','shape_sprite','light_point']).map(String));
    let nextId = Math.max(0, ...project.objects.map(obj => Number(obj.id)).filter(Number.isFinite)) + 1;
    const find = id => project.objects.find(obj => String(obj.id) === String(id));
    const ensureNode = id => { const node = find(id); if (!node) throw new Error(`找不到節點 ID：${id}`); return node; };
    const descriptions = [];

    for (let index = 0; index < actions.length; index++) {
      const a = actions[index];
      if (!a || typeof a !== 'object' || typeof a.type !== 'string') throw new Error(`第 ${index + 1} 項操作格式錯誤。`);
      if (!isSafeValue(a)) throw new Error(`第 ${index + 1} 項操作包含不允許的資料或深度過深。`);
      switch (a.type) {
        case 'set_property': {
          const node = ensureNode(a.node_id);
          const key = String(a.property || '');
          if (!/^[a-zA-Z][a-zA-Z0-9_]*$/.test(key) || FORBIDDEN_KEYS.has(key) || key.startsWith('_')) throw new Error(`不允許修改欄位：${key}`);
          if (!(Object.prototype.hasOwnProperty.call(node, key) || SAFE_PROPERTY_KEYS.has(key))) throw new Error(`「${node.name}」不存在可修改欄位 ${key}。`);
          if (!isSafeValue(a.value)) throw new Error(`欄位 ${key} 的值不符合安全資料格式。`);
          node[key] = safeClone(a.value);
          break;
        }
        case 'set_node_script': {
          const node = ensureNode(a.node_id);
          if (typeof a.script !== 'string' || a.script.length > 50000) throw new Error('節點程式碼必須是 50,000 字元內的文字。');
          node.scriptText = a.script;
          break;
        }
        case 'set_node_command': {
          const node = ensureNode(a.node_id);
          if (typeof a.command !== 'string' || a.command.length > 30000) throw new Error('節點指令必須是 30,000 字元內的文字。');
          node.commandText = a.command;
          break;
        }
        case 'create_node': {
          const nodeType = String(a.node_type || '');
          if (!validTypes.has(nodeType)) throw new Error(`目前引擎沒有註冊節點類型：${nodeType}`);
          if (a.parent_id != null && !find(a.parent_id)) throw new Error(`新增節點的父節點不存在：${a.parent_id}`);
          const props = a.properties == null ? {} : a.properties;
          if (!props || typeof props !== 'object' || Array.isArray(props)) throw new Error('新增節點 properties 必須是物件。');
          const node = {
            id: `ai-${Date.now()}-${nextId++}`,
            parentId: a.parent_id == null ? null : a.parent_id,
            name: String(a.name || nodeType).slice(0, 120), nodeType,
            x: 0, y: 0, width: 64, height: 64, color: '#47a3ff',
            visible: true, locked: false, scriptText: '', commandText: '',
            roomId: project.activeRoomId || (project.rooms?.[0]?.id ?? null)
          };
          for (const [key, value] of Object.entries(props)) {
            if (!/^[a-zA-Z][a-zA-Z0-9_]*$/.test(key) || FORBIDDEN_KEYS.has(key) || key.startsWith('_') || !isSafeValue(value)) throw new Error(`新增節點包含不允許的屬性：${key}`);
            if (!SAFE_PROPERTY_KEYS.has(key) && !['text','size','detailShapes','customShape'].includes(key)) throw new Error(`新增節點不允許設定屬性：${key}`);
            node[key] = safeClone(value);
          }
          project.objects.push(node);
          break;
        }
        case 'delete_node': {
          const node = ensureNode(a.node_id);
          const remove = new Set([String(node.id)]);
          let changed = true;
          while (changed) {
            changed = false;
            for (const item of project.objects) if (item.parentId != null && remove.has(String(item.parentId)) && !remove.has(String(item.id))) { remove.add(String(item.id)); changed = true; }
          }
          project.objects = project.objects.filter(item => !remove.has(String(item.id)));
          break;
        }
        case 'reparent_node': {
          const node = ensureNode(a.node_id);
          if (a.parent_id != null && !find(a.parent_id)) throw new Error(`新父節點不存在：${a.parent_id}`);
          if (String(a.parent_id) === String(node.id)) throw new Error('節點不能成為自己的子節點。');
          let cursor = a.parent_id == null ? null : find(a.parent_id);
          const visited = new Set();
          while (cursor) {
            if (String(cursor.id) === String(node.id)) throw new Error('重新掛載會形成父子循環。');
            if (visited.has(String(cursor.id))) throw new Error('目前專案已存在循環父子關係，無法安全重新掛載。');
            visited.add(String(cursor.id));
            cursor = cursor.parentId == null ? null : find(cursor.parentId);
          }
          node.parentId = a.parent_id == null ? null : a.parent_id;
          break;
        }
        case 'set_low_level_code':
          if (typeof a.code !== 'string' || a.code.length > 100000) throw new Error('底層代碼必須是 100,000 字元內的文字。');
          project.lowLevelCode = a.code;
          break;
        case 'set_project_name':
          if (typeof a.name !== 'string' || !a.name.trim()) throw new Error('專案名稱不能為空。');
          project.name = a.name.trim().slice(0, 120);
          break;
        case 'set_render_settings': {
          const settings = a.settings;
          if (!settings || typeof settings !== 'object' || Array.isArray(settings)) throw new Error('渲染設定格式錯誤。');
          const allowed = ['enabled','ambientIntensity','ambientColor','shadowsEnabled'];
          for (const [key, value] of Object.entries(settings)) {
            if (!allowed.includes(key)) throw new Error(`不允許修改渲染設定：${key}`);
            if (key === 'ambientIntensity' && (!Number.isFinite(value) || value < 0 || value > 1)) throw new Error('環境光強度必須介於 0 到 1。');
            if (key === 'ambientColor' && (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value))) throw new Error('環境色必須是 #RRGGBB。');
            if (['enabled','shadowsEnabled'].includes(key) && typeof value !== 'boolean') throw new Error(`${key} 必須是布林值。`);
            project.renderSettings[key] = value;
          }
          break;
        }
        case 'set_material': {
          const node = ensureNode(a.node_id);
          if (!['rect','shape_rect','shape_text','shape_sprite'].includes(node.nodeType)) throw new Error(`節點「${node.name}」不支援材質設定。`);
          const m = a.material;
          if (!m || typeof m !== 'object' || Array.isArray(m)) throw new Error('材質資料格式錯誤。');
          const allowed = ['model','opacity','emission','emissionColor','castsShadow','blendMode','roughness','metallic','reflectivity','ior','refraction','transmission','frost','thickness','tint','clearcoat','clearcoatRoughness','mirrorBlur','glowRadius','distortionX','distortionY'];
          for (const key of Object.keys(m)) if (!allowed.includes(key)) throw new Error(`不允許的材質欄位：${key}`);
          const merged = { ...(node.material || {}), ...m };
          const ranges = { opacity:[0,1], emission:[0,8], roughness:[0,1], metallic:[0,1], reflectivity:[0,1], ior:[1,2.5], refraction:[0,1], transmission:[0,1], frost:[0,1], thickness:[0,5], clearcoat:[0,1], clearcoatRoughness:[0,1], mirrorBlur:[0,24], glowRadius:[0,160], distortionX:[-32,32], distortionY:[-32,32] };
          for (const [key,[min,max]] of Object.entries(ranges)) if (merged[key] != null && (!Number.isFinite(merged[key]) || merged[key] < min || merged[key] > max)) throw new Error(`材質 ${key} 必須介於 ${min} 到 ${max}。`);
          if (merged.model != null && !['standard','mirror','emissive','glass','metal','matte','frosted'].includes(merged.model)) throw new Error('不支援的材質模型。');
          if (merged.emissionColor != null && (typeof merged.emissionColor !== 'string' || !/^#[0-9a-f]{6}$/i.test(merged.emissionColor))) throw new Error('自發光顏色格式錯誤。');
          if (merged.tint != null && (typeof merged.tint !== 'string' || !/^#[0-9a-f]{6}$/i.test(merged.tint))) throw new Error('材質色調格式錯誤。');
          if (merged.castsShadow != null && typeof merged.castsShadow !== 'boolean') throw new Error('castsShadow 必須是布林值。');
          if (merged.blendMode != null && !['normal','add','screen','multiply'].includes(merged.blendMode)) throw new Error('不支援的材質混合模式。');
          node.material = merged;
          break;
        }
        default: throw new Error(`不支援的 AI 修改操作：${a.type}`);
      }
      descriptions.push(describeAction(a, projectData));
    }
    return { project, descriptions, actions: safeClone(actions), count: actions.length };
  }

  function getHost() {
    if (typeof window === 'undefined' || !window.PlumeCoreAIHost) throw new Error('PlumeCoreAI 尚未連接 PlumeCore 引擎核心。');
    return window.PlumeCoreAIHost;
  }

  const ENGINE_SOURCE_PRIORITY = Object.freeze([
    'js/core.js','js/component-system.js','js/command-system.js','js/authoring-system.js',
    'js/editor-panels.js','js/lighting-system.js','js/low-level-code.js','js/priority-system.js',
    'js/room-system.js','js/shape-geometry.js','js/plumecore-ai.js','css/editor.css','index.html'
  ]);

  function chooseEngineSourceFiles(prompt) {
    const q = String(prompt || '');
    const selected = new Set(['js/core.js']);
    const add = (...paths) => paths.forEach(path => selected.add(path));
    if (/光影|光源|陰影|材質|透明|渲染|render|shader/i.test(q)) add('js/lighting-system.js','js/shape-geometry.js','js/editor-panels.js');
    if (/組件|節點|component|動作映射|按鍵/i.test(q)) add('js/component-system.js','js/authoring-system.js','js/editor-panels.js');
    if (/指令|底層代碼|解析器|command|parser/i.test(q)) add('js/command-system.js','js/low-level-code.js');
    if (/房間|room/i.test(q)) add('js/room-system.js');
    if (/介面|UI|Inspector|面板|按鈕|階層|左欄|右欄/i.test(q)) add('js/editor-panels.js','index.html','css/editor.css');
    if (/AI|plumecore-ai|助手|權限/i.test(q)) add('js/plumecore-ai.js','js/editor-panels.js');
    if (/優先權|仲裁|priority/i.test(q)) add('js/priority-system.js');
    if (/碰撞|輪廓|幾何|shape/i.test(q)) add('js/shape-geometry.js');
    return ENGINE_SOURCE_PRIORITY.filter(path => selected.has(path)).slice(0, 6);
  }

  function excerptEngineSource(content, prompt, maxChars) {
    const text = String(content || '');
    if (text.length <= maxChars) return text;
    const lines = text.split('\n');
    const q = String(prompt || '');
    const rules = [
      [/光影|光源|陰影|材質|透明|渲染|render|shader/i, /renderScene|PlumeLighting|lighting|shadow|material|draw/i],
      [/組件|節點|component|按鍵/i, /PlumeComponentRegistry|addNodeComponent|component|ActionMap|register/i],
      [/指令|底層代碼|解析器|command|parser/i, /parse|command|lowLevel|PlumeCommand/i],
      [/Inspector|介面|面板|按鈕|UI/i, /inspector|selectGameObject|renderHierarchy|panel|addEventListener/i],
      [/房間|room/i, /RoomSystem|roomId|activeRoom|tickInactiveRooms/i],
      [/AI|plumecore-ai|助手|權限/i, /PlumeCoreAI|permission|previewPatch|applyProjectData/i]
    ];
    const terms = rules.filter(([question]) => question.test(q)).map(([, source]) => source);
    if (!terms.length) terms.push(/function init|function renderScene|function loadProject|PlumeCoreAIHost|function selectGameObject/);
    const scored = lines.map((line,index) => ({ index, score: terms.reduce((n,re)=>n+(re.test(line)?1:0),0) })).filter(x=>x.score>0).sort((a,b)=>b.score-a.score||a.index-b.index);
    const chosen = new Set();
    for (const hit of scored) {
      const addLines=[];
      for (let i=Math.max(0,hit.index-8);i<=Math.min(lines.length-1,hit.index+18);i++) if(!chosen.has(i)) addLines.push(i);
      const test=[...chosen,...addLines].sort((a,b)=>a-b).map(i=>lines[i]).join('\n');
      if (test.length > maxChars) continue;
      addLines.forEach(i=>chosen.add(i));
    }
    const ids=[...chosen].sort((a,b)=>a-b);
    if(!ids.length) return text.slice(0,maxChars)+'\n[原始碼因上下文長度限制而截斷]';
    const blocks=[]; let start=ids[0], prev=ids[0];
    for(const i of ids.slice(1)){if(i>prev+1){blocks.push({start,end:prev});start=i;}prev=i;}
    blocks.push({start,end:prev});
    const out=blocks.map(b=>`// 行 ${b.start+1}-${b.end+1}\n${lines.slice(b.start,b.end+1).join('\n')}`).join('\n...\n');
    return out.slice(0,maxChars)+(out.length>maxChars?'\n[原始碼摘錄已截斷；只能使用完整顯示的精確片段作為 find 錨點]':'');
  }

  function redactEngineSourceSecrets(source) {
    return String(source || '')
      .replace(/((?:api[_-]?key|access[_-]?token|secret|password)\s*[=:]\s*)([\"']?)[A-Za-z0-9_./+=-]{12,}\2/gi, '$1[已遮蔽]')
      .replace(/\bsk-[A-Za-z0-9_-]{20,}\b/g, '[已遮蔽 API Key]')
      .replace(/\bgh[pousr]_[A-Za-z0-9]{20,}\b/g, '[已遮蔽 Token]')
      .replace(/\bAIza[0-9A-Za-z_-]{25,}\b/g, '[已遮蔽 API Key]')
      .replace(/(Authorization\s*:\s*Bearer\s+)[A-Za-z0-9._-]{12,}/gi, '$1[已遮蔽]');
  }

  function buildEngineSourceContext(prompt) {
    const permissions=getPermissions(); const host=getHost();
    let catalog;
    try { catalog=host.getEngineSourceCatalog(); } catch(error){return `引擎原始碼目錄不可用：${error.message}`;}
    const manifest=catalog.map(item=>`${item.path} (${item.bytes} bytes)：${item.purpose}`).join('\n');
    if(!permissions.readEngineSource) return `引擎原始碼白名單（內容未授權讀取）：\n${manifest}\n目前「讀取引擎原始碼」權限未開啟，不可假裝已讀取任何原始碼。`;
    const files=host.readEngineSourceFiles(chooseEngineSourceFiles(prompt));
    let remaining=58000; const sections=[];
    for(const file of files){
      const allowance=Math.min(file.path==='js/core.js'?15000:9000,remaining); if(allowance<=0) break;
      const excerpt=redactEngineSourceSecrets(excerptEngineSource(file.content,prompt,allowance));
      sections.push(`===== ${file.path} | ${file.purpose} | ${file.bytes} bytes =====\n${excerpt}`); remaining-=excerpt.length;
    }
    return `引擎模組白名單：\n${manifest}\n\n本次實際讀取的引擎原始碼摘錄（依問題選取，含行號）：\n${sections.join('\n\n')}`;
  }

  function parseEngineActionDocument(text) {
    const match=String(text||'').match(/```plumecore-engine-actions\s*([\s\S]*?)```/i); if(!match) return null;
    try { const data=JSON.parse(match[1].trim()); const actions=data.plumecore_engine_actions||data.actions; return Array.isArray(actions)?{actions,source:match[1]}:null; } catch(_){return null;}
  }

  function previewEngineSourcePatch(actions) {
    const permissions=getPermissions();
    if(!permissions.editEngineSource) throw new Error('未授權「修改引擎原始碼」；請先勾選對應權限。');
    if(!permissions.readEngineSource) throw new Error('修改引擎原始碼前，必須同時授權讀取引擎原始碼。');
    if(!Array.isArray(actions)||!actions.length||actions.length>12) throw new Error('引擎修改提案必須包含 1～12 個檔案。');
    for(const item of actions) if(!item||item.type!=='edit_engine_file'||!ENGINE_SOURCE_PRIORITY.includes(item.path)) throw new Error(`不允許的引擎修改操作或檔案：${item?.path||'未指定'}`);
    return getHost().previewEngineSourcePatch(actions);
  }

  function renderPendingEnginePatch(preview) {
    const panel=byId('plumeAIEnginePatch'); if(!panel) return;
    panel.replaceChildren(); panel.hidden=false;
    const title=document.createElement('div'); title.className='plume-ai-patch-title';
    const name=document.createElement('span'); name.textContent=`待確認引擎原始碼修改 · ${preview.count} 個檔案`;
    const state=document.createElement('span'); state.textContent='尚未寫入硬碟'; title.append(name,state); panel.appendChild(title);
    const list=document.createElement('ol'); list.className='plume-ai-patch-list';
    for(const file of preview.files){const li=document.createElement('li');li.textContent=`${file.path}：${file.replacements} 處替換，${file.originalBytes} → ${file.updatedBytes} bytes${file.syntaxChecked?'；JS 語法檢查通過':''}`;list.appendChild(li);} panel.appendChild(list);
    const details=document.createElement('details');details.className='plume-ai-patch-review';
    const summary=document.createElement('summary');summary.textContent='檢查原始碼替換片段（Before／After）';
    const pre=document.createElement('pre');pre.textContent=preview.files.map(file=>`FILE ${file.path}\n`+file.preview.map((rep,i)=>`[${i+1}] FIND:\n${rep.find}\nREPLACE WITH:\n${rep.replace}`).join('\n\n')).join('\n\n');details.append(summary,pre);panel.appendChild(details);
    const note=document.createElement('div');note.className='plume-ai-settings-note';note.textContent='確認後才會修改白名單引擎檔案。原始檔先備份至 Project/PlumeCoreAI_Backups；套用後需重新啟動 PlumeCore。';panel.appendChild(note);
    const buttons=document.createElement('div');buttons.className='plume-ai-patch-actions';
    const apply=document.createElement('button');apply.textContent='✓ 確認並修改引擎';apply.addEventListener('click',applyPendingEnginePatch);
    const cancel=document.createElement('button');cancel.className='cancel';cancel.textContent='取消提案';cancel.addEventListener('click',discardPendingEnginePatch);buttons.append(apply,cancel);panel.appendChild(buttons);
  }

  function discardPendingEnginePatch(){pendingEnginePatch=null;const panel=byId('plumeAIEnginePatch');if(panel){panel.hidden=true;panel.replaceChildren();}setStatus('已取消引擎原始碼修改提案。',true);}

  function applyPendingEnginePatch(){
    if(!pendingEnginePatch)return;
    try{
      const permissions=getPermissions(); if(!permissions.editEngineSource||!permissions.readEngineSource)throw new Error('引擎原始碼權限已關閉，修改已封鎖。');
      const host=getHost();if(host.getIsPlaying())throw new Error('請先停止 Play，再修改引擎原始碼。');
      const preview=host.previewEngineSourcePatch(pendingEnginePatch.actions);if(!preview?.files?.length)throw new Error('引擎修改提案驗證失敗。');
      const result=host.applyEngineSourcePatch(pendingEnginePatch.actions);lastEngineSourceApply=true;pendingEnginePatch=null;
      const panel=byId('plumeAIEnginePatch');if(panel){panel.hidden=true;panel.replaceChildren();}
      const undo=byId('plumeAIUndoEngineButton');if(undo)undo.disabled=false;
      appendMessage('system',`引擎原始碼已修改並備份。\n檔案：${result.files.join('、')}\n備份：${result.backupPath}\n請關閉並重新啟動 PlumeCore 載入新版本。`);
      setStatus('引擎原始碼修改完成；需要重新啟動。',true);
    }catch(error){appendMessage('assistant',`引擎原始碼修改失敗：${error.message}`,true);setStatus(`引擎修改失敗：${error.message}`,false);}
  }

  function undoEngineSourceApply(){
    if(!lastEngineSourceApply)return;
    try{const result=getHost().undoEngineSourcePatch();lastEngineSourceApply=false;const undo=byId('plumeAIUndoEngineButton');if(undo)undo.disabled=true;appendMessage('system',`已復原引擎原始碼：${result.restored.join('、')}。請重新啟動 PlumeCore。`);setStatus('已復原引擎原始碼；需要重新啟動。',true);}
    catch(error){appendMessage('assistant',`復原引擎原始碼失敗：${error.message}`,true);}
  }

  function byId(id) { return typeof document !== 'undefined' ? document.getElementById(id) : null; }
  function setStatus(text, connected = false) {
    const status = byId('plumeAIStatus'); if (status) status.textContent = text;
    const state = byId('plumeAIConnectionState'); if (state) { state.textContent = connected ? '● 已連線' : '○ 未連線'; state.classList.toggle('connected', !!connected); }
  }
  function appendMessage(role, content, isError = false) {
    const list = byId('plumeAIMessages'); if (!list) return;
    const wrap = document.createElement('div'); wrap.className = `plume-ai-message ${role}${isError ? ' error' : ''}`;
    const label = document.createElement('div'); label.className = 'plume-ai-message-label'; label.textContent = role === 'user' ? '你' : (role === 'system' ? 'SYSTEM' : 'PlumeCoreAI');
    const body = document.createElement('div'); body.className = 'plume-ai-message-content'; body.textContent = String(content);
    wrap.append(label, body); list.appendChild(wrap); list.scrollTop = list.scrollHeight;
  }

  function open() {
    if (typeof window !== 'undefined' && typeof window.selectPlumeCoreAI === 'function') window.selectPlumeCoreAI();
    refreshContext();
    const input = byId('plumeAIInput'); if (input) input.focus();
  }
  function close() {
    if (typeof window !== 'undefined' && typeof window.selectGameObject === 'function') window.selectGameObject(null);
  }
  function toggleSettings(force) {
    const el = byId('plumeAISettings'); if (!el) return;
    el.classList.toggle('open', force == null ? !el.classList.contains('open') : !!force);
  }

  function refreshContext() {
    try {
      const host = getHost();
      const project = host.getProjectData();
      const permissions = syncPermissionControls();
      const built = buildProjectContext(project, host.getSelectedObjectId(), host.getEngineInfo(), permissions);
      lastContextInfo = built;
      const info = built.info;
      const lines = [
        `專案：${info.projectName}`,
        `場景節點：${info.nodeCount}`,
        `房間：${info.roomCount}`,
        `節點 JS：${info.scriptCount}`,
        `PlumeCore 指令：${info.commandCount}`,
        `2D 點光源：${info.lightCount}`,
        `專案上下文：${info.contextChars.toLocaleString()} 字元`,
        `授權：${Object.values(permissions).filter(Boolean).length}/${Object.keys(permissions).length}`,
        `引擎原始碼：${permissions.readEngineSource ? '讀取已授權' : '讀取未授權'}／${permissions.editEngineSource ? '修改已授權' : '修改未授權'}`
      ];
      if (info.selected) lines.push(`選取：${info.selected.name} [${info.selected.nodeType}] #${info.selected.id}`);
      else lines.push('選取：無');
      if (info.omitted) lines.push(`注意：${info.omitted} 個節點因上下文長度限制未展開`);
      const summary = byId('plumeAIProjectSummary'); if (summary) summary.textContent = lines.join('\n');
      return built;
    } catch (error) {
      const summary = byId('plumeAIProjectSummary'); if (summary) summary.textContent = `無法讀取專案：${error.message}`;
      return null;
    }
  }

  function buildSystemPrompt() {
    const permissions = getPermissions();
    return SYSTEM_PROMPT + ENGINE_SOURCE_PROMPT + '\n\n目前使用者權限設定：' + JSON.stringify(permissions) +
      '\n嚴格遵守權限：未勾選的讀取項目不得要求補充其內容；未勾選的修改項目絕對不可輸出對應操作。引擎原始碼只有在 readEngineSource 與 editEngineSource 同時授權時才能提出修改。PlumeCore 會再次在本機驗證權限。' +
      '\n工具使用規則：需要讀取或搜尋場景時呼叫 inspect_scene、find_nodes、inspect_node；要操作編輯器時呼叫 select_node、set_play_mode、save_project，並先確認 operateEngine 權限。任何會改變專案的動作，必須使用 set_node_property、create_node、delete_node、reparent_node、set_node_script、set_node_command、set_material、set_project_name、set_low_level_code、set_render_settings 對應工具提出修改。寫入工具只建立待確認提案，不會直接變更資料；最後必須等使用者按下「確認並套用修改」。不得宣稱未經確認的修改已經完成。工具錯誤時請調整參數或如實回報，不可假裝成功。' +
      '\n新版一次性引擎操作：這是一套與 PlumeCommands／PlumeLowCode 遊戲指令完全分離的 JSON 操作介面。先呼叫 engine_command_catalog 查閱目錄，再用 engine_execute_command 每次呼叫一個 command 與 parameters；不得傳入陣列、批次或任意 JavaScript。查詢場景可用 scene.inspect、scene.search、node.inspect；節點修改可用 node.create、node.add_component、node.update、node.delete、node.reparent、node.set_script、node.set_command、node.set_material。所有會修改專案的指令必須透過 stageAction 建立待確認預覽，必須等使用者按下確認套用後才可宣稱完成。未在 AI 目錄中的控制台指令不可嘗試呼叫。';
  }

  function askProjectAnalysis() {
    const input = byId('plumeAIInput'); if (input) input.value = '請完整分析目前 PlumeCore 專案。整理場景結構、節點與組件使用、程式碼與指令、房間、材質和光照；指出可能的結構問題、功能缺口與優先改善事項。先分析，不要修改專案。';
    send();
  }
  function askSelectedAnalysis() {
    const input = byId('plumeAIInput'); if (input) input.value = '請分析目前選取的節點及其父子組件、相關程式碼、指令和材質設定，說明它在專案中的作用，找出可能問題並提出改善方式。先不要修改專案。';
    send();
  }

  function currentConfig() {
    const saved = loadSavedSettings();
    const provider = byId('plumeAIProvider')?.value || saved.provider;
    const preset = PROVIDER_PRESETS[provider] || PROVIDER_PRESETS.custom;
    const endpointText = byId('plumeAIEndpoint')?.value.trim() || saved.endpoint || preset.endpoint;
    const model = byId('plumeAIModel')?.value.trim() || saved.model || preset.model;
    const key = byId('plumeAIKey')?.value || apiKeyForSession;
    if (!endpointText) throw new Error('請輸入 AI API 端點。');
    if (!model) throw new Error('請輸入模型名稱。');
    if (preset.requiresKey && !key) throw new Error('雲端服務需要 API Key；金鑰只會保留在目前工作階段，不會寫入專案或瀏覽器儲存。');
    const apiMode = preset.apiMode || 'chat';
    const endpoint = apiMode === 'responses' ? normalizeResponsesEndpoint(endpointText) : normalizeEndpoint(endpointText);
    persistSettings(provider, endpointText, model);
    apiKeyForSession = key;
    return { provider, apiMode, endpoint, model, key };
  }

  function normalizeResponsesEndpoint(value) {
    let endpoint = String(value || '').trim().replace(/\/+$/, '');
    if (!endpoint) throw new Error('請輸入 AI API 端點。');
    if (/\/responses$/i.test(endpoint)) return endpoint;
    if (/\/v1$/i.test(endpoint)) return endpoint + '/responses';
    return endpoint + '/v1/responses';
  }

  function postJson(urlText, headers, body) {
    // NW.js 優先使用 Node http/https，避免 file:// 編輯器呼叫 localhost API 時遭瀏覽器 CORS 阻擋。
    if (typeof process !== 'undefined' && process.versions?.nw && typeof require === 'function') {
      return new Promise((resolve, reject) => {
        try {
          const target = new URL(urlText);
          const transport = target.protocol === 'https:' ? require('https') : require('http');
          const request = transport.request({
            protocol: target.protocol, hostname: target.hostname, port: target.port || undefined,
            path: `${target.pathname}${target.search}`, method: 'POST', headers
          }, response => {
            let raw = '';
            response.setEncoding('utf8');
            response.on('data', chunk => { raw += chunk; });
            response.on('end', () => resolve({ ok: response.statusCode >= 200 && response.statusCode < 300, status: response.statusCode, text: async () => raw }));
          });
          request.setTimeout(120000, () => request.destroy(new Error('AI 連線逾時（120 秒）。')));
          request.on('error', reject);
          request.write(body);
          request.end();
        } catch (error) { reject(error); }
      });
    }
    return fetch(urlText, buildBrowserFetchOptions(urlText, headers, body));
  }

  async function readApiJson(response) {
    const text = await response.text();
    let data;
    try { data = JSON.parse(text); }
    catch (_) { throw new Error(`API 回傳非 JSON（HTTP ${response.status}）：${text.slice(0, 400)}`); }
    if (!response.ok) {
      const error = new Error(data?.error?.message || data?.message || `AI API 回應 HTTP ${response.status}`);
      error.status = response.status; throw error;
    }
    return data;
  }
  function extractResponsesText(data) {
    if (typeof data?.output_text === 'string' && data.output_text) return data.output_text;
    const parts = [];
    for (const item of data?.output || []) if (item.type === 'message' && Array.isArray(item.content)) {
      for (const part of item.content) if (part.type === 'output_text' || part.type === 'text') parts.push(part.text || '');
    }
    return parts.join('\n');
  }
  async function requestCompletion(messages, testOnly = false, configOverride = null) {
    const config = configOverride || currentConfig();
    const headers = { 'Content-Type': 'application/json' };
    if (config.key) headers.Authorization = `Bearer ${config.key}`;
    const body = config.apiMode === 'responses'
      ? JSON.stringify({ model: config.model, input: messages, store: false })
      : JSON.stringify({ model: config.model, messages, temperature: testOnly ? 0 : 0.25, stream: false });
    const data = await readApiJson(await postJson(config.endpoint, headers, body));
    const content = config.apiMode === 'responses' ? extractResponsesText(data) : data?.choices?.[0]?.message?.content;
    if (typeof content === 'string' && content) return content;
    if (Array.isArray(content)) return content.map(part => part.text || '').join('\n');
    throw new Error(config.apiMode === 'responses' ? 'Responses API 回應沒有文字內容。' : 'AI API 回應缺少 choices[0].message.content；請確認端點支援 OpenAI Chat Completions 格式。');
  }
  function chatTools() {
    return ENGINE_TOOLS.map(tool => ({ type: 'function', function: { name: tool.name, description: tool.description, parameters: tool.parameters } }));
  }
  function responsesTools() {
    return ENGINE_TOOLS.map(tool => ({ type: 'function', name: tool.name, description: tool.description, parameters: tool.parameters, strict: false }));
  }
  function requireReadStructure() {
    if (!getPermissions().readStructure) throw new Error('未授權讀取場景結構；請先開啟「讀取場景與節點結構」。');
  }
  function safeNodeForTool(node, permissions = getPermissions()) {
    const copy = sanitizeForContext(node);
    if (!permissions.readScripts) { delete copy.scriptText; delete copy.commandText; }
    if (!permissions.readMaterialsLighting) {
      delete copy.material;
      for (const key of ['lightColor','lightRadius','lightIntensity','lightEnabled','lightX','lightY']) delete copy[key];
      if (Array.isArray(copy.detailShapes)) copy.detailShapes.forEach(shape => { delete shape.material; });
    }
    return copy;
  }
  function stageToolAction(action, stagedActions) {
    assertActionPermissions([action], getPermissions());
    if (stagedActions.length >= MAX_PATCH_ACTIONS) throw new Error(`一次最多允許 ${MAX_PATCH_ACTIONS} 項修改操作。`);
    stagedActions.push(safeClone(action));
    return { staged: true, message: '已建立待確認修改項目；尚未寫入專案。完成本次工具操作後，PlumeCoreAI 會顯示修改清單，必須由使用者確認才會套用。', action };
  }
  function executeEngineTool(name, args, stagedActions) {
    const host = getHost(), permissions = getPermissions();
    let project = null;
    const getProject = () => project || (project = host.getProjectData());
    const find = id => getProject().objects.find(item => String(item.id) === String(id));
    switch (name) {
      case 'engine_command_catalog': {
        const dispatcher = typeof window !== 'undefined' ? window.PlumeEngineCommands : null;
        if (!dispatcher) throw new Error('PlumeCore 一次性引擎指令模組尚未載入。');
        return dispatcher.catalog({ source: 'ai' });
      }
      case 'engine_execute_command': {
        const dispatcher = typeof window !== 'undefined' ? window.PlumeEngineCommands : null;
        if (!dispatcher) throw new Error('PlumeCore 一次性引擎指令模組尚未載入。');
        return dispatcher.execute(args.command, args.parameters || {}, {
          source: 'ai',
          permissions,
          stageAction: action => stageToolAction(action, stagedActions)
        });
      }
      case 'inspect_scene': {
        requireReadStructure();
        const project = getProject();
        const children = new Map();
        for (const item of project.objects) { const key = item.parentId == null ? 'root' : String(item.parentId); children.set(key, (children.get(key) || 0) + 1); }
        return { project: project.name || '未命名專案', activeRoomId: project.activeRoomId || null,
          rooms: (project.rooms || []).map(room => ({ id: room.id, name: room.name })), nodeCount: project.objects.length,
          nodes: project.objects.slice(0,250).map(item => ({ id:item.id,parentId:item.parentId??null,name:item.name,nodeType:item.nodeType,x:item.x,y:item.y,width:item.width,height:item.height,childCount:children.get(String(item.id))||0 })),
          truncated: project.objects.length > 250 };
      }
      case 'find_nodes': {
        requireReadStructure();
        const project = getProject();
        const query = String(args.query || '').trim().toLowerCase();
        if (!query) throw new Error('搜尋條件不可空白。');
        const matches = project.objects.filter(item =>
          (String(item.name || '').toLowerCase().includes(query) || String(item.id).toLowerCase().includes(query) || String(item.nodeType || '').toLowerCase().includes(query)) &&
          (!args.node_type || item.nodeType === args.node_type));
        return { count:matches.length,matches:matches.slice(0,100).map(item=>({id:item.id,parentId:item.parentId??null,name:item.name,nodeType:item.nodeType,x:item.x,y:item.y,width:item.width,height:item.height})),truncated:matches.length>100 };
      }
      case 'inspect_node': {
        requireReadStructure();
        const project = getProject();
        const node = find(args.node_id);
        if (!node) throw new Error(`找不到節點 ID：${args.node_id}`);
        const children = project.objects.filter(item => String(item.parentId) === String(node.id));
        return { node:safeNodeForTool(node,permissions),children:children.slice(0,100).map(item=>safeNodeForTool(item,permissions)) };
      }
      case 'select_node': {
        requireEngineOperationPermission();
        if (!find(args.node_id)) throw new Error(`找不到節點 ID：${args.node_id}`);
        host.selectNode(args.node_id);
        return { selected:true,node_id:args.node_id,message:'已在 PlumeCore 階層與 Inspector 選取此節點。' };
      }
      case 'set_play_mode': {
        requireEngineOperationPermission();
        const playing = !!args.playing, result = host.setPlayMode(playing);
        return { playing:!!result,message:playing?'已開始 Play；專案腳本現在正在執行。':'已停止 Play。' };
      }
      case 'save_project': {
        requireEngineOperationPermission();
        if (host.getIsPlaying()) throw new Error('請先停止 Play，再儲存專案。');
        return { saved:!!host.saveProject(),message:'已呼叫 PlumeCore 專案自動儲存。' };
      }
      case 'set_node_property': return stageToolAction({type:'set_property',node_id:args.node_id,property:String(args.property||''),value:args.value},stagedActions);
      case 'create_node': return stageToolAction({type:'create_node',node_type:args.node_type,name:args.name,parent_id:args.parent_id??null,properties:args.properties||{}},stagedActions);
      case 'delete_node': return stageToolAction({type:'delete_node',node_id:args.node_id},stagedActions);
      case 'reparent_node': return stageToolAction({type:'reparent_node',node_id:args.node_id,parent_id:args.parent_id??null},stagedActions);
      case 'set_node_script': return stageToolAction({type:'set_node_script',node_id:args.node_id,script:args.script},stagedActions);
      case 'set_node_command': return stageToolAction({type:'set_node_command',node_id:args.node_id,command:args.command},stagedActions);
      case 'set_material': return stageToolAction({type:'set_material',node_id:args.node_id,material:args.material},stagedActions);
      case 'set_project_name': return stageToolAction({type:'set_project_name',name:args.name},stagedActions);
      case 'set_low_level_code': return stageToolAction({type:'set_low_level_code',code:args.code},stagedActions);
      case 'set_render_settings': return stageToolAction({type:'set_render_settings',settings:args.settings},stagedActions);
      default: throw new Error(`不支援的 PlumeCore 引擎工具：${name}`);
    }
  }
  function runToolCall(name, argumentsText, stagedActions) {
    let args = {};
    try { args = typeof argumentsText === 'string' ? JSON.parse(argumentsText || '{}') : (argumentsText || {}); }
    catch (_) { throw new Error(`工具 ${name} 的參數不是有效 JSON。`); }
    if (!args || typeof args !== 'object' || Array.isArray(args)) throw new Error(`工具 ${name} 的參數必須是物件。`);
    return executeEngineTool(name,args,stagedActions);
  }
  function isToolUnsupportedError(error) { return [400, 404, 422].includes(error?.status) && /tool|function.?call|unsupported|not support|no endpoints/i.test(error.message || ''); }
  async function requestAgent(messages, config) {
    const headers = {'Content-Type':'application/json'};
    if (config.key) headers.Authorization = `Bearer ${config.key}`;
    const stagedActions = [], toolResults = [];
    if (config.apiMode === 'responses') {
      let input = messages.slice();
      for (let round=0;round<MAX_TOOL_ROUNDS;round++) {
        const data = await readApiJson(await postJson(config.endpoint,headers,JSON.stringify({model:config.model,input,tools:responsesTools(),tool_choice:'auto',store:false})));
        const output = Array.isArray(data.output) ? data.output : [];
        const calls = output.filter(item => item.type === 'function_call');
        if (!calls.length) {
          const content = extractResponsesText(data);
          if (!content) throw new Error('Responses API 沒有回傳文字或工具呼叫。');
          return {content,stagedActions,toolResults,usedTools:toolResults.length>0};
        }
        input.push(...output);
        for (const call of calls) {
          let result;
          try { result=runToolCall(call.name,call.arguments,stagedActions); } catch(error) { result={error:error.message}; }
          toolResults.push({name:call.name,result});
          input.push({type:'function_call_output',call_id:call.call_id,output:JSON.stringify(result)});
        }
      }
      throw new Error(`AI 工具操作超過 ${MAX_TOOL_ROUNDS} 輪上限，為避免無限執行已停止。`);
    }
    const chatMessages = messages.slice();
    for (let round=0;round<MAX_TOOL_ROUNDS;round++) {
      const data = await readApiJson(await postJson(config.endpoint,headers,JSON.stringify({model:config.model,messages:chatMessages,temperature:0.25,stream:false,tools:chatTools(),tool_choice:'auto'})));
      const message = data?.choices?.[0]?.message;
      if (!message) throw new Error('Chat Completions API 沒有回傳 assistant message。');
      const calls = Array.isArray(message.tool_calls) ? message.tool_calls : [];
      if (!calls.length) {
        const content = typeof message.content==='string' ? message.content : Array.isArray(message.content) ? message.content.map(part=>part.text||'').join('\n') : '';
        if (!content) throw new Error('AI API 回應缺少文字內容。');
        return {content,stagedActions,toolResults,usedTools:toolResults.length>0};
      }
      chatMessages.push(message);
      for (const call of calls) {
        let result;
        try { result=runToolCall(call.function?.name,call.function?.arguments,stagedActions); } catch(error) { result={error:error.message}; }
        toolResults.push({name:call.function?.name,result});
        chatMessages.push({role:'tool',tool_call_id:call.id,content:JSON.stringify(result)});
      }
    }
    throw new Error(`AI 工具操作超過 ${MAX_TOOL_ROUNDS} 輪上限，為避免無限執行已停止。`);
  }

  async function testConnection() {
    const button = byId('plumeAITestButton'); if (button) { button.disabled = true; button.textContent = '測試中…'; }
    setStatus('正在測試 AI 連線…');
    let config = null;
    try {
      config = currentConfig();
      const answer = await requestCompletion([
        { role: 'system', content: 'You are a connection test. Reply only: PlumeCoreAI READY' },
        { role: 'user', content: 'Ping' }
      ], true, config);
      appendMessage('system', `AI 連線成功：${answer.trim().slice(0, 160)}`);
      setStatus('AI 連線測試成功。', true);
      return true;
    } catch (error) {
      const guidance = await getConnectionTroubleshooting(error, config);
      appendMessage('assistant', `連線失敗：${error.message}\n\n${guidance}`, true);
      setStatus(`連線失敗：${error.message}`, false);
      return false;
    } finally {
      if (button) { button.disabled = false; button.textContent = '測試連線'; }
    }
  }
  function renderPendingPatch(preview) {
    const panel = byId('plumeAIPendingPatch'); if (!panel) return;
    panel.replaceChildren(); panel.hidden = false;
    const title = document.createElement('div'); title.className = 'plume-ai-patch-title';
    const titleText = document.createElement('span'); titleText.textContent = `待確認修改提案 · ${preview.count} 項`;
    const status = document.createElement('span'); status.textContent = '尚未套用'; title.append(titleText, status); panel.appendChild(title);
    const list = document.createElement('ol'); list.className = 'plume-ai-patch-list';
    for (const description of preview.descriptions) { const li = document.createElement('li'); li.textContent = description; list.appendChild(li); }
    panel.appendChild(list);
    const review = document.createElement('details'); review.className = 'plume-ai-patch-review';
    const summary = document.createElement('summary'); summary.textContent = '檢查完整修改內容（包含節點 JS／指令／底層代碼）';
    const code = document.createElement('pre'); code.textContent = JSON.stringify({ plumecore_actions: preview.actions || [] }, null, 2);
    review.append(summary, code); panel.appendChild(review);
    const note = document.createElement('div'); note.className = 'plume-ai-settings-note';
    note.textContent = '請先展開檢查完整修改內容，尤其是節點 JS、指令與底層代碼。只有按下「確認並套用修改」後才會寫入專案。';
    panel.appendChild(note);
    const actions = document.createElement('div'); actions.className = 'plume-ai-patch-actions';
    const apply = document.createElement('button'); apply.textContent = '✓ 確認並套用修改'; apply.addEventListener('click', applyPendingPatch);
    const cancel = document.createElement('button'); cancel.className = 'cancel'; cancel.textContent = '取消提案'; cancel.addEventListener('click', discardPendingPatch);
    actions.append(apply, cancel); panel.appendChild(actions);
  }

  function discardPendingPatch() {
    pendingPatch = null;
    const panel = byId('plumeAIPendingPatch'); if (panel) { panel.hidden = true; panel.replaceChildren(); }
    setStatus('已取消修改提案。', true);
  }

  function applyPendingPatch() {
    if (!pendingPatch) return;
    try {
      const host = getHost();
      if (host.getIsPlaying()) throw new Error('請先停止 Play，再套用 AI 修改。');
      const revalidated = previewPatch(host.getProjectData(), { actions: pendingPatch.actions }, host.getEngineInfo(), getPermissions());
      lastSnapshot = host.getProjectData();
      host.applyProjectData(revalidated.project);
      pendingPatch = null;
      const panel = byId('plumeAIPendingPatch'); if (panel) { panel.hidden = true; panel.replaceChildren(); }
      const undo = byId('plumeAIUndoButton'); if (undo) undo.disabled = false;
      refreshContext();
      appendMessage('system', '修改已套用。引擎已重新載入場景，並呼叫自動保存。可使用左側「復原 AI 修改」還原套用前的專案快照。');
      setStatus('AI 修改已套用並保存。', true);
    } catch (error) {
      appendMessage('assistant', `套用失敗：${error.message}`, true);
      setStatus(`套用失敗：${error.message}`, false);
    }
  }

  function undoLastApply() {
    if (!lastSnapshot) return;
    try {
      const host = getHost();
      if (host.getIsPlaying()) throw new Error('請先停止 Play，再復原 AI 修改。');
      host.applyProjectData(lastSnapshot);
      lastSnapshot = null;
      const undo = byId('plumeAIUndoButton'); if (undo) undo.disabled = true;
      refreshContext();
      appendMessage('system', '已還原上一份 AI 修改前的專案快照。');
      setStatus('已復原上一份 AI 修改。', true);
    } catch (error) { appendMessage('assistant', `復原失敗：${error.message}`, true); }
  }

  async function send() {
    if (busy) return;
    const input = byId('plumeAIInput');
    const prompt = String(input?.value || '').trim();
    if (!prompt) return;
    let context;
    try { context = refreshContext(); if (!context) throw new Error('無法取得專案上下文。'); }
    catch (error) { appendMessage('assistant', error.message, true); return; }
    const config = (() => { try { return currentConfig(); } catch (e) { appendMessage('assistant', e.message, true); return null; } })();
    if (!config) return;
    const inputText = prompt;
    input.value = '';
    appendMessage('user', inputText);
    busy = true;
    const button = byId('plumeAISendButton'); if (button) { button.disabled = true; button.textContent = '思考中…'; }
    setStatus(`正在使用 ${config.model} 分析專案…`);
    const sendButton = byId('plumeAITestButton'); if (sendButton) sendButton.disabled = true;
    try {
      const recent = chatHistory.slice(-10);
      let engineContext = '';
      try { engineContext = buildEngineSourceContext(inputText); }
      catch (error) { engineContext = `引擎原始碼上下文讀取失敗：${error.message}`; }
      const messages = [
        { role: 'system', content: buildSystemPrompt() },
        { role: 'system', content: context.text },
        { role: 'system', content: engineContext },
        ...recent,
        { role: 'user', content: inputText }
      ];
      let agentResult;
      try {
        agentResult = await requestAgent(messages, config);
      } catch (error) {
        if (!isToolUnsupportedError(error)) throw error;
        const fallbackText = await requestCompletion(messages, false, config);
        agentResult = { content:fallbackText,stagedActions:[],toolResults:[],fallbackNotice:'此模型／端點不支援 function calling，已改用 PlumeCore 修改提案格式。' };
      }
      const answer = agentResult.content;
      chatHistory.push({ role: 'user', content: inputText }, { role: 'assistant', content: answer });
      if (chatHistory.length > 20) chatHistory = chatHistory.slice(-20);
      const engineActionDoc = parseEngineActionDocument(answer);
      const actionDoc = parseActionDocument(answer);
      const allProjectActions = [...(agentResult.stagedActions || []), ...(actionDoc?.actions || [])];
      if (agentResult.toolResults?.length) {
        const operations = agentResult.toolResults.map(item => {
          const result = item.result || {};
          return `${item.name}: ${result.error || result.message || (result.staged ? '已加入待確認修改' : '已完成工具操作')}`;
        });
        appendMessage('system', '引擎工具執行紀錄：\n' + operations.join('\n'));
      }
      if (engineActionDoc) {
        try {
          const preview = previewEngineSourcePatch(engineActionDoc.actions);
          pendingEnginePatch = { actions: safeClone(engineActionDoc.actions), preview };
          renderPendingEnginePatch(preview);
          appendMessage('assistant', answer.replace(/```plumecore-engine-actions\s*[\s\S]*?```/gi, '[引擎原始碼修改已解析為待確認提案；請檢查上方 Before／After。]').trim());
          setStatus(`AI 提出 ${preview.count} 個引擎檔案修改，等待你確認。`, true);
        } catch (error) {
          pendingEnginePatch = null;
          appendMessage('assistant', `${answer}\n\n引擎原始碼提案未通過安全檢查，因此沒有任何檔案被修改。原因：${error.message}`, true);
          setStatus(`引擎原始碼提案驗證失敗：${error.message}`, false);
        }
      }
      if (allProjectActions.length) {
        try {
          const preview = previewPatch(getHost().getProjectData(), { actions: allProjectActions }, getHost().getEngineInfo(), getPermissions());
          pendingPatch = preview;
          renderPendingPatch(preview);
          const displayAnswer = answer.replace(/```(?:plumecore-actions|json)s*[sS]*?```/gi, '[修改內容已解析為待確認提案；請檢查上方操作清單與完整修改內容。]').trim();
          appendMessage('assistant', [agentResult.fallbackNotice, displayAnswer].filter(Boolean).join('\n\n'));
          setStatus(`AI 透過引擎工具提出 ${preview.count} 項修改，等待你確認。`, true);
        } catch (error) {
          pendingPatch = null;
          appendMessage('assistant', `${answer}\n\n修改提案未通過安全檢查，因此沒有任何內容被套用。原因：${error.message}`, true);
          setStatus(`修改提案驗證失敗：${error.message}`, false);
        }
      } else if (!engineActionDoc) {
        discardPendingPatch();
        appendMessage('assistant', [agentResult.fallbackNotice, answer].filter(Boolean).join('\n\n'));
        setStatus(`已完成回覆 · ${config.model}`, true);
      }
    } catch (error) {
      const guidance = await getConnectionTroubleshooting(error, config);
      appendMessage('assistant', `AI 請求失敗：${error.message}\n\n${guidance}`, true);
      setStatus(`請求失敗：${error.message}`, false);
    } finally {
      busy = false;
      if (button) { button.disabled = false; button.textContent = '送出 ↗'; }
      if (sendButton) sendButton.disabled = false;
    }
  }

  async function convertScriptLanguage(source, sourceLanguage, targetLanguage) {
    const from = String(sourceLanguage || 'javascript');
    const to = String(targetLanguage || 'javascript');
    const sourceText = String(source || '');
    const config = currentConfig();
    const messages = [
      {
        role: 'system',
        content: '你是 PlumeCore 程式語言轉換器。只輸出目標語言程式碼，不要 Markdown 圍欄、解說或摘要。保留程式邏輯、變數與函式名稱、執行順序；不要新增外部依賴、類別、非必要架構或不存在的 PlumeCore API。腳本會在 PlumeCore 節點環境執行，可用名稱為 self、dt、Input、canvas、log、gameObjects、Physics。若無法保留行為，請以 PLUMECORE_CONVERSION_ERROR: 開頭明確回報，不要猜測。'
      },
      { role: 'user', content: '請將以下節點腳本從 ' + from + ' 轉換為 ' + to + '。只輸出程式碼。\n\n來源程式碼：\n' + sourceText }
    ];
    const answer = String(await requestCompletion(messages, true, config) || '').trim();
    if (/^PLUMECORE_CONVERSION_ERROR:/i.test(answer)) throw new Error(answer.replace(/^PLUMECORE_CONVERSION_ERROR:\s*/i, ''));
    const fence = String.fromCharCode(96).repeat(3);
    const firstFence = answer.indexOf(fence);
    let code = answer;
    if (firstFence >= 0) {
      const lineEnd = answer.indexOf('\n', firstFence);
      const endFence = lineEnd >= 0 ? answer.indexOf(fence, lineEnd + 1) : -1;
      if (lineEnd >= 0 && endFence > lineEnd) code = answer.slice(lineEnd + 1, endFence);
    }
    code = code.trim();
    if (!code && sourceText.trim()) throw new Error('AI 沒有回傳可用程式碼。');
    return code;
  }
  function init() {
    if (initialized || typeof document === 'undefined') return;
    const panel = byId('plumeAIModal'); if (!panel) return;
    initialized = true;
    const saved = loadSavedSettings();
    if (byId('plumeAIProvider')) byId('plumeAIProvider').value = saved.provider;
    if (byId('plumeAIEndpoint')) byId('plumeAIEndpoint').value = saved.endpoint;
    if (byId('plumeAIModel')) byId('plumeAIModel').value = saved.model;
    byId('plumeAIProvider')?.addEventListener('change', () => applyProviderPreset());
    ['plumeAIEndpoint','plumeAIModel'].forEach(id => byId(id)?.addEventListener('change', () => {
      const provider = byId('plumeAIProvider')?.value || saved.provider;
      persistSettings(provider, byId('plumeAIEndpoint').value.trim(), byId('plumeAIModel').value.trim());
    }));
    applyProviderPreset(saved.provider);
    if (byId('plumeAIEndpoint')) byId('plumeAIEndpoint').value = saved.endpoint;
    if (byId('plumeAIModel')) byId('plumeAIModel').value = saved.model;
    byId('plumeAIKey')?.addEventListener('input', event => { apiKeyForSession = event.target.value; });
    byId('plumeAIInput')?.addEventListener('keydown', event => {
      if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); send(); }
    });
    syncPermissionControls();
    refreshContext();
  }

  return {
    init, open, close, toggleSettings, refreshContext, askProjectAnalysis, askSelectedAnalysis,
    testConnection, send, undoLastApply, undoEngineSourceApply, discardPendingPatch, discardPendingEnginePatch, updatePermission, getPermissions,
    normalizeEndpoint, normalizeResponsesEndpoint, loadSavedSettings, applyProviderPreset,
    isLoopbackEndpoint, buildBrowserFetchOptions, getLoopbackPermissionState, getConnectionTroubleshooting,
    buildProjectContext, parseActionDocument, parseEngineActionDocument, previewPatch, previewEngineSourcePatch, assertActionPermissions,
    executeEngineTool, ENGINE_TOOLS, PROVIDER_PRESETS, DEFAULT_PERMISSIONS,
    convertScriptLanguage,
    get systemPrompt() { return SYSTEM_PROMPT; }
  };
});
