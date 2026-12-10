(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.PlumeEngineSourceAccess = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this), function () {
  'use strict';

  // Only these existing engine files may be read or edited by PlumeCoreAI.
  // No user project files, executable files, package manifests, or arbitrary paths are exposed.
  const ALLOWED_FILES = Object.freeze({
    'js/core.js': '引擎核心：場景、物件生命週期、渲染呼叫、Play／Edit 流程與引擎橋接',
    'js/component-system.js': '組件登錄、組件資料、按鍵與 Action Map',
    'js/command-system.js': 'PlumeCore 指令解析與執行',
    'js/authoring-system.js': '編輯器操作、物件新增與細部編輯流程',
    'js/editor-panels.js': 'Inspector、編輯器面板與屬性 UI',
    'js/lighting-system.js': '材質、光源與 2D 光照合成',
    'js/material-core.js': 'C++／WASM 材質參數核心與驗證介面',
    'js/material-renderer.js': '鏡面、玻璃、磨砂與強光的 2D 材質渲染',
    'js/low-level-code.js': '全域底層代碼編輯與解析整合',
    'js/priority-system.js': '行為優先權仲裁',
    'js/room-system.js': '房間資料與切換系統',
    'js/shape-geometry.js': '幾何形狀與碰撞輪廓工具',
    'js/plumecore-ai.js': 'PlumeCoreAI 專案上下文、權限與提案處理',
    'css/editor.css': '編輯器介面樣式',
    'index.html': '編輯器 DOM 結構與模組載入順序'
  });
  const MAX_FILE_BYTES = 1024 * 1024;
  const MAX_PATCHES = 12;
  const MAX_REPLACEMENTS_PER_FILE = 12;
  const MAX_REPLACEMENT_BYTES = 180000;

  function create(options) {
    const fs = options && options.fs;
    const path = options && options.path;
    const vm = options && options.vm;
    const rootPath = path && path.resolve(options.rootPath || '');
    if (!fs || !path || !rootPath) throw new Error('Engine source access requires fs, path and rootPath.');
    let lastBackup = null;

    function safeTarget(relativePath) {
      const rel = String(relativePath || '').replace(/\\/g, '/');
      if (!Object.prototype.hasOwnProperty.call(ALLOWED_FILES, rel)) throw new Error(`PlumeCoreAI 不允許存取引擎檔案：${rel || '(空白)'}`);
      const target = path.resolve(rootPath, rel);
      const relative = path.relative(rootPath, target);
      if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) throw new Error('引擎檔案路徑越界。');
      const rootReal = fs.realpathSync(rootPath);
      const parentReal = fs.realpathSync(path.dirname(target));
      if (parentReal !== rootReal && !parentReal.startsWith(rootReal + path.sep)) throw new Error('引擎檔案不在允許的專案目錄內。');
      if (fs.existsSync(target)) {
        const real = fs.realpathSync(target);
        if (real !== target && !real.startsWith(rootReal + path.sep)) throw new Error('引擎檔案符號連結指向允許目錄外。');
      }
      return { rel, target };
    }

    function catalog() {
      return Object.entries(ALLOWED_FILES).map(([relativePath, purpose]) => {
        const { target } = safeTarget(relativePath);
        let stat = null;
        try { stat = fs.statSync(target); } catch (_) {}
        return { path: relativePath, purpose, exists: !!(stat && stat.isFile()), bytes: stat && stat.isFile() ? stat.size : 0, editable: true };
      });
    }

    function read(paths) {
      if (!Array.isArray(paths) || paths.length < 1 || paths.length > 10) throw new Error('一次只能讀取 1～10 個允許的引擎檔案。');
      return paths.map(relativePath => {
        const { rel, target } = safeTarget(relativePath);
        const stat = fs.statSync(target);
        if (!stat.isFile() || stat.size > MAX_FILE_BYTES) throw new Error(`${rel} 不是一般檔案或超過 1 MB 讀取上限。`);
        return { path: rel, purpose: ALLOWED_FILES[rel], bytes: stat.size, content: fs.readFileSync(target, 'utf8') };
      });
    }

    function prepare(patches) {
      if (!Array.isArray(patches) || patches.length < 1 || patches.length > MAX_PATCHES) throw new Error(`引擎修改一次必須包含 1～${MAX_PATCHES} 個檔案提案。`);
      const prepared = [];
      const seen = new Set();
      for (const patch of patches) {
        if (!patch || typeof patch !== 'object') throw new Error('引擎檔案修改格式錯誤。');
        const { rel, target } = safeTarget(patch.path);
        if (seen.has(rel)) throw new Error(`同一提案不可重複指定檔案：${rel}`);
        seen.add(rel);
        const stat = fs.statSync(target);
        if (!stat.isFile() || stat.size > MAX_FILE_BYTES) throw new Error(`${rel} 超過 1 MB 修改上限。`);
        if (!Array.isArray(patch.replacements) || patch.replacements.length < 1 || patch.replacements.length > MAX_REPLACEMENTS_PER_FILE) throw new Error(`${rel} 的 replacements 必須有 1～${MAX_REPLACEMENTS_PER_FILE} 項。`);
        const original = fs.readFileSync(target, 'utf8');
        let updated = original;
        const summaries = [];
        for (let i = 0; i < patch.replacements.length; i++) {
          const item = patch.replacements[i];
          if (!item || typeof item.find !== 'string' || typeof item.replace !== 'string' || item.find.length < 12) throw new Error(`${rel} 第 ${i + 1} 項修改缺少足夠明確的原始片段。`);
          const occurrences = updated.split(item.find).length - 1;
          if (occurrences !== 1) throw new Error(`${rel} 第 ${i + 1} 項錨點應只出現一次，實際出現 ${occurrences} 次；檔案未修改。`);
          updated = updated.replace(item.find, item.replace);
          summaries.push({ index: i + 1, find: item.find, replace: item.replace });
        }
        if (Buffer.byteLength(updated, 'utf8') > MAX_REPLACEMENT_BYTES) throw new Error(`${rel} 修改後超過 180 KB 上限。`);
        if (rel.endsWith('.js') && vm && typeof vm.Script === 'function') {
          try { new vm.Script(updated, { filename: rel }); }
          catch (error) { throw new Error(`${rel} JavaScript 語法檢查失敗：${error.message}`); }
        }
        prepared.push({ path: rel, target, original, updated, replacements: summaries, originalBytes: Buffer.byteLength(original, 'utf8'), updatedBytes: Buffer.byteLength(updated, 'utf8') });
      }
      return prepared;
    }

    function preview(patches) {
      const prepared = prepare(patches);
      return {
        count: prepared.length,
        files: prepared.map(item => ({ path: item.path, replacements: item.replacements.length, originalBytes: item.originalBytes, updatedBytes: item.updatedBytes, syntaxChecked: item.path.endsWith('.js') && !!(vm && vm.Script), preview: item.replacements.map(rep => ({ find: rep.find, replace: rep.replace })) }))
      };
    }

    function apply(patches) {
      const prepared = prepare(patches); // Re-read and revalidate exact anchors immediately before writing.
      const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const backupRoot = path.join(rootPath, 'Project', 'PlumeCoreAI_Backups', stamp);
      fs.mkdirSync(backupRoot, { recursive: true });
      const manifest = { id: stamp, createdAt: new Date().toISOString(), files: prepared.map(item => item.path) };
      for (const item of prepared) {
        const backup = path.join(backupRoot, item.path);
        fs.mkdirSync(path.dirname(backup), { recursive: true });
        fs.writeFileSync(backup, item.original, 'utf8');
      }
      fs.writeFileSync(path.join(backupRoot, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
      const written = [];
      try {
        for (const item of prepared) {
          const temp = item.target + '.plumeai-tmp';
          fs.writeFileSync(temp, item.updated, 'utf8');
          fs.renameSync(temp, item.target);
          written.push(item);
        }
      } catch (error) {
        for (const item of written.reverse()) {
          try { fs.writeFileSync(item.target, item.original, 'utf8'); } catch (_) {}
        }
        throw new Error(`引擎修改寫入失敗，已嘗試回復已寫入檔案：${error.message}`);
      }
      lastBackup = { id: stamp, root: backupRoot, files: manifest.files.slice() };
      return { backupId: stamp, backupPath: path.relative(rootPath, backupRoot).replace(/\\/g, '/'), files: manifest.files };
    }

    function undo() {
      if (!lastBackup) throw new Error('沒有可復原的引擎原始碼修改。');
      const restored = [];
      for (const relativePath of lastBackup.files) {
        const { target } = safeTarget(relativePath);
        const backup = path.join(lastBackup.root, relativePath);
        const content = fs.readFileSync(backup, 'utf8');
        const temp = target + '.plumeai-undo-tmp';
        fs.writeFileSync(temp, content, 'utf8');
        fs.renameSync(temp, target);
        restored.push(relativePath);
      }
      const backupId = lastBackup.id;
      lastBackup = null;
      return { backupId, restored };
    }

    return Object.freeze({ catalog, read, preview, apply, undo, allowedFiles: Object.keys(ALLOWED_FILES) });
  }

  return Object.freeze({ create, ALLOWED_FILES, MAX_PATCHES });
});
