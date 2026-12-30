'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const delta=require('../src/delta');
const left='Back up the database.', right='Restart the server.';
const added='Verify the integrity of the archive.';
const a='先给数据库做备份。', b='重新启动服务器。', c='检查压缩包是否完整。';
const source=lines=>['# Operations','## Restore',...lines].join('\n\n');
const target=lines=>['# 操作','## 恢复',...lines].join('\n\n');
function compare(translated,insert=added){
  return delta.plan(source([left,right]),source([left,insert,right]),target(translated)).changes[0];
}
test('semantic context locates a gap between translated paraphrases with an extra introduction',()=>{
  const t=compare(['本节适用于维护人员。',a,b]);
  assert.equal(t.location?.method,'semantic');
  assert.deepEqual([t.targetLine,t.location.side,t.eligible],[9,'before',false]);
  assert.ok(Object.isFrozen(t.location.evidence));
  assert.deepEqual(t.location.evidence.map(x=>[x.sourceLine,x.targetLine]),[[5,7],[7,9]]);
  assert.ok(t.location.evidence.every(x=>Object.isFrozen(x.terms)&&x.terms.length>=2));
});
test('a clause in a neighboring translation suppresses duplicate work',()=>{
  for(const rows of [[a,c,b],[a+c,b],[a,c+b],['请先备份数据库，并检查压缩包的完整性。',b]]){
    const item=compare(rows);
    assert.equal(item.location?.method,'existing',JSON.stringify(rows));
    assert.ok(!item.eligible && !item.location.side);
  }
});
test('uncertain gaps, repeated cues, reversed neighbors and negated instructions stay read only',()=>{
  for(const lines of [[a,'这是补充说明。',b],[a,a,b],[b,a],[a,'不要检查压缩包的完整性。',b],[a,'请勿重启服务器。']]){
    const x=compare(lines);
    assert.ok(!x.eligible && !x.location?.side && x.location?.method!=='existing',JSON.stringify(lines));
  }
});
test('opposite actions in the translation cannot be offered as completed text',()=>{
  const t=compare([a,'禁止关闭文件缓存。',b],'Disable the file cache.');
  assert.equal(t.location?.method,'range');
  assert.equal(t.targetLine,7);
  assert.ok(t.location.conflict);
});
test('reverse direction uses Chinese and English meaning, not shared strings',()=>{
  const t=delta.plan(target([a,b]),target([a,c,b]),source(['This section applies to administrators.',left,right]),{sourceLang:'zh',targetLang:'en'});
  assert.equal(t.changes[0].location?.method,'semantic');
  assert.equal(t.changes[0].targetLine,9);
  assert.throws(()=>delta.apply(source([left,right]),t,[{id:'d1',translation:added}]));
});
test('without shared concepts no new write path is created by the context matcher',()=>{
  const t=delta.plan(source(['Cold mist.','Late summer.']),source(['Cold mist.',added,'Late summer.']),target(['北方。','南山。']));
  assert.ok(!t.changes[0].eligible && !t.changes[0].location?.side);
});
test('a familiar topic alone does not prove an update and no markup is unlocked',()=>{
  const t=compare([a,'创建一个压缩包。',b]);
  assert.notEqual(t.location?.method,'existing');
  for(const text of ['<script>bad()</script>','- Start the service.','~~~sh\nrun\n~~~']){
    assert.ok(!compare([a,b],text).eligible);
  }
});
test('an antonym counts as a conflict even if it leaves a single shared noun',()=>{
  const t=compare([a,'禁用缓存。',b],'Enable the cache.');
  assert.equal(t.location?.method,'range');
  assert.ok(t.location.conflict && !t.eligible && !t.location.side);
  const opposite=delta.plan(source([left,'Start the server.']),source([left,added,'Start the server.']),target([a,'停止服务器。']));
  assert.ok(!opposite.changes[0].location?.side);
});
test('a translator note outside the gap does not displace a unique neighbor',()=>{
  const t=delta.plan(source([right]),source([right,added]),target(['译者注：本文有补充说明。',b])).changes[0];
  assert.deepEqual([t.location?.method,t.targetLine,t.location?.side,t.eligible],['semantic',7,'after',false]);
});
test('equal-size interior gaps without independent evidence cannot receive duplicate drafts',()=>{
  const before='One.\n\nTwo.', after='One.\n\nNext.\n\nTwo.';
  for(const target of ['甲。\n\n乙。','甲。\n\n下一段。']){
    const result=delta.plan(before,after,target);
    assert.ok(!result.changes[0].eligible && !result.changes[0].location?.side);
    assert.throws(()=>delta.apply(target,result,[{id:'d1',translation:'下一段。'}]));
  }
  for(const rows of [[a,'本功能目前仅限内部使用。'],[a+'本功能目前仅限内部使用。',b],[a,'本功能目前仅限内部使用。'+b]]){
    const item=compare(rows,'This feature is intended for internal audiences.');
    assert.ok(!item.eligible && !item.location?.side,JSON.stringify(rows));
  }
});
test('even an explicitly matched heading cannot prove a plain interior gap can be written',()=>{
  const doc=rows=>['# Restore {#restore}',...rows].join('\n\n');
  const item=delta.plan(doc([left,right]),doc([left,added,right]),doc([a,b])).changes[0];
  assert.equal(item.location.method,'semantic');
  assert.ok(!item.eligible && item.location.evidence.length===2);
});
test('a single action folded into a translation vetoes an otherwise draftable edge',()=>{
  for(const [header,extra] of [['## Settings {#s}\n\n','Restart.'],['## Settings {#s}\n\n','Do not restart.'],['','Restart the service in 5 seconds.']]){
    const before=header+'Open the settings.';
    const target=header+(header?'打开设置并重启。':'打开设置，5 秒后重启服务。');
    const plan=delta.plan(before,before+'\n\n'+extra,target);
    const item=plan.changes[0];
    assert.ok(!item.eligible && !item.location?.side && item.start===null);
    assert.throws(()=>delta.apply(target,plan,[{id:item.id,translation:'重启。'}]));
  }
});
test('negated Chinese instructions are not positive matches',()=>{
  for(const prefix of ['严禁','不必','不','勿','不准']){
    const item=compare([a,prefix+'启用服务。',b],'Enable the service.');
    assert.ok(item.location?.conflict && !item.eligible && !item.location.side);
  }
});
test('joint matching of tutorial concepts requires two compatible neighbors',()=>{
  const left='Declare the nested model.',right='Parse the query header.';
  const old=[left,right].join('\n\n'), next=[left,'Inspect the latest release.',right].join('\n\n');
  const a='声明嵌套模型。',b='解析查询标头。',c='检查最新版本。';
  const locate=rows=>delta.plan(old,next,rows.join('\n\n')).changes[0];
  const item=locate([a,b]);
  assert.deepEqual([item.location?.method,item.targetLine,item.eligible],['semantic',3,false]);
  assert.ok(item.location.evidence[1].terms.includes('query / 查询'));
  for(const rows of [[a,c,b],[a+c,b],[a,a,b],[b,a],[a,c],[a,'请勿解析查询标头。']]){
    const x=locate(rows);
    assert.ok(!x.eligible && !x.location?.side,JSON.stringify(rows));
  }
});
