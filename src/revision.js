(function(root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(
    require('./delta'),require('./workspace'),require('./patch'),require('./check'));
  else root.DocPairRevision = factory(root.DocPairDelta,root.DocPairWorkspace,root.DocPairPatch,root.DocPair);
})(globalThis, function(delta,workspace,patch,checker) {
  'use strict';
  // Use only the IDs and suggestions from a report. Offsets, paths and all text
  // used for a splice are derived from the user's current local files.
  function prepare(input) {
    const {before,after,target,sourceLang,targetLang} = input;
    return assemble(input,delta.plan(before,after,target,{sourceLang,targetLang}));
  }
  async function prepareLocal(input,encoder,progress) {
    const frozen={...input};
    const {before,after,target,sourceLang,targetLang}=frozen;
    const review=await delta.planLocal(before,after,target,{sourceLang,targetLang},encoder,progress);
    return assemble(frozen,review);
  }
  function assemble(input,review) {
    const {before,after,target}=input;
    async function readReport(report) {
      const ids = report?.selectedIds;
      if (report?.mode !== 'live' || report.error || report.requests !== 1 ||
          report.sourceLang !== review.sourceLang || report.targetLang !== review.targetLang ||
          !Array.isArray(ids) || !ids.length || ids.length > 8 || new Set(ids).size !== ids.length ||
          !Array.isArray(report.suggestions) || !report.suggestions.length ||
          !Array.isArray(report.declined)) return null;
      // The same file hashes can produce different mappings across engines.
      // Verify the selected local passages, but never consume imported offsets.
      if(report.alignmentVersion!==6 || !Array.isArray(report.changes) ||
          report.changes.length!==review.changes.length) return null;
      const local=new Map(review.changes.map(c=>[c.id,c]));
      const offered=new Map(report.changes.map(c=>[c?.id,c]));
      const fields=['kind','beforeText','sourceText','targetText','beforeLine','sourceLine','targetLine','placement'];
      if(offered.size!==local.size || ids.some(id=>!local.get(id)?.eligible ||
        fields.some(k=>offered.get(id)?.[k]!==local.get(id)[k]))) return null;
      const actual = await Promise.all([before,after,target].map(workspace.digest));
      if ([report.beforeSha256,report.sourceSha256,report.targetSha256].some((v,i)=>v!==actual[i])) return null;
      const rows = delta.validateSuggestions(review,report.suggestions);
      if (!rows) return null;
      const eligible = new Set(review.changes.filter(item=>item.eligible).map(item=>item.id));
      const returned = [...rows.map(row=>row.id),...report.declined];
      if (returned.length !== ids.length || new Set(returned).size !== returned.length ||
          returned.some(id=>!eligible.has(id)||!ids.includes(id))) return null;
      return rows;
    }
    function exportEdits(path,approved) {
      if (!approved?.length) throw Error('Approve at least one change.');
      const normalized = delta.apply(target,review,approved);
      if (/\r(?!\n)/.test(target) || (target.includes('\r\n') && /(^|[^\r])\n/.test(target))) {
        throw Error('Mixed line endings. Normalize the target first.');
      }
      const text = (target.startsWith('\uFEFF')?'\uFEFF':'') +
        (target.includes('\r\n') ? normalized.replace(/\n/g,'\r\n') : normalized);
      const diff = patch.createPatch(path,target,text);
      if (!diff) throw Error('No changes to export.');
      const issues = checker.check(after,text,{sourceLang:review.sourceLang,targetLang:review.targetLang});
      return {diff,text,issues};
    }
    return {review,readReport,exportEdits};
  }
  return {prepare,prepareLocal};
});
