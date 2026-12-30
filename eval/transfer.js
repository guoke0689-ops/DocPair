'use strict';
const fs=require('node:fs'), path=require('node:path');
const {createHash}=require('node:crypto');
const {pairs}=require('./field');
const projects=require('./projects.json');
const earlier=require('./plain.json');
function visible(s){
  return s.trim().replace(/^[-*+]\s+/,'').replace(/\[([^\]]+)\]\([^)]+\)/g,'$1')
    .replace(/[*`]/g,'').replace(/\s+/g,' ').trim();
}
function select(root){
  const bytes=fs.readFileSync(path.join(__dirname,'transfer.json'));
  if(createHash('sha256').update(bytes).digest('hex')!=='1beccb3afb26b5dd139f54f85c67b98a4e431b6264e92d6e6a4b68ae4c0315c1')
    throw Error('Transferred example manifest changed.');
  const manifest=JSON.parse(bytes);
  if(new Set(manifest.map(r=>r.slug)).size!==projects.length || manifest.length!==projects.length) throw Error('Missing project.');
  return manifest.map(({slug,file,target,lines})=>{
    const project=projects.find(p=>p.slug===slug);
    if(!pairs(root,project).paired.some(r=>r.file===file && r.target===target) ||
        earlier.some(r=>r.slug===slug && r.file===file)) throw Error('Unpaired or overlapping page.');
    const read=f=>fs.readFileSync(path.join(root,slug,f),'utf8').split(/\r?\n/);
    const a=read(file),b=read(target);
    const rows=lines.flatMap(([i,j])=>[visible(a[i-1]),visible(b[j-1])]);
    if(rows.length!==6 || rows.some(s=>!s || /[\d`|<>]|https?:\/\//.test(s)))
      throw Error('Unexpected content in '+slug);
    return [slug,...rows];
  });
}
module.exports={select,visible};
