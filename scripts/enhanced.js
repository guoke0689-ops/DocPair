#!/usr/bin/env node
'use strict';
// Offline-only build. The 5 exact resources are validated before writing.
// No external script or model URLs, file system traversal or auto-install.
const fs=require('node:fs'),path=require('node:path');
const {build}=require('./site');
const {readModel}=require('../src/local-model');
const root=path.join(__dirname,'..');
function writeEnhanced(dir,dest){
  const assets=readModel(dir);
  const read=name=>fs.readFileSync(path.join(root,name),'utf8');
  const tag='<script>\n'+read('web/local.js').replace(/<\/script/gi,'<\\/script')+'\n</script>\n';
  const before=build().replace("script-src 'self' 'unsafe-inline'", "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:")
    .replace("connect-src 'none'", 'connect-src blob:')
    .replace('<title>DocPair ·','<title>DocPair MiniLM ·')
    .replace('<script>\n',()=>tag+'<script>\n')
    .replace('</body></html>','');
  const fd=fs.openSync(dest,'wx');
  const write=s=>fs.writeFileSync(fd,s);
  try{
    write(before);
    for(const name of ['Apache-2.0.txt','ORT-LICENSE.txt','ORT-ThirdPartyNotices.txt','MODEL.txt']){
      const notice=read('notices/'+name).replace(/<\/script/gi,'<\\/script');
      write('<script type="text/plain" data-license="'+name+'">\n'+notice+'\n</script>\n');
    }
    for(const [file,data] of Object.entries(assets)){
      for(let i=0;i<data.length;i+=786432){
        const part=data.subarray(i,i+786432);
        write('<script type="application/octet-stream" data-dp="'+file+'" data-size="'+part.length+'">'+part.toString('base64')+'</script>\n');
      }
    }
    write('</body></html>\n');
  }finally{fs.closeSync(fd);}
}
if(require.main===module){
  if(process.argv.length!==4) throw Error('Usage: node scripts/enhanced.js MODEL_DIR OUTPUT.html');
  writeEnhanced(process.argv[2],process.argv[3]);
}
module.exports={writeEnhanced};
