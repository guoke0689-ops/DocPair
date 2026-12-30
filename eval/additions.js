'use strict';

// Read the pinned snapshots as text only. A shared boundary counts once.
// The follow-up translation never participates in the original decision.
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const projects = require('./projects.json');
const reviews = require('./position-review.json');
const {pairs} = require('./field');
const delta = require('../src/delta');
const digest = x=>createHash('sha256').update(x).digest('hex');
const reference = 'edafe910288bdf08d287f7996f43dc53a21ecb36bfdf6c917c478d21d2e388b5';
const siteKey = s=>[s.slug,s.file,s.line,s.side].join('\0');
const reviewBySite = new Map(reviews.map(r=>[siteKey(r),r]));
const hashes = {
  'context.js':'f41c2a849e6e133cdb559bb6ef452c2069a214393ea9a2997548ed9cbfe05693',
  'delta.js':'e7a2879df469b9a2f61f1fc4a31047a4a781077e310bbd508fe9dd1803b5fc34'
};
function archive(file) {
  if(path.basename(file)!=='delta.js') throw Error('Expected DocPair 5.0.0 src/delta.js.');
  const context={};
  for(const [name,sha] of Object.entries(hashes)) {
    const bytes=fs.readFileSync(path.join(path.dirname(file),name));
    if(digest(bytes)!==sha) throw Error('Expected archived DocPair 5.0.0 '+name+'.');
    require('node:vm').runInNewContext(bytes.toString('utf8'),context);
  }
  return context.DocPairDelta;
}

function run(root,engine=delta) {
  const sites=new Map(), groups=[], followup=[];
  const inputs=createHash('sha256'), decisions=createHash('sha256');
  for (const p of projects.filter(p=>p.prior)) {
    const prior=new Map(pairs(root,{...p,slug:p.prior}).paired.map(x=>[x.file,x.target]));
    const group={slug:p.slug,total:0,points:0,sites:0,ranges:0,existing:0,unknown:0,draftable:0};
    for (const {file,target} of pairs(root,p).paired) {
      if(prior.get(file)!==target) continue;
      const read=(folder,name)=>engine.normalize(fs.readFileSync(path.join(root,folder,name),'utf8'));
      const old=read(p.prior,file), source=read(p.slug,file);
      if(old===source) continue;
      const zh=read(p.prior,target), current=read(p.slug,target);
      inputs.update(JSON.stringify([p.slug,p.priorCommit,p.commit,file,target,...[old,source,zh,current].map(digest)])+'\n');
      const lines=zh.split('\n');
      let later;
      for (const c of engine.plan(old,source,zh).changes) {
        if (c.kind!=='added') continue;
        group.total++;
        const loc=c.location, side=loc?.side || c.placement;
        decisions.update(JSON.stringify([p.slug,file,c.sourceLine,c.location,c.eligible,c.placement])+'\n');
        if (c.eligible) group.draftable++;
        else if ([c.start,c.end,c.placement].some(x=>x!==null)) throw Error('Read-only item has edit coordinates.');
        if (!loc) { group.unknown++; continue; }
        if (!Number.isSafeInteger(loc.line) || loc.line<1 || loc.line>lines.length || loc.line!==c.targetLine)
          throw Error('Reference outside translation.');
        if (loc.method==='range') {
          if (side || !Number.isSafeInteger(loc.endLine) || loc.endLine<loc.line || loc.endLine>lines.length)
            throw Error('Invalid range.');
          group.ranges++;
        } else if (loc.method==='existing') {
          if (side) throw Error('An existing block must not receive an insertion.');
          group.existing++;
        } else {
          if (!['before','after'].includes(side)) throw Error('Expected explicit side.');
          group.points++;
          const key=siteKey({slug:p.slug,file,line:loc.line,side});
          if (!sites.has(key)) {
            sites.set(key,{slug:p.slug,file,target,line:loc.line,side,sourceLines:[]});
            group.sites++;
          }
          const site=sites.get(key);
          site.sourceLines.push(c.sourceLine);
          if(loc.method!=='history') continue;
          if(c.eligible || !Object.isFrozen(c) || !Object.isFrozen(loc)) throw Error('Unsafe history result.');
          if(!later) later=new Map(engine.plan(old,source,current).changes.filter(x=>x.kind==='added').map(x=>[x.sourceLine,x]));
          const newDecision=later.get(c.sourceLine), ref=reviewBySite.get(key)?.followup;
          if(!newDecision || !ref || !current.split('\n')[ref.line-1]?.trim() ||
             !['present','missing'].includes(ref.status)) throw Error('Missing independent review for '+file+' at '+loc.line+'.');
          if(!site.historyLines) {
            site.historyLines=[];
            followup.push({slug:p.slug,file,line:loc.line,side,currentLine:ref.line,status:ref.status,results:[]});
          }
          site.historyLines.push(c.sourceLine);
          const entry=followup.find(row=>siteKey(row)===key);
          entry.results.push({sourceLine:c.sourceLine,method:newDecision.location?.method||null,
            line:newDecision.targetLine,side:newDecision.location?.side||newDecision.placement,draftable:newDecision.eligible});
        }
      }
    }
    groups.push(group);
  }
  return {groups,sites:[...sites.values()],inputs:inputs.digest('hex'),decisions:decisions.digest('hex'),followup};
}

function verify(current,baseline) {
  if(digest(JSON.stringify(baseline))!==reference) throw Error('Stored 5.0.0 decisions changed.');
  if(current.inputs!==baseline.inputs || current.groups.some((g,i)=>g.total!==baseline.groups[i]?.total))
    throw Error('The historical input sets differ.');
  const sites=new Map(current.sites.map(s=>[siteKey(s),s]));
  for(const site of baseline.sites) {
    const now=sites.get(siteKey(site));
    if(!now || site.sourceLines.some(line=>!now.sourceLines.includes(line))) throw Error('Previous reference changed.');
  }
  if(sites.size!==reviews.length || reviewBySite.size!==sites.size ||
      [...sites.keys()].some(k=>!reviewBySite.has(k))) throw Error('Review coverage differs from the recorded sites.');
  for(const r of reviews) if(!['supported','wrong','uncertain'].includes(r.verdict)||!r.note) throw Error('Missing review verdict.');
  return {...current,baseline,reviewDigest:digest(JSON.stringify(reviews))};
}

module.exports={run,verify,archive};
if(require.main===module) {
  try {
    const [root,...args]=process.argv.slice(2);
    let check=false, v5;
    const usage='Usage: node eval/additions.js TREES [--v5 PATH_TO_5/src/delta.js] [--check]';
    if(!root || root.startsWith('-')) throw Error(usage);
    while(args.length) {
      const arg=args.shift();
      if(arg==='--check' && !check) check=true;
      else if(arg==='--v5' && args[0] && !v5) v5=args.shift();
      else throw Error(usage);
    }
    const saved=check || !v5 ? require('./additions.json') : null;
    const baseline=v5 ? run(root,archive(v5)) : saved.baseline;
    const data=verify(run(root),baseline);
    if(check) {
      if(JSON.stringify(data)!==JSON.stringify(saved)) throw Error('Historical addition records changed.');
      console.log('Reproduced '+data.sites.length+' sites across '+data.groups.reduce((n,g)=>n+g.total,0)+
        ' added blocks. Baseline '+(v5?'replayed':'read from archive')+'.');
    } else console.log(JSON.stringify(data,null,2));
  } catch(e) {
    console.error(e.code?'Unable to read the snapshots or the pinned engine.':e.message);
    process.exitCode=1;
  }
}
