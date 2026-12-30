'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const {webcrypto} = require('node:crypto');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const { review } = require('../src/semantic.js');
const { check } = require('../src/check.js');
const { compare, diff } = require('../src/batch.js');
const { validateFindings } = require('../src/verify-edits.js');
const desk = require('../src/workspace.js');
const read = p => readFileSync(path.resolve(__dirname,'..',p),'utf8');
const source = read('examples/semantic/source.en.md');
const target = read('examples/semantic/target.zh.md');
const edit = {
  code:'omission', sourceQuote:source.split('\n')[2], targetQuote:target.split('\n')[2],
  suggestion:'组织者批准申请后，来宾才能查看日历。',reason:'核对所需的许可。'
};
function offlineReport() {
  // Dependency injection makes the simulated CLI and web protocol test independent of credentials.
  return review({source,target,sourceLang:'en',targetLang:'zh',live:true,maxUsd:'0.1'},{
    env:{OPENAI_API_KEY:'fixture-only'},
    transport:async()=>({ok:true,json:async()=>({
      usage:{input_tokens:240, output_tokens:122},status:'completed',
      output:[{type:'message',status:'completed',content:[{type:'output_text',text:JSON.stringify({findings:[edit]})}]}]
    })})
  });
}
test('browser modules verify a simulated CLI report then change only the intended phrase',async()=>{
  const box = {crypto:webcrypto,TextEncoder};
  for (const name of ['verify-edits','workspace']) vm.runInNewContext(read('src/'+name+'.js'),box);
  const data = JSON.parse(JSON.stringify(await offlineReport()));
  assert.equal(data.requests,1);
  assert.equal(data.error,undefined);
  const [item] = await box.DocPairWorkspace.importReview(data,source,target,'en','zh');
  assert.equal(item.sourceLine,3);
  assert.equal(box.DocPairWorkspace.apply(source,target,item),target.replace(edit.targetQuote,edit.suggestion));
  assert.throws(()=>desk.apply(source,target.replace(edit.targetQuote,'other'),item));
  assert.throws(()=>desk.apply(source,target.replace(edit.targetQuote,edit.targetQuote.repeat(2)),item));
});

test('rejects a wrong file, direction, line, evidence, error, unknown model and preview',async()=>{
  const data=await offlineReport();
  const load = (v,s=source,t=target) => desk.importReview(v,s,t,'en','zh');
  assert.equal((await load(data,source.replace(/\n/g,'\r\n'))).length,1);
  await assert.rejects(load(data,source+'!'));
  await assert.rejects(load(data,source,target+' '));
  for (const bad of [{mode:'offline-preview'},{error:'stopped'},{sourceLang:'ja'},{model:'unknown'},
    {findings:[{...data.findings[0],targetLine:2}]},{findings:[{...data.findings[0],sourceQuote:'Wrong.'}]}]) {
    await assert.rejects(load({...data,...bad}));
  }
});

test('model proposals keep surrounding Markdown intact',()=>{
  for (const targetQuote of ['# 卸载','1. 卸载','- 卸载','**卸载**','~卸载~']) {
    assert.equal(validateFindings({findings:[{...edit,targetQuote}]},source,targetQuote),null);
  }
  const [valid] = validateFindings({findings:[{...edit,targetQuote:'已批准'}]},source,'## 已批准');
  assert.equal(desk.apply(source,'## 已批准',valid),'## '+edit.suggestion);
});

test('demo local fixes are deliberate and a glossary warning remains for human judgment',()=>{
  const en=read('examples/release/en.md');
  let zh=read('examples/release/zh.md');
  const glossary=desk.glossary(require('../examples/release/glossary.json'));
  const issues=check(en,zh,{glossary});
  assert.equal(issues.length,3);
  for(const row of issues.filter(i=>i.suggestion)) zh=desk.apply(en,zh,row);
  assert.match(zh,/请勿删除/);
  assert.match(zh,/30 秒/);
  assert.deepEqual(check(en,zh,{glossary}).map(i=>i.code),['glossary-mismatch']);
  assert.equal(zh.replace('仪表板','控制台'),read('examples/release/fixed.zh.md'));
  assert.deepEqual(check(en,read('examples/release/fixed.zh.md'),{glossary}),[]);
});

test('duration changes preserve units, avoiding suggestions for conversions or multiple values',()=>{
  const [change]=check('Wait 15 minutes.', '等待 50 分钟。');
  assert.equal(change.suggestion,'15 分钟');
  assert.deepEqual(check('Wait 120 seconds.','等待 2 分钟。'),[]);
  assert.ok(!check('Wait 120 seconds.','等待 3 分钟。')[0].suggestion);
  assert.ok(!check('Wait 20 or 30 seconds.','等待 40 秒。')[0].suggestion);
});

test('reviewed glossary and negation issues round-trip through a filtered baseline',()=>{
  const a=new Map([['x.md','Do not delete the file.\nOpen the workspace.']]);
  const b=new Map([['x.md','删除文件。\n打开 workspace。']]);
  const options={glossary:desk.glossary([{source:' workspace ',target:'工作区'}])};
  const before=compare(a,b,options);
  assert.equal(before.warnings,2);
  assert.equal(diff(before,JSON.parse(JSON.stringify(before))).newWarnings,0);
  assert.equal(compare(a,b,{meaning:false}).warnings,0);
  assert.throws(()=>desk.glossary([{source:'x',target:'x'},{source:'X',target:'y'}]));
  assert.throws(()=>desk.glossary([{source:'x',target:' '}]));
});

test('six language directions are passed to local comparison and detect copied terms',()=>{
  for(const sourceLang of ['zh','en','ja','fr','es','de']) {
    const targetLang = sourceLang==='ja'?'de':'ja';
    const warnings=check('Plan','Plan',{sourceLang,targetLang,glossary:[{source:'Plan',target:'方案'}]});
    assert.equal(warnings[0].code,'glossary-mismatch');
  }
  assert.throws(()=>check('x','x',{sourceLang:'fr',targetLang:'fr'}));
});

test('project summary recomputes denominators and history stores counts only',()=>{
  const data=JSON.parse(read('examples/sync/report.json'));
  const v=desk.summarize(data);
  const entry=desk.historyRow({...v,time:1234,source:'not stored'});
  assert.deepEqual(entry,{time:1234,sources:6,paired:5,errors:2,warnings:2,stale:1});
  assert.throws(()=>desk.historyRow({...entry,paired:100}));
  data.projects[0].changes.push({...data.projects[0].changes[0]});
  assert.throws(()=>desk.summarize(data));
});

test('browser bundle loads the same release samples and rules without Node or fetch',()=>{
  const box={};
  const html=read('index.html');
  for(const [,p] of html.matchAll(/<script src="([^"]+)"><\/script>/g)){
    const script=new vm.Script(read(p),{filename:p});
    if(p!=='web/app.js') script.runInNewContext(box);
  }
  const {release,sync}=box.DocPairSamples;
  assert.deepEqual(JSON.parse(JSON.stringify(sync)),JSON.parse(read('examples/sync/report.json')));
  const rows=box.DocPair.check(release.en,release.zh,{glossary:release.glossary});
  assert.equal(rows.length,3);
  assert.equal(typeof box.createDocPairDesk,'function');
});
