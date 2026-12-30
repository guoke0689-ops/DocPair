'use strict';
// Paired whole-paragraph deletions. Operate on strings, including for controls.
const path=require('node:path'),fs=require('node:fs'),vm=require('node:vm');
const {createHash}=require('node:crypto');
const {select}=require('./locations');
const {pairs}=require('./field');
const projects=require('./projects.json');
const digest=data=>createHash('sha256').update(data).digest('hex');
function archived(dir,version){
  const box={};
  const signatures=version===5?
    {meaning:'2e82efd9c6549b8eff1402a641d1c1acab26e7951e0ea15ed7ff2df2be7f8c3e',
     check:'4becb21d226d2ec936d1a9ad3e6e5a71c1126829c0c24bf557a58f9ee8cffefb'}:
    version===4?
    {meaning:'c320b90d00a582e902aebbb5efa0fb6bd4a7f790a5ee073fbb49173a9b3c0403',
     check:'e66e2aa9bfd2bda06f55c5173198e7414f1a2968b807c8b439c6a6e3c3e26026'}:
    version===3?
    {meaning:'355b516cbba6bdb98ae1d03737b95eb93587123f4d50d137e3c975da0e81a63b',
     check:'af7896670f6a45952b00d792f2aec1d41def7d86ea13aa4aa36f9f8650037de8'}:
    {meaning:'5bd3f36459c401cf1fbf39921b87c7b53d49424a3f38792b08724e424242b8b9',
    check:'fbdc4c3929b6abb0e9ec44688f617875bc1532d64f4055843afb1ccbe85e80c3'};
  for(const [name,expected] of Object.entries(signatures)){
    const buffer=fs.readFileSync(path.join(dir,name+'.js'));
    if(digest(buffer)!==expected) throw Error('Expected original DocPair '+version+'.0.0 source modules.');
    vm.runInNewContext(buffer.toString('utf8'),box);
  }
  return box.DocPair.check;
}
function joinParagraph(lines,index){
  const neighbour=row=>row && !/^\s|^[#<>!:@*~+-]|\||\d+[.)]\s/.test(row) &&
    /[。！？.!?]$/.test(row) && /\p{Script=Han}{2}/u.test(row);
  if(!neighbour(lines[index])) return;
  let k=index-2;
  if(!neighbour(lines[k]) || lines[k-1]?.trim()) {
    k=index+2;
    if(!neighbour(lines[k]) || lines[k+1]?.trim()) return;
  }
  if(lines[(index+k)/2].trim()) return;
  const out=lines.slice(),start=Math.min(index,k);
  // Keep both sentences and their punctuation. Remove only the paragraph break.
  out.splice(start,3,lines[start]+' '+lines[start+2]);
  return out.join('\n');
}
const id=h=>JSON.stringify([h.code,h.sourceLine,h.evidence]);
function score(engine,en,zh,hits){
  const baseline=new Set(engine(en,zh).map(id));
  const lines=zh.split('\n');
  return hits.map(({sourceLine,targetLine})=>{
    const j=targetLine-1,copy=lines.slice();
    copy[j]=''; // leave the line blank to keep all following positions fixed
    const novel=target=>engine(en,target).filter(h=>!baseline.has(id(h)));
    const deleted=novel(copy.join('\n'));
    const exact=h=>h.sourceLine===sourceLine &&
      (h.code==='missing-paragraph' ||
       (['missing-literal','missing-link','number-mismatch'].includes(h.code) &&
          h.evidence && lines[j].includes(h.evidence)));
    const merged=joinParagraph(lines,j);
    return {sourceLine,targetLine,exact:deleted.some(exact),
      paragraph:deleted.some(h=>h.sourceLine===sourceLine && h.code==='missing-paragraph'),
      empty:!deleted.some(exact) && deleted.some(h=>h.code==='empty-section'),
      merge:merged===undefined?null:novel(merged).some(h=>h.code==='missing-paragraph')};
  });
}
function read(root,slug,file){
  return fs.readFileSync(path.join(root,slug,file),'utf8').replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
}
function experiment(root,old,version=2){
  const engine=old?archived(old,version):require('../src/check').check;
  const rows=[],fingerprint=createHash('sha256');
  for(const p of projects){
    for(const {file,target} of pairs(root,p).paired) {
      const en=read(root,p.slug,file),zh=read(root,p.slug,target);
      const hits=select(en,zh,p.slug+'/'+file).filter(h=>h.kind!=='table');
      fingerprint.update(JSON.stringify([p.slug,file,target,digest(en),digest(zh),hits]));
      if(hits.length) for(const observation of score(engine,en,zh,hits)) rows.push({slug:p.slug,...observation});
    }
  }
  return {fingerprint:fingerprint.digest('hex'),rows};
}
function summary(rows){
  return {total:rows.length,exact:rows.filter(x=>x.exact).length,
    paragraph:rows.filter(x=>x.paragraph).length,empty:rows.filter(x=>x.empty).length,
    mergeControls:rows.filter(x=>x.merge!==null).length,mergeFlags:rows.filter(x=>x.merge).length};
}
function snapshot(result){
  return {fingerprint:result.fingerprint,all:summary(result.rows),
    projects:projects.map(({slug})=>({slug,...summary(result.rows.filter(r=>r.slug===slug))}))};
}
// The independent suite models additions. Here we grade the complete new
// source against each translation, so a missing *last* paragraph counts too.
function plain(engine) {
  const inputs=require('./independent').inputs();
  const summary={};
  for(const r of inputs){
    const [sourceLang,targetLang]=r.direction.split('-');
    const lines=engine(r.after,r.target,{sourceLang,targetLang})
      .filter(issue=>issue.code==='missing-paragraph').map(issue=>issue.sourceLine);
    const expected=['missing','note'].includes(r.variant)?3:r.variant==='missingRight'?5:null;
    const stats=summary[r.variant]??={total:0,exact:0,wrong:0,silent:0};
    stats.total++;
    if(!lines.length)stats.silent++;
    else if(lines.length===1 && lines[0]===expected)stats.exact++;
    else stats.wrong++;
  }
  return {fingerprint:digest(JSON.stringify(inputs)),summary};
}
// Hold the reviewed positions and judgments fixed. Recheck the same rule at the
// same source line, without treating a marker warning as a paragraph warning.
function audit(root){
  const reviews=require('./inspections-v3.json');
  const previous=require('./inspections-v4.json');
  const last=require('./inspections-v5.json');
  const check=require('../src/check').check;
  const files=new Map(), summary={paragraph:{},marker:{}};
  for(const p of projects){
    if(!reviews.some(r=>r.slug===p.slug)) continue;
    for(const {file,target} of pairs(root,p).paired){
      if(!reviews.some(r=>r.slug===p.slug && r.file===file && r.target===target)) continue;
      files.set(JSON.stringify([p.slug,file,target]),check(read(root,p.slug,file),read(root,p.slug,target)));
    }
  }
  const rows=reviews.map(({slug,file,target,sourceLine,code,verdict,active})=>{
    const hits=files.get(JSON.stringify([slug,file,target]));
    if(!hits || typeof active!=='boolean') throw Error('Missing reviewed document or v3 judgment.');
    const then=previous.filter(r=>r.slug===slug && r.file===file && r.target===target &&
      r.sourceLine===sourceLine && r.code===code && r.verdict===verdict);
    if(then.length!==1 || typeof then[0].active!=='boolean') throw Error('Missing or ambiguous v4 judgment.');
    const v4=then[0].active;
    const matches=last.filter(r=>r.slug===slug && r.file===file && r.target===target &&
      r.sourceLine===sourceLine && r.code===code && r.verdict===verdict);
    if(matches.length!==1 || typeof matches[0].active!=='boolean') throw Error('Missing or ambiguous v5 judgment.');
    const v5=matches[0].active;
    const v6=hits.some(h=>h.sourceLine===sourceLine && h.code===code);
    const group=code==='missing-paragraph'?summary.paragraph:summary.marker;
    const record=group[verdict]??={total:0,v3:0,v4:0,v5:0,v6:0};
    record.total++;
    if(active)record.v3++;
    if(v4)record.v4++;
    if(v5)record.v5++;
    if(v6)record.v6++;
    return {slug,file,target,sourceLine,code,verdict,v3:active,v4,v5,v6};
  });
  return {total:rows.length,summary,rows};
}
module.exports={experiment,score,joinParagraph,summary,snapshot,audit,plain};
if(require.main===module) {
  const [root,mode,dir,...rest]=process.argv.slice(2);
  const prior=['--v2','--v3','--v4','--v5'].includes(mode);
  if(!root||(root.startsWith('-')&&root!=='--plain')||rest.length||(prior?!dir||dir.startsWith('-'):
    dir||mode&&(root==='--plain'||!['--check','--audit'].includes(mode)))){
    throw Error('Usage: node eval/omissions.js TREES [--v2 OLD_SRC | --v3 OLD_SRC | --v4 OLD_SRC | --v5 OLD_SRC | --audit | --check] or --plain [--v5 OLD_SRC]');
  }
  if(root==='--plain') console.log(JSON.stringify(plain(prior?archived(dir,Number(mode.slice(3))):require('../src/check').check),null,2));
  else if(mode==='--audit') console.log(JSON.stringify(audit(root),null,2));
  else {
    const result=snapshot(experiment(root,dir,prior?Number(mode.slice(3)):undefined));
    if(!prior)result.plain=plain(require('../src/check').check);
    if(mode==='--check'){
      const saved=require('./omissions-v6.json');
      if(JSON.stringify(result)!==JSON.stringify(saved) ||
         [require('./omissions-v2.json'),require('./omissions-v3.json'),require('./omissions-v4.json'),require('./omissions-v5.json')]
           .some(v=>v.fingerprint!==result.fingerprint)){
        throw Error('Corpus or omission results differ.');
      }
      console.log('Verified '+result.all.total+' whole-paragraph deletions and '+result.all.mergeControls+' merge controls.');
    } else console.log(JSON.stringify(result,null,2));
  }
}
