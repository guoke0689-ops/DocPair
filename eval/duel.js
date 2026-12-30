'use strict';

// Offline only. The preview has neither a credential source nor a transport.
const fs = require('node:fs');
const { compare } = require('./compare.js');
const { counts } = require('./run.js');
const { run, MODELS, PROTOCOL, verifyPairs, price, usd, recordedUsage } = require('./model.js');
const pairs = verifyPairs(require('./holdout.json'));

async function preview() {
  const models = await Promise.all(MODELS.map(m => run(['--model', m.name], {})));
  if (models.some(m => m.mode !== 'offline-preview' || m.requests !== 0)) {
    throw new Error('Offline preview unavailable. Check the bundled challenge set.');
  }
  return {
    mode: 'offline-preview', requests: 0,
    note: 'Planning estimates only. No model predictions or actual bills.',
    models: models.map(({ model, planned, en, zh, referenceUsd }) => ({ model, planned, en, zh, referenceUsd })),
    combinedReferenceUsd: usd(models.reduce((sum, m) => sum + Math.round(m.referenceUsd * 1e9), 0))
  };
}

function costOf(rows, model) {
  let input = 0, output = 0, unknown = 0;
  for (const row of rows) {
    if (row.usage === undefined && row.status === 'unscored' && row.estimatedUsd === undefined) {
      unknown++;
      continue;
    }
    const usage = recordedUsage({ usage: { input_tokens: row.usage?.input, output_tokens: row.usage?.output } });
    if (!usage || row.estimatedUsd !== usd(price(model, usage.input, usage.output))) {
      throw new Error('Invalid token counts or rate calculation.');
    }
    input += usage.input;
    output += usage.output;
  }
  return { input, output, unknown, estimatedKnownUsd: usd(price(model, input, output)) };
}

function validateReport(report, model) {
  if (report?.model !== model.id || report.protocolSha256 !== PROTOCOL) {
    throw new Error('Use one current live report from each supported snapshot.');
  }
  // Recompute classifications from the pinned cases and validate verbatim evidence.
  const checked = compare(report);
  const all = costOf(report.results, model);
  if (report.usageComplete !== (all.unknown === 0) || report.knownTokens?.input !== all.input ||
      report.knownTokens?.output !== all.output || report.estimatedKnownUsd !== all.estimatedKnownUsd ||
      ['TP', 'FP', 'FN', 'TN'].some(k => report.counts?.[k] !== checked.overall.model[k])) {
    throw new Error('Report totals differ from the individual results.');
  }
  return {
    model: model.id, requests: report.requests, scored: report.scored,
    unscored: checked.unscored.length, unscoredIds: checked.unscored, allRequests: all
  };
}

function duel(first, second) {
  const [mini, full] = first?.model === MODELS[0].id ? [first, second] : [second, first];
  const coverage = { mini: validateReport(mini, MODELS[0]), full: validateReport(full, MODELS[1]) };
  if (mini.planned !== full.planned) throw new Error('Both runs must use the same --limit.');
  const matched = [], excluded = [], disagreements = [];
  for (let i = 0; i < mini.planned; i++) {
    const a = mini.results[i], b = full.results[i];
    const { id, sourceLang, category, reviewNeeded, reason } = pairs[i];
    if (!a || !b || a.status === 'unscored' || b.status === 'unscored') {
      excluded.push(id);
      continue;
    }
    // compare() has already checked the unique ID at each position in both runs.
    matched.push({ id, sourceLang, mini: a.status, full: b.status, a, b });
    if (a.reviewNeeded !== b.reviewNeeded) {
      const verdict = ({ status, reviewNeeded, evidence }) => ({ status, reviewNeeded, evidence });
      disagreements.push({ id, category, reviewNeeded, reason, mini: verdict(a), full: verdict(b) });
    }
  }
  const summarize = rows => ({ pairs: rows.length, mini: counts(rows, 'mini'), full: counts(rows, 'full') });
  return {
    mode: 'offline-comparison', requests: 0, planned: mini.planned, coverage, excluded,
    overall: summarize(matched),
    enToZh: summarize(matched.filter(r => r.sourceLang === 'en')),
    zhToEn: summarize(matched.filter(r => r.sourceLang === 'zh')),
    pairedUsage: {
      mini: costOf(matched.map(r => r.a), MODELS[0]),
      full: costOf(matched.map(r => r.b), MODELS[1])
    },
    note: 'Estimates use recorded token counts and standard rates. Review disagreements against holdout.json.',
    disagreements
  };
}

function readReport(file) {
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.size > 1024 * 1024) throw new Error('Use regular JSON reports up to 1 MiB.');
  return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
}

async function main(args) {
  if (!args.length) return preview();
  if (args.length !== 2 || args.some(path => path.startsWith('-'))) {
    throw new Error('Use node eval/duel.js or node eval/duel.js mini.json full.json');
  }
  return duel(readReport(args[0]), readReport(args[1]));
}

if (require.main === module) {
  main(process.argv.slice(2)).then(result => {
    console.log(JSON.stringify(result, null, 2));
    if (result.excluded?.length) process.exitCode = 1;
  }).catch(error => {
    console.error(error.code || error instanceof SyntaxError || error instanceof TypeError
      ? 'Unable to read two valid local reports.' : error.message);
    process.exitCode = 2;
  });
}

module.exports = { preview, duel };
