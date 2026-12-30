'use strict';

// Re-score the model's verdicts on exactly the pairs it actually evaluated.
// Always read labels and run local rules here, never trust precomputed metrics.
const fs = require('node:fs');
const { check } = require('../src/check.js');
const { counts } = require('./run.js');
const { verifyPairs } = require('./model.js');
const pairs = verifyPairs(require('./holdout.json'));

function compare(report) {
  if (!report || report.mode !== 'live' || !Array.isArray(report.results) ||
      !Number.isInteger(report.planned) || report.planned < 1 || report.planned > pairs.length ||
      report.results.length > report.planned || report.results.length !== report.requests) {
    throw new Error('Expected the JSON output of a live evaluation, including partial runs.');
  }
  const classify = (flag, gold) => flag ? (gold ? 'TP' : 'FP') : (gold ? 'FN' : 'TN');
  const changes = [];
  const scored = [];
  const skipped = [];
  for (let i = 0; i < report.planned; i++) {
    const item = report.results[i];
    const { id, sourceLang, source, target, reviewNeeded } = pairs[i];
    if (i >= report.results.length) { skipped.push(id); continue; }
    if (!item || item.id !== id) throw new Error('Expected case ' + id + ' in its original position.');
    if (item.status === 'unscored') { skipped.push(id); continue; }
    const flag = item.reviewNeeded;
    if (typeof flag !== 'boolean' || item.status !== classify(flag, reviewNeeded) ||
        typeof item.evidence !== 'string' || (flag ? !item.evidence.trim() || !source.includes(item.evidence) : item.evidence !== '')) {
      throw new Error('Invalid prediction or evidence for ' + id);
    }
    const hits = check(source,target,{sourceLang});
    const local = classify(hits.length > 0, reviewNeeded);
    scored.push({sourceLang, local, model:item.status});
    if (local !== item.status) {
      changes.push({id, local, model:item.status, rules:hits.map(hit=>hit.code), evidence:item.evidence});
    }
  }
  if (report.scored !== scored.length || report.unscored !== skipped.length) {
    throw new Error('Counts do not match the individual verdicts.');
  }
  const stats = rows => ({pairs:rows.length, rules:counts(rows,'local'), model:counts(rows,'model')});
  return {
    model:report.model, overall:stats(scored),
    enToZh:stats(scored.filter(row=>row.sourceLang==='en')),
    zhToEn:stats(scored.filter(row=>row.sourceLang==='zh')),
    corrected:changes.filter(row=>['FP','FN'].includes(row.local)).length,
    regressed:changes.filter(row=>['TP','TN'].includes(row.local)).length,
    unscored:skipped, changes
  };
}

if (require.main === module) {
  try {
    if (process.argv.length !== 3) throw new Error('Use node eval/compare.js <local model report.json>');
    const data = JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
    const result = compare(data);
    console.log(JSON.stringify(result,null,2));
    if (result.unscored.length) process.exitCode = 1;
  } catch (e) {
    console.error(e.code || e instanceof SyntaxError ? 'Unable to read the JSON report.' : e.message);
    process.exitCode = 2;
  }
}
module.exports = { compare };
