'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const history=require('../src/history');
const delta=require('../src/delta');
const config={sourceLang:'en',targetLang:'zh'};
const before='### The `leftFlag` argument\n\nDetails.\n\n### TypeScript details\n\nMore details.';
const after=before.replace('### TypeScript','### Add `otherFlag`\n\nCheck `otherFlag`.\n\n### TypeScript');
const target='## 目录\n\n### `leftFlag` 选项\n\n详细信息。\n\n### TypeScript 说明\n\n更多信息。';
const fixture=(sourceLine,sourceText,overrides={})=>Object.freeze({
  kind:'added',targetLine:null,location:null,sourceLine,sourceText,start:null,end:null,
  eligible:false,placement:null,...overrides
});
const rows=Object.freeze([fixture(5,'### Add `otherFlag`'),fixture(7,'Check `otherFlag`.')]);
const safe=changes=>assert.ok(!changes.some(c=>c.location?.method==='history'));

test('history uses two independent headings despite a shifted document outline, with no patch capability',()=>{
  const plan=delta.plan(before,after,target);
  assert.equal(plan.summary.eligible,0);
  assert.equal(plan.changes.length,2);
  for(const c of plan.changes) {
    assert.equal(c.targetLine,7);
    assert.deepEqual(c.location,{line:7,side:'before',method:'history',confidence:'medium'});
    assert.equal(c.eligible,false);
    assert.ok(Object.isFrozen(c) && Object.isFrozen(c.location));
    assert.deepEqual([c.start,c.end,c.placement],[null,null,null]);
    assert.throws(()=>delta.apply(target,plan,[{id:c.id,translation:'增加 `otherFlag`。'}]));
  }
});

test('browser and Node return the same immutable decisions without document or fetch',()=>{
  const box={};
  vm.runInNewContext(fs.readFileSync(require.resolve('../src/history'),'utf8'),box);
  const browser=box.DocPairHistory.refine(before,after,target,rows,config);
  const node=history.refine(before,after,target,rows,config);
  assert.ok(Object.isFrozen(node) && Object.isFrozen(browser));
  assert.equal(JSON.stringify(browser),JSON.stringify(node));
  assert.ok(rows.every(c=>c.location===null));
  assert.equal(history.refine(before,after,target,node,config)[0],node[0]);
});

test('already translated, merged, ambiguous, moved and unclosed surroundings block new history suggestions',()=>{
  for(const text of [target.replace('详细信息。','详细信息，启用 `otherflag`。'),
    target.replace('### TypeScript','### 新增 `otherFlag`\n\n### TypeScript'),
    target.replace('### TypeScript','还有其他内容。\n\n### TypeScript'),
    target+'\n\n### TypeScript 附录',target.replace('`leftFlag`','`missing`'),
    target.replace('### TypeScript','### TypeScript {#different}'),
    target.replace('### TypeScript','~~~\n### TypeScript'),
    target.replace('### TypeScript','<!--\n### TypeScript'),
    '<details>\n'+target+'\n</details>',target+'\n\n::: danger']) {
    safe(history.refine(before,after,text,rows,config));
  }
  safe(history.refine(before,after,target,[rows[0],fixture(7,'sk-'+'s'.repeat(25))],config));
});

test('never override previously actionable, located, blocked, or non-addition rows',()=>{
  for(const override of [{eligible:true,start:3,end:3,placement:'before'}, {kind:'modified'},
    {kind:'deleted'}, {location:{method:'existing',line:2}},
    {location:{method:'range',line:3,endLine:5,conflict:true}}, {targetLine:4},
    {location:{method:'gap',line:3,side:'after'}}, {reason:'疑似合译'}]) {
    const protectedRow=fixture(7,'Check `otherFlag`.',override);
    assert.equal(history.refine(before,after,target,[rows[0],protectedRow],config)[1],protectedRow);
  }
  const ranged=fixture(7,'Check `otherFlag`.',{location:{method:'range',line:4,endLine:10},targetLine:4});
  const result=history.refine(before,after,target,[rows[0],ranged],config);
  assert.equal(result[1].targetLine,7);
  assert.equal(result[1].location.endLine,undefined);
});

test('a new tab can precede a uniquely retained code example, but neither wrapper gets a point',()=>{
  const code='~~~js\nconst oldOne = read()\nreturn oldOne.value\n~~~';
  const old='# Build\n\n'+code;
  const update=old.replace(code,'::: code-group\n\n~~~js [Async]\nconst newItem = await load()\nreturn newItem.body\n~~~\n\n'+
    code.replace('~~~js','~~~js [Sync]')+'\n\n:::');
  const zh=old.replace('Build','构建');
  const changes=[fixture(3,'::: code-group'),fixture(5,'~~~js [Async]'),fixture(10,'~~~js [Sync]'),
    fixture(15,':::'),fixture(null,'',{kind:'deleted',beforeLine:3})];
  const result=history.refine(old,update,zh,changes,config);
  assert.deepEqual(result.map(c=>c.targetLine),[null,3,null,null,null]);
  assert.equal(result[1].location.side,'before');
  for(const t of [update,zh+'\n\n'+code,zh+'\n\n~~~js\nreturn newItem.body\n~~~',
    zh.replace('oldOne.value','another.value')]) safe(history.refine(old,update,t,changes,config));
});

test('an earlier endpoint is usable only if both snapshots retain its full response example',()=>{
  const zh='### GET /old/response\n\n~~~json\n{"name":"response description and sample value"}\n~~~';
  const old=zh+'\n\n### GET /other/response\n\nMore.';
  const next=old+'\n\n### GET /recent/changes\n\nMore details.';
  const changes=[fixture(11,'### GET /recent/changes'),fixture(13,'More details.')];
  const plan=history.refine(old,next,zh,changes,config);
  assert.deepEqual(plan.map(c=>[c.targetLine,c.location?.side]),[[5,'after'],[5,'after']]);
  for(const t of [zh+'\n\n其他信息。',zh.replace('description','new'),
    zh+'\n\n### GET /recent/changes',zh.replace('GET /old','GET /recent')]) safe(history.refine(old,next,t,changes,config));
});

test('canonical metadata needs an empty slot outside a corresponding HTML comment',()=>{
  const old='<!-- base terms -->\n\n## Intro';
  const head='<head>\n<link rel="canonical" href="https://example.org/a" />\n</head>';
  const next='<!-- base  terms -->\n\n'+head+'\n\n## Intro';
  const zh=old.replace('Intro','前言'), items=[fixture(3,head)];
  assert.equal(history.refine(old,next,zh,items,config)[0].targetLine,1);
  for(const t of [next,zh.replace('base','diff'),zh.replace('##','附注\n\n##')]) safe(history.refine(old,next,t,items,config));
});

test('a promoted subsection requires a unique surviving example and an adjacent right-hand anchor',()=>{
  const code='~~~json\n{"local_settings": "isolated test configuration"}\n~~~';
  const old='## Configuration\n\n'+code+'\n\n## Field limits';
  const now=old.replace(code,'### Single host\n\n'+code+'\n\n### LAN\n\nRead the labels.');
  const zh='## 配置\n\n'+code+'\n\n## 字段限制 {#node-field-limits}';
  const items=[fixture(9,'### LAN'), fixture(11,'Read the labels.')];
  assert.deepEqual(history.refine(old,now,zh,items,config).map(c=>c.targetLine),[7,7]);
  for(const t of [zh.replace('node-field-limits','other'),zh+'\n\n'+code,
    zh.replace('## 字段','### 别的章节\n\n## 字段'),zh.replace('配置','LAN 配置')]) {
    safe(history.refine(old,now,t,items,config));
  }
});

test('the archived release and review log distinguish independent sites, covered blocks and subsequent translations',()=>{
  const {archive,verify}=require('../eval/additions');
  assert.throws(()=>archive(require.resolve('../src/delta')), /archived DocPair/);
  const {baseline,reviewDigest,...current}=require('../eval/additions.json');
  assert.equal(verify(current,baseline).reviewDigest,reviewDigest);
  assert.throws(()=>verify(current,{...baseline,groups:[]}),/5.0.0/);
  assert.throws(()=>verify({...current,sites:current.sites.slice(1)},baseline),/Previous reference/);
  const present=current.followup.filter(r=>r.status==='present').flatMap(r=>r.results);
  const missing=current.followup.filter(r=>r.status==='missing').flatMap(r=>r.results);
  assert.equal(present.length,24);
  assert.equal(missing.length,9);
  assert.ok(present.every(c=>!c.side && !c.draftable));
  assert.ok(missing.every(c=>c.side && !c.draftable));
  assert.equal(current.sites.length-baseline.sites.length,8);
  assert.equal(current.sites.flatMap(s=>s.historyLines||[]).length,33);
});
