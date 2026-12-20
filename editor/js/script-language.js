(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.PlumeScriptLanguage = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this), function () {
  'use strict';
  const LANGUAGES = Object.freeze([
    { id: 'javascript', label: 'JavaScript' }, { id: 'csharp', label: 'C#' },
    { id: 'cpp', label: 'C++' }, { id: 'python', label: 'Python' }
  ]);
  const ALIASES = Object.freeze({ js:'javascript', javascript:'javascript', csharp:'csharp', 'c#':'csharp', cpp:'cpp', 'c++':'cpp', python:'python', py:'python' });
  class UnsupportedScriptSyntaxError extends Error {
    constructor(message, line=1, column=1) { super(`${message}（第 ${line} 行，第 ${column} 欄）`); this.name='UnsupportedScriptSyntaxError'; this.line=line; this.column=column; }
  }
  function normalizeLanguage(value) {
    const key=String(value||'javascript').trim().toLowerCase();
    if (!ALIASES[key]) throw new Error(`不支援的程式語言：${value}`);
    return ALIASES[key];
  }
  function checkPortable(source, language) {
    const patterns=language==='python'
      ? [/^\s*(?:async\s+def|class)\b/, /^\s*(?:with|try|except|finally|yield|await|lambda)\b/, /\b(?:global|nonlocal)\s+/]
      : [/^\s*(?:class|struct|namespace|template)\b/, /^\s*(?:async|await|yield)\b/, /\b(?:new|delete)\s+/, /\b(?:try|catch|throw)\b/, /=>/];
    String(source||'').replace(/\r/g,'').split('\n').forEach((line,i)=>{
      if (patterns.some(p=>p.test(line))) throw new UnsupportedScriptSyntaxError(`目前共通語法子集尚未支援「${line.trim()}」`,i+1,Math.max(1,line.search(/\S/)+1));
    });
  }
  function replaceOutsideStrings(text, pattern, replacement) {
    return String(text).replace(/("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|([^"']+)/g,(whole,quoted,plain)=>quoted||plain.replace(pattern,replacement));
  }
  const pyExpr=text=>replaceOutsideStrings(text,/\b(and|or|not|True|False|None)\b/g,t=>({and:'&&',or:'||',not:'!',True:'true',False:'false',None:'null'}[t]||t));
  function pythonRangeToFor(value,line) {
    const m=String(value).match(/^([A-Za-z_$][\w$]*)\s+in\s+range\((.*)\)$/);
    if(!m) throw new UnsupportedScriptSyntaxError('for 迴圈目前只支援 range() 範圍迭代',line,1);
    const a=m[2].split(',').map(x=>x.trim()).filter(Boolean);
    if(a.length<1||a.length>3) throw new UnsupportedScriptSyntaxError('range() 只支援 1 至 3 個參數',line,1);
    const start=a.length===1?'0':a[0], end=a.length===1?a[0]:a[1], step=a.length===3?a[2]:'1';
    if(step!=='1') throw new UnsupportedScriptSyntaxError('range() 目前只支援預設步長或 1',line,1);
    return `for (let ${m[1]} = ${start}; ${m[1]} < ${end}; ${m[1]}++) {`;
  }
  function pythonToJavaScript(source) {
    checkPortable(source,'python'); const lines=String(source||'').replace(/\r/g,'').split('\n'), out=[], stack=[];
    const close=indent=>{while(stack.length&&indent<stack[stack.length-1].indent){stack.pop();out.push('  '.repeat(stack.length)+'}');}};
    for(let i=0;i<lines.length;i++){
      const raw=lines[i]; if(!raw.trim()||/^\s*#/.test(raw)){if(raw.trim())out.push('  '.repeat(stack.length)+raw.trim().replace(/^#/,'//'));continue;}
      const indent=(raw.match(/^\s*/)||[''])[0].replace(/\t/g,'  ').length; let t=raw.trim();
      const branch=/^(else|elif\b)/.test(t); close(branch?indent+1:indent);
      if(branch){const top=stack[stack.length-1];if(!top||top.indent!==indent||top.kind!=='if')throw new UnsupportedScriptSyntaxError('else／elif 必須緊接在同一層的 if 區塊後',i+1,1);stack.pop();const pad='  '.repeat(stack.length);
        if(t==='else:'){out.push(pad+'} else {');stack.push({indent,kind:'if'});continue;}
        const m=t.match(/^elif\s+(.+):$/);if(m){out.push(pad+`} else if (${pyExpr(m[1])}) {`);stack.push({indent,kind:'if'});continue;}
      }
      const pad='  '.repeat(stack.length); let m;
      if((m=t.match(/^def\s+([A-Za-z_$][\w$]*)\s*\((.*)\)\s*:\s*$/))){out.push(pad+`function ${m[1]}(${m[2]}) {`);stack.push({indent,kind:'function'});continue;}
      if((m=t.match(/^if\s+(.+)\s*:\s*$/))){out.push(pad+`if (${pyExpr(m[1])}) {`);stack.push({indent,kind:'if'});continue;}
      if((m=t.match(/^while\s+(.+)\s*:\s*$/))){out.push(pad+`while (${pyExpr(m[1])}) {`);stack.push({indent,kind:'loop'});continue;}
      if((m=t.match(/^for\s+(.+)\s*:\s*$/))){out.push(pad+pythonRangeToFor(m[1],i+1));stack.push({indent,kind:'loop'});continue;}
      if(t==='pass'){out.push(pad+'// pass');continue;}
      out.push(pad+pyExpr(t).replace(/\bprint\s*\(/g,'log('));
    }
    while(stack.length){stack.pop();out.push('  '.repeat(stack.length)+'}');} return out.join('\n');
  }
  function stripParams(value){return String(value||'').split(',').map(x=>x.trim()).filter(Boolean).map(x=>{const m=x.match(/^(?:(?:const|ref|out|in)\s+)*(?:(?:std::)?(?:string|bool|char|int|long|short|float|double|auto|var|dynamic|object)\s+|[A-Za-z_]\w*(?:\s*<[^>]+>)?\s+)([A-Za-z_$][\w$]*)(?:\s*=\s*(.*))?$/);return m?m[1]+(m[2]?` = ${m[2]}`:''):x;}).join(', ');}
  function typedToJavaScript(source,language){
    checkPortable(source,language); const out=[], mods=/^(?:(?:public|private|protected|internal|static|inline|virtual|override|constexpr|extern)\s+)+/;
    String(source||'').replace(/\r/g,'').split('\n').forEach(raw=>{
      let t=raw.trim();if(!t){out.push('');return;}if(/^(?:#include\b|using\s+(?:System|namespace)\b|import\s+)/.test(t))return;t=t.replace(mods,'');let m;
      if((m=t.match(/^(?:void|int|long|short|float|double|bool|string|char|auto|var|dynamic|object|std::string)\s+([A-Za-z_$][\w$]*)\s*\((.*)\)\s*(\{)?$/)))t=`function ${m[1]}(${stripParams(m[2])})${m[3]?' {':''}`;
      else {t=t.replace(/\b(?:std::string|string|bool|char|int|long|short|float|double|auto|var|dynamic|object)\s+([A-Za-z_$][\w$]*)\s*(?==)/g,'let $1 ');t=t.replace(/\bConsole\.WriteLine\s*\(/g,'log(').replace(/\bConsole\.Write\s*\(/g,'log(');}
      if(/^for\s*\(/.test(t))t=t.replace(/\b(?:std::string|string|bool|char|int|long|short|float|double|auto|var|dynamic|object)\s+([A-Za-z_$][\w$]*)\s*(?==)/g,'let $1 ');else t=t.replace(/;\s*$/,'');
      const cout=t.match(/^std::cout\s*<<\s*(.+?)(?:\s*<<\s*std::endl)?;?$/);if(cout)t=`log(${cout[1].replace(/\s*<<\s*/g,' + ')})`;out.push(t);
    }); return out.join('\n');
  }
  function toJavaScript(source,language='javascript'){const l=normalizeLanguage(language);return l==='javascript'?String(source||''):l==='python'?pythonToJavaScript(source):typedToJavaScript(source,l);}
  function blockLine(raw,target,line){
    let t=raw.trim();if(!t)return {text:'',open:false,close:0};if(t==='}')return {text:'',open:false,close:1};let m;
    if((m=t.match(/^\}\s*else\s+if\s*\((.*)\)\s*\{$/)))return{text:target==='python'?`elif ${m[1]}`:`else if (${m[1]})`,open:true,close:1};
    if(/^\}\s*else\s*\{$/.test(t))return{text:'else',open:true,close:1};
    if((m=t.match(/^function\s+([A-Za-z_$][\w$]*)\s*\((.*)\)\s*\{$/))){const a=m[2].split(',').map(x=>x.trim()).filter(Boolean);const sig=target==='python'?`def ${m[1]}(${a.join(', ')})`:target==='csharp'?`dynamic ${m[1]}(${a.map(x=>`dynamic ${x}`).join(', ')})`:`auto ${m[1]}(${a.map(x=>`auto ${x}`).join(', ')})`;return{text:sig,open:true,close:0};}
    if((m=t.match(/^if\s*\((.*)\)\s*\{$/)))return{text:target==='python'?`if ${m[1]}`:`if (${m[1]})`,open:true,close:0};
    if(/^else\s*\{$/.test(t))return{text:'else',open:true,close:0};
    if((m=t.match(/^while\s*\((.*)\)\s*\{$/)))return{text:target==='python'?`while ${m[1]}`:`while (${m[1]})`,open:true,close:0};
    if((m=t.match(/^for\s*\(\s*(?:let|const|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(.*?);\s*\1\s*<\s*(.*?);\s*\1\+\+\s*\)\s*\{$/))){if(target==='python')return{text:`for ${m[1]} in range(${m[2]}, ${m[3]})`,open:true,close:0};const ty=target==='csharp'?'var':'auto';return{text:`for (${ty} ${m[1]} = ${m[2]}; ${m[1]} < ${m[3]}; ${m[1]}++)`,open:true,close:0};}
    if(target==='python' && t.startsWith('//'))return{text:'#'+t.slice(2),open:false,close:0};
    if(target==='python'){t=t.replace(/^(?:let|const|var)\s+/,'').replace(/\+\+/g,' += 1').replace(/--/g,' -= 1');t=replaceOutsideStrings(t,/&&|\|\||\btrue\b|\bfalse\b|\bnull\b|!/g,x=>({'&&':'and','||':'or',true:'True',false:'False',null:'None','!':'not '}[x]||x));return{text:t.replace(/;\s*$/,''),open:false,close:0};}
    if(target==='csharp')t=t.replace(/^(?:let|const|var)\s+/,'var ');else if(target==='cpp')t=t.replace(/^(?:let|const|var)\s+/,'auto ');if(!/[;{}]$/.test(t))t+=';';return{text:t,open:false,close:0};
  }
  function fromJavaScript(source,targetLanguage='javascript'){
    const target=normalizeLanguage(targetLanguage),js=String(source||'');if(target==='javascript')return js;checkPortable(js,'javascript');const lines=js.replace(/\r/g,'').split('\n'),out=[];
    if(target==='python'){let indent=0;for(let i=0;i<lines.length;i++){const c=blockLine(lines[i],target,i+1);if(c.close)indent=Math.max(0,indent-c.close);if(c.text)out.push('    '.repeat(indent)+c.text+(c.open?':':''));if(c.open)indent++;}return out.join('\n');}
    for(let i=0;i<lines.length;i++){const c=blockLine(lines[i],target,i+1);let t=c.text;if(c.close)t='}'.repeat(c.close)+(t?' '+t:'');if(t)out.push(t);if(c.open)out[out.length-1]+=' {';}return out.join('\n');
  }
  function convert(source,sourceLanguage,targetLanguage){const from=normalizeLanguage(sourceLanguage),to=normalizeLanguage(targetLanguage);if(from===to)return{code:String(source||''),sourceLanguage:from,targetLanguage:to,via:'identity'};const code=fromJavaScript(toJavaScript(source,from),to);return{code,sourceLanguage:from,targetLanguage:to,via:'system'};}
  const PROFILE_ID = 'plumecore-portable-v1';
  const PROFILE_VERSION = 1;
  const SCRIPT_API_VERSION = 1;
  function createProjectProfile(language='javascript', engineVersion='12.6.22') {
    return {
      language: normalizeLanguage(language),
      profileId: PROFILE_ID,
      profileVersion: PROFILE_VERSION,
      apiVersion: SCRIPT_API_VERSION,
      minEngineVersion: String(engineVersion || '12.6.22')
    };
  }
  function normalizeProjectProfile(profile, fallbackLanguage='javascript') {
    const source = profile && typeof profile === 'object' ? profile : {};
    const language = normalizeLanguage(source.language || fallbackLanguage);
    return {
      language,
      profileId: PROFILE_ID,
      profileVersion: PROFILE_VERSION,
      apiVersion: SCRIPT_API_VERSION,
      minEngineVersion: String(source.minEngineVersion || '12.6.22')
    };
  }
  function createTemplateScripting(language='javascript', engineVersion='12.6.22') {
    const project = createProjectProfile(language, engineVersion);
    return {
      language: project.language,
      profile: project.profileId,
      profileVersion: project.profileVersion,
      apiVersion: project.apiVersion
    };
  }
  return Object.freeze({
    LANGUAGES, UnsupportedScriptSyntaxError, normalizeLanguage, toJavaScript, fromJavaScript, convert,
    PROFILE_ID, PROFILE_VERSION, SCRIPT_API_VERSION, createProjectProfile, normalizeProjectProfile, createTemplateScripting
  });
});
