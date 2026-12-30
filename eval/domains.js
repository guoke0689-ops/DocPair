'use strict';
// Test a local model on the reference windows from v5, on unrelated
// subjects and on the technical bilingual controls. No model downloads.
const fs=require('node:fs');
const path=require('node:path');
const hash=bytes=>require('node:crypto').createHash('sha256').update(bytes).digest('hex');
const {catalog,verify}=require('./plain');
const {score,gap,archive}=require('./insertions');
const {inputs}=require('./independent');
const delta=require('../src/delta');
function domains(file='domains.json',digest='f28f5edfe178c54260e410c0dedd5a73b7e651176aee18aeb348f2ab6e0387ae') {
  const bytes=fs.readFileSync(path.join(__dirname,file));
  if(hash(bytes)!==digest) throw Error('Domain examples changed.');
  return variants(JSON.parse(bytes));
}
function variants(examples) {
  const trials=[];
  for(const [topic,...phrases] of examples){
    for(const dir of [0,1]){
      const direction=dir?'zh-en':'en-zh';
      const [a,x,b]=phrases.filter((_,i)=>i%2===dir),[l,m,r]=phrases.filter((_,i)=>i%2!==dir);
      const join=rows=>rows.join('\n\n');
      const merge=(a,b)=>a+(dir?' ':'')+b;
      const extra=dir?'The translation is based on an earlier edition.':'本译文以较早的版本为底本。';
      for(const [variant,rows,expected,occupied=false] of [
        ['missing',[l,r],1],['note',[extra,l,r],3],
        ['mergedLeft',[merge(l,m),r],1,true],['mergedRight',[l,merge(m,r)],3,true],
        ['missingRight',[l,m],3,true],['translated',[l,m,r],3,true]
      ]) trials.push({direction,topic,variant,before:join([a,b]),after:join([a,x,b]),target:join(rows),expected,occupied});
    }
  }
  return trials;
}
function synthetic(rows,group){
  const ref=rows.filter(r=>r.variant==='translated');
  return rows.map(row=>{
    const matched=ref.find(x=>x.direction===row.direction && x.topic===row.topic);
    const [sourceLang,targetLang]=row.direction.split('-');
    return {group,id:row.topic+'/'+row.direction,mode:row.variant,options:{sourceLang,targetLang},trial:{
      before:row.before,after:row.after,target:row.target,english:row.after.split('\n')[2],sourceLine:3,
      translation:matched.target.split('\n')[2],
      expected:row.occupied?{kind:'existing',line:row.expected}:gap(row.target,row.expected,'after')
    }};
  });
}
function documentRows(root,extra) {
  const set=verify(catalog(root,extra));
  const names={missing:'missing',annotated:'note',complete:'translated',left:'mergedLeft',right:'mergedRight',occupied:'missingRight'};
  return set.selections.flatMap((item,i)=>Object.entries(item.trials).map(([key,trial])=>({
    group:extra?'extra':'main', id:item.ref.slug+'/'+(i+1),mode:names[key],options:{sourceLang:'en',targetLang:'zh'},trial
  })));
}
function counts(rows,key) {
  const a=rows.map(r=>r[key]);
  const n=fn=>a.filter(fn).length;
  return {total:a.length,points:n(x=>x.kind==='point'),hits:n(x=>x.hit),existing:n(x=>x.existingHit),
    wrongExisting:n(x=>x.kind==='existing' && !x.existingHit),eligible:n(x=>x.eligible),
    unset:n(x=>x.kind==='none'),range:n(x=>x.kind==='range')};
}
async function run(root,dir,prior){
  const groups=[...documentRows(root,false),...documentRows(root,true),...synthetic(inputs(),'software'),...synthetic(domains(),'other'),
    ...synthetic(domains('unseen.json','2d7f9945b86805abd91b6cb36929eccb903693a4039ca576f2d65139e08284bd'),'unseen'),
    ...synthetic(variants(require('./transfer').select(root)),'projects')];
  const cache=new Map(),encode=await require('../src/local-model').load(dir);
  const local=async s=>{if(!cache.has(s)) cache.set(s,await encode(s));return cache.get(s);};
  const records=[];
  for(const {trial:t,options,...ref} of groups){
    const args=[t.before,t.after,t.target,options];
    const old=score(prior,prior.plan(...args),t);
    const lite=score(delta,delta.plan(...args),t);
    const enhanced=await delta.planLocal(...args,local);
    const model=score(delta,enhanced,t);
    records.push({...ref,old,lite,model});
  }
  const summary={};
  for(const name of ['main','extra','software','other','unseen','projects']){
    const group=records.filter(r=>r.group===name);
    summary[name]={};
    for(const mode of ['missing','note','mergedLeft','mergedRight','missingRight','translated','occupied']){
      const rows=group.filter(r=>mode==='occupied'?!['missing','note'].includes(r.mode):r.mode===mode);
      summary[name][mode]=Object.fromEntries(['old','lite','model'].map(v=>[v,counts(rows,v)]));
    }
  }
  return {count:records.length,inputs:hash(JSON.stringify(groups)),summary,records};
}
if(require.main===module) (async()=>{
  const [root,dir,prior,flag,...extra]=process.argv.slice(2);
  if(!prior||extra.length||flag && flag!=='--check') throw Error('Usage: node eval/domains.js TREES MODEL_DIR V5_DELTA_JS [--check]');
  const results=await run(root,dir,archive(prior));
  if(flag){
    const stored=JSON.parse(fs.readFileSync(path.join(__dirname,'domain-results.json'),'utf8'));
    require('node:assert/strict').deepEqual(results,stored);
    console.log('Reproduced '+results.count+' local embedding trials.');
  }else console.log(JSON.stringify(results,null,2));
})().catch(err=>{console.error(String(err).slice(0,600));process.exitCode=1;});
module.exports={domains,synthetic,counts,run};
