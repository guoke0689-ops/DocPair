// Cross-language retrieval over a single document. It may veto a suspect
// suggestion but can never create or redirect a writable edit.
(function(root,factory) {
  if(typeof module==='object' && module.exports) module.exports=factory(require('./context'));
  else root.DocPairPlacement=factory(root.DocPairContext);
})(globalThis,function(context) {
  'use strict';
  const plain=r=>r && !r.complex && r.text.length<=900 &&
    !/^[\s]*[>#@!:+|*-]|[\d`\[\]{}<>|]|https?:\/\//iu.test(r.text) &&
    /\p{L}/u.test(r.text);
  const split=s=>s.replace(/\b(?:e\.g|i\.e|Mr|Dr|Mrs|etc)\./gi,m=>m.replaceAll('.','·')).split(/(?<=[。！？!?；;])\s*|(?<=\.)\s+/u).filter(x=>/\p{L}/u.test(x));
  function cosine(a,b){
    if(!a || !b || !a.length || a.length!==b.length) return -1;
    let sum=0;
    for(let i=0;i<a.length;i++) sum+=a[i]*b[i];
    return Number.isFinite(sum)?Math.max(-1,Math.min(1,sum)):-1;
  }
  function evidence(source,target,score){
    return Object.freeze({sourceLine:source.line,targetLine:target.line,via:'embedding',
      similarity:+score.toFixed(3),terms:Object.freeze([])});
  }
  function evidenceAt(change,row,method,proof,conflict=false){
    const reason=conflict?'两侧的动作或否定条件可能相反，请人工核对。':
      method==='existing'?'译文中找到相近内容，请核对是否已合译。':
      method==='embedding'?'两侧译文分别与原文邻段对应。请在参照行前核对新增内容。':
      '可能存在合译或顺序变化，请核对原文和译文。';
    const location=Object.freeze({line:row.line,method,confidence:'medium',
      ...(method==='embedding'?{side:'before'}:{}),...(conflict?{conflict:true}:{}),
      evidence:Object.freeze(proof)});
    return Object.freeze({...change,eligible:false,placement:null,start:null,end:null,
      targetLine:row.line,targetText:'',location,reason});
  }
  function mismatch(x,y){
    const a=context.concepts(x.text),b=context.concepts(y.text);
    // Negations matter even with a near-perfect cosine match.
    return context.compare(a,b).conflict;
  }
  function candidates(old,fresh,current,changes){
    const entries=new Map(),source=new Map();
    for(const s of fresh) for(const [i,r] of s.blocks.entries()) source.set(r.line,{s,i});
    const seen=new Map();
    for(const s of old) for(const [i,r] of s.blocks.entries())
      seen.set(r.text,seen.has(r.text)?null:{s,i,r});
    const targets=[];
    for(const s of current) for(const [i,row] of s.blocks.entries())
      if(plain(row))targets.push({section:s,i,row});
    for(const change of changes){
      if(change.kind!=='added' || change.eligible || change.location?.conflict ||
        ['history','relative','section'].includes(change.location?.method)) continue;
      const f=source.get(change.sourceLine);
      if(!f || f.i<1 || f.i+1>=f.s.blocks.length) continue;
      const [a,x,b]=f.s.blocks.slice(f.i-1,f.i+2);
      if(![a,x,b].every(plain) || seen.has(x.text)) continue;
      const L=seen.get(a.text),R=seen.get(b.text);
      if(!L || !R || L.s!==R.s || L.i+1!==R.i || L.s.key!==f.s.key) continue;
      if([a,b,x].some(r=>f.s.blocks.filter(q=>q.text===r.text).length!==1)) continue;
      // Heading depth constrains the search, but ordinal chapter numbers
      // need not agree. Explicit stable anchors must agree when present.
      const rows=targets.filter(t=>L.s.level===t.section.level &&
        (!L.s.anchor || L.s.anchor===t.section.anchor));
      if(rows.length<1 || rows.length>160) continue;
      entries.set(change,{a:L.r,x,b:R.r,rows});
      if(entries.size>=32) break;
    }
    return entries;
  }
  async function refine(old,fresh,current,changes,encode,progress){
    const tasks=candidates(old,fresh,current,changes);
    const memo=new Map(), updates=new Map();
    async function vector(s){
      if(!memo.has(s)){
        if(memo.size>=512) return null;
        memo.set(s,await encode(s));
        if(progress) await progress(memo.size);
      }
      return memo.get(s);
    }
    for(const [change,{a,x,b,rows}] of tasks){
      const va=await vector(a.text),vx=await vector(x.text),vb=await vector(b.text);
      if(!va || !vx || !vb || memo.size+rows.filter(r=>!memo.has(r.row.text)).length>512) continue;
      const ranked=[];
      for(const item of rows){
        const v=await vector(item.row.text);
        ranked.push({...item,a:cosine(va,v),b:cosine(vb,v),x:cosine(vx,v)});
      }
      const top=k=>ranked.slice().sort((p,q)=>q[k]-p[k]);
      const [la,l2]=top('a'), [rb,r2]=top('b'), [possible,x2]=top('x');
      let left=la,right=rb;
      // Rank an ordered pair against the best independent matches. A strong
      // neighbor can disambiguate a short sentence on the other side.
      const pairs=[];
      for(let i=1;i<ranked.length;i++) {
        const p=ranked[i-1],q=ranked[i];
        if(p.section!==q.section || p.i+1!==q.i) continue;
        if(Math.min(p.a,q.b)<0.425 || p.a+q.b<1.17 || la.a-p.a+rb.b-q.b>0.14) continue;
        if(p.a+q.b-p.b-q.a<0.11 || q.b<q.x-0.025 || p.a<p.x-0.025) continue;
        pairs.push({p,q,score:p.a+q.b});
      }
      pairs.sort((p,q)=>q.score-p.score);
      const joint=pairs.length && (!pairs[1] || pairs[0].score-pairs[1].score>=0.105);
      if(joint) {left=pairs[0].p;right=pairs[0].q;}

      const credible=(hit,next,k)=>hit[k]>=0.54 && hit[k]-(next?.[k]??-1)>=0.065;
      const direct=credible(possible,x2,'x') && possible.x>=0.68 &&
        possible.x>Math.max(possible.a,possible.b)+0.05;
      const conflict=direct && mismatch(x,possible.row);
      if(direct && ((possible.section===left.section && possible.i===left.i+1) ||
         (possible.section===right.section && possible.i+1===right.i))){
        updates.set(change,evidenceAt(change,possible.row,conflict?'range':'existing',
          [evidence(x,possible.row,possible.x)],conflict));
        continue;
      }
      // Compare complete neighbors and individual clauses. A combined target
      // sentence must not be mistaken for an empty inter-paragraph gap.
      let integrated=null,uncertain=null;
      for(const [neighbor,match,key] of [[a,left,'a'],[b,right,'b']]){
        const fragments=split(match.row.text);
        if(fragments.length>split(neighbor.text).length) uncertain=match.row;
        if(fragments.length>1){
          for(const part of fragments.slice(0,6)){
            const vs=await vector(part), near=cosine(vx,vs);
            if(near>=0.66 && near>Math.max(cosine(va,vs),cosine(vb,vs))+0.07)
              integrated={row:match.row,near,conflict:mismatch(x,{text:part})};
          }
        }
        if(match.x>=0.58 && match.x>=match[key]-0.055) uncertain=match.row;
      }
      if(integrated){
        const {row,near,conflict}=integrated;
        updates.set(change,evidenceAt(change,row,conflict?'range':'existing',[evidence(x,row,near)],conflict));
        continue;
      }
      if(change.location?.method==='existing') continue;
      const repeated=[left,right].some(hit=>ranked.filter(r=>r.row.text===hit.row.text).length>1);
      if(repeated) continue;
      const reliable=joint || credible(left,l2,'a') && credible(right,r2,'b');
      const adjacent=left.section===right.section && left.i+1===right.i;
      const proof=[evidence(a,left.row,left.a),evidence(b,right.row,right.b)];
      if(!reliable || !adjacent){
        if(change.location?.side && ((reliable && !adjacent) || uncertain || Math.min(left.a,right.b)<0.37))
          updates.set(change,evidenceAt(change,uncertain||left.row,'range',proof));
        continue;
      }
      const clash=mismatch(a,left.row) || mismatch(b,right.row);
      if(uncertain || clash || (!joint && (left.a<=left.b+0.035 || right.b<=right.a+0.035)) ||
         (possible.section===left.section && possible.i>=left.i && possible.i<=right.i &&
          possible.x>=0.68 && possible.x>=Math.max(possible.a,possible.b))){
        if(change.location?.side || clash) updates.set(change,evidenceAt(change,uncertain||right.row,'range',proof,clash));
        continue;
      }
      updates.set(change,evidenceAt(change,right.row,'embedding',proof));
    }
    return {changes:Object.freeze(changes.map(c=>updates.get(c)||c)),candidates:tasks.size,
      passages:memo.size,reviewed:updates.size};
  }
  return Object.freeze({refine,cosine});
});
