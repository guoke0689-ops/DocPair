'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const delta=require('../src/delta');
const en='# Intro\n\n## Work\n\nLoad `alpha`.\n\nSave `omega`.';
const zh='# 介绍\n\n## 操作\n\n译者注，先备份。\n\n载入 `alpha`。\n\n保存 `omega`。';
const now=en.replace('Save', 'Set `limit` to 3.\n\nSave');
const plan=t=>delta.plan(en,now,t);
test('v4: an inserted paragraph bracketed by unique landmarks survives an unrelated translated note',()=>{
 const p=plan(zh),[item]=p.changes;
 assert.deepEqual([item.targetLine,item.placement,item.eligible],[9,'before',true]);
 assert.equal(item.location.method,'gap');
 const edit={id:item.id,translation:'将 `limit` 设为 3。'};
 const updated=delta.apply(zh,p,[edit]);
 assert.equal(updated,zh.replace('保存',edit.translation+'\n\n保存'));
 assert.equal(plan(updated).changes[0].location.method,'existing');
 assert.equal(plan(updated).summary.eligible,0);
 assert.throws(()=>delta.apply(updated,p,[edit]));
});
test('v4: occupied, merged, reordered and duplicated landmarks do not authorize an insertion',()=>{
 for(const text of [zh.replace('保存','附加说明。\n\n保存'),zh.replace('载入','将 `limit` 设为 3。载入'),
   zh.replace('`alpha`','`omega`').replace('保存 `omega`','保存 `alpha`'),zh+'\n\n保存 `omega`。']){
   const p=plan(text);
   assert.equal(p.summary.eligible,0);
   assert.equal(p.changes[0].location?.side,undefined);
 }
});
test('v4: new sections share one bound, multiple headings do not authorize writes',()=>{
 const a='# Start {#a}\n\nHi.\n\n# End {#b}\n\nBye.';
 const b=a.replace('# End','# New\n\nCheck the port.\n\n# Next\n\nMore.\n\n# End');
 const t='# 开始 {#a}\n\n你好。\n\n# 结束 {#b}\n\n再见。';
 const p=delta.plan(a,b,t);
 assert.equal(p.changes.length,4);
 assert.ok(p.changes.every(c=>c.location?.side==='before'&&c.targetLine===5&&!c.eligible));
 for(const occupied of [t.replace('# 结束','# 中间\n\n内容。\n\n# 结束'),t.replace('#a','#c')]){
  assert.ok(!delta.plan(a,b,occupied).changes.some(c=>c.location?.side));
 }
});
test('v4: a rewrite and a new section are distinct, including a multiline end landmark',()=>{
 const a='# Start {#a}\n\nHello.\n\n## Old\n\nDetails.\n\n# End {#b}';
 const b=a.replace('## Old\n\nDetails.', '## Changed\n\nRead again.');
 const t='# 开始 {#a}\n\n你好。\n\n## 旧章\n\n说明。\n\n# 结束 {#b}';
 const p=delta.plan(a,b,t);
 const [head,body]=p.changes;
 for(const item of [head,body]){
  assert.equal(item.location?.method,'range');
  assert.equal(item.targetLine,5);
  assert.equal(item.location.endLine,7);
  assert.ok(!item.eligible && !item.location.side);
 }
 const source='# Intro {#x}\n\n~~~sh\ncat test\n~~~';
 const target=source.replace('Intro','简介');
 const q=delta.plan(source,source+'\n\n## Extra\n\nMore.',target);
 assert.deepEqual(q.changes.map(c=>[c.targetLine,c.location?.side]),[[5,'after'],[5,'after']]);
});
test('v4: signed insertion evidence is invalidated by an integrated translation and by sensitive text',()=>{
 const t=zh.replace('译者注，先备份。\n\n','');
 const x=plan(t.replace('保存','将 `limit` 设为 3。保存')).changes[0];
 assert.equal(x.location.method,'existing');
 assert.equal(x.eligible,false);
 const secret='sk-'+'x'.repeat(25);
 const hidden=delta.plan(en,now.replace('`limit`',secret),zh);
 assert.equal(hidden.changes[0].location,null);
});
test('v4: relative wording needs a unique neighbor and a compatible gap',()=>{
 const a='# Steps\n\n## Prepare\n\nRun `fetch`.\n\n## Release\n\nPublish.';
 const b=a.replace('Run','The next command requires version 12.7.\n\nRun');
 const t='# 步骤\n\n## 准备\n\n译者注，先备份。\n\n运行 `fetch`。\n\n## 发布\n\n发布。';
 const [item]=delta.plan(a,b,t).changes;
 assert.deepEqual([item.location.method,item.targetLine,item.location.side,item.eligible],['relative',7,'before',false]);
 assert.equal(delta.plan(a,b,t+'\n\n运行 `fetch`。').changes[0].targetLine,null);
 const updated=delta.plan(a,b,t.replace('运行','需要 12.7 版。运行')).changes[0];
 assert.equal(updated.location.method,'existing');
 assert.equal(updated.eligible,false);
});
test('v4: merged instructions and moved markers block an older ordinal insertion',()=>{
 const before='# Plan\n\nCheck `path`.\n\n## Notes\n\nMore.';
 const after=before.replace('Check','Save first.\n\nCheck');
 for(const t of ['# Plan\n\n请先保存。检查 `path`。\n\n## 附注\n\n更多。',
    '# Plan\n\n概述。\n\n## 附注\n\n检查 `path`。']) {
  const [c]=delta.plan(before,after,t).changes;
  assert.equal(c.eligible,false);
  assert.equal(c.placement,null);
  assert.ok(!c.location?.side);
 }
});
