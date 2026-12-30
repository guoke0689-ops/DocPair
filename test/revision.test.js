'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {translate}=require('../src/translate');
const {prepare}=require('../src/revision');
const read=name=>fs.readFileSync(path.join(__dirname,'../examples/delta',name),'utf8');
const input = {before:read('before.en.md'),after:read('after.en.md'),target:read('current.zh.md'),sourceLang:'en',targetLang:'zh'};
const rows=JSON.parse(read('suggestions.json'));
async function simulated() {
  return translate({...input,live:true,maxUsd:'0.1'},{
    env:{OPENAI_API_KEY:'test-only'},
    transport:async()=>({ok:true,json:async()=>({status:'completed',usage:{input_tokens:300,output_tokens:80},
      output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({suggestions:rows})}]}]})})
  });
}
test('importing a CLI report binds each suggestion to the local inputs and direction',async()=>{
  const s=prepare(input),r=await simulated();
  assert.deepEqual(await s.readReport(r),rows);
  for(const k of ['before','after','target']) {
    assert.equal(await prepare({...input,[k]:input[k]+'\n'}).readReport(r),null);
  }
  for(const edit of [{alignmentVersion:2},{alignmentVersion:3},{alignmentVersion:4},{alignmentVersion:5},{changes:r.changes.map(c=>({...c,placement:'before'}))},{changes:r.changes.map(c=>({...c,sourceLine:95}))},
      {changes:r.changes.map(c=>({...c,targetText:'unrelated'}))},{targetLang:'ja'},{requests:0},{mode:'offline-preview'},{error:'oops'},
      {suggestions:[rows[0],rows[0]]},{declined:['d1']},{selectedIds:['d1','d3']},
      {suggestions:[{...rows[0],translation:'导出链接 20 小时过期。'},rows[1]]}]) {
    assert.equal(await s.readReport({...r,...edit}),null);
  }
  assert.deepEqual(await s.readReport({...r,suggestions:[rows[0]],declined:['d2']}),[rows[0]]);
});
test('local offsets are authoritative and export requires an explicit choice',async()=>{
  const s=prepare(input),report=await simulated();
  const imported=await s.readReport({...report,changes:report.changes.map(c=>({...c,start:0,end:200})),file:'elsewhere.md'});
  assert.throws(()=>s.exportEdits('target.md',[]));
  assert.throws(()=>s.exportEdits('../other.md',imported));
  const {diff,text,issues}=s.exportEdits('zh/guide.md',[imported[0]]);
  assert.match(diff,/^diff --git a\/zh\/guide.md b\/zh\/guide.md/);
  assert.equal(text,input.target.replace('24','48'));
  assert.ok(Array.isArray(issues));
  assert.match(s.exportEdits('zh/guide.md',imported).text,/重新生成链接/);
});
test('protect final newline, UTF-8 BOM and CRLF when creating a patch for a loaded file',()=>{
  const target='\ufeff'+input.target.trimEnd().replaceAll('\n','\r\n');
  const {text,diff}=prepare({...input,target}).exportEdits('guide.md',[rows[0]]);
  assert.equal(text,target.replace('24','48'));
  assert.ok(diff.includes('48 小时后失效。\r\n'));
  const mixed=target.replace('\r\n','\n');
  assert.throws(()=>prepare({...input,target:mixed}).exportEdits('guide.md',rows));
});
