// Recover read-only boundaries from independent landmarks in all three inputs.
// No path, repository, network service or current translation is consulted.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DocPairHistory = factory();
})(globalThis, function () {
  'use strict';
  const normalize = s => s.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const compact = s => s.toLowerCase().trim().replace(/\s+/gu,' ');
  const secret = /\b(?:sk-[\w-]{18,}|gh[pousr]_[\w-]{20,}|github_pat_[\w-]{20,})|-----BEGIN [A-Z ]*PRIVATE KEY-----|authorization\s*:\s*bearer\s+\S{8,}/i;
  const endpoint = /^(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS) (\/[^\s]+)$/;
  const unique = (index,key,item) => index.set(key,index.has(key) ? null : item);
  const slug = s => s.toLowerCase().replace(/[^\p{L}\p{N}_.\s-]/gu,'').trim().replace(/\s+/g,'-');
  const terms = s => new Set([
    ...Array.from(s.matchAll(/`([^`\n]{2,})`/g), m=>m[1]),
    ...(s.match(/\b(?:[A-Z]{2,}\d*|[A-Z][a-z]+[A-Z][A-Za-z\d]+)\b/g)||[])
  ]);
  const linesOfCode = row => row.text.split('\n').slice(1,-1).map(s => s.trim())
    .filter(s => s && !/^(?:\/\/|#\s|<!--)/.test(s));
  const signature = row => linesOfCode(row).join('\n');
  function scan(text) {
    const lines = normalize(text).split('\n'), rows = [], heads = [], byLine = new Map();
    if (lines.length > 40000 || lines.some(s=>s.length>24000)) return null;
    const titles = new Map(), marks = new Map(), anchors = new Map(), codes = new Map();
    let depth = 0;
    for(let i=0;i<lines.length;) {
      const start=i, s=lines[i++].trim();
      if(!s) continue;
      const fence=s.match(/^(`{3,}|~{3,})/), h=s.match(/^(#{1,6})\s+(.+)$/);
      const row={line:i,index:rows.length,type:'text',depth};
      let close;
      if (fence) {
        row.type='code';
        close=new RegExp('^'+fence[1][0]+'{'+fence[1].length+',}$');
      } else if(!start && /^(---|\+\+\+)$/.test(s)) {
        row.type='meta'; close=s==='---'?/^(---|\.\.\.)$/:/^\+\+\+$/;
      } else if (s.startsWith('<!--')) {
        row.type='comment';
        if(!s.includes('-->')) close=/-->/;
      } else if (/^<head>$/i.test(s)) {
        row.type='head';close=/^<\/head>$/i;
      } else if(/^<(?:script|style|details|div|pre|section|aside|article|table|textarea|template)\b/i.test(s)) {
        // Do not use apparent Markdown landmarks inside an HTML container.
        return null;
      } else if(/^:::\s*\S/.test(s)) depth++;
      else if(s===':::') { if(!depth) return null; depth--; }
      else if(h && !depth) {
        row.type='heading';row.level=h[1].length;row.n=heads.length;
        row.id=h[2].match(/\{#([\w.:-]+)\}\s*$/)?.[1];
        row.title=h[2].replace(/\{#[\w.:-]+\}\s*$/,'').trim();
        if(row.title.includes('{#')) return null;
        row.key=row.level+':'+compact(row.title);
        row.terms=terms(row.title);
        unique(titles,row.key,row);
        if(row.id) unique(anchors,row.id,row);
        for(const term of row.terms) unique(marks,row.level+':'+term,row);
        heads.push(row);
      }
      if(close) {
        while(i<lines.length && !close.test(lines[i].trim())) i++;
        if(i===lines.length) return null;
        i++;
      }
      row.end=i;
      row.text=lines.slice(start,i).join('\n');
      if(row.type==='code') unique(codes,signature(row),row);
      rows.push(row);byLine.set(row.line,row);
    }
    if(depth || heads.length>400 || rows.length>12000) return null;
    return {text,lines,rows,heads,byLine,titles,marks,anchors,codes};
  }

  function counterpart(a,t,h) {
    if(!h || a.titles.get(h.key)!==h) return null;
    const id=h.id || slug(h.title);
    const anchored=t.anchors.get(id);
    if(h.id || t.anchors.has(id)) return anchored?.level===h.level ? anchored : null;
    const matches=new Set();
    if(t.titles.has(h.key)) matches.add(t.titles.get(h.key));
    for(const term of h.terms) {
      const k=h.level+':'+term;
      if(a.marks.get(k)===h && t.marks.has(k)) matches.add(t.marks.get(k));
    }
    if(matches.size!==1) return null;
    const [match]=matches;
    return match && !match.id ? match : null;
  }
  function available(c) {
    return c && c.kind==='added' && !c.eligible && c.start==null && c.end==null &&
      c.placement==null && !c.location?.conflict && !c.location?.side &&
      (c.location?.method==='range' || (!c.location && c.targetLine==null)) &&
      !secret.test(c.sourceText) && !/冲突标记|合译|相反指令/.test(c.reason);
  }
  function bodySize(doc,left,right) {
    let count=0, end=left.line;
    for(let i=left.index+1;i<right.index;i++) {
      const row=doc.rows[i];
      if(row.type==='comment') continue;
      if(row.line>end+1 || i===left.index+1 || row.type==='code') count++;
      end=row.end;
    }
    return count;
  }

  function refine(before, after, target, changes, {sourceLang, targetLang} = {}) {
    const unchanged = () => Object.freeze(changes.slice());
    if(sourceLang && sourceLang===targetLang || !changes.some(available)) return unchanged();
    const added = new Map(changes.filter(c=>c.kind==='added').map(c=>[c.sourceLine,c]));
    // Ordinary paragraph edits belong to the paragraph matcher. This pass
    // only understands complete structural units, never ordinal prose.
    if(![...added.values()].some(c=>/^ {0,3}(?:#{1,6}\s|<head>|:::\s*code-group)/i.test(c.sourceText))) return unchanged();
    const a=scan(before), b=scan(after), t=scan(target);
    if(!a || !b || !t || !t.rows.length) return unchanged();
    const proposed=new Map();
    function propose(c,line,side,reason) {
      if(!available(c) || !Number.isSafeInteger(line) || line<1 || line>t.lines.length) return;
      const old=proposed.get(c);
      if(old && (old.targetLine!==line || old.location.side!==side)) {
        proposed.set(c,null); return;
      }
      if(proposed.has(c)) return;
      const location=Object.freeze({line,side,method:'history',confidence:'medium'});
      proposed.set(c,Object.freeze({...c,location,targetLine:line,reason,
        start:null,end:null,placement:null,eligible:false}));
    }
    function group(start,stop,line,side,reason) {
      const selected=[...added.values()].filter(c=>c.sourceLine>=start && c.sourceLine<stop);
      if(!selected.length || selected.some(c=>c.location?.method==='existing' ||
          c.eligible || c.location?.side && (c.location.side!==side || c.targetLine!==line) ||
          secret.test(c.sourceText) || /冲突标记|合译/.test(c.reason))) return;
      for(const c of selected) propose(c,line,side,reason);
    }
    const headingReason='两侧章节或示例在旧原文与译文中相邻。请核对整组内容是否已有合译，只读参考。';
    const known=h=>a.titles.has(h.key) || t.titles.has(h.key) || t.anchors.has(h.id || slug(h.title));
    const fresh=h=>added.has(h.line) && b.titles.get(h.key)===h && !known(h);
    const original=a.text.toLowerCase(), translated=t.text.toLowerCase();
    const absent=token=>!original.includes(token.toLowerCase());
    const present=token=>translated.includes(token.toLowerCase());
    const marked=h=>[...h.terms].some(m=>absent(m) && !present(m));
    const at=(doc,row,offset)=>doc.rows[row.index+offset];
    const gapBefore=(doc,row)=>!row.depth && (!doc.lines[row.line-2]?.trim() || row.line===1);
    for(const h of b.heads) {
      if(!fresh(h)) continue;
      const left=b.heads[h.n-1], right=b.heads[h.n+1];
      const l=left && a.titles.get(left.key), r=right && a.titles.get(right.key);
      // Surviving adjacent chapter titles, independently located by a slug,
      // exact text or a unique literal on each side, can bridge outline drift.
      if(l && r && l.n+1===r.n && marked(h) && ![...h.terms].some(m=>present(m) && absent(m))) {
        const u=counterpart(a,t,l), v=counterpart(a,t,r);
        if(u && v && u.n+1===v.n && gapBefore(t,v) && l.level===h.level && h.level===r.level &&
           bodySize(a,l,r)===bodySize(t,u,v) &&
           b.titles.get(left.key)===left && b.titles.get(right.key)===right) {
          group(h.line,right.line,v.line,'before',headingReason);
        }
      }
      // A newly inserted parent already has a precise boundary. Nested,
      // repeated generic titles can be part of that parent even though a
      // global heading matcher associates them with later, unrelated tables.
      const parent=added.get(h.line);
      if(parent.location?.method==='section' && parent.location.side==='before') {
        const end=b.heads.find(k=>k.n>h.n && k.level<=h.level);
        const boundary=t.byLine.get(parent.targetLine);
        if(end && boundary?.type==='heading' && end.level===h.level &&
           counterpart(a,t,a.titles.get(end.key))===boundary && !t.text.includes(h.title) &&
           !a.titles.has(h.key) && gapBefore(t,boundary)) {
          const subordinate=b.heads.slice(h.n+1,end.n);
          if(subordinate.length && subordinate.every(k=>k.level>h.level && (!k.id || !t.anchors.has(k.id)))) {
            group(h.line,end.line,boundary.line,'before',headingReason);
          }
        }
      }
      // A code example can survive promotion of prose to a subheading.
      // Require the same nontrivial final sample in all three versions and
      // an immediately following heading whose translated ID confirms it.
      const sample=at(b,h,-1);
      if(sample?.type!=='code' || sample.depth || signature(sample).length<36) continue;
      const key=signature(sample), prev=a.codes.get(key), dst=t.codes.get(key);
      if(!prev || !dst || b.codes.get(key)!==sample || dst.depth) continue;
      const oldNext=at(a,prev,1), translatedNext=at(t,dst,1);
      if(oldNext?.type!=='heading' || translatedNext?.type!=='heading' ||
         oldNext.level!==translatedNext.level || oldNext.level>=h.level || !gapBefore(t,translatedNext)) continue;
      const suffix=slug(oldNext.title);
      const anchor=translatedNext.id;
      if(translatedNext.key!==oldNext.key && !(anchor && suffix && (anchor===suffix || anchor.endsWith('-'+suffix)) &&
          t.anchors.get(anchor)===translatedNext)) continue;
      let j=h.n;
      while(j<b.heads.length && b.heads[j].level===h.level && fresh(b.heads[j]) &&
            marked(b.heads[j]) && ![...b.heads[j].terms].some(x=>present(x) && absent(x))) j++;
      if(j>h.n && b.heads[j]?.key===oldNext.key) group(h.line,b.heads[j].line,translatedNext.line,'before',headingReason);
    }

    // If a translated reference ends earlier than the original, appending
    // additional endpoints is justified only when the complete existing
    // prefix of source text survives and the last translated endpoint still
    // ends in its unique, identical response example.
    const last=t.heads.at(-1), tail=t.rows.at(-1);
    if(last && endpoint.test(last.title) && tail.type==='code' && !tail.depth &&
       a.text.trim().length && b.text.startsWith(a.text.trimEnd()+'\n') && signature(tail).length>=32) {
      const base=a.titles.get(last.key), example=a.codes.get(signature(tail));
      const append=b.heads.slice(a.heads.length);
      if(base && example && t.titles.get(last.key)===last && t.codes.get(signature(tail))===tail &&
         example.index>base.index && (at(a,example,1)?.type==='heading'||example===a.rows.at(-1)) &&
         a.heads[base.n+1]?.index===example.index+1 &&
         a.heads.slice(base.n+1).every(h=>endpoint.test(h.title) && !t.text.includes(h.title.split(' ')[1])) &&
         append.length && append[0].line===a.text.trimEnd().split('\n').length+2 &&
         append.every(h=>fresh(h) && endpoint.test(h.title) &&
           !a.text.includes(h.title.split(' ')[1]) && !t.text.includes(h.title.split(' ')[1]))) {
        group(append[0].line,Infinity,tail.end,'after','译文末尾保留了对应接口和完整示例，旧原文后续接口仍缺译。仅供核对新增接口的文末顺序。');
      }
    }

    // An untouched comment boundary is usable despite reflow of its spaces.
    for(const row of b.rows) {
      if(row.type!=='head' || !added.has(row.line) || /<head\b|rel=["']canonical/i.test(t.text) ||
         !/^<head>\s*\x3clink\s+rel=["']canonical["']\s+href=["']https?:\/\/[^"'<>\s]+["']\s*\/?>\s*<\/head>$/i.test(row.text)) continue;
      const prev=at(b,row,-1), next=at(b,row,1);
      const x=a.rows[row.index-1], y=t.rows[row.index-1];
      if(prev?.type==='comment' && x?.type==='comment' && y?.type==='comment' &&
         compact(prev.text)===compact(x.text) && compact(x.text)===compact(y.text) &&
         next?.type==='heading' && next.n===0 && at(a,x,1)?.key===next.key &&
         at(t,y,1)===t.heads[0] && next.level===t.heads[0]?.level && gapBefore(t,t.heads[0])) {
        propose(added.get(row.line),y.end,'after','页首注释内容一致，注释结束与首个标题之间为空。请核对元数据是否适用于译文。');
      }
    }
    codeVariants(a,b,t,changes,added,propose);
    return Object.freeze(changes.map(c=>proposed.get(c)||c));
  }

  // An old single example may become one of several labelled tabs. Only
  // point at the *new variant*, not at a rewritten example or its delimiters.
  // An exact old/translated match (except comment lines and indentation)
  // plus discriminating lines in one new tab determine the boundary.
  function codeVariants(a,b,t,changes,added,propose) {
    if(t.rows.some(r=>r.text==='::: code-group')) return;
    const removed=new Set(changes.filter(c=>c.kind==='deleted').map(c=>c.beforeLine));
    const runs=[];
    for(const row of a.rows) {
      if(row.type!=='code' || row.depth || !removed.has(row.line)) continue;
      if(runs.at(-1)?.at(-1).index!==row.index-1) runs.push([]);
      runs.at(-1).push(row);
    }
    if(!runs.length || runs.length>64) return;
    const significant=row=>linesOfCode(row).filter(s=>s.length>=7 && /[a-zA-Z]{3}/.test(s));
    const visible=new Set(t.rows.filter(r=>r.type==='code').flatMap(significant));
    for(const row of b.rows) {
      if(row.text!=='::: code-group' || row.depth || !added.has(row.line)) continue;
      const [first,last,end]=b.rows.slice(row.index+1,row.index+4);
      const label=c=>c?.type==='code' && c.text.match(/^(?:`{3,}|~{3,})[^\n[]*\[([^\]\n]+)\]/)?.[1];
      if(!label(first) || !label(last) || label(first)===label(last) || end?.text!==':::' ||
         !available(added.get(first.line)) || !available(added.get(last.line))) continue;
      const one=new Set(significant(first)), two=new Set(significant(last));
      const novel=[...one].filter(v=>!two.has(v)), retained=[...two].filter(v=>!one.has(v));
      if(novel.length<2 || retained.length<2 || novel.some(s=>visible.has(s))) continue;
      const matches=runs.filter(run=>{
        const features=new Set(run.flatMap(significant));
        return retained.filter(v=>features.has(v)).length>=2 && !novel.some(v=>features.has(v));
      });
      if(matches.length!==1) continue;
      const source=matches[0], rows=source.map(r=>t.codes.get(signature(r)));
      if(rows.some((r,i)=>!r || r.depth || a.codes.get(signature(r))!==source[i] ||
          (i && r.index!==rows[i-1].index+1))) continue;
      const ref=rows[0];
      if(!t.lines[ref.line-2]?.trim() && !b.lines[row.line-2]?.trim()) {
        propose(added.get(first.line),ref.line,'before',
          '原示例与旧译代码一致，新版将其改为后一组选项。请先核对前一组选项和分组语法，只读参考。');
      }
    }
  }
  return Object.freeze({refine});
});
