/* PlumeCore 底層代碼 v0.1 - 專案唯一、多行上下文與巢狀解析 */
(function (global) {
  'use strict';
  let sourceText = '';
  let ast = [];
  let diagnostics = [];
  let lastCompile = 0;
  let frame = 0;
  const statementState = new Map();
  const executedOnce = new Set();
  const dedup = new Set();

  function headerParse(line, lineNumber) {
    if (!line.startsWith(';')) return { error: '底層代碼標頭必須以「;」開頭。' };
    let rest = line.slice(1).trimStart();
    const persistent = rest.startsWith(':');
    if (persistent) rest = rest.slice(1).trimStart();
    let command = null;
    if (rest.startsWith('/')) {
      const commandMatch = rest.match(/^\/([A-Za-z_][\w-]*)\b/);
      if (!commandMatch) return { error: '指令名稱格式錯誤。' };
      command = commandMatch[1].toLowerCase();
      rest = rest.slice(commandMatch[0].length).trimStart();
    }
    let target = null;
    if (rest.startsWith('@') || rest.startsWith('#')) {
      const scope = rest[0];
      const boundaryCandidates = [rest.indexOf('{'), rest.indexOf('[')].filter(index => index >= 0);
      const boundary = boundaryCandidates.length ? Math.min(...boundaryCandidates) : rest.length;
      const name = rest.slice(1, boundary).trim();
      if (!name) return { error: '底層代碼目標名稱不可為空。' };
      target = { scope: scope === '@' ? 'scene' : 'runtime', name };
      rest = rest.slice(boundary).trimStart();
    }
    const triggers = [];
    const brace = /\{([^{}]*)\}/g;
    let bm;
    while ((bm = brace.exec(rest))) {
      const eq = global.PlumeCommands.findMappingSeparator(bm[1]);
      if (eq < 1) return { error: '外層觸發格式必須為 {輸入源=<>}。' };
      const source = bm[1].slice(0, eq).trim();
      const action = bm[1].slice(eq + 1).trim();
      if (action !== '<>') return { error: '底層代碼區塊觸發的動作必須寫成 <>。' };
      triggers.push(source);
    }
    const residue = rest.replace(brace, '').trim();
    if (residue) return { error: `標頭中有無法辨識的內容：「${residue}」` };
    return { persistent, command, target, triggers, line: lineNumber };
  }

  function compile(text) {
    const lines = String(text || '').replace(/\r/g, '').split('\n');
    const roots = [];
    const stack = [];
    let pending = null;
    const errors = [];
    const currentChildren = () => stack.length ? stack[stack.length - 1].children : roots;

    lines.forEach((raw, index) => {
      const trimmed = raw.trim();
      const lineNo = index + 1;
      if (!trimmed || trimmed.startsWith('//')) return;
      if (trimmed.startsWith(';')) {
        if (pending) errors.push({ line: lineNo, column: 1, message: '上一個「;」尚未接上 <> 區塊。' });
        const h = headerParse(trimmed, lineNo);
        if (h.error) { errors.push({ line: lineNo, column: 1, message: h.error }); pending = null; }
        else pending = { ...h, children: [], id: `b${lineNo}` };
        return;
      }
      if (trimmed === '<') {
        if (!pending) { errors.push({ line: lineNo, column: 1, message: '「<>」區塊必須由前一行的「;」啟用。' }); return; }
        const block = pending; block.type = 'block'; pending = null;
        currentChildren().push(block);
        stack.push(block);
        return;
      }
      if (trimmed === '>') {
        if (!stack.length) errors.push({ line: lineNo, column: 1, message: '多餘的「>」，沒有對應的開啟區塊。' });
        else stack.pop();
        return;
      }
      if (pending) errors.push({ line: lineNo, column: 1, message: '「;」之後必須先寫單獨一行「<」。' });
      const node = { type: 'statement', text: trimmed, line: lineNo, id: `s${lineNo}`, valid: true };
      currentChildren().push(node);
    });
    if (pending) errors.push({ line: pending.line, column: 1, message: '區塊缺少「<」。' });
    if (stack.length) errors.push({ line: stack[stack.length - 1].line, column: 1, message: '區塊缺少結束符「>」。' });

    // 用明確堆疊走訪，不以遞迴深度限制巢狀層數。
    const validateStack = [...roots];
    while (validateStack.length) {
      const n = validateStack.pop();
      if (n.type === 'block') { for (let i = n.children.length - 1; i >= 0; i--) validateStack.push(n.children[i]); continue; }
      const t = n.text;
      let message = null;
      if (t.startsWith('/')) {
        const parsedLine = global.PlumeCommands.parseLine(t);
        if (parsedLine.error) message = parsedLine.error;
      } else if (t.startsWith('{')) {
        const parsedMapping = global.PlumeCommands.parseMappings(t);
        if (parsedMapping.error || parsedMapping.mappings.length !== 1) message = parsedMapping.error || '每一行只能包含一組輸入對應。';
      } else if (!/^[xyab]\s*(?:\+|-|=|==|\+=|-=|\+\+|--)\s*(?:[-+]?\d+(?:\.\d+)?(?:\s*~\s*[-+]?\d+(?:\.\d+)?)?|[@#][^,\s]+\.[A-Za-z_$][\w$]*)$/i.test(t)) {
        message = `無法辨識的內容行：「${t}」。`;
      }
      if (message) {
        n.valid = false;
        errors.push({ line: n.line, column: 1, message });
      }
    }
    return { ast: roots, errors };
  }

  function targetFor(header, context, owner) {
    const inherited = Array.isArray(context.targets) ? context.targets.slice() : (context.target ? [context.target] : []);
    if (header.target) {
      const appended = global.PlumeCommands.findNamedTarget(header.target);
      if (!appended) { global.PlumeCommands.report(`找不到底層代碼目標「${header.target.name}」。`, header.line, 1); return []; }
      if (!inherited.some(item => item && String(item.id) === String(appended.id))) inherited.push(appended);
      return inherited;
    }
    if (inherited.length) return inherited;
    const fallback = global.PlumeCommands.defaultTarget(owner);
    return fallback ? [fallback] : [];
  }

  function triggerFire(source, id, force, targetId = null) {
    // 即使整棵子樹被外層強制觸發，也要更新內層離散按鍵的按下狀態，
    // 否則外層結束後，仍按住的內層按鍵可能被誤判成一次全新的按下。
    const active = global.PlumeCommands.evaluateTrigger(source.replace(/([^\s&|]+)1(?=\s*(?:[&|]|$))/g, '$1'), targetId);
    const discrete = /(^|[&|])\s*[A-Za-z]+1\b/.test(source);
    const old = statementState.get(id) || false;
    statementState.set(id, active);
    if (force) return true;
    return discrete ? active && !old : active;
  }

  function executeStatement(node, context, owner, force) {
    if (node.valid === false) return;
    const text = node.text;
    if (text.startsWith('/')) {
      const parsed = global.PlumeCommands.parseLine(text);
      if (parsed.error) return;
      const inheritedTargets = Array.isArray(context.targets) ? context.targets.slice() : (context.target ? [context.target] : []);
      if (parsed.target) {
        const appended = global.PlumeCommands.findNamedTarget(parsed.target);
        if (!appended) { global.PlumeCommands.report(`找不到底層代碼目標「${parsed.target.name}」。`, node.line, 1); return; }
        if (!inheritedTargets.some(item => item && String(item.id) === String(appended.id))) inheritedTargets.push(appended);
      }
      const inheritedTarget = inheritedTargets;
      const triggerTarget = inheritedTargets.find(item => item && item.id != null);
      const command = parsed.command || context.command || 'move';
      parsed.mappings.forEach((mapping, i) => {
        if (triggerFire(mapping.source, `${node.id}:${i}`, force, triggerTarget?.id ?? null)) {
          global.PlumeCommands.executeInline(command, mapping.action, inheritedTarget, owner, true);
        }
      });
      return;
    }
    if (text.startsWith('{')) {
      const parsed = global.PlumeCommands.parseMappings(text);
      if (parsed.error || !parsed.mappings.length) return;
      const mapping = parsed.mappings[0];
      const targets = Array.isArray(context.targets) ? context.targets : (context.target ? [context.target] : []);
      if (triggerFire(mapping.source, node.id, force, targets.find(item => item && item.id != null)?.id ?? null)) {
        global.PlumeCommands.executeInline(context.command || 'move', mapping.action, context.targets || context.target, owner, true);
      }
      return;
    }
    if (force) global.PlumeCommands.executeInline(context.command || 'move', text, context.targets || context.target, owner, true);
  }

  function visit(nodes, context, owner, force = false) {
    const stack = [{ nodes, index: 0, context, force }];
    while (stack.length) {
      const frameState = stack[stack.length - 1];
      if (frameState.index >= frameState.nodes.length) { stack.pop(); continue; }
      const node = frameState.nodes[frameState.index++];
      if (node.type === 'statement') {
        const token = `${frame}:${node.id}`;
        if (dedup.has(token)) continue;
        dedup.add(token);
        try {
          executeStatement(node, frameState.context, owner, frameState.force);
        } catch (error) {
          // 單行錯誤只跳過該行，其他同區塊內容仍可繼續執行。
          global.PlumeCommands.report(`底層代碼執行失敗：${error.message}`, node.line, 1);
        }
        continue;
      }
      const isPersistent = !!node.persistent || !!frameState.context.persistent;
      if (!isPersistent && executedOnce.has(node.id)) continue;
      if (!isPersistent) executedOnce.add(node.id);
      const next = {
        command: node.command || frameState.context.command || 'move',
        targets: targetFor(node, frameState.context, owner),
        persistent: isPersistent,
      };
      let ownFire = false;
      const triggerTarget = next.targets.find(item => item && item.id != null);
      if (node.triggers.length) ownFire = node.triggers.some((source, index) => triggerFire(source, `${node.id}:trigger:${index}`, frameState.force, triggerTarget?.id ?? null));
      const forceChildren = frameState.force || ownFire;
      stack.push({ nodes: node.children, index: 0, context: next, force: forceChildren });
    }
  }

  function tick() {
    if (!sourceText.trim()) return;
    if (!ast.length && !diagnostics.length) compileNow();
    frame++; dedup.clear();
    const owner = { id: '__project_low_level__', name: '專案底層代碼', parentId: null };
    visit(ast, { command: 'move', target: null, targets: [], persistent: false }, owner, false);
  }

  function compileNow() {
    const result = compile(sourceText);
    ast = result.ast;
    diagnostics = result.errors;
    lastCompile = Date.now();
    renderDiagnostics();
    if (diagnostics.length) diagnostics.forEach(e => global.PlumeCommands.report(e.message, e.line, e.column));
    else if (sourceText.trim() && typeof log === 'function') log('底層代碼解析完成。', 'sys');
    return result;
  }

  function renderDiagnostics() {
    const el = document.getElementById('lowCodeErrors');
    if (!el) return;
    el.textContent = diagnostics.length
      ? diagnostics.map(e => `第 ${e.line} 行，第 ${e.column} 欄：${e.message}`).join('\n')
      : (sourceText.trim() ? '✔ 語法檢查通過' : '底層代碼尚未輸入');
    el.classList.toggle('has-error', diagnostics.length > 0);
  }

  function setText(text, compileImmediately = true) {
    const nextText = String(text || '');
    if (nextText !== sourceText) {
      statementState.clear();
      executedOnce.clear();
      dedup.clear();
      frame = 0;
    }
    sourceText = nextText;
    global.PlumeProjectMeta ||= {};
    global.PlumeProjectMeta.lowLevelCode = sourceText;
    if (compileImmediately) compileNow();
  }

  function getText() { return sourceText; }
  function load(text) { statementState.clear(); executedOnce.clear(); setText(text || '', true); }
  function reset() { statementState.clear(); executedOnce.clear(); }

  global.PlumeLowCode = { compile, compileNow, setText, getText, load, tick, reset, getDiagnostics: () => diagnostics };
})(window);
