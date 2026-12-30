'use strict';
// A corpus is a directory of pinned repository snapshots. Read Markdown only.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {check} = require('../src/check');
const delta = require('../src/delta');
const projects = require('./projects.json');

function list(root, rel = '') {
  const dir = path.join(root, rel);
  if (!fs.lstatSync(dir).isDirectory()) throw Error('Expected a directory: ' + dir);
  return fs.readdirSync(dir, {withFileTypes: true}).flatMap(e => {
    const file = rel ? rel + '/' + e.name : e.name;
    if (e.isDirectory() && !['.git','node_modules'].includes(e.name)) return list(root, file);
    if (e.isFile() && /\.mdx?$/.test(file) && fs.statSync(path.join(root,file)).size <= 2*1024*1024) return file;
    return [];
  }).sort();
}

function pairs(root, p) {
  const {src,dst,en,zh} = p;
  const left = list(path.join(root,p.slug,src));
  const right = src === dst ? left : list(path.join(root,p.slug,dst));
  const files = left.filter(f => f.endsWith(en));
  const targets = new Set(right.filter(f => f.endsWith(zh) &&
    (p.slug!=='tdesign-vue-next' || (!f.endsWith(en) && !f.endsWith('/api_en.md')))));
  const paired = [], sourceOnly = [];
  for (const rel of files) {
    const other = rel.slice(0,rel.length - en.length) + zh;
    const file = src + '/' + rel, target = dst + '/' + other;
    if (targets.delete(other)) paired.push({file,target});
    else sourceOnly.push(file);
  }
  return {paired,sourceOnly,targetOnly:[...targets].map(f => dst + '/' + f)};
}

function scan(root,p) {
  const {paired,sourceOnly,targetOnly} = pairs(root,p);
  if (!paired.length) throw Error('No paired files: ' + p.slug);
  const previous = p.prior ? new Set(pairs(root,{...p,slug:p.prior}).paired.map(row=>row.file)) : null;
  const hash = crypto.createHash('sha256');
  const read = (slug,f) => {
    const bytes = fs.readFileSync(path.join(root,slug,f));
    hash.update(JSON.stringify([slug,f,bytes.length])).update(bytes);
    return bytes.toString('utf8');
  };
  const findings = [], history = [], codes = {};
  let flagged = 0, errors = 0;
  const historical = previous ? {compared:0,sourceChanged:0,targetUnchanged:0,added:0,modified:0,deleted:0,eligible:0,locatedModified:0,locatedDeleted:0,locatedAdded:0,additionSites:0,additionRanges:0,additionExisting:0,additionDraftable:0,currentEligible:0} : null;
  for (const {file,target} of paired) {
    const source = read(p.slug,file), translation = read(p.slug,target);
    const issues = check(source,translation,{sourceLang:'en',targetLang:'zh'});
    if (issues.length) flagged++;
    for (const {code,level,sourceLine,targetLine} of issues) {
      findings.push({file,target,code,level,sourceLine,targetLine});
      codes[code] = 1 + (codes[code] || 0);
      if (level === 'error') errors++;
    }
    if (!previous?.has(file)) continue;
    historical.compared++;
    const old = read(p.prior,file), oldTarget = read(p.prior,target);
    if (delta.normalize(old) === delta.normalize(source)) continue;
    const targetChanged = delta.normalize(oldTarget) !== delta.normalize(translation);
    const {summary,changes} = delta.plan(old,source,oldTarget,{sourceLang:'en',targetLang:'zh'});
    historical.sourceChanged++;
    if (!targetChanged) historical.targetUnchanged++;
    for (const k of ['added','modified','deleted','eligible']) historical[k] += summary[k];
    const added=changes.filter(c=>c.kind==='added');
    const points=added.filter(c=>c.location?.side || c.placement);
    const coverage = {
      locatedModified:changes.filter(r=>r.kind==='modified' && r.targetLine!=null).length,
      locatedDeleted:changes.filter(r=>r.kind==='deleted' && r.targetLine!=null).length,
      locatedAdded:points.length,
      additionSites:new Set(points.map(c=>[c.targetLine,c.location?.side||c.placement].join('/'))).size,
      additionRanges:added.filter(c=>c.location?.method==='range').length,
      additionExisting:added.filter(c=>c.location?.method==='existing').length,
      additionDraftable:added.filter(c=>c.eligible).length,
      currentEligible:delta.plan(old,source,translation).summary.eligible
    };
    for(const [key,count] of Object.entries(coverage)) historical[key]+=count;
    history.push({file,target,targetChanged,...summary,...coverage});
  }
  return {slug:p.slug,paired:paired.length,sourceOnly:sourceOnly.length,targetOnly:targetOnly.length,
    flagged,errors,warnings:findings.length-errors,codes,historical,sha256:hash.digest('hex'),
    detail:{sourceOnly,targetOnly,findings,history}};
}
function run(root, detailed=false) {
  return projects.map(p=>{
    const {detail,...summary} = scan(root,p);
    return detailed ? {...summary,detail} : summary;
  });
}
if (require.main === module) {
  const [, ,root,flag] = process.argv;
  if (!root || flag && flag !== '--detail') throw Error('Usage: node eval/field.js TREES [--detail]');
  console.log(JSON.stringify(run(root,Boolean(flag)),null,2));
}
module.exports = {pairs,scan,run};
