'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { compare, diff } = require('../src/batch.js');

test('batch counts the union of paths and sorts file findings consistently', () => {
  const source = new Map([['z/index.md', ''], ['A.md', 'a']]);
  const target = new Map([['a.md', 'a'], ['y/index.md', '']]);
  const result = compare(source, target);
  assert.equal(result.files, 4);
  assert.equal(result.paired, 0);
  assert.equal(result.errors, 2);
  assert.equal(result.warnings, 2);
  assert.deepEqual(result.issues.map(i => [i.file, i.code, i.level]), [
    ['A.md', 'missing-file', 'error'],
    ['a.md', 'extra-file', 'warning'],
    ['y/index.md', 'extra-file', 'warning'],
    ['z/index.md', 'missing-file', 'error']
  ]);
  for (const issue of result.issues) {
    assert.equal(issue.sourceLine, null);
    assert.equal(issue.targetLine, null);
    assert.equal(issue.sourceTitle, '');
    assert.equal(issue.targetTitle, '');
  }
});

test('empty maps yield a zero report', () => {
  assert.deepEqual(compare(new Map(), new Map()), {
    files: 0, paired: 0, errors: 0, warnings: 0, issues: []
  });
});

test('browser API checks even empty paired documents and preserves line metadata', () => {
  const calls = [];
  const issue = Object.freeze({
    code: 'short-section', level: 'warning',
    sourceLine: 3, targetLine: 4, sourceTitle: '欢迎', targetTitle: 'Welcome'
  });
  const context = {
    DocPair: {
      check(source, target, { sourceLang }) {
        calls.push([source, target, sourceLang]);
        return [issue];
      }
    }
  };
  vm.runInNewContext(fs.readFileSync(require.resolve('../src/batch.js'), 'utf8'), context);
  const { compare } = context.DocPairBatch;
  const a = new Map([['x.md', '内容'], ['other.md', '']]);
  const b = new Map([['x.md', '']]);
  const report = compare(a, b, { sourceLang: 'zh' });
  assert.equal(report.files, 2);
  assert.equal(report.paired, 1);
  assert.equal(report.errors, 1);
  assert.equal(report.warnings, 1);
  assert.deepEqual({ ...report.issues[1] }, { ...issue, file: 'x.md' });
  compare(b, a);
  assert.deepEqual(calls, [['内容', '', 'zh'], ['', '内容', 'en']]);
});

const warning = {
  file: 'guide/usage.md', sourceTitle: 'Usage', targetTitle: '用法',
  code: 'missing-literal', level: 'warning', evidence: '--dry-run',
  sourceLine: 3, targetLine: 5
};

function reportOf(...issues) {
  return {
    files: 1, paired: 1, errors: 0, warnings: issues.length, issues
  };
}

test('baseline matches duplicate findings one to one without comparing line numbers', () => {
  const first = { ...warning, sourceLine: 30, targetLine: 32 };
  const second = { ...warning, sourceLine: 48, targetLine: 46 };
  const before = reportOf(warning);
  const now = reportOf(first, second);
  assert.deepEqual(diff(now, before), { newErrors: 0, newWarnings: 1, newIssues: [second] });
  assert.deepEqual(diff(before, now), { newErrors: 0, newWarnings: 0, newIssues: [] });
  assert.equal(now.issues.length, 2);
});

test('changes to the relative path, either title, code, or evidence remain visible', () => {
  for (const change of [
    { file: 'other/usage.md' }, { file: 'guide/Usage.md' }, { sourceTitle: 'Start' },
    { targetTitle: '开始' }, { evidence: '--force' }, { code: 'missing-link' },
    { code: 'number-mismatch', evidence: '30' }
  ]) {
    const changed = { ...warning, ...change };
    assert.deepEqual(diff(reportOf(changed), reportOf(warning)).newIssues, [changed]);
  }
});

test('invalid issue fields and impossible counts cannot suppress failures', () => {
  const known = reportOf(warning);
  const invalid = [
    null, [], {}, { ...known, context: null }, { ...known, paired: -1 },
    { ...known, files: 0 }, { ...known, warnings: 0 }, { ...known, errors: 1, warnings: 0 },
    reportOf(null), reportOf({ ...warning, file: '../a.md' }),
    reportOf({ ...warning, sourceLine: 0 }), reportOf({ ...warning, targetLine: '5' }),
    reportOf({ ...warning, code: 'unrecognized' }), reportOf({ ...warning, level: 'error' }),
    reportOf({ ...warning, sourceTitle: false }), reportOf({ ...warning, evidence: 0 })
  ];
  for (const base of invalid) assert.throws(() => diff(known, base), /基线/);
});
