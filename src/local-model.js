'use strict';
// Node entry point. Validate the complete resource set before loading code.
const fs=require('node:fs'), path=require('node:path'), {pathToFileURL}=require('node:url');
const {createHash}=require('node:crypto');
const {hashes,create}=require('./embeddings');
function readModel(dir) {
  const assets={};
  for(const [name,hash] of Object.entries(hashes)){
    const file=path.join(dir,name), stat=fs.lstatSync(file);
    if(!stat.isFile() || stat.size>120000000) throw Error('Not a regular model asset.');
    const bytes=fs.readFileSync(file);
    if(createHash('sha256').update(bytes).digest('hex')!==hash) throw Error('Model asset mismatch: '+name);
    assets[name]=bytes;
  }
  return assets;
}
async function load(dir) {
  const assets=readModel(dir);
  const url=file=>pathToFileURL(path.resolve(dir,file));
  const ort=await import(url('ort.wasm.bundle.min.mjs'));
  return create(ort,assets,url('ort-wasm-simd-threaded.mjs'));
}
module.exports={load,readModel};
