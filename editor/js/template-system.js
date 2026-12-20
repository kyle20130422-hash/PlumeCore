(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.PlumeTemplateSystem = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this), function () {
  'use strict';

  const FORMAT = 'PlumeCoreTemplate';
  const FORMAT_VERSION = 1;
  const PROFILE = 'plumecore-portable-v1';
  const PROFILE_VERSION = 1;
  const SCRIPT_API_VERSION = 1;
  const BACKUP_LIMIT = 5;
  const HOOKS = ['onStart', 'onFixedUpdate', 'onStop'];

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function versionParts(value) {
    const match = String(value || '').match(/^(\d+)\.(\d+)\.(\d+)$/);
    return match ? match.slice(1).map(Number) : null;
  }

  function compareVersions(left, right) {
    const a = versionParts(left), b = versionParts(right);
    if (!a || !b) return null;
    for (let i = 0; i < 3; i++) {
      if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
    }
    return 0;
  }

  function safeRelativePath(value) {
    const path = String(value || '').replace(/\\/g, '/');
    return !!path && !path.startsWith('/') && !/^[A-Za-z]:/.test(path) &&
      path.split('/').every(part => part && part !== '.' && part !== '..');
  }

  function validateManifest(manifest, options = {}) {
    const errors = [];
    const converter = options.converter || (typeof globalThis !== 'undefined' ? globalThis.PlumeScriptLanguage : null);
    const engineVersion = String(options.engineVersion || '12.6.21');
    const apiVersion = Number.isInteger(options.apiVersion) ? options.apiVersion : 1;

    if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
      return { valid: false, errors: ['範本缺少有效的 Manifest。'] };
    }
    if (manifest.format !== FORMAT) errors.push('範本格式不支援。');
    if (manifest.formatVersion !== FORMAT_VERSION) errors.push('範本格式版本不支援。');

    const engine = manifest.engine;
    if (!engine || typeof engine !== 'object') errors.push('範本缺少引擎版本資訊。');
    else {
      if (engine.id !== 'PlumeCore') errors.push('範本不是由 PlumeCore 建立。');
      if (!versionParts(engine.minVersion)) errors.push('範本最低引擎版本格式錯誤。');
      else {
        const comparison = compareVersions(engine.minVersion, engineVersion);
        if (comparison === 1) errors.push('範本需要 PlumeCore ' + engine.minVersion + ' 或更新版本；目前版本為 ' + engineVersion + '。');
      }
      if (!Number.isInteger(engine.apiVersion) || engine.apiVersion < 1) errors.push('範本引擎 API 版本無效。');
      else if (engine.apiVersion > apiVersion) errors.push('範本使用較新的引擎 API（' + engine.apiVersion + '），目前無法安全載入。');
    }

    const scripting = manifest.scripting;
    if (!scripting || typeof scripting !== 'object') errors.push('範本缺少程式語言中繼資料。');
    else {
      try {
        if (!converter?.normalizeLanguage) throw new Error('轉換器尚未載入。');
        converter.normalizeLanguage(scripting.language);
      } catch (error) {
        errors.push('範本程式語言無效：' + error.message);
      }
      if (scripting.profile !== PROFILE) errors.push('範本使用不支援的可攜語法設定檔。');
      if (scripting.profileVersion !== PROFILE_VERSION) errors.push('範本可攜語法設定檔版本不支援。');
      if (scripting.apiVersion !== SCRIPT_API_VERSION || scripting.apiVersion > apiVersion) errors.push('範本腳本 API 版本不相容。');
    }

    if (typeof manifest.projectFile !== 'string' || !safeRelativePath(manifest.projectFile)) {
      errors.push('範本專案檔路徑無效；不可使用絕對路徑或跳脫資料夾的路徑。');
    }
    if (!Array.isArray(manifest.dependencies) ||
        manifest.dependencies.some(value => typeof value !== 'string' || !value.trim()) ||
        new Set(manifest.dependencies).size !== manifest.dependencies.length) {
      errors.push('範本依賴清單格式錯誤或包含重複項目。');
    }

    return { valid: errors.length === 0, errors, manifest: errors.length ? undefined : clone(manifest) };
  }

  function validateProject(projectData, manifest, options = {}) {
    const errors = [];
    if (!projectData || typeof projectData !== 'object' || !Array.isArray(projectData.objects)) {
      return { valid: false, errors: ['範本專案資料缺少 objects 陣列。'] };
    }
    const manifestResult = validateManifest(manifest, options);
    errors.push(...manifestResult.errors);
    if (!manifestResult.valid) return { valid: false, errors };

    const converter = options.converter || (typeof globalThis !== 'undefined' ? globalThis.PlumeScriptLanguage : null);
    const declared = converter.normalizeLanguage(manifest.scripting.language);
    if (projectData.scriptLanguage) {
      try {
        if (converter.normalizeLanguage(projectData.scriptLanguage) !== declared) {
          errors.push('專案 JSON 的程式語言與 Manifest 宣告不一致。');
        }
      } catch (error) {
        errors.push('專案 JSON 的程式語言無效：' + error.message);
      }
    }

    for (const node of projectData.objects) {
      if (!node || typeof node !== 'object') continue;
      const hasCode = String(node.scriptText || '').trim() ||
        HOOKS.some(hook => String(node.scriptLifecycle?.[hook] || '').trim());
      if (!hasCode || !node.scriptLanguage) continue;
      try {
        if (converter.normalizeLanguage(node.scriptLanguage) !== declared) {
          errors.push('節點「' + String(node.name || node.id || '未命名') + '」的語言與範本 Manifest 不一致。');
        }
      } catch (error) {
        errors.push('節點「' + String(node.name || node.id || '未命名') + '」的語言無效：' + error.message);
      }
    }
    return { valid: errors.length === 0, errors, language: declared };
  }

  function validateCode(source, language, converter) {
    const code = String(source || '');
    if (!code.trim()) return;
    const javascript = converter.toJavaScript(code, language);
    new Function('self', 'dt', 'Input', 'canvas', 'log', 'gameObjects', 'Physics', javascript);
  }

  function makeSnapshot(project, sourceLanguage) {
    return {
      language: sourceLanguage,
      mixed: false,
      profile: project.scriptLanguageProfile ? clone(project.scriptLanguageProfile) : null,
      savedAt: new Date().toISOString(),
      nodes: project.objects.map(node => ({
        id: node.id,
        name: String(node.name || '未命名節點'),
        language: node.scriptLanguage || sourceLanguage,
        scriptText: String(node.scriptText || ''),
        scriptLifecycle: Object.fromEntries(HOOKS.map(hook => [hook, String(node.scriptLifecycle?.[hook] || '')]))
      }))
    };
  }

  function prepareProject(projectData, manifest, options = {}) {
    const converter = options.converter || (typeof globalThis !== 'undefined' ? globalThis.PlumeScriptLanguage : null);
    if (!converter) throw new Error('程式語言轉換器尚未載入。');
    const validation = validateProject(projectData, manifest, { ...options, converter });
    if (!validation.valid) {
      const error = new Error('範本相容性檢查失敗：' + validation.errors.join('；'));
      error.issues = validation.errors;
      throw error;
    }

    const project = clone(projectData);
    const sourceLanguage = validation.language;
    const targetLanguage = converter.normalizeLanguage(options.targetLanguage || sourceLanguage);
    const snapshot = targetLanguage === sourceLanguage ? null : makeSnapshot(project, sourceLanguage);
    const issues = [];

    for (const node of project.objects) {
      if (!node || typeof node !== 'object') continue;
      const sourceFields = {
        scriptText: String(node.scriptText || ''),
        ...Object.fromEntries(HOOKS.map(hook => [hook, String(node.scriptLifecycle?.[hook] || '')]))
      };
      const convertedFields = {};
      for (const [field, source] of Object.entries(sourceFields)) {
        try {
          const converted = source.trim() && sourceLanguage !== targetLanguage
            ? converter.convert(source, sourceLanguage, targetLanguage).code
            : source;
          validateCode(converted, targetLanguage, converter);
          convertedFields[field] = converted;
        } catch (error) {
          issues.push('節點「' + String(node.name || node.id || '未命名') + '」/' +
            (field === 'scriptText' ? '主程式' : field) + '：' + error.message);
        }
      }
      node.scriptText = convertedFields.scriptText ?? sourceFields.scriptText;
      node.scriptLifecycle = Object.fromEntries(HOOKS.map(hook => [hook, convertedFields[hook] ?? sourceFields[hook]]));
      node.scriptLanguage = targetLanguage;
    }

    if (issues.length) {
      const error = new Error('範本程式碼無法完整轉換，尚未載入任何節點：' + issues.slice(0, 8).join('；'));
      error.issues = issues;
      throw error;
    }

    if (snapshot) {
      project.scriptLanguageBackups = (Array.isArray(project.scriptLanguageBackups) ? project.scriptLanguageBackups : [])
        .concat([snapshot]).slice(-BACKUP_LIMIT);
    }
    project.scriptLanguage = targetLanguage;
    project.scriptLanguageMixed = false;
    project.scriptLanguageProfile = converter.createProjectProfile(targetLanguage, options.engineVersion || '12.6.21');
    project.templateManifest = clone(manifest);
    project.templateManifest.scripting = converter.createTemplateScripting(targetLanguage, options.engineVersion || '12.6.21');

    return {
      project,
      sourceLanguage,
      targetLanguage,
      convertedNodes: snapshot ? project.objects.length : 0,
      convertedScripts: snapshot ? project.objects.reduce((count, node) => count +
        (String(node.scriptText || '').trim() ? 1 : 0) +
        HOOKS.filter(hook => String(node.scriptLifecycle?.[hook] || '').trim()).length, 0) : 0
    };
  }

  function createManifest(projectData, metadata = {}, options = {}) {
    const converter = options.converter || (typeof globalThis !== 'undefined' ? globalThis.PlumeScriptLanguage : null);
    if (!converter) throw new Error('程式語言轉換器尚未載入。');
    const language = converter.normalizeLanguage(projectData?.scriptLanguage || 'javascript');
    return {
      format: FORMAT,
      formatVersion: FORMAT_VERSION,
      name: String(metadata.name || projectData?.name || 'PlumeCore 範本').slice(0, 120),
      description: String(metadata.description || '').slice(0, 2000),
      author: String(metadata.author || '').slice(0, 120),
      ...(metadata.preview ? { preview: String(metadata.preview) } : {}),
      engine: {
        id: 'PlumeCore',
        minVersion: String(metadata.minEngineVersion || options.engineVersion || '12.6.21'),
        apiVersion: Number.isInteger(metadata.engineApiVersion) ? metadata.engineApiVersion : 1
      },
      scripting: converter.createTemplateScripting(language, options.engineVersion || '12.6.21'),
      projectFile: 'project.json',
      dependencies: Array.from(new Set((Array.isArray(metadata.dependencies) ? metadata.dependencies : []).map(String).filter(Boolean))),
      tags: Array.isArray(metadata.tags) ? Array.from(new Set(metadata.tags.map(String).filter(Boolean))) : []
    };
  }


  function zipCrc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      crc ^= bytes[i];
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function zipPath(value) {
    const raw = String(value || '');
    if (!raw || raw.includes('\\') || raw.startsWith('/') || /^[A-Za-z]:/.test(raw)) return null;
    const parts = raw.split('/');
    if (parts.at(-1) === '') parts.pop();
    if (!parts.length || parts.some(part => !part || part === '.' || part === '..')) return null;
    return parts.join('/');
  }

  async function inflateZipRaw(bytes, options) {
    if (typeof options.inflateRaw === 'function') {
      return new Uint8Array(await options.inflateRaw(bytes));
    }
    if (typeof DecompressionStream !== 'function' || typeof Response !== 'function' || typeof Blob !== 'function') {
      throw new Error('目前環境不支援 ZIP DEFLATE 解壓縮。請使用最新版 Chrome 或 Edge。');
    }
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  async function readZipArchive(input, options = {}) {
    let bytes;
    if (input instanceof Uint8Array) bytes = input;
    else if (input instanceof ArrayBuffer) bytes = new Uint8Array(input);
    else if (input && typeof input.arrayBuffer === 'function') bytes = new Uint8Array(await input.arrayBuffer());
    else throw new Error('範本 ZIP 資料格式無效。');

    const maxArchiveBytes = Number(options.maxArchiveBytes) || 64 * 1024 * 1024;
    const maxExpandedBytes = Number(options.maxExpandedBytes) || 128 * 1024 * 1024;
    const maxEntryBytes = Number(options.maxEntryBytes) || 64 * 1024 * 1024;
    const maxEntries = Number(options.maxEntries) || 500;
    if (bytes.length < 22 || bytes.length > maxArchiveBytes) throw new Error('ZIP 檔案大小無效或超過 64 MB 上限。');

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const minEocd = Math.max(0, bytes.length - 22 - 65535);
    let eocd = -1;
    for (let i = bytes.length - 22; i >= minEocd; i--) {
      if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('找不到 ZIP 中央目錄，檔案可能已損毀。');

    const disk = view.getUint16(eocd + 4, true);
    const centralDisk = view.getUint16(eocd + 6, true);
    const diskEntries = view.getUint16(eocd + 8, true);
    const entryCount = view.getUint16(eocd + 10, true);
    const centralSize = view.getUint32(eocd + 12, true);
    const centralOffset = view.getUint32(eocd + 16, true);
    const commentLength = view.getUint16(eocd + 20, true);
    if (disk || centralDisk || diskEntries !== entryCount) throw new Error('不支援分割磁碟 ZIP。');
    if (entryCount === 0xffff || centralSize === 0xffffffff || centralOffset === 0xffffffff) {
      throw new Error('目前範本 ZIP 不支援 ZIP64 格式。');
    }
    if (entryCount > maxEntries) throw new Error('ZIP 項目過多，超過 ' + maxEntries + ' 個檔案上限。');
    if (eocd + 22 + commentLength > bytes.length || centralOffset + centralSize > eocd) {
      throw new Error('ZIP 中央目錄位置不正確。');
    }

    const utf8 = new TextDecoder('utf-8', { fatal: true });
    const fallbackDecoder = new TextDecoder('windows-1252');
    const files = new Map();
    const seen = new Set();
    let cursor = centralOffset;
    let expandedTotal = 0;

    for (let index = 0; index < entryCount; index++) {
      if (cursor + 46 > centralOffset + centralSize || view.getUint32(cursor, true) !== 0x02014b50) {
        throw new Error('ZIP 中央目錄項目格式錯誤。');
      }
      const flags = view.getUint16(cursor + 8, true);
      const method = view.getUint16(cursor + 10, true);
      const crc = view.getUint32(cursor + 16, true);
      const compressedSize = view.getUint32(cursor + 20, true);
      const expandedSize = view.getUint32(cursor + 24, true);
      const nameLength = view.getUint16(cursor + 28, true);
      const extraLength = view.getUint16(cursor + 30, true);
      const entryCommentLength = view.getUint16(cursor + 32, true);
      const startDisk = view.getUint16(cursor + 34, true);
      const externalAttributes = view.getUint32(cursor + 38, true);
      const localOffset = view.getUint32(cursor + 42, true);
      const entryEnd = cursor + 46 + nameLength + extraLength + entryCommentLength;
      if (entryEnd > centralOffset + centralSize) throw new Error('ZIP 檔名或額外欄位超出中央目錄範圍。');
      if (startDisk !== 0) throw new Error('不支援跨磁碟 ZIP 項目。');
      if (flags & 0x0001) throw new Error('範本 ZIP 不可使用密碼加密。');
      if (flags & 0x0040) throw new Error('不支援強式加密 ZIP。');
      if (method !== 0 && method !== 8) throw new Error('ZIP 使用不支援的壓縮方式：' + method);
      if (compressedSize === 0xffffffff || expandedSize === 0xffffffff || localOffset === 0xffffffff) {
        throw new Error('目前範本 ZIP 不支援 ZIP64 項目。');
      }
      if (expandedSize > maxEntryBytes) throw new Error('ZIP 單一檔案超過 ' + Math.round(maxEntryBytes / 1024 / 1024) + ' MB 上限。');
      expandedTotal += expandedSize;
      if (expandedTotal > maxExpandedBytes) throw new Error('ZIP 解壓縮總容量超過上限。');

      const nameBytes = bytes.subarray(cursor + 46, cursor + 46 + nameLength);
      let name;
      try { name = flags & 0x0800 ? utf8.decode(nameBytes) : fallbackDecoder.decode(nameBytes); }
      catch (_) { throw new Error('ZIP 內含無效 UTF-8 檔名。'); }
      const directory = name.endsWith('/');
      const normalizedName = zipPath(name);
      if (!normalizedName) throw new Error('ZIP 內含不安全的檔案路徑：' + name);
      const lowerName = normalizedName.toLowerCase();
      if (seen.has(lowerName)) throw new Error('ZIP 內含重複檔案路徑：' + normalizedName);
      seen.add(lowerName);

      const unixMode = (externalAttributes >>> 16) & 0xffff;
      if ((unixMode & 0xf000) === 0xa000) throw new Error('範本 ZIP 不允許符號連結。');
      if (directory) {
        cursor = entryEnd;
        continue;
      }

      if (localOffset + 30 > centralOffset || view.getUint32(localOffset, true) !== 0x04034b50) {
        throw new Error('ZIP 本機檔案標頭無效：' + normalizedName);
      }
      const localFlags = view.getUint16(localOffset + 6, true);
      const localMethod = view.getUint16(localOffset + 8, true);
      const localNameLength = view.getUint16(localOffset + 26, true);
      const localExtraLength = view.getUint16(localOffset + 28, true);
      if ((localFlags & 0x0001) || localMethod !== method) throw new Error('ZIP 本機標頭與中央目錄不一致：' + normalizedName);
      const payloadStart = localOffset + 30 + localNameLength + localExtraLength;
      const payloadEnd = payloadStart + compressedSize;
      if (payloadEnd > centralOffset || payloadEnd > bytes.length) throw new Error('ZIP 壓縮資料超出檔案範圍：' + normalizedName);
      const compressed = bytes.subarray(payloadStart, payloadEnd);
      let output;
      if (method === 0) output = compressed.slice();
      else output = await inflateZipRaw(compressed, options);
      if (output.length !== expandedSize) throw new Error('ZIP 解壓縮大小不符：' + normalizedName);
      if (zipCrc32(output) !== crc) throw new Error('ZIP CRC 驗證失敗：' + normalizedName);
      files.set(normalizedName, output);
      cursor = entryEnd;
    }

    if (cursor !== centralOffset + centralSize) throw new Error('ZIP 中央目錄大小不符。');
    return files;
  }

  function stripTemplateRoot(files) {
    if (files.has('manifest.json')) return files;
    const names = Array.from(files.keys());
    const roots = new Set(names.map(name => name.split('/')[0]));
    if (roots.size !== 1) throw new Error('範本 ZIP 必須包含一個專案根資料夾。');
    const root = roots.values().next().value;
    const prefix = root + '/';
    const stripped = new Map();
    for (const [name, value] of files) {
      if (!name.startsWith(prefix)) throw new Error('範本 ZIP 根資料夾不一致。');
      const relative = name.slice(prefix.length);
      if (!relative) continue;
      if (stripped.has(relative)) throw new Error('範本 ZIP 內含重複路徑：' + relative);
      stripped.set(relative, value);
    }
    if (!stripped.has('manifest.json')) throw new Error('找不到範本 manifest.json。');
    return stripped;
  }

  function decodeUtf8Json(bytes, label) {
    try { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); }
    catch (error) { throw new Error(label + ' 不是有效的 UTF-8 JSON：' + error.message); }
  }

  function bytesToDataUrl(bytes, mime) {
    const safeMime = /^[a-z0-9][a-z0-9!#  return Object.freeze({
    FORMAT, FORMAT_VERSION, PROFILE, PROFILE_VERSION, SCRIPT_API_VERSION,
    compareVersions, validateManifest, validateProject, prepareProject, createManifest
  });^_.+-]*\/[a-z0-9][a-z0-9!#  return Object.freeze({
    FORMAT, FORMAT_VERSION, PROFILE, PROFILE_VERSION, SCRIPT_API_VERSION,
    compareVersions, validateManifest, validateProject, prepareProject, createManifest
  });^_.+-]*$/i.test(String(mime || ''));
    if (!safeMime) throw new Error('素材 MIME 類型無效：' + mime);
    let binary = '';
    const chunk = 0x8000;
    for (let offset = 0; offset < bytes.length; offset += chunk) {
      binary += String.fromCharCode(...bytes.subarray(offset, Math.min(bytes.length, offset + chunk)));
    }
    const encoded = typeof btoa === 'function'
      ? btoa(binary)
      : (typeof Buffer !== 'undefined' ? Buffer.from(bytes).toString('base64') : '');
    if (!encoded) throw new Error('目前環境無法還原素材 Data URL。');
    return 'data:' + String(mime).toLowerCase() + ';base64,' + encoded;
  }

  function restoreTemplateAssetReferences(project, assetsByPath) {
    const codeFields = /^(?:scriptText|commandText|lowLevelCode|javascript|jsSource|codeText|script|code)$/i;
    const missing = new Set();
    function visit(value, key, insideCode) {
      if (insideCode) return value;
      if (typeof value === 'string') {
        if (assetsByPath.has(value)) return assetsByPath.get(value);
        if (/^assets\//i.test(value)) missing.add(value);
        return value;
      }
      if (Array.isArray(value)) return value.map(item => visit(item, '', false));
      if (value && typeof value === 'object') {
        for (const [childKey, child] of Object.entries(value)) {
          value[childKey] = visit(child, childKey, codeFields.test(childKey));
        }
      }
      return value;
    }
    const restored = visit(project, '', false);
    if (missing.size) throw new Error('範本引用了不存在的素材檔案：' + Array.from(missing).slice(0, 8).join('、'));
    return restored;
  }

  async function importArchive(input, options = {}) {
    const converter = options.converter || (typeof globalThis !== 'undefined' ? globalThis.PlumeScriptLanguage : null);
    if (!converter) throw new Error('程式語言轉換器尚未載入。');
    const files = stripTemplateRoot(await readZipArchive(input, options));
    const manifestBytes = files.get('manifest.json');
    if (!manifestBytes) throw new Error('範本 ZIP 缺少 manifest.json。');
    const manifest = decodeUtf8Json(manifestBytes, 'manifest.json');
    const projectPath = zipPath(manifest.projectFile);
    if (!projectPath || projectPath === 'manifest.json') throw new Error('範本專案檔路徑無效。');
    const projectBytes = files.get(projectPath);
    if (!projectBytes) throw new Error('找不到範本專案檔：' + manifest.projectFile);
    let project = decodeUtf8Json(projectBytes, manifest.projectFile);

    const assetIndexBytes = files.get('assets/manifest.json');
    let restoredAssetCount = 0;
    if (assetIndexBytes) {
      const assetIndex = decodeUtf8Json(assetIndexBytes, 'assets/manifest.json');
      if (assetIndex.format !== 'PlumeCorePortableAssets' || assetIndex.version !== 1 || !Array.isArray(assetIndex.assets)) {
        throw new Error('範本素材索引格式不支援。');
      }
      const assetsByPath = new Map();
      for (const item of assetIndex.assets) {
        const assetPath = zipPath(item.path);
        if (!assetPath || !assetPath.startsWith('assets/') || assetsByPath.has(assetPath)) {
          throw new Error('範本素材索引包含無效或重複路徑。');
        }
        const data = files.get(assetPath);
        if (!data) throw new Error('範本缺少素材檔案：' + assetPath);
        if (Number.isFinite(Number(item.size)) && Number(item.size) !== data.length) {
          throw new Error('範本素材大小與索引不符：' + assetPath);
        }
        assetsByPath.set(assetPath, bytesToDataUrl(data, item.mime || 'application/octet-stream'));
        restoredAssetCount++;
      }
      project = restoreTemplateAssetReferences(project, assetsByPath);
    } else if (project.objects.some(node => typeof node?.srcData === 'string' && /^assets\//i.test(node.srcData))) {
      throw new Error('範本引用外部素材，但缺少 assets/manifest.json。');
    }

    project.templateManifest = manifest;
    const prepared = prepareProject(project, manifest, {
      ...options,
      converter,
      targetLanguage: options.targetLanguage || project.scriptLanguage || manifest.scripting?.language
    });
    return {
      ...prepared,
      manifest,
      restoredAssetCount,
      fileCount: files.size
    };
  }

  return Object.freeze({
    FORMAT, FORMAT_VERSION, PROFILE, PROFILE_VERSION, SCRIPT_API_VERSION,
    compareVersions, validateManifest, validateProject, prepareProject, createManifest,
    readZipArchive, importArchive, restoreTemplateAssetReferences
  });
});
