'use strict';
/* Browser-only controls. No fetch, external resources or persistent storage. */
globalThis.createDocPairDesk = function({$,el,t,download,terms,direction,pairText,useTerms,useModel,showEditor}) {
  const {glossary,importReview,summarize,historyRow} = DocPairWorkspace;
  const modal = $('dialog'), body = $('modalBody'), board = $('dashboard');
  let current, currentExample, history = [], projectIndex = -1, filesPage = 0;
  let sync = summarize(DocPairSamples.sync), sample = true;
  const stateText = key => ({
    stale:t('译文过期','Stale'),review:t('两侧变更','Both edited'),unchanged:t('未变更','Unchanged'),
    missing:t('缺少译文','Missing'),orphan:t('仅有译文','Target only'),untracked:t('无快照','Untracked'),
    updated:t('译文已改','Target edited'),added:t('新增配对','Added'),deleted:t('两侧删除','Deleted')
  }[key]);

  function button(title, action, cls='subtle') {
    const b=el('button',cls,title);
    b.type='button';
    b.onclick=action;
    return b;
  }
  const group = (...elements) => {
    const node = el('div','cluster flexRow');
    node.append(...elements);
    return node;
  };
  function open(title) {
    $('modalHeading').textContent=title;
    body.replaceChildren();
    if (!modal.open) modal.showModal();
    modal.scrollTop=0;
  }
  function problem(error) {
    const section=modal.open ? body : board;
    section.querySelector('.failure')?.remove();
    const message=el('p','failure',t('操作未完成。','Could not complete this action. ')+error.message);
    message.setAttribute('role','alert');
    section.prepend(message);
    message.scrollIntoView({block:'nearest'});
  }
  function readJSON(title, onRead, limit=2e6) {
    const picker=el('input');
    picker.type='file';
    picker.accept='.json,application/json';
    picker.onchange=async ()=>{
      const file=picker.files?.[0];
      if (!file) return;
      try {
        if (file.size>limit) throw Error(t('报告太大，请缩小范围。','File too large.'));
        const text=await file.text();
        let data;
        try { data=JSON.parse(text.replace(/^\uFEFF/,'')); }
        catch { throw Error(t('请使用有效的 JSON。','Expected valid JSON.')); }
        await onRead(data);
      } catch(e) { problem(e); }
    };
    return button(title,()=>picker.click());
  }
  function file(data,name) {
    download(JSON.stringify(data,null,2)+'\n',name);
  }
  function proposal(item, reason, title, accept, locate) {
    open((item.model?'AI · ':'')+title);
    body.append(el('p','',reason));
    if (item.model) body.append(el('small','',item.model+t(' · 请独立核对含义',' · Verify the meaning yourself')));
    const line=(label,value,cls='')=>body.append(el('h3','',label),el('pre',cls,value));
    line(t('原文','Source')+' · L'+item.sourceLine,item.sourceQuote);
    line(t('当前译文','Current translation')+' · L'+item.targetLine,item.targetQuote,item.suggestion?'old':'');
    const jump=button(t('定位到译文','Go to text'),()=>{modal.close();locate();});
    if (!item.suggestion) {
      body.append(jump);
      return;
    }
    line(t('建议译文','Proposed edit'),item.suggestion,'new');
    body.append(el('p','muted',t('只替换上面标出的片段。采纳后会重新检查，可撤销或下载副本。','Only the quoted text will change. Review the result and download a copy or undo.')));
    body.append(group(jump,button(t('采纳并复查','Apply and recheck'),()=>{
      try {accept(); modal.close();} catch(e){problem(e);}
    },'primary')));
  }
  function termsPanel() {
    const name=direction();
    const list=el('div','termList');
    open(t('项目术语表','Project glossary')+' · '+name.toUpperCase().replace('-',' → '));
    body.append(el('p','',t('每行填写一个原词和期望译法。按语言方向生效，仅保留到关页。','Enter one preferred translation per row. Changes apply to this direction until you close the page.')));
    function add(v={}) {
      if(list.children.length>=200) return problem(Error(t('最多 200 条。','Limit of 200 terms.')));
      const row=el('div','term');
      for(const key of ['source','target']) {
        const input=el('input');
        input.type='text';input.maxLength=120;
        input.placeholder=key==='source'?t('原词','Source term'):t('指定译法','Translation');
        input.setAttribute('aria-label',input.placeholder);
        input.value=v[key]||'';
        row.append(input);
      }
      row.append(button(t('移除','Remove'),()=>row.remove(),'bare'));
      list.append(row);
    }
    const load=rows=>{list.replaceChildren();rows.forEach(add);if(!rows.length)add();};
    load(terms());
    const read=()=>glossary([...list.children].map(row=>({
      source:row.children[0].value,target:row.children[1].value
    })).filter(r=>r.source.trim()||r.target.trim()));
    const commit=()=>{try { useTerms(read());modal.close(); } catch(e){problem(e);} };
    body.append(list,group(button(t('+ 添加术语','+ Add term'),()=>add()),
      readJSON(t('导入 JSON','Import JSON'),v=>load(glossary(v)),160000),
      button(t('导出','Export'),()=>{try{file(read(),'glossary-'+name+'.json');}catch(e){problem(e);}}),
      button(t('应用并复查','Save and check'),commit,'primary')));
  }
  function modelPanel() {
    const {source,target,from,to}=pairText();
    open(t('导入模型审查','Import model review'));
    body.append(el('p','',t('网页保持离线。请在项目根目录用命令行审查一对已获授权的文件，再将结果导回这里。','The page stays offline. Review two authorized files with the CLI from the project root, then import the result.')));
    const cmd='node bin/semantic.js source.md target.md --from '+from+' --to '+to;
    body.append(el('h3','',t('1　离线预估费用','1　Preview cost offline')),el('pre','',cmd),
      el('h3','',t('2　确认权限和费用后运行','2　Run only with permission to spend')),
      el('p','',t('第二条命令会把两篇文档发送给 OpenAI，可能收费。请替换文件路径。API 密钥只在终端环境中设置，费用上限为本地估算。','The second command sends both documents to OpenAI and may incur charges. Replace the paths. Use the terminal environment for the API key. The limit is a local estimate.')),
      el('pre','',cmd+' --live --max-usd 0.05 > semantic-results.json'),
      el('h3','',t('3　核对版本并导入','3　Match the files and import')),
      el('p','',t('在编辑器中打开同一对文件。工具会验证语言、内容摘要、引文及行号，随后让你逐条复核。','Open the same two files in the editor. DocPair checks languages, hashes, exact quotes and line numbers before showing proposed edits.')));
    const importData=async report=>{
      const rows=await importReview(report,source,target,from,to);
      const now=pairText();
      if (!modal.open || !pick.isConnected || now.source!==source || now.target!==target || now.from!==from || now.to!==to) {
        throw Error(t('请用最新文档重新导入。','Reopen the report using the current files.'));
      }
      useModel(rows);
      modal.close();
    };
    const pick=readJSON(t('选择审查报告','Select review JSON'),importData);
    const paste=el('details','pasteBox');
    const input=el('textarea');
    input.rows=5;
    input.spellcheck=false;
    input.autocomplete='off';
    input.placeholder=t('仅粘贴审查报告 JSON，不要输入密钥。','Paste report JSON only. Never enter a key.');
    input.setAttribute('aria-label',input.placeholder);
    paste.append(el('summary','',t('或粘贴报告 JSON','Or paste report JSON')),input,
      button(t('验证并导入','Verify and import'),async()=>{
        try {
          if (input.value.length>2e6) throw Error('Report too large.');
          await importData(JSON.parse(input.value));
        } catch(e) { problem(e instanceof SyntaxError ? Error('Invalid JSON.') : e); }
      }));
    body.append(pick,paste);
  }

  function switchView(on) {
    $('deltaArea').hidden=true;
    $('deltaBtn').setAttribute('aria-pressed','false');
    $('footnote').hidden=on;
    $('editorArea').hidden=on;
    board.hidden=!on;
    $('statsBtn').setAttribute('aria-pressed',String(on));
    $('reviewBtn').setAttribute('aria-pressed',String(!on));
    $('termsBtn').hidden=$('aiBtn').hidden=on;
    if(on) refresh();
    else showEditor();
  }
  const fraction = v=>v.sources ? Math.round(v.paired/v.sources*100)+'%' : '—';
  function record(stats) {
    history=[...history,historyRow({...stats,time:Date.now()})].slice(-60);
    refresh();
  }
  function statsPanel(stats) {
    const grid=el('div','totals');
    for(const [title,value,caption] of [
      [t('文件配对率','Pair coverage'),fraction(stats),stats.paired+' / '+stats.sources+t(' 份原文',' sources')],
      [t('过期译文','Stale'),stats.stale,t('原文已改，译文未动','Only source changed')],
      [t('错误','Errors'),stats.errors,t('包含未同步文件','Includes stale files')],
      [t('需复核','Warnings'),stats.warnings,t('建议逐项核对','Inspect individually')]
    ]) {
      const box=el('div','metric');
      box.append(el('span','',title),el('strong','',value),el('small','',caption)); grid.append(box);
    }
    return grid;
  }
  function drawHistory() {
    const pane=el('section','block');
    pane.append(group(el('h2','',t('本地检查历史','Local history')),
      button(t('导出记录','Export counts'),()=>file({schema:'docpair-history/v1',history},'docpair-history.json')),
      readJSON(t('导入记录','Load counts'),data=>{
        if(data?.schema!=='docpair-history/v1'||!Array.isArray(data.history)||data.history.length>60) throw Error('Invalid history.');
        history=[...history,...data.history.map(historyRow)].sort((a,b)=>a.time-b.time).slice(-60);
        refresh();
      })));
    if (current && !currentExample) pane.append(group(el('span','',t('编辑器最近一次','Latest editor run')+
      ' · '+current.paired+'/'+current.sources+' · '+current.errors+t(' 错误',' errors')+' · '+current.warnings+t(' 警告',' warnings')),
      button(t('记录这次审查','Save editor counts'),()=>record(current))));
    pane.append(el('p','muted',t('仅记录手动保存的数量和时间，最多 60 次。关页即清空，请提前导出。比较时请选择相同文档范围。','Keep up to 60 manual snapshots of counts and times only. Export before closing. Compare runs of the same scope.')));
    if (history.length) {
      for (const row of history.slice().reverse()) {
        const entry=el('div','historyRow');
        const track=el('div','track'),bar=el('div');
        bar.style.width=row.sources?fraction(row):'0%';track.append(bar);
        entry.append(el('span','',new Date(row.time).toLocaleString()),track,el('b','',fraction(row)),
          el('span','',row.paired+'/'+row.sources+' · '+row.errors+t(' 错误',' errors')+' · '+row.warnings+t(' 警告',' warnings')));
        pane.append(entry);
      }
    }
    board.append(pane);
  }
  function refresh() {
    if(board.hidden) return;
    const lead=el('div','intro');
    const desc=el('div');
    desc.append(el('h1','',t('项目概览','Project overview')),
      el('p','',sample?t('正在查看内置的双项目示例。导入同步报告以查看自己的数据。','Two sample projects. Import a sync report for your own numbers.'):t('根据导入的同步报告汇总。配对率只反映文件是否存在。','Based on the imported report. Coverage only measures file presence.')));
    const buttons=group(readJSON(t('导入同步报告','Load sync report'),data=>{
      sync=summarize(data); sample=false; projectIndex=-1;filesPage=0;refresh();
    },12*1024*1024));
    if(!sample) buttons.append(button(t('记录汇总','Save totals'),()=>record(sync),'primary'),
      button(t('查看示例','Load sample'),()=>{sync=summarize(DocPairSamples.sync);sample=true;projectIndex=-1;filesPage=0;refresh();}));
    lead.append(desc,buttons);
    board.replaceChildren(lead, statsPanel(sync));
    const panel=el('section','block');
    const project=el('select','choice');
    project.setAttribute('aria-label',t('筛选项目','Project filter'));
    [t('全部项目','All projects'),...sync.projects.map(p=>p.name)].forEach((name,i)=>{
      const option=el('option','',name);option.value=i-1;option.selected=i-1===projectIndex;project.append(option);
    });
    project.onchange=()=>{projectIndex=Number(project.value);filesPage=0;refresh();};
    panel.append(group(el('h2','',t('文件变更','File changes')),project));
    const rows=sync.projects.flatMap((p,i)=>projectIndex<0||projectIndex===i ?
      p.rows.map(row=>({...row,project:p.name})) : []);
    const priority=['stale','missing','review','orphan','added','updated','deleted','untracked','unchanged'];
    rows.sort((a,b)=>priority.indexOf(a.status)-priority.indexOf(b.status));
    const table=el('div','fileList');
    for (const row of rows.slice(filesPage*20,filesPage*20+20)) {
      const cell=el('div','changeRow');
      cell.append(el('span','state '+row.status,stateText(row.status)),el('span','',row.project),
        el('code','',row.file),el('span','',row.issues.map(i=>i.code+(i.targetLine?' · L'+i.targetLine:'')).join(' / ')||'—'));
      table.append(cell);
    }
    panel.append(table);
    if(rows.length>20) {
      const prev=button(t('上一页','Back'),()=>{filesPage--;refresh();});
      const next=button(t('下一页','Next'),()=>{filesPage++;refresh();});
      prev.disabled=filesPage===0; next.disabled=(filesPage+1)*20>=rows.length;
      panel.append(group(prev,el('span','',(filesPage+1)+' / '+Math.ceil(rows.length/20)),next));
    }
    const instructions=el('details');
    instructions.append(el('summary','',t('如何生成同步报告？','How to generate a sync report')),
      el('p','muted',t('在项目根目录运行。示例含预期的未同步问题，退出码为 1。替换项目配置和已审核快照即可检查自己的项目。','Run from the project root. This example intentionally exits 1. Use your project config and reviewed snapshot for your own run.')),
      el('pre','','node bin/sync.js check --config examples/sync/projects.json --snapshot examples/sync/reviewed.json --format json > sync-report.json'));
    panel.append(instructions);
    board.append(panel);drawHistory();
  }
  $('termsBtn').onclick=termsPanel;
  $('aiBtn').onclick=modelPanel;
  $('reviewBtn').onclick=()=>switchView(false);
  $('statsBtn').onclick=()=>switchView(true);
  return {refresh,proposal,track:(summary,example)=>{current=summary;currentExample=example;}};
};
