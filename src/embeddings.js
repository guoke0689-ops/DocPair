// The optional offline encoder has no network transport. Token IDs and
// model bytes come from one fixed multilingual MiniLM export.
(function(root,factory) {
  const api=factory();
  if(typeof module==='object' && module.exports) module.exports=api;
  else root.DocPairVectors=api;
})(globalThis,function(){
  'use strict';
  const hashes=Object.freeze({
    'model_quantized.onnx':'66fc00f5f29afcaff34092e1bdd20008ca3918265a82fb9695a551e510cc4ebc',
    'tokenizer.json':'b60b6b43406a48bf3638526314f3d232d97058bc93472ff2de930d43686fa441',
    'ort.wasm.bundle.min.mjs':'e53392ea5f0e654acf1866c16564b340661ed5d238f692c3c2bd40b940f924a2',
    'ort-wasm-simd-threaded.mjs':'30dd851d9c00622940500f71ddd2ff8820c5cb65270816080175b958705385a8',
    'ort-wasm-simd-threaded.wasm':'71aef04959c5c1b6de461b6538e2058e306610034a85aad2742d0c7fd4533fe4'
  });
  // Unigram best-path segmentation with a bounded search over code points.
  // NFKC approximates the tokenizer's precompiled normalization table.
  function segmenter({model}){
    if(model.type!=='Unigram' || model.unk_id!==3) throw Error('Expected Unigram vocabulary.');
    const vocab=new Map();
    let longest=0, floor=0;
    model.vocab.forEach(([w,score],id)=>{
      if(id<4) return;
      vocab.set(w,id);
      longest=Math.max(longest,Array.from(w).length);
      floor=Math.min(floor,score);
    });
    return function tokens(text){
      const ids=[0];
      for(const word of text.normalize('NFKC').trim().split(/\s+/u)){
        if(!word) continue;
        const s=Array.from('▁'+word), n=s.length;
        if(n>1024) return null;
        const scores=new Float64Array(n+1).fill(-Infinity), path=[];
        scores[0]=0;
        for(let i=0;i<n;i++){
          let piece='';
          for(let j=i;j<n && j-i<longest;j++){
            piece+=s[j];
            const id=vocab.get(piece)??(j===i?3:null);
            if(id==null) continue;
            const next=scores[i]+(id===3?floor-10:model.vocab[id][1]);
            if(next>scores[j+1]) {scores[j+1]=next;path[j+1]=[i,id];}
          }
        }
        const rev=[];
        for(let k=n;k>0;k=path[k][0]) rev.push(path[k][1]);
        for(const id of rev.reverse()) if(id!==3 || ids.at(-1)!==3) ids.push(id);
        if(ids.length>127) return null;
      }
      if(ids.length<2 || ids.filter(id=>id===3).length*4>=ids.length) return null;
      return ids.concat(2);
    };
  }
  async function create(ort,assets,mjs){
    ort.env.wasm.numThreads=1;
    ort.env.wasm.proxy=false;
    if(typeof mjs==='object' && 'wasm' in mjs){
      ort.env.wasm.initTimeout=20000;
      // Blob modules cannot resolve relative asset names. Explicitly name
      // both in-memory objects, including the WASM binary.
      ort.env.wasm.wasmPaths=mjs;
    }else{
      // ORT leaves its initialization timer active after success. With
      // local bytes already loaded, avoid keeping the Node CLI alive.
      ort.env.wasm.initTimeout=0;
      ort.env.wasm.wasmBinary=assets['ort-wasm-simd-threaded.wasm'];
      ort.env.wasm.wasmPaths={mjs};
    }
    const tokenize=segmenter(JSON.parse(new TextDecoder().decode(assets['tokenizer.json'])));
    const session=await ort.InferenceSession.create(assets['model_quantized.onnx'],{executionProviders:['wasm']});
    return async text=>{
      const ids=tokenize(text);
      if(!ids) return null;
      const tensor=values=>new ort.Tensor('int64',BigInt64Array.from(values,BigInt),[1,ids.length]);
      // A single unpadded sentence per pass makes quantization independent
      // of batch composition. Normalize the sum for cosine similarity.
      const out=await session.run({input_ids:tensor(ids),attention_mask:tensor(ids.map(()=>1)),
        token_type_ids:tensor(ids.map(()=>0))});
      const state=out.last_hidden_state;
      try {
        if(state.dims[2]!==384 || state.dims[1]!==ids.length) throw Error('Unexpected model output.');
        const vector=new Float32Array(384);
        const data=state.data;
        for(let i=0;i<data.length;i++) vector[i%384]+=data[i];
        const norm=Math.hypot(...vector);
        return Number.isFinite(norm)&&norm>0 ? vector.map(x=>x/norm) : null;
      }finally{state.dispose();}
    };
  }
  return Object.freeze({hashes,segmenter,create});
});
