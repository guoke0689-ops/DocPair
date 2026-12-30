'use strict';
// Check whether adding the optional ranker changes any historical boundaries.
const fs=require('node:fs'),path=require('node:path');
const {pairs}=require('./field');
const delta=require('../src/delta');
async function run(root,model){
  const encoder=await require('../src/local-model').load(model);
  const summary={changedPages:0,added:0,protectedPages:0,modelCandidates:0,points:0,distinct:0,writable:0,differences:[]};
  const sites=new Set();
  for(const p of require('./projects.json').filter(p=>p.prior)){
    const previous=new Map(pairs(root,{...p,slug:p.prior}).paired.map(x=>[x.file,x.target]));
    const read=(dir,file)=>delta.normalize(fs.readFileSync(path.join(root,dir,file),'utf8'));
    for(const {file,target} of pairs(root,p).paired){
      if(previous.get(file)!==target) continue;
      const a=read(p.prior,file),b=read(p.slug,file);
      if(a===b) continue;
      const zh=read(p.prior,target);
      const basic=delta.plan(a,b,zh);
      // Keep the ordinary scan on protected input. Never bypass the model gate.
      const restricted=[a,b,zh].some(delta.containsSecret);
      if(restricted) summary.protectedPages++;
      const local=restricted?basic:await delta.planLocal(a,b,zh,{},encoder);
      summary.changedPages++;
      summary.modelCandidates+=local.local?.candidates||0;
      for(const [index,c] of local.changes.entries()){
        if(c.kind!=='added') continue;
        summary.added++;
        if(c.eligible) summary.writable++;
        const coord=r=>r.location?.side?[r.targetLine,r.location.side]:null;
        if(coord(c)){
          summary.points++;
          sites.add(JSON.stringify([p.slug,file,...coord(c)]));
        }
        if(JSON.stringify(coord(c))!==JSON.stringify(coord(basic.changes[index]))) {
          summary.differences.push({slug:p.slug,file,line:c.sourceLine,old:coord(basic.changes[index]),model:coord(c)});
        }
      }
    }
  }
  summary.distinct=sites.size;
  return summary;
}
if(require.main===module) run(process.argv[2],process.argv[3]).then(data=>console.log(JSON.stringify(data,null,2)));
module.exports={run};
