(function(root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./verify-edits.js'), require('node:crypto').webcrypto);
  } else {
    root.DocPairWorkspace = factory(root.DocPairEdits, root.crypto);
  }
})(globalThis, function(edits, crypto) {
  'use strict';

  function glossary(rows) {
    if (!Array.isArray(rows) || rows.length > 200) throw new Error('Expected an array of up to 200 terms.');
    const seen = new Set();
    return rows.map((row,i)=>{
      const values = [row?.source, row?.target];
      if (values.some(v=>typeof v !== 'string' || !v.trim() || v.length > 120 || /[\p{Cc}\p{Cf}]/u.test(v))) {
        throw new Error('Invalid source or target term at row ' + (i+1));
      }
      const [source,target] = values.map(v=>v.trim());
      const key = source.toLowerCase();
      if (seen.has(key)) throw new Error('Duplicate term at row ' + (i+1));
      seen.add(key);
      return {source,target};
    });
  }

  const normalize = s => s.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
  async function digest(s) {
    if (!crypto?.subtle) throw new Error('Web Crypto unavailable. Open the local HTML file or use HTTPS.');
    const bytes = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(normalize(s)));
    return Array.from(new Uint8Array(bytes), b=>b.toString(16).padStart(2,'0')).join('');
  }

  // A local file can be forged. Verify each proposal, never trust an imported path or line.
  async function importReview(report, source, target, from, to) {
    if (!report || report.mode !== 'live' || report.error || report.sourceLang !== from ||
        report.targetLang !== to || !Array.isArray(report.findings) || report.findings.length > 8 ||
        !['gpt-5.4-2026-03-05','gpt-5.4-mini-2026-03-17'].includes(report.model)) {
      throw new Error('Expected a completed DocPair semantic report for this direction.');
    }
    if (await digest(source) !== report.sourceSha256 || await digest(target) !== report.targetSha256) {
      throw new Error('Document mismatch. Load the exact source and target used to produce this report.');
    }
    const findings = report.findings.map(({code,sourceQuote,targetQuote,suggestion,reason})=>
      ({code,sourceQuote,targetQuote,suggestion,reason}));
    const checked = edits.validateFindings({findings},normalize(source),normalize(target));
    if (!checked || checked.some((v,i)=>v.targetLine !== report.findings[i].targetLine ||
      v.sourceLine !== report.findings[i].sourceLine || v.targetQuote !== report.findings[i].targetQuote)) {
      throw new Error('Invalid quote, line or edit. No changes made.');
    }
    return checked.map(row=>({...row,model:report.model,level:'warning',sourceTitle:'',targetTitle:''}));
  }

  function position(text, line, quote) {
    if (!Number.isSafeInteger(line) || line < 1 || !quote || /[\r\n]/.test(quote)) return -1;
    const lines = text.split('\n');
    const row = lines[line-1];
    if (!row) return -1;
    const i = row.indexOf(quote);
    if (i < 0 || row.indexOf(quote,i+1) >= 0) return -1;
    return i + (line === 1 ? 0 : lines.slice(0,line-1).join('\n').length + 1);
  }

  function apply(source,target,item) {
    const {sourceLine,targetLine,sourceQuote,targetQuote,suggestion} = item;
    const start = position(target,targetLine,targetQuote);
    if (start < 0 || position(source,sourceLine,sourceQuote) < 0 || !suggestion?.trim() ||
        /[\p{Cc}\p{Cf}]/u.test(suggestion) || suggestion === targetQuote) {
      throw new Error('This edit no longer matches exactly. Check the document again.');
    }
    return target.slice(0,start) + suggestion + target.slice(start + targetQuote.length);
  }

  const statuses = ['untracked','unchanged','added','stale','review','updated','missing','orphan','deleted'];
  function summarize(report) {
    if (report?.schema !== 'docpair-sync-report/v1' || !Array.isArray(report.projects) ||
        !report.projects.length || report.projects.length > 500) throw new Error('Invalid sync report.');
    const projects = report.projects.map(p=>{
      if (!p || typeof p.name !== 'string' || !p.name || !Array.isArray(p.changes) || !Array.isArray(p.issues)) {
        throw new Error('Missing project fields.');
      }
      const counts = Object.fromEntries(statuses.map(k=>[k,0]));
      const files = new Map();
      for (const row of p.changes) {
        if (!statuses.includes(row?.status) || !row.file || typeof row.file !== 'string' || files.has(row.file)) {
          throw new Error('Invalid or repeated change.');
        }
        counts[row.status]++;
        files.set(row.file,{...row,issues:[]});
      }
      let errors = 0;
      for (const issue of p.issues) {
        if (!files.has(issue?.file) || typeof issue.code !== 'string' || !['warning','error'].includes(issue.level)) {
          throw new Error('Unrecognized issue.');
        }
        if (issue.level === 'error') errors++;
        files.get(issue.file).issues.push(issue);
      }
      const current = files.size-counts.deleted;
      const paired = current-counts.missing-counts.orphan;
      if (current !== p.files || paired !== p.paired || errors !== p.errors || p.issues.length-errors !== p.warnings) {
        throw new Error('Inconsistent sync counts.');
      }
      return {name:p.name,counts,rows:[...files.values()],sources:paired+counts.missing,paired,errors,
        stale:counts.stale,warnings:p.warnings};
    });
    return {projects, ...Object.fromEntries(['sources','paired','errors','warnings','stale'].map(key=>
      [key,projects.reduce((s,p)=>s+p[key],0)]))};
  }

  // Keep only numeric history, never document text, file paths or user-assigned names.
  function historyRow(row) {
    const keys = ['time','sources','paired','errors','warnings','stale'];
    if (!row || keys.some(k=>!Number.isSafeInteger(row[k]) || row[k]<0 || row[k]>(k==='time'?8.64e15:1e8)) ||
        row.paired > row.sources || row.stale > row.paired) throw new Error('Invalid history row.');
    return Object.fromEntries(keys.map(k=>[k,row[k]]));
  }
  return {digest,glossary,importReview,apply,summarize,historyRow};
});
