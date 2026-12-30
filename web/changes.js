'use strict';
// Browser-only review. Keep all edits in memory until an explicit download.
globalThis.createDocPairDeltaView = function({$,el,icon,t,download}) {
  const area=$('deltaArea'), sample=DocPairSamples.delta;
  const button=(label,fn,cls='subtle',glyph)=>{
    const btn=el('button',cls,label);
    btn.type='button';btn.onclick=fn;
    if(glyph) btn.prepend(icon(glyph));
    return btn;
  };
  const names={en:'English',zh:'中文',ja:'日本語',fr:'Français',de:'Deutsch',es:'Español'};
  const defaults=()=>({before:sample.before,after:sample.after,target:sample.target,sourceLang:'en',targetLang:'zh'});
  // The extra note before the first translation deliberately shifts its line.
  const offsetDemo={
    before:'# Delivery\n\nRun `task sync` every 20 minutes.\n\n## Cleanup\n\nKeep logs for 15 days.\n',
    after:'# Delivery\n\nRun `task sync` every 25 minutes.\n\n## Cleanup\n\nKeep logs for 35 days.\n',
    target:'# 交付\n\n译者注，首次操作前请备份。\n\n每隔 20 分钟运行 `task sync`。\n\n## 清理\n\n日志保留 15 天。\n',
    sourceLang:'en',targetLang:'zh'
  };
  const enhanced=!!globalThis.DocPairOffline;
  const domainDemo={
    before:'# Field notes\n\nThe farmer cuts away the branches damaged in winter.\n\nWild bees carry pollen between the apple trees.',
    after:'# Field notes\n\nThe farmer cuts away the branches damaged in winter.\n\nFlowers on weak branches are thinned out by hand.\n\nWild bees carry pollen between the apple trees.',
    target:'# 果园观察\n\n本译文以较早的版本为底本。\n\n果农剪去越冬时受损的枝条。\n\n野蜂在苹果树之间传粉。',
    sourceLang:'en',targetLang:'zh'
  };
  const semanticDemo={
    before:'# Operations\n\n## Restore\n\nBack up the database.\n\nRestart the server.\n\n## Release\n\nCreate a backup.\n\nClose the application.\n',
    after:'# Operations\n\n## Restore\n\nBack up the database.\n\nVerify the integrity of the archive.\n\nRestart the server.\n\n## Release\n\nCreate a backup.\n\nSave the configuration file.\n\nClose the application.\n',
    target:'# 操作\n\n## 恢复\n\n本节适用于维护人员。\n\n先给数据库做备份。\n\n重新启动服务器。\n\n## 发布\n\n创建备份，并保存配置文件。\n\n关闭应用程序。\n',
    sourceLang:'en',targetLang:'zh'
  };
  const insertionDemo={
    before:'# Delivery {#delivery}\n\nRun `init`.\n\nRun `deploy`.\n\n## Archive {#archive}\n\nKeep logs.\n\n## Cleanup {#clean}\n\nRun `clean`.\n',
    after:'# Delivery {#delivery}\n\nRun `init`.\n\nVerify `checksum` before release.\n\nRun `deploy`.\n\n## Retention {#retain}\n\nKeep the audit log.\n\n## Cleanup {#clean}\n\nRun `clean`.\n\nUse `dry-run` first.\n',
    target:'# 交付 {#delivery}\n\n译者注，执行前请备份。\n\n运行 `init`。\n\n运行 `deploy`。\n\n## 归档 {#archive}\n\n保留日志。\n\n## 清理 {#clean}\n\n运行 `clean`。\n\n请先使用 `dry-run`。\n',
    sourceLang:'en',targetLang:'zh'
  };
  const inputs=new Map();
  let input=defaults(), file='examples/delta/current.zh.md', example=true, pending=false, dirty=false;
  let session,notice,results,preview,index=0,filter="all",generation=0;
  const drafts=new Map(),approved=new Set(),imported=new Set();
  function alert(text='') { notice.textContent=text;notice.hidden=!text; }
  function reset() {
    generation++;dirty=false;session=null;index=0;filter="all";drafts.clear();approved.clear();imported.clear();
    results.replaceChildren();alert();
  }
  function edit(key,value) {
    if(example) file='translation.md';
    example=false;input[key]=value;reset();
    alert(t('输入有变动，请重新比较版本。','Inputs changed. Compare the versions again.'));
  }
  async function compare(useModel=false) {
    if(session && (dirty||approved.size||imported.size) &&
      !confirm(t('重新比较会清除本次建议和采纳记录，继续吗？','Recompare and clear drafts and approvals?'))) return;
    reset();
    try {
      if(!input.after.trim() || !input.before.trim() ||
          [input.before,input.after,input.target].some(s=>new TextEncoder().encode(s).length>1048576)) throw Error();
      if(useModel===true && enhanced) {
        if(![input.sourceLang,input.targetLang].sort().join().match(/^en,zh$/)){
          alert(t('本地模型仅支持英中和中英两个方向。','The local model supports English ↔ Chinese only.'));return;
        }
        const key=generation;
        alert(t('正在本机校验并加载 MiniLM 模型…','Verifying and loading MiniLM locally…'));
        try {
          await new Promise(resolve=>setTimeout(resolve,30));
          const encoder=await globalThis.DocPairOffline.load();
          if(key!==generation) return;
          const candidate=await DocPairRevision.prepareLocal(input,encoder,async n=>{
            if(key!==generation) throw Error('Inputs changed.');
            if(n%5===0){
              alert(t('正在本地比较句意，已处理 '+n+' 段…','Comparing locally · '+n+' passages…'));
              await new Promise(resolve=>setTimeout(resolve,0));
            }
          });
          if(key!==generation) return;
          session=candidate;
          alert();
        }catch{
          if(key===generation) alert(t('本地模型未完成比较。请用支持 WebAssembly 的现代浏览器打开完整增强版，或选择轻量比较。','Local comparison failed. Open the complete file in a WebAssembly browser or choose Quick compare.'));
          return;
        }
      }else session=DocPairRevision.prepare(input);
      if(example==='insert') drafts.set('d1','发布前请验证 `checksum`。');
      else if(example==='offset') drafts.set('d2','日志保留 35 天。');
      else if(example===true) for(const row of sample.suggestions) drafts.set(row.id,row.translation);
      review();
    } catch {
      alert(t('请填写两版原文，选择不同的语言。每份文档最多 1 MiB，过长的章节请拆分。',
        'Provide both source versions and choose different languages. Split very long sections. Limit each file to 1 MiB.'));
    }
  }
  function select(key,title) {
    const node=el('select','langSelect');
    node.setAttribute('aria-label',title);
    for(const [value,name] of Object.entries(names)) {
      const o=el('option','',name);o.value=value;node.append(o);
    }
    node.value=input[key];node.onchange=()=>edit(key,node.value);
    return node;
  }
  function choose(key,buttonEl) {
    const picker=el('input'),report=key==='json';
    const original=generation;
    picker.type='file';picker.accept=report?'.json':'.md,.mdx,.markdown';
    picker.onchange=async()=>{
      const selected=picker.files[0];
      if(!selected||generation!==original||pending) return;
      buttonEl.disabled=true;pending=true;
      try {
        if(selected.size>(report?8:1)*1024*1024 || !(report?/\.json$/i:/\.(md|mdx|markdown)$/i).test(selected.name)) throw Error();
        const value=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(await selected.arrayBuffer());
        if(generation!==original || value.includes('\0')) throw Error();
        if(report) {
          const rows=await session.readReport(JSON.parse(value.replace(/^\uFEFF/,'')));
          if(!rows||generation!==original) throw Error();
          for(const row of rows) {
            drafts.set(row.id,row.translation);approved.delete(row.id);imported.add(row.id);
          }
          filter="draft";index=0;example=false;review();
          alert(t('已校验并导入 '+rows.length+' 条建议，请逐条核对。','Imported '+rows.length+' checked drafts. Review each one.'));
        } else {
          edit(key,value);
          if(key==='target') file=selected.name;
          render();alert(t('已读取 ','Loaded ')+selected.name);
        }
      } catch {
        if(generation===original) alert(report?
          t('无法导入。请核对三份文档、语言和拟稿报告。仅接受有有效建议的 CLI 联网结果。','Check all three inputs, language direction and the completed CLI draft report.'):
          t('请输入不超过 1 MiB 的 UTF-8 Markdown 文件。','Choose a UTF-8 Markdown file up to 1 MiB.'));
      } finally { pending=false;buttonEl.disabled=false; }
    };
    picker.click();
  }
  function render() {
    area.replaceChildren();
    const intro=el('div','intro'),text=el('div'),dir=el('div','dvTools');
    text.append(el('h1','',t('同步变更段落','Update changed paragraphs')),
      el('p','',t('比较两版原文，核对现译。只有你确认的修改会进入补丁。','Compare source revisions with the translation. Only approved edits enter the patch.')));
    dir.append(select('sourceLang',t('原文语言','Source language')),el('span','','→'),select('targetLang',t('译文语言','Translation language')));
    intro.append(text,dir);
    const trio=el('div','dvTrio');
    for(const [key,title] of [['before',t('上次原文','Previous source')],['after',t('新版原文','New source')],['target',t('当前译文','Current translation')]]) {
      const card=el('div','dvInput'),head=el('div','dvTools'),box=el('textarea');
      const pick=button(t('打开','Open'),()=>choose(key,pick),'bare','folder');
      inputs.set(key,box);box.spellcheck=false;box.value=input[key];box.placeholder=t('粘贴 Markdown…','Paste Markdown…');
      box.setAttribute('aria-label',title);box.oninput=()=>edit(key,box.value);
      head.append(icon('doc'),el('strong','',title),pick);card.append(head,box);trio.append(card);
    }
    const tools=el('div','dvTools dvActions');
    const replace=demo=>{
      if((dirty || approved.size || (!example && (input.before||input.after||input.target))) &&
        !confirm(t('替换三份输入并清除未导出的建议？','Replace all inputs and clear unsaved drafts?'))) return;
      reset();example=demo;input=demo==='domain'?{...domainDemo}:demo==='semantic'?{...semanticDemo}:demo==='insert'?{...insertionDemo}:demo==='offset'?{...offsetDemo}:demo?defaults():{...input,before:'',after:'',target:''};
      file=demo==='domain'?'docs/zh/orchard.md':demo==='semantic'?'docs/zh/operations.md':demo==='insert'?'docs/zh/release.md':demo==='offset'?'docs/zh/delivery.md':demo?'examples/delta/current.zh.md':'translation.md';render();if(demo) return compare(demo==='domain');
    };
    if(enhanced){
      const info=el('div','dvModel');
      const message=el('div');
      message.append(el('strong','',t('跨领域语义定位','Cross-domain placement')),
        el('p','',t('MiniLM 在本机运行，核对新增段落两侧的句意。模型建议仅供复核。','MiniLM compares the surrounding passages on this device. Model results are read-only.')));
      info.append(message,button(t('试用果园示例','Try the orchard example'),()=>replace('domain'),'subtle','sample'),
        button(t('本地语义定位','Find gaps locally'),()=>compare(true),'primary','scan'));
      area.append(intro,info);
    }
    tools.append(button(t('载入示例','Example'),()=>replace(true),'bare','sample'),
      button(t('语义示例','Semantic example'),()=>replace('semantic'),'bare','sample'),
      button(t('新增示例','Insertion example'),()=>replace('insert'),'bare','sample'),
      button(t('错位示例','Shifted example'),()=>replace('offset'),'bare','swap'),
      button(t('清空','Clear'),()=>replace(false),'bare','erase'),
      el('span','dvInfo',example==='domain'?t('英中示例 · 果园管理','English–Chinese · Orchard care'):example==='semantic'?t('本地概念匹配 · 只读','Local concept matching · Read only'):example?t('示例建议为手写内容','Handwritten example drafts'):t('本地处理 · 无网络请求','Local only · No network')),
      button(enhanced?t('轻量比较','Quick compare'):t('比较版本','Compare versions'),()=>compare(false),enhanced?'subtle':'primary','scan'));
    notice=el('p','dvNote');notice.setAttribute('role','status');notice.hidden=true;
    results=el('div','dvResults');if(!enhanced) area.append(intro);area.append(trio,tools,notice,results);
    if(session) review();
  }
  function proposal(change) {
    const card=el('article','dvCard '+change.kind);
    const {id,location}=change;
    const basis={
      anchor:t('章节锚点','Heading anchor'),structure:t('结构对应','Matching structure'),
      literal:t('技术标记','Shared marker'),neighbors:t('相邻段落','Neighboring paragraphs'),
      exact:t('内容相同','Exact text'),position:t('原有位置','Position'),
      insertion:t('相邻参照','Insertion reference'),gap:t('段间空隙','Paragraph gap'),
      section:t('章节边界','Section boundary'),relative:t('上下文指向','Relative reference'),
      history:t('历史边界','Historical boundary'),embedding:t('跨语言句向量','Multilingual embedding'),
      semantic:t('语义匹配','Semantic match'),context:t('上下文核对','Context check'),
      existing:t('疑似已有','Possibly present'),range:t('复核范围','Review range')
    };
    const types={added:t('新增','Added'),modified:t('修改','Modified'),deleted:t('删除','Removed')};
    const heading=el('div','dvTools');
    heading.append(el('span','dvTag',types[change.kind]),el('strong','',change.section||t('正文','Body')));
    const line=change.sourceLine?'L'+change.sourceLine:'−L'+change.beforeLine;
    const side=location?.side||change.placement;
    const relative=side==='before'?t(' 前',' before'):side==='after'?t(' 后',' after'):'';
    if(location){
      const confidence=location.confidence==='high'?t('强','strong'):t('中','moderate');
      const evidence=el('span','dvEvidence', (basis[location.method]||basis.position)+' · '+confidence);
      evidence.title=t('证据强度只表示位置的可靠性。请另行判断译文是否已经更新。','Location evidence only. Check separately whether the translation needs updating.');
      const jump=button(t('译文 L','Target L')+location.line+(location.endLine>location.line?'–L'+location.endLine:'')+relative,()=>{
        const box=inputs.get('target');
        const parts=box.value.split('\n'),at=location.line-1;
        const start=parts.slice(0,at).reduce((n,v)=>n+v.length+1,0);
        const selected=parts.slice(at,location.endLine||location.line).join('\n');
        box.focus();box.setSelectionRange(start,start+selected.length);
        if (box.scrollHeight>box.clientHeight && parts.length>1) {
          box.scrollTop=Math.max(0,box.scrollHeight*at/parts.length-box.clientHeight/4);
        }
        box.scrollIntoView({block:'center'});
      },'dvJump');
      heading.append(evidence,el('span','dvID',id+' · '+line+' →'),jump);
    }else{
      heading.append(el('span','dvID',id+' · '+line+' · '+t('未定位','Unlocated')));
    }
    const lines=el('div','dvCompare');
    for(const [label,value] of [[t('上次原文','Before'),change.beforeText],[t('新版原文','After'),change.sourceText],[location?.method==='existing'?t('可能对应的现译','Possible match'):location?.endLine?t('范围起始行','Start of range'):change.kind==='added'?t('插入参照','Reference'):t('当前译文','Current'),change.targetText||(location&&change.kind==='added'?(inputs.get('target').value.split('\n')[location.line-1]||''):'')]]) {
      const item=el('div');item.append(el('small','',label),el('p','',value||'—'));lines.append(item);
    }
    card.append(heading,lines);
    if(location?.evidence?.length) {
      const trail=el('div','dvTrail');
      const desc=location.conflict?t('动作或否定含义可能相反','Possible conflicting actions or negation'):
        location.method==='existing'?t('可能已译入下列位置','Possible existing translation'):
        t('定位依据','Placement evidence');
      trail.append(el('strong','',desc));
      for(const ref of location.evidence) {
        const item=el('div','dvClue');
        const origin=ref.via==='marker'||['semantic','context','embedding'].includes(location.method)||ref.via==='embedding'&&location.method==='range'&&location.evidence.length===2?t('旧原文','Before'):t('新原文','After');
        item.append(el('span','dvPair',origin+' L'+ref.sourceLine+' → '+t('译文','Target')+' L'+ref.targetLine));
        if(ref.via==='embedding'){
          item.append(el('span','dvTerm',t('余弦相似度 ','Cosine similarity ')+ref.similarity.toFixed(3)));
          const which=origin===t('旧原文','Before')?'before':'after';
          const original=inputs.get(which).value.split('\n')[ref.sourceLine-1]||'';
          const translated=inputs.get('target').value.split('\n')[ref.targetLine-1]||'';
          const texts=el('div','dvSentences');
          texts.append(el('div','',original),el('div','',translated));
          item.append(texts);
        }
        else if(ref.via==='marker') item.append(el('span','',t('共享标记','Shared marker')));
        else for(const words of ref.terms) item.append(el('span','dvTerm',words));
        trail.append(item);
      }
      if(location.evidence.some(r=>r.via==='embedding'))
        trail.append(el('small','',t('相似度表示句意接近程度，不能作为准确率。请核对中段是否已被合译，以及前后文有无漏段。','Similarity is not a probability. Check for merged text and missing neighbors.')));
      card.append(trail);
    }
    if(!change.eligible) {
      card.append(el('p','dvReason',t(change.reason,
        location?.method==='existing'?'Content may already be present. Check before adding it again.':
        location?.conflict?'Check for opposite actions or negation. Do not insert automatically.':
        location?.method==='range'?'Review the highlighted range for a possible rewrite. Do not insert blindly.':
        change.kind==='added' && location?.side?'Reference only. Check the surrounding translation before inserting.':change.kind==='deleted'?
        'Removal needs review. The translation will be retained.':'Check the markup or alignment manually. No automatic replacement.')));
      return card;
    }
    const row=el('div','dvRow'),box=el('textarea'),status=el('span','dvStatus');
    box.rows=2;box.value=drafts.get(id)||'';box.placeholder=t('填写建议译文，保留数字、占位符和行内代码。','Draft a translation. Preserve numbers, placeholders and inline code.');
    box.setAttribute('aria-label',id+t(' 建议译文',' Draft'));
    const approve=button('',()=>{
      if(approved.has(id)) approved.delete(id);
      else if(DocPairDelta.validateSuggestions(session.review,[{id,translation:box.value}])) approved.add(id);
      else {
        status.textContent=t('请检查译文语言、数字和原文标记，使用单行纯文本。','Check language, numbers and markup. Use one line of prose.');
        box.focus();return;
      }
      label();update();
    });
    function label() {
      const ok=approved.has(id);
      approve.textContent=ok?t('已采纳 · 撤销','Approved · Undo'):t('采纳此段','Approve');
      approve.setAttribute('aria-pressed',String(ok));
      card.classList.toggle('dvDone',ok);
      status.textContent=imported.has(id)?t('导入建议，需核对原意。','Imported draft. Check the meaning.'):
        t('请确认现译尚未同步。编辑建议后须重新采纳。','Check for prior updates. Editing a draft resets approval.');
    }
    box.oninput=()=>{dirty=true;generation++;drafts.set(id,box.value);imported.delete(id);approved.delete(id);label();update();};
    label();row.append(box,approve);card.append(row,status);return card;
  }
  function update() {
    preview.replaceChildren();
    const top=el('div','dvTools'),path=el('input','choice');
    path.value=file;path.setAttribute('aria-label',t('仓库内的译文路径','Target path in repository'));
    path.spellcheck=false;
    const save=button(t('下载译文','Markdown'),()=>download(out.text,file.split('/').pop()),'subtle','download');
    const git=button(t('导出补丁','Git patch'),()=>download(out.diff,'docpair.patch'),'primary','download');
    const msg=el('p','dvInfo'),pre=el('pre','dvDiff');
    let out;
    function build() {
      out=null;save.disabled=git.disabled=true;pre.hidden=true;pre.textContent='';
      if(!approved.size) {msg.textContent=t('采纳建议后可查看差异。原文已删除的段落需手动处理。','Approve a draft to preview a diff. Review deleted paragraphs separately.');return;}
      try {
        out=session.exportEdits(file,[...approved].map(id=>({id,translation:drafts.get(id)})));
        pre.textContent=out.diff;pre.hidden=false;save.disabled=git.disabled=false;
        msg.textContent=t('复查仍有 '+out.issues.length+' 条提示。请另行核对删除项，确认补丁路径及上下文。',
          'Recheck found '+out.issues.length+' items. Verify removals, patch path and context separately.');
      } catch {
        msg.textContent=t('无法生成补丁。请检查仓库相对路径、换行格式及上下文是否含敏感信息。','Check the relative Markdown path, line endings and possible secrets in the patch.');
      }
    }
    path.oninput=()=>{file=path.value;build();};
    top.append(el('h2','',t('补丁预览','Patch preview')+' · '+approved.size),el('span','dvInfo',t('仓库内路径','Repository path')),path,save,git);
    preview.append(top,msg,pre);build();
  }
  function review() {
    results.replaceChildren();
    const {summary,changes,local}=session.review;
    if(local) results.append(el('p','dvLocal',local.candidates?
      t('本地 MiniLM · 比较了 '+local.passages+' 个片段，复核 '+local.candidates+' 个候选空隙。未发送文档。','Local MiniLM · '+local.passages+' passages, '+local.candidates+' candidate gaps. No uploads.'):
      t('此次没有适合模型比较的双侧纯正文，已列出轻量检查结果。','No suitable pair of prose neighbors. Showing the quick comparison.')));
    const sets={
      all:changes,draft:changes.filter(c=>c.eligible),
      points:changes.filter(c=>c.kind==='added'&&(c.location?.side||c.placement)),
      unknown:changes.filter(c=>c.kind==='added'&&!c.location),
      ranges:changes.filter(c=>c.location?.method==='range'),
      existing:changes.filter(c=>c.location?.method==='existing'),
      located:changes.filter(c=>c.location&&!c.eligible),unlocated:changes.filter(c=>!c.location)
    };
    const list=sets[filter];
    const bar=el('div','dvTools dvSummary');
    bar.append(el('h2','',t('变更清单','Changes')+' · '+changes.length));
    for(const [key,title] of [['modified',t('修改','Modified')],['added',t('新增','Added')],['deleted',t('删除','Removed')],['unchanged',t('未变','Unchanged')]]) {
      bar.append(el('span','dvMetric '+key,title+' '+summary[key]));
    }
    const pick=button(t('导入拟稿 JSON','Import drafts'),()=>choose('json',pick),'subtle','upload');
    pick.disabled=!summary.eligible;
    const scopes=el('div','dvTools dvScopes');
    for(const [key,label] of [['all',t('全部','All')],['draft',t('可拟稿','Draftable')],['located',t('已定位 · 只读','Located · Read only')],['unlocated',t('未定位','Unlocated')]]) {
      const item=button(label+' '+sets[key].length,()=>{filter=key;index=0;review();},'bare');
      item.setAttribute('aria-pressed',String(filter===key));scopes.append(item);
    }
    if(summary.added) {
      const group=el('div','dvTools dvAdditions');
      group.append(el('strong','',t('只看新增','Additions')));
      for(const [key,title] of [['points',t('插入点','Insertion points')],['ranges',t('复核范围','Review ranges')],['existing',t('疑似已有','Possibly present')],['unknown',t('待定位','Unresolved')]]) {
        const item=button(title+' '+sets[key].length,()=>{filter=key;index=0;review();},'bare');
        item.setAttribute('aria-pressed',String(filter===key));group.append(item);
      }
      const sites=new Set(sets.points.map(c=>c.targetLine+' '+(c.location?.side||c.placement)));
      group.append(el('span','dvInfo',t('按块计数，共用 '+sites.size+' 处插入位置','Counts are blocks across '+sites.size+' insertion sites')));
      scopes.append(group);
    }
    const total=changes.filter(c=>c.kind==='modified').length;
    const located=changes.filter(c=>c.kind==='modified'&&c.location).length;
    if(total)scopes.append(el('span','dvInfo',t('修改块已定位 ','Located edits ')+located+' / '+total));
    bar.append(pick);results.append(bar,scopes);
    if(!list.length) results.append(el('p','dvNote',changes.length?t('此分类下没有变更。','No changes in this category.'):t('未发现段落变更。','No paragraph changes found.')));
    for(const c of list.slice(index,index+10)) results.append(proposal(c));
    if(list.length>10) {
      const nav=el('div','dvTools dvPager');
      const go=n=>{index+=n;review();results.scrollIntoView();};
      const prev=button(t('上一页','Previous'),()=>go(-10)),next=button(t('下一页','Next'),()=>go(10));
      prev.disabled=index===0;next.disabled=index+10>=list.length;
      nav.append(prev,el('span','',(index/10+1)+' / '+Math.ceil(list.length/10)),next);results.append(nav);
    }
    preview=el('section','dvCard dvExport');results.append(preview);update();
  }
  function open() {
    $('editorArea').hidden=$('dashboard').hidden=$('termsBtn').hidden=$('aiBtn').hidden=$('footnote').hidden=true;
    for(const id of ['deltaBtn','reviewBtn','statsBtn']) $(id).setAttribute('aria-pressed',String(id==='deltaBtn'));
    area.hidden=false;
    if(!results) {
      if(enhanced){example='domain';input={...domainDemo};file='docs/zh/orchard.md';}
      render();compare(enhanced);
    }
  }
  $('deltaBtn').onclick=open;
  return {open,refresh:()=>{if(results)render();}};
};
