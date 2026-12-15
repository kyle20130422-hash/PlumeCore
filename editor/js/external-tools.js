/* PlumeCore External Tools Center — curated external production tools and safe import shortcuts. */
(function (global) {
  'use strict';
  const tools = [
    { id:'blender', name:'Blender', category:'3d', categoryLabel:'3D 建模', url:'https://www.blender.org/', summary:'完整 3D 製作套件：建模、雕刻、UV、骨架、動畫與渲染。', workflow:'Blender → 匯出 Wavefront OBJ → PlumeCore3D「匯入 OBJ」。', limit:'目前只帶入網格幾何；UV、貼圖、PBR 材質、骨架與動畫不會轉入。', tags:'mesh obj modelling sculpt uv rig animation' },
    { id:'blockbench', name:'Blockbench', category:'3d', categoryLabel:'3D 建模', url:'https://blockbench.net/', summary:'適合低多邊形、方塊風格與像素遊戲模型，也有貼圖繪製及動畫工具。', workflow:'可匯出 OBJ 的模型 → PlumeCore3D「匯入 OBJ」。', limit:'其他格式（例如 GLB／GLTF／BBMODEL）目前不會直接載入；模型動畫與貼圖不會自動轉入。', tags:'low poly voxel pixel art obj animation texture' },
    { id:'tiled', name:'Tiled', category:'map', categoryLabel:'地圖關卡', url:'https://www.mapeditor.org/', summary:'成熟的 2D Tile Map 編輯器，適合大型格子地圖、地形與物件配置。', workflow:'將地圖輸出為 PNG → 匯入 PlumeCore 資源庫 → 設為場景背景 → 建立 Tilemap 並使用「對齊背景」。', limit:'目前不會解析 Tiled JSON／TMX、圖層或物件碰撞；PNG 是合成背景，碰撞格需在 PlumeCore 重建。', tags:'tile map tileset tmx json png level map' },
    { id:'ldtk', name:'LDtk', category:'map', categoryLabel:'地圖關卡', url:'https://ldtk.io/', summary:'以關卡、世界、Entity 與自動圖層為核心的 2D 關卡設計工具。', workflow:'輸出或渲染關卡 PNG → 匯入資源庫 → 設為背景，再用 PlumeCore Tilemap 建立碰撞。', limit:'目前未提供 LDtk JSON 原生匯入；Entity、世界資料和自動圖層需手動重建。', tags:'level design entity world auto layer png json' },
    { id:'piskel', name:'Piskel', category:'2d', categoryLabel:'2D 美術', url:'https://www.piskelapp.com/', summary:'瀏覽器像素繪圖與逐格動畫工具，免安裝即可快速製作素材。', workflow:'輸出 PNG → 匯入 PlumeCore 資源庫，再套用到圖片外觀。', limit:'目前匯入的是靜態圖片；動畫影格與圖集切格尚未原生解析。', tags:'pixel sprite animation png sprite sheet' },
    { id:'libresprite', name:'LibreSprite', category:'2d', categoryLabel:'2D 美術', url:'https://libresprite.github.io/', summary:'開源像素美術與逐格動畫編輯器，適合角色、敵人及特效素材。', workflow:'匯出 PNG → 匯入資源庫 → 套用至圖片外觀。', limit:'目前不會讀取 .ase／.aseprite 動畫影格；請先匯出單張 PNG。', tags:'pixel art ase aseprite animation png' },
    { id:'aseprite', name:'Aseprite', category:'2d', categoryLabel:'2D 美術', url:'https://www.aseprite.org/', summary:'專業像素美術與 Sprite 動畫編輯器，支援影格與圖集工作流程。', workflow:'匯出 PNG → 匯入資源庫；如需動畫，先輸出影格並在外部整理。', limit:'目前不直接讀取 .aseprite 專案或圖集動畫資料。', tags:'pixel art sprite sheet animation aseprite png' },
    { id:'krita', name:'Krita', category:'2d', categoryLabel:'2D 美術', url:'https://krita.org/', summary:'數位繪圖、筆刷、圖層與手繪逐格動畫，適合背景和角色概念圖。', workflow:'輸出 PNG／JPG → 匯入資源庫 → 指派給場景圖片外觀。', limit:'PSD／KRA 圖層、筆刷與動畫時間軸不會轉成 PlumeCore 元件。', tags:'painting background texture drawing png jpg' },
    { id:'gimp', name:'GIMP', category:'2d', categoryLabel:'2D 美術', url:'https://www.gimp.org/', summary:'免費開源的點陣圖編輯器，適合修圖、去背、批次處理與貼圖。', workflow:'輸出 PNG／JPG／WebP → 匯入資源庫。', limit:'圖層與編輯歷史不會保留在匯入後的圖片中。', tags:'image editing texture png jpg webp' },
    { id:'audacity', name:'Audacity', category:'audio', categoryLabel:'音訊', url:'https://www.audacityteam.org/', summary:'錄音、剪輯、降噪、音量正規化與音效處理。', workflow:'匯出 WAV／MP3／OGG → 資源庫匯入 → 音訊混音器設定 BGM 或 SFX。', limit:'專案效果鏈與多軌時間軸不會轉成引擎內的混音設定。', tags:'audio recording edit noise wav mp3 ogg sound' },
    { id:'jsfxr', name:'jsfxr', category:'audio', categoryLabel:'音訊', url:'https://sfxr.me/', summary:'快速產生復古遊戲音效，例如跳躍、拾取、雷射與爆炸。', workflow:'產生並下載音效檔 → 資源庫匯入 → 音訊混音器試播。', limit:'輸出音檔可直接使用；產生器參數不會成為 PlumeCore 可編輯的音效節點。', tags:'sound effects sfx retro chiptune wav' },
    { id:'beepbox', name:'BeepBox', category:'audio', categoryLabel:'音訊', url:'https://www.beepbox.co/', summary:'線上晶片音樂與旋律編曲工具，適合快速製作遊戲 BGM。', workflow:'匯出音訊檔 → 資源庫匯入 → 音訊混音器設為背景音樂。', limit:'歌曲工程與 MIDI 編曲資料不會轉為引擎內的音樂編輯時間軸。', tags:'music chiptune soundtrack midi wav' },
    { id:'material-maker', name:'Material Maker', category:'material', categoryLabel:'材質與特效', url:'https://www.materialmaker.org/', summary:'節點式程序化材質與紋理生成工具，可製作無縫貼圖與 PBR 貼圖組。', workflow:'先輸出 PNG 紋理 → 匯入 PlumeCore 資源庫，作為 2D 圖片素材。', limit:'PlumeCore3D 尚未把外部模型 UV／貼圖與 PBR 貼圖組接入材質系統。', tags:'material procedural texture pbr nodes png normal roughness' },
    { id:'effekseer', name:'Effekseer', category:'material', categoryLabel:'材質與特效', url:'https://effekseer.github.io/en/', summary:'專門製作即時遊戲粒子與視覺特效的工具。', workflow:'將效果渲染成影格或影片，再作為參考素材；粒子行為仍需在 PlumeCore 重建。', limit:'目前不支援匯入 Effekseer 專案、粒子節點或即時效果檔。', tags:'particle vfx effect realtime sprites video' },
    { id:'fontforge', name:'FontForge', category:'font', categoryLabel:'字型', url:'https://fontforge.org/', summary:'字型建立與編輯工具，可調整字形、字距與字型檔案。', workflow:'輸出 TTF／OTF → 匯入資源庫保存與隨專案攜帶。', limit:'目前尚未提供將匯入字型指定為遊戲文字元件字型的完整 Inspector。', tags:'font ttf otf woff typography' },
    { id:'vscode', name:'Visual Studio Code', category:'material', categoryLabel:'程式與除錯', url:'https://code.visualstudio.com/', summary:'外部程式碼編輯器，適合撰寫自訂 JavaScript、檢查匯出後的遊戲與除錯。', workflow:'引擎工作區 →「程式碼編輯器」設定本機專案資料夾，再直接開啟整個資料夾或指定的程式碼檔案。', limit:'目前提供 VS Code 啟動與路徑開啟；PlumeCore 物件內的 scriptText／commandText 尚未與獨立 .js 檔雙向即時同步。', tags:'code javascript editor debug html css tools' }
  ];
  const categoryNames = Object.freeze({
    '3d':'3D 建模','2d':'2D 美術','map':'地圖關卡','audio':'音訊',
    'material':'材質與特效','font':'字型','all':'全部分類'
  });
  const $ = id => global.document.getElementById(id);
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  })[ch]);
  function render() {
    const list = $('externalToolsList');
    if (!list) return [];
    const query = String($('externalToolsSearch')?.value || '').trim().toLowerCase();
    const category = String($('externalToolsCategory')?.value || 'all');
    const filtered = tools.filter(tool => {
      const matchesCategory = category === 'all' || tool.category === category;
      const haystack = [tool.name, tool.summary, tool.workflow, tool.limit, tool.tags, tool.categoryLabel].join(' ').toLowerCase();
      return matchesCategory && (!query || haystack.includes(query));
    });
    list.innerHTML = filtered.length ? filtered.map(tool => [
      '<article class="external-tools-card" data-tool-id="' + escapeHtml(tool.id) + '">',
      '<div class="external-tools-card-head"><strong>' + escapeHtml(tool.name) + '</strong><span class="external-tools-category">' + escapeHtml(tool.categoryLabel) + '</span></div>',
      '<p>' + escapeHtml(tool.summary) + '</p>',
      '<p class="external-tools-workflow"><b>接回 PlumeCore：</b>' + escapeHtml(tool.workflow) + '</p>',
      '<p class="external-tools-limit"><b>目前限制：</b>' + escapeHtml(tool.limit) + '</p>',
      '<div class="external-tools-card-actions"><a href="' + escapeHtml(tool.url) + '" target="_blank" rel="noopener noreferrer">官方網站 ↗</a>',
      tool.category === '3d' ? '<button type="button" data-tool-import="obj">選擇 OBJ 檔</button>' : '',
      ['2d','audio','font'].includes(tool.category) ? '<button type="button" data-tool-import="media">匯入素材</button>' : '',
      '</div></article>'
    ].join('')).join('') : '<div class="external-tools-empty">找不到符合條件的工具。試試其他關鍵字或分類。</div>';
    return filtered;
  }
  function open() {
    const modal = $('externalToolsModal');
    if (!modal) return false;
    modal.classList.add('open');
    modal.setAttribute('aria-hidden','false');
    render();
    $('externalToolsSearch')?.focus();
    return true;
  }
  function close() {
    const modal = $('externalToolsModal');
    if (!modal) return false;
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden','true');
    return true;
  }
  function importMedia() {
    const suite = global.PlumeEngineSuite;
    if (!suite?.open?.('assets')) {
      global.alert?.('資源庫尚未就緒，請重新整理 PlumeCore 後再試。');
      return false;
    }
    const input = global.document.getElementById('pc-asset-input');
    if (!input) {
      global.alert?.('找不到資源匯入欄位。');
      return false;
    }
    input.click();
    return true;
  }
  function importOBJ() {
    const input = $('threeDModelInput');
    if (!global.PlumeCore3D || !input) {
      global.alert?.('PlumeCore3D 尚未就緒。');
      return false;
    }
    global.PlumeCore3D.toggleMode(true);
    input.click();
    return true;
  }
  function bind() {
    $('externalToolsSearch')?.addEventListener('input', render);
    $('externalToolsCategory')?.addEventListener('change', render);
    $('externalToolsModal')?.addEventListener('click', event => {
      if (event.target?.id === 'externalToolsModal') close();
      const action = event.target?.closest?.('[data-tool-import]')?.dataset.toolImport;
      if (action === 'obj') importOBJ();
      if (action === 'media') importMedia();
    });
    global.addEventListener('keydown', event => {
      if (event.key === 'Escape' && $('externalToolsModal')?.classList.contains('open')) close();
    });
  }
  const api = Object.freeze({
    tools, categories:categoryNames, render, open, close, importMedia, importOBJ,
    getById(id) { return tools.find(tool => tool.id === String(id)) || null; }
  });
  global.PlumeExternalTools = api;
  if (global.document.readyState === 'loading') global.document.addEventListener('DOMContentLoaded', bind, { once:true });
  else bind();
})(window);
