'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const delta=require('../src/delta'), revision=require('../src/revision');
const {segmenter}=require('../src/embeddings');
const {domains,synthetic}=require('../eval/domains');
const {cosine}=require('../src/placement');
const A='Sparrows perch on the wall.',B='Pigeons rest in the shade.',X='Swallows skim the pond.';
const a='麻雀栖在墙头。', b='鸽子在阴凉处歇息。', x='燕子掠过池面。';
const join=rows=>rows.join('\n\n');
const before=join([A,B]),after=join([A,X,B]);
const vec=new Map([[A,[1,0,0]],[B,[0,1,0]],[X,[0,0,1]],[a,[1,0,0]],[b,[0,1,0]],[x,[0,0,1]],[a+x,[0.8,0,0.6]],[x+b,[0,0.8,0.6]]]);
async function mock(s){return vec.get(s)||[0,0,0];}
const go=rows=>delta.planLocal(before,after,join(rows),{},mock);
test('a new embedding hint requires two independent, ordered neighbors',async()=>{
  const original=['补充材料。',a,b];
  const plan=await go(original),r=plan.changes[0];
  assert.deepEqual([r.targetLine,r.location.side,r.location.method,r.eligible],[5,'before','embedding',false]);
  assert.deepEqual(r.location.evidence.map(x=>[x.sourceLine,x.targetLine,x.similarity]),[[1,3,1],[3,5,1]]);
  assert.ok(Object.isFrozen(r) && Object.isFrozen(r.location.evidence[0]));
  assert.throws(()=>delta.apply(join(original),plan,[{id:r.id,translation:x}]));
  assert.equal(delta.apply(join(original),plan,[]),join(original));
});
test('unrelated, reversed, duplicated, and occupied sentences cannot be used as empty gaps',async()=>{
  for(const rows of [[b,a],[a,a,b],[a,b,b],[a,'无关内容。',b],[a,'。'],['一。','二。']]){
    const r=(await go(rows)).changes[0];
    assert.ok(!r.eligible && !r.location?.side,rows.join('/'));
  }
});
test('individual sentences and absorbed translations are read-only',async()=>{
  for(const rows of [[a,x,b],[a+x,b],[a,x+b],[a,x]]){
    const r=(await go(rows)).changes[0];
    assert.equal(r.location?.method,'existing');
    assert.ok(!r.location.side && !r.eligible);
  }
});
test('a contradictory translation is never counted as confirmed or insertable',async()=>{
  const opposite='请勿让鸽子歇在阴凉处。';
  const result=await delta.planLocal(before,after,join([a,opposite]),{},s=>mock(s===opposite?b:s));
  assert.ok(result.changes[0].location.conflict && !result.changes[0].location.side);
});
test('no embedding is needed for markup, moved changes, or numbers',async()=>{
  for(const text of ['- '+X,'`item`','<section>','Wait 10 seconds.']){
    const result=await delta.planLocal(before,join([A,text,B]),join([a,b]),{},()=>{throw Error('Unexpected inference.');});
    assert.equal(result.local.candidates,0);
  }
});
test('browser local revision preserves target identity, explicit language direction and read-only review',async()=>{
  const input={before:join([a,b]),after:join([a,x,b]),target:before,sourceLang:'zh',targetLang:'en'};
  const job=revision.prepareLocal(input,mock);
  input.target='';
  const r=await job;
  assert.equal(r.review.changes[0].location?.method,'embedding');
  assert.throws(()=>r.exportEdits('en.md',[{id:'d1',translation:X}]));
  await assert.rejects(()=>delta.planLocal(before,after,input.target,{sourceLang:'fr',targetLang:'en'},mock));
});
test('encoder failures propagate instead of producing a partially modified review',async()=>{
  await assert.rejects(()=>delta.planLocal(before,after,join([a,b]),{},()=>{throw Error('Unavailable');}),/Unavailable/);
  assert.equal(cosine(null,[1]),-1);
  assert.equal(cosine([NaN],[1]),-1);
  assert.equal(cosine([1,0],[1,0]),1);
  assert.equal(cosine([1],[1,0]),-1);
});
test('tokenization chooses the best unigram path, normalizes width and rejects oversized inputs',()=>{
  const vocab=[['<s>',0],['<pad>',0],['</s>',0],['<unk>',0],['▁',-3],['a',-4],['b',-1],['▁a',-2],['▁ab',-5]];
  const tokenize=segmenter({model:{type:'Unigram',unk_id:3,vocab}});
  assert.deepEqual(tokenize('ａb  a'),[0,7,6,7,2]);
  assert.equal(tokenize('a'.repeat(129)),null);
  assert.equal(tokenize(''),null);
});
test('frozen domain controls preserve the initial texts and six conditions in both directions',()=>{
  const rows=synthetic(domains(),'other');
  assert.equal(rows.length,216);
  assert.equal(rows.filter(t=>t.trial.expected.kind==='gap').length,72);
  assert.equal(new Set(rows.map(r=>r.id)).size,36);
  assert.ok(!rows.some(r=>r.trial.after.includes('`')));
});
test('local resource loader rejects altered assets before executing modules',t=>{
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'docpair-model-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  fs.writeFileSync(path.join(dir,'model_quantized.onnx'),'changed');
  assert.throws(()=>require('../src/local-model').readModel(dir),/mismatch/);
});
