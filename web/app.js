/* Local-only view. Text, titles and paths from documents never enter innerHTML. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  };
  function icon(id) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    node.setAttribute('class', 'icon');
    node.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS(node.namespaceURI, 'use');
    use.setAttribute('href', '#' + id);
    node.append(use);
    return node;
  }

  let english = new URLSearchParams(location.search).get('lang') === 'en';
  const t = (zh, en) => english ? en : zh;
  const ruleText = () => english ? {
    'missing-file':['Missing file','No file at the same path in the translation folder.'],
    'extra-file':['Extra file','Check the file name and relative path.'],
    'missing-section':['Section missing','Check the heading or add matching IDs.'],
    'extra-section':['Extra section','Check heading level and section order.'],
    'empty-section':['Empty body','The heading exists but the translation has no body text.'],
    untranslated:['Source text','Review the copied or untranslated text.'],
    'short-section':['Short section','Check for missing paragraphs.'],
    'empty-document':['Blank source','Provide a non-empty source file.'],
    'missing-literal':['Missing code','Check inline commands, arguments and settings.'],
    'missing-link':['Missing link','Check whether the link was lost or localized.'],
    'number-mismatch':['Number change','Check the value and unit in this section.']
  } : {
    'missing-literal':['缺少代码','请核对行内命令、参数或配置项。'],
    'missing-link':['缺少链接','请核对原链接是否漏掉，或已换为本地化地址。'],
    'number-mismatch':['数字变化','请确认原文中的数值和单位是否被正确保留。'],
    'missing-file': ['缺少文件', '译文目录没有同路径的文件。'],
    'extra-file': ['多出文件', '请确认译文文件名和相对路径。'],
    'missing-section': ['缺少章节', '译文未找到对应标题，请核对章节或补充同名锚点。'],
    'extra-section': ['多出章节', '原文未找到对应标题，请核对层级或章节顺序。'],
    'empty-section': ['正文为空', '原文有正文，译文中未检测到对应文字。'],
    'untranslated': ['疑似未译', '译文可能保留了原文，请检查是否需要翻译。'],
    'short-section': ['译文过短', '译文明显短于原文，请检查是否遗漏段落。'],
    'empty-document': ['原文为空', '请选择包含正文的原文。']
  };
  function allRules() {
    const existing = ruleText();
    for (const [code,zh,en] of [
      ['negation-mismatch','否定反转','Negation'],
      ['swapped-content','段落错位','Swapped content'],
      ['missing-paragraph','疑似缺段','Paragraph gap'],
      ['missing-condition','前提缺失','Condition'],
      ['glossary-mismatch','术语不符','Term'],
      ['omission','语义遗漏','Omission'],
      ['mistranslation','语义偏差','Meaning'],
      ['terminology','术语偏差','Term']
    ]) existing[code]=[t(zh,en),t('请逐句核对含义。','Check the meaning in context.')];
    return existing;
  }
  let rules = allRules();
  const language = lang => ({en:t('英文','English'),zh:t('中文','Chinese'),de:t('德文','German'),fr:t('法文','French'),es:t('西班牙文','Spanish'),ja:t('日文','Japanese')})[lang];
  const other = lang => lang === 'en' ? 'zh' : 'en';
  const pageSize = 25;
  const MiB = 1024 * 1024;
  const sides = ['left', 'right'];
  const side = i => i ? t('译文','Target') : t('原文','Source');
  let isDir = false;
  let sourceSlot = 'en';
  let filter = 'all';
  let page = 0;
  let result = null;
  let generation = 0;
  let pending = false;
  let views = [];
  const textData = {example: false, en: {text:'', name:''}, zh: {text:'', name:''}};
  const dirData = {example: false, en: null, zh: null};
  const data = () => isDir ? dirData : textData;
  const langAt = index => index ? other(sourceSlot) : sourceSlot;
  const previous = new Map();
  const defaults = () => ({en:'en',zh:'zh'});
  textData.langs = defaults();
  dirData.langs = defaults();
  const codeAt = i=>data().langs[langAt(i)];
  const dictionaries = new Map();
  const direction = ()=> codeAt(0)+'-'+codeAt(1);
  const terms = ()=> dictionaries.get(direction()) ??
    (data().demoTerms && direction()==='en-zh' ? DocPairSamples.release.glossary : []);
  let modelRows = [];
  function forgetModel() { modelRows = []; }
  function pairText() {
    return {source:textData[langAt(0)].text,target:textData[langAt(1)].text,from:codeAt(0),to:codeAt(1)};
  }
  function track(report) {
    const orphan = report.issues.filter(i=>i.code==='extra-file').length;
    desk.track({sources:report.files-orphan,paired:report.paired,errors:report.errors,
      warnings:report.warnings,stale:0}, data().example);
  }
  function remember(force = false) {
    const {example,en,zh} = data();
    if ((!force && example) || !(isDir ? en || zh : en.text || zh.text)) return;
    previous.set(isDir, {en,zh,sourceSlot,example,langs:{...data().langs},demoTerms:data().demoTerms,modelRows});

  }
  function undo() {
    const snapshot = previous.get(isDir);
    if (!snapshot) return;
    const {sourceSlot:slot,modelRows:rows,...rest} = snapshot;
    Object.assign(data(), rest);
    modelRows = rows;
    sourceSlot = slot;
    previous.delete(isDir);
    redraw();
    if (isDir ? dirData.en && dirData.zh : textData[sourceSlot].text.trim()) run();
  }

  function message(text = '') {
    $('notice').textContent = text;
    $('notice').hidden = !text;
  }

  // Render only the visible line numbers, even for long pasted documents.
  function editor(panel, doc, label) {
    const box = el('div', 'editor');
    const input = el('textarea');
    const gutter = el('div', 'gutter');
    gutter.setAttribute('aria-hidden', 'true');
    input.setAttribute('aria-label', label);
    input.placeholder = t('粘贴 Markdown ' + label + '…','Paste ' + label.toLowerCase() + ' Markdown…');
    input.setAttribute('autocapitalize', 'off');
    input.setAttribute('autocomplete', 'off');
    input.wrap = 'off';
    input.spellcheck = false;
    input.value = doc.text;
    box.append(gutter, input);
    panel.append(box);
    const view = {input, marks: new Map(), selected: null};
    let count = input.value.split('\n').length;
    function draw() {
      const style = getComputedStyle(input);
      const h = parseFloat(style.lineHeight), pad = parseFloat(style.paddingTop);
      const start = Math.max(0, Math.floor(input.scrollTop / h) - 1);
      const stop = Math.min(count, start + Math.ceil(input.clientHeight / h) + 3);
      box.style.setProperty('--gutter', Math.max(window.innerWidth < 900 ? 36 : 49, 18 + String(count).length * 8) + 'px');
      const nodes = [];
      for (let i = start; i < stop; i++) {
        const color = view.selected === i + 1 ? 'selected' : view.marks.get(i + 1);
        const row = el('div', 'line ' + (color || ''));
        row.style.top = (pad + i*h - input.scrollTop) + 'px';
        row.append(el('span', '', i + 1));
        nodes.push(row);
      }
      gutter.replaceChildren(...nodes);
    }
    view.draw = draw;
    input.addEventListener('scroll', draw);
    input.addEventListener('input', () => {
      previous.delete(false);
      forgetModel();
      doc.text = input.value;
      count = input.value.split('\n').length;
      if (textData.example) {
        textData.en.name = textData.zh.name = '';
        document.querySelectorAll('.panel-name small').forEach(e => e.remove());
      }
      textData.example = false;
      resetReport();
    });
    draw();
    return view;
  }

  function buildPanel(id, i) {
    const panel = $(id);
    const lang = langAt(i);
    const doc = data()[lang];
    const label = language(codeAt(i)) + t('',' ') + side(i);
    const head = el('div', 'panel-head');
    const info = el('div', 'panel-name');
    const pickerLang = el('select','langSelect');
    pickerLang.setAttribute('aria-label',side(i)+t('语言',' language'));
    for (const code of DocPair.languages) {
      const option = el('option','',language(code));
      option.value = code;
      option.selected = code === codeAt(i);
      pickerLang.append(option);
    }
    pickerLang.onchange = () => {
      const next = pickerLang.value;
      if (next === codeAt(1-i)) data().langs[langAt(1-i)]=codeAt(i);
      data().langs[lang]=next;
      forgetModel();
      redraw();
      if (isDir ? data().en && data().zh : textData[sourceSlot].text.trim()) run();
    };
    info.append(pickerLang, el('strong','',side(i)));
    if (!isDir && doc.name) {
      const name = el('small', '', doc.name);
      name.title = doc.name;
      info.append(name);
    }
    const picker = el('input');
    picker.hidden = true;
    picker.type = 'file';
    if (isDir) {
      picker.setAttribute('webkitdirectory', '');
      picker.multiple = true;
    } else picker.accept = '.md,.mdx,.markdown';
    const choose = el('button', 'bare pick');
    choose.append(icon('upload'), isDir ? t('选择目录','Browse') : t('导入文件','Import'));
    choose.setAttribute('aria-label', label + t('',' ') + (isDir ? t('选择目录','Browse') : t('导入文件','Import')));
    const tools = el('div','panelTools');
    if (!isDir && i === 1) {
      const copy = el('button','bare pick fileSave');
      const title = t('下载译文副本','Download translation');
      copy.setAttribute('aria-label',title);
      copy.title = title;
      copy.disabled = !doc.text;
      copy.append(icon('download'));
      copy.onclick = () => {
        const stem = doc.name ? doc.name.replace(/\.(md|mdx|markdown)$/i,'') : 'translation';
        const extension = doc.name.match(/\.(md|mdx|markdown)$/i)?.[0] || '.md';
        download(doc.text, stem + '.edited' + extension);
      };
      tools.append(copy);
    }
    tools.append(choose);
    head.append(info,tools,picker);
    panel.replaceChildren(head);
    choose.onclick = () => picker.click();
    picker.onchange = () => {
      const files = Array.from(picker.files);
      picker.value = '';
      if (files.length) importFiles(lang,files);
    };
    if (!isDir) return editor(panel, doc, label);
    const box = el('div','folderBox');
    const btn = el('button','folderPick');
    btn.append(icon('folder'), doc ? doc.name : t('选择' + label + '目录','Choose ' + label + ' folder'),
      el('small','',doc ? doc.map.size + t(' 个 Markdown 文件 · 点击替换',' Markdown files · Click to replace') : t('按相对路径自动配对','Match relative paths')));
    btn.onclick = choose.onclick;
    box.append(btn);
    panel.append(box);
    return null;
  }

  function busy(value) {
    pending = value;
    for (const e of document.querySelectorAll('.panel button, .panel textarea, .panel select, #meaningBtn, #deltaBtn, #statsBtn, #termsBtn, #aiBtn, #checkBtn, #swapBtn, #sampleBtn, #techBtn, #undoBtn, #localeBtn, #clearBtn, #textMode, #dirMode')) {
      e.disabled = value;
    }
  }

  function redraw() {
    generation++;
    $('textMode').setAttribute('aria-pressed',String(!isDir));
    $('dirMode').setAttribute('aria-pressed',String(isDir));
    views = sides.map(buildPanel);
    resetReport();
  }

  async function importFiles(lang, files) {
    if (pending) return;
    const token = ++generation;
    busy(true);
    message(t('正在本地读取文档…','Reading files locally…'));
    try {
      const docs = files.filter(f => /\.(md|mdx|markdown)$/i.test(f.name) &&
        !f.webkitRelativePath?.split('/').some(s => s === '.git' || s === 'node_modules'));
      if (!docs.length) throw Error(t('未找到 Markdown 文件。请选择 .md、.mdx 或 .markdown 文件。','Choose files ending in .md, .mdx or .markdown.'));
      if (isDir && !docs[0].webkitRelativePath) throw Error(t('当前浏览器无法读取目录结构，请用桌面浏览器或命令行版。','Use a desktop browser or the CLI for directory support.'));
      if (docs.length > 500 || docs.reduce((sum,f) => sum + f.size,0) > 12*MiB)
        throw Error(t('单侧文档总数超过 500 或大小超过 12 MiB，请改用命令行版。','One side exceeds 500 files or 12 MiB. Please use the CLI.'));
      const map = new Map();
      for (const file of docs) {
        if (file.size > MiB) throw Error(file.name + t(' 超过 1 MiB，请改用命令行版。',' exceeds 1 MiB. Please use the CLI.'));
        const rel = isDir ? file.webkitRelativePath.split('/').slice(1).join('/') : file.name;
        if (map.has(rel)) throw Error(t('检测到重复相对路径 ','Duplicate path ') + rel);
        const buf = await file.arrayBuffer();
        try {
          map.set(rel,new TextDecoder('utf-8',{fatal:true}).decode(buf).replace(/\r\n?/g,'\n'));
        } catch { throw Error(file.name + t(' 无法按 UTF-8 读取。请检查文件编码。',' must use UTF-8.')); }
      }
      if (token !== generation) return;
      remember();
      forgetModel();
      data().demoTerms = false;
      if (data().example) data()[other(lang)] = isDir ? null : {text:'',name:''};
      if (isDir) dirData[lang] = {name:docs[0].webkitRelativePath.split('/')[0], map};
      else textData[lang] = {name:docs[0].name, text:map.get(docs[0].name)};
      data().example = false;
      redraw();
    } catch (e) { message(e.message || t('未能读取文件。','Could not read a file.')); }
    finally { busy(false); refreshActions(); }
  }

  function sample(tech = false, meaning = false) {
    remember();
    sourceSlot = 'en';
    data().langs=defaults();
    data().demoTerms=meaning;
    forgetModel();
    for (const lang of ['en','zh']) {
      const map = new Map(DocPairSamples[lang]);
      if (isDir) dirData[lang] = {map, name:lang==='en'?'en':'zh-CN'};
      else textData[lang] = meaning ? {text:DocPairSamples.release[lang],name:lang+'.md'} : tech ? {text:DocPairSamples.review[lang],name:lang + '.md'}
        : {text:map.get('quickstart.md'), name:'quickstart.md'};
    }
    data().example = true;
    redraw();
    run();
  }

  function clear() {
    remember();
    forgetModel();
    data().demoTerms=false;
    if (isDir) dirData.en = dirData.zh = null;
    else for (const lang of ['en','zh']) textData[lang] = {text:'', name:''};
    data().example = false;
    redraw();
    views[0]?.input.focus();
  }

  function refreshActions() {
    $('sampleBtn').lastChild.textContent = isDir ? t('目录示例','Folder demo') : t('章节示例','Sections demo');
    $('techBtn').hidden = isDir;
    $('meaningBtn').hidden = isDir;
    $('termsBtn').dataset.count = terms().length || '';
    $('termsBtn').title = terms().length+t(' 个生效术语',' active terms');
    $('aiBtn').disabled=isDir || pending;
    $('aiBtn').title=isDir?t('请切换到文本对比','Switch to text mode'):'';
    $('footnote').textContent='';
    const copy = document.querySelector('.fileSave');
    if (copy) copy.disabled = !textData[other(sourceSlot)].text;
  }
  function resetReport() {
    refreshActions();
    $('search').value = '';
    message();
    result = null;
    filter = 'all';
    page = 0;
    $('sampleTag').hidden = !data().example;
    $('undoBtn').hidden = !previous.has(isDir);
    for (const v of views) if (v) {
      v.marks.clear();
      v.selected = null;
      v.draw();
    }
    renderReport();
  }

  function run() {
    if (pending) return;
    resetReport();
    const [left, right] = [data()[sourceSlot], data()[other(sourceSlot)]];
    let maps;
    if (isDir) {
      if (!left || !right) return message(t('请先分别选择原文和译文目录。','Select the source and target folders first.'));
      maps = [left.map,right.map];
    } else {
      if (!left.text.trim()) {
        views[0].input.focus();
        return message(t('请先粘贴或导入原文。','Paste or import a source document first.'));
      }
      if ([left,right].some(d => new Blob([d.text]).size > MiB)) return message(t('单篇文档超过 1 MiB，请改用命令行版。','Document exceeds 1 MiB. Please use the CLI.'));
      const file = left.name || right.name || 'document.md';
      maps = [left,right].map(d => new Map([[file,d.text]]));
    }
    try {
      result = DocPairBatch.compare(...maps, {sourceLang:codeAt(0),targetLang:codeAt(1),glossary:terms()});
      if (!isDir) {
        for (const item of modelRows) result.issues.push({...item,file:maps[0].keys().next().value});
        result.warnings += modelRows.length;
        result.issues.sort((a,b)=> (a.sourceLine||0)-(b.sourceLine||0));
      }
      track(result);
    } catch (e) { return message(t('检查未完成。','Could not complete the check. ') + e.message); }
    if (!isDir) {
      for (const it of result.issues) {
        if (it.sourceLine && views[0].marks.get(it.sourceLine) !== 'error') views[0].marks.set(it.sourceLine,it.level);
        if (it.targetLine && views[1].marks.get(it.targetLine) !== 'error') views[1].marks.set(it.targetLine,it.level);
      }
      views.forEach(v => v.draw());
    }
    renderReport();
  }

  function locationCell(i, line) {
    const node = el('span','location',side(i));
    node.append(el('b','',line ? 'L' + line : '—'));
    return node;
  }

  function showIssue(it, row) {
    if (isDir) {
      $('modalHeading').textContent = it.file;
      const body = $('modalBody');
      body.replaceChildren(el('p','',reasonFor(it)));
      if (it.evidence) body.append(el('code','',it.evidence));
      [it.sourceLine,it.targetLine].forEach((n,i) => {
        const content = data()[langAt(i)].map.get(it.file);
        body.append(el('h3','',side(i) + (n ? t(' · 第 ' + n + ' 行',' · Line ' + n) : '')));
        if (content == null) return body.append(el('p','',t('未找到对应文件。','No matching file.')));
        const lines = content.split('\n');
        const start = Math.max(0,(n||1)-3);
        const preview = lines.slice(start,start+6).map((text,j) => {
          const index = start+j+1;
          return (index === n ? '→ ' : '  ') + index + '  ' + text.slice(0,350);
        });
        body.append(el('pre','',preview.join('\n')));
      });
      $('dialog').showModal();
      return;
    }
    if (it.sourceQuote) {
      desk.proposal(it,reasonFor(it),rules[it.code][0],()=>{
        const {source,target}=pairText();
        const edited=DocPairWorkspace.apply(source,target,it);
        remember(true);
        textData[langAt(1)]={...textData[langAt(1)],text:edited};
        textData.example=false;
        // Unaffected proposals stay available after a one-line edit.
        modelRows=modelRows.filter(r=>{
          if (r.targetLine===it.targetLine) return false;
          try { DocPairWorkspace.apply(source,edited,r); return true; } catch { return false; }
        });
        redraw();
        run();
      }, ()=>locate(it,row));
      return;
    }
    locate(it,row);
  }

  function reasonFor(it) {
    return (english && it.reasonEn) || it.reason || rules[it.code][1];
  }

  function locate(it,row) {
    document.querySelectorAll('.row.current').forEach(e => e.classList.remove('current'));
    row.classList.add('current');
    const marked = [it.sourceLine,it.targetLine];
    views.forEach((v,i) => {
      v.selected = marked[i];
      if (v.selected) {
        const h = parseFloat(getComputedStyle(v.input).lineHeight);
        v.input.scrollTop = Math.max(0, (v.selected-1) * h - v.input.clientHeight / 3);
        v.input.scrollLeft = 0;
      }
      v.draw();
    });
    const target = marked[1] ? 1 : 0;
    const area = views[target].input;
    const lines = area.value.split('\n');
    const before = lines.slice(0,marked[target]-1);
    const start = before.length ? before.join('\n').length + 1 : 0;
    area.focus({preventScroll:true});
    area.setSelectionRange(start,start + (lines[marked[target]-1] || '').length);
    area.scrollIntoView({block:'nearest'});
  }

  function rowFor(item) {
    const row = el('button','row ' + item.level);
    const [label, hint] = rules[item.code];
    const badge = el('span','badge');
    badge.append(icon(item.level), label);
    const desc = el('span','desc');
    const title = [item.sourceTitle,item.targetTitle].filter(Boolean).join(' → ');
    const main = item.reason ? reasonFor(item) : title || (isDir ? item.file : t('文档正文','Document text'));
    desc.append(el('b','',main));
    if (item.sourceQuote) {
      desc.append(el('small','evidence',(item.model ? 'AI · ' : '') + item.sourceQuote + ' → ' + item.targetQuote));
      if (!isDir && item.suggestion) desc.append(el('small','editHint',t('查看修改建议','Review suggested edit')));
    } else if (item.evidence) desc.append(el('small','evidence',t('原文包含 ','Source contains ') + item.evidence));
    if (isDir && (title || item.sourceQuote)) desc.append(el('small','',item.file));
    row.title = main + '  ' + hint + (item.evidence ? '  ' + item.evidence : '');
    row.append(badge,desc,locationCell(0,item.sourceLine),locationCell(1,item.targetLine),icon('next'));
    row.onclick = () => showIssue(item, row);
    return row;
  }

  function renderReport() {
    const list = $('records');
    list.replaceChildren();
    $('filters').replaceChildren();
    $('pager').hidden = true;
    $('searchBox').hidden = !result?.issues.length || (!isDir && result.issues.length < 6);
    $('saveBtn').disabled = !result;
    $('footnote').textContent = isDir ? t('同名相对路径配对 · 点击结果查看上下文','Files match by relative path. Click a finding to preview it.') : t('点击结果定位或复核建议 · 本地规则只能识别部分语义风险','Select a finding to inspect a line or edit. Rules can miss changes in meaning.');
    if (!result) {
      $('summary').textContent = t('等待检查','Ready to check');
      list.append(el('div','empty', isDir ? t('选择两侧目录后点击“开始检查”。','Choose both folders, then click Check.') : t('编辑文档后点击“开始检查”，查看最新结果。','Click Check to review the edited documents.')));
      return;
    }
    const {files,paired,issues,errors,warnings} = result;
    const totals = t('已配对 ' + paired + ' / ' + files + ' 个文件，' + errors + ' 个错误，' + warnings + ' 项需复核。',
      paired + '/' + files + ' paired · ' + errors + (errors === 1 ? ' error' : ' errors') + ' · ' + warnings + (warnings === 1 ? ' warning' : ' warnings'));
    $('summary').textContent = totals;
    if (isDir) $('footnote').textContent = totals + t(' 点击结果查看上下文。',' Click a finding for context.');
    for (const [type,label,n] of [['all',t('全部','All'),issues.length],['error',t('错误','Errors'),errors],['warning',t('需复核','Warnings'),warnings]]) {
      const btn = el('button',type);
      if (type !== 'all') btn.append(el('span','dot'));
      btn.append(label + ' ' + n);
      btn.setAttribute('aria-pressed',String(filter === type));
      btn.onclick = () => { filter = type; page = 0; renderReport(); $('filters').querySelector('[aria-pressed=true]').focus({preventScroll:true}); };
      $('filters').append(btn);
    }
    const query = $('search').value.trim().toLowerCase();
    const shown = issues.filter(i => (filter === 'all' || filter === i.level) &&
      (!query || [i.file,i.sourceTitle,i.targetTitle,i.code,i.evidence,i.sourceQuote,i.targetQuote,i.reason,rules[i.code][0]]
        .some(s => s && s.toLowerCase().includes(query))));
    $('matches').textContent = shown.length + ' / ' + issues.length;
    if (!shown.length) {
      const empty = el('div','empty');
      empty.append(icon('ok'),issues.length ? t('此分类没有结果。','No matching findings.') : t('未发现明显漏译。建议再人工核对关键信息。','No obvious omissions. Double-check critical details by hand.'));
      list.append(empty);
      return;
    }
    list.append(...shown.slice(page*pageSize,(page+1)*pageSize).map(rowFor));
    if (shown.length > pageSize) {
      $('pager').hidden = false;
      $('page').textContent = (page + 1) + ' / ' + Math.ceil(shown.length/pageSize);
      $('prev').disabled = page === 0;
      $('nextPage').disabled = (page+1)*pageSize >= shown.length;
    }
  }

  function save() {
    if (!result) return;
    // Escape each user-supplied table cell before writing Markdown.
    const safe = text => String(text).replace(/[\r\n]/g,' ').replace(/&/g,'&amp;')
      .replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/[\\|*_~\x60\[\]!]/g,'\\$&');
    const line = n => n || '—';
    const {issues} = result;
    const rows = ['# DocPair · ' + language(codeAt(0)) + ' → ' + language(codeAt(1)) + t(' 检查结果',' findings'),'',
      (data().example ? t('示例数据。','Sample. ') : '') + $('summary').textContent,'',
      t('规则检查只定位可疑之处，不能保证译文完整。','Automated checks can miss changes in meaning.'),''];
    if (!isDir) rows.push(side(0) + ' ' + safe(textData[sourceSlot].name || t('粘贴文本','Pasted text')) + ' → ' + side(1) + ' ' + safe(textData[other(sourceSlot)].name || t('粘贴文本','Pasted text')),'');
    if (issues.length) rows.push(t('| 文件 | 级别 | 类型 | 原文行 | 译文行 | 原文标题 | 译文标题 | 匹配标记 |',
      '| File | Severity | Type | Source line | Target line | Source heading | Target heading | Evidence |'),
      '| --- | --- | --- | ---: | ---: | --- | --- | --- |');
    for (const it of issues) {
      rows.push('| ' + [it.file,it.level === 'error' ? t('错误','Errors'):t('需复核','Warnings'),rules[it.code][0],line(it.sourceLine),
        line(it.targetLine),it.sourceTitle,it.targetTitle,it.evidence || it.sourceQuote || ''].map(safe).join(' | ') + ' |');
    }
    for (const it of issues.filter(i=>i.sourceQuote)) {
      rows.push('', '### ' + safe(it.file) + ' · L' + it.targetLine + ' · ' + safe(it.model || 'DocPair'), '',
        safe(reasonFor(it)), '', safe(it.sourceQuote)+' → '+safe(it.targetQuote));
      if (it.suggestion) rows.push('',t('建议改为 ','Suggested edit ')+safe(it.suggestion));
    }
    download(rows.join('\n') + '\n', 'docpair-report.md');
  }

  function download(content, fileName) {
    const url = URL.createObjectURL(new Blob([content],{type:fileName.endsWith('.json')?'application/json':'text/markdown;charset=utf-8'}));
    const a = el('a');
    a.href = url;
    a.download = fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url),2000);
  }

  function switchMode(dir) {
    if (dir === isDir) return;
    forgetModel();
    isDir = dir;
    redraw();
    if (data()[langAt(0)] && (isDir ? data()[langAt(1)] : data()[langAt(0)].text.trim())) run();
  }
  $('textMode').onclick = () => switchMode(false);
  $('dirMode').onclick = () => switchMode(true);
  $('sampleBtn').onclick = () => sample(false);
  $('meaningBtn').onclick = () => sample(false,true);
  $('techBtn').onclick = () => sample(true);
  $('search').oninput = () => {page = 0; renderReport();};
  function localize() {
    setDocPairLocale(english);
    rules = allRules();
    $('localeBtn').textContent = t('English','中文');
    $('localeBtn').lang = t('en','zh-CN');
  }
  $('localeBtn').onclick = () => {
    const rerun = !!result;
    english = !english;
    localize();
    desk.refresh();
    updates.refresh();
    redraw();
    if (rerun) run();
  };
  $('undoBtn').onclick = undo;
  $('clearBtn').onclick = clear;
  $('swapBtn').onclick = () => {
    forgetModel();
    sourceSlot = other(sourceSlot);
    redraw();
    if (isDir ? dirData.en && dirData.zh : textData[sourceSlot].text.trim()) run();
  };
  $('helpBtn').onclick = () => {
    $('modalHeading').textContent = t('使用说明','Help');
    $('modalBody').replaceChildren($(english?'instructionsEn':'instructions').content.cloneNode(true));
    $('dialog').showModal();
  };
  $('closeBtn').onclick = () => $('dialog').close();
  $('checkBtn').onclick = run;
  $('saveBtn').onclick = save;
  $('prev').onclick = () => { page--; renderReport(); $('reportTitle').scrollIntoView(); };
  $('nextPage').onclick = () => { page++; renderReport(); $('reportTitle').scrollIntoView(); };
  if (/Mac|iPad|iPhone/.test(navigator.platform)) $('shortcut').textContent = '⌘ ↵';
  window.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !$('dialog').open && !$('editorArea').hidden) { e.preventDefault(); run(); }
  });
  window.addEventListener('resize', () => views.forEach(v => v?.draw()));
  const desk = createDocPairDesk({$,el,t,download,terms,direction,pairText,
    useTerms: (rows)=>{ dictionaries.set(direction(),rows); redraw(); if(isDir ? data().en && data().zh : textData[sourceSlot].text.trim()) run(); },
    useModel: (rows)=>{ modelRows=rows; run(); message(t('已验证模型结果，共 '+rows.length+' 条建议。','Verified '+rows.length+' model recommendations.')); },
    showEditor: ()=>{views.forEach(v=>v?.draw());}
  });
  const updates=createDocPairDeltaView({$,el,icon,t,download});
  localize();
  sample(false,true);
  if (location.hash !== '#review') updates.open();
})();
