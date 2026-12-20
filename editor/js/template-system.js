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

  return Object.freeze({
    FORMAT, FORMAT_VERSION, PROFILE, PROFILE_VERSION, SCRIPT_API_VERSION,
    compareVersions, validateManifest, validateProject, prepareProject, createManifest
  });
});
