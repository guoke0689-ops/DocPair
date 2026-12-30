'use strict';
// Included only by scripts/enhanced.js. Data and runtime are embedded in
// the standalone file. Verify *all* bytes before importing either module.
globalThis.DocPairOffline=(()=>{
  let promise;
  async function init(){
    if(document.readyState==='loading')
      await new Promise(resolve=>document.addEventListener('DOMContentLoaded',resolve,{once:true}));
    const {hashes,create}=globalThis.DocPairVectors;
    const assets={};
    for(const [name,want] of Object.entries(hashes)){
      const nodes=Array.from(document.querySelectorAll('[data-dp="'+name+'"]'));
      const data=new Uint8Array(nodes.reduce((n,node)=>n+Number(node.dataset.size),0));
      let offset=0;
      for(const part of nodes){
        const raw=atob(part.textContent.trim());
        for(let i=0;i<raw.length;i++) data[offset++]=raw.charCodeAt(i);
      }
      const digest=await crypto.subtle.digest('SHA-256',data);
      const got=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
      if(got!==want) throw Error('Local model integrity check failed.');
      assets[name]=data;
    }
    const url=name=>URL.createObjectURL(new Blob([assets[name]],{type:'text/javascript'}));
    const backend=url('ort.wasm.bundle.min.mjs'),glue=url('ort-wasm-simd-threaded.mjs');
    const wasm=URL.createObjectURL(new Blob([assets['ort-wasm-simd-threaded.wasm']],{type:'application/wasm'}));
    try{return await create(await import(backend),assets,{mjs:glue,wasm});}
    finally{URL.revokeObjectURL(backend);URL.revokeObjectURL(glue);URL.revokeObjectURL(wasm);}
  }
  return Object.freeze({load:()=>promise??=init().catch(err=>{promise=null;throw err;})});
})();
