'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const { check } = require('../src/check.js');

test('web fixtures match the examples on disk and reproduce the documented findings', () => {
  const box = {};
  for (const script of ['src/check.js','src/batch.js','web/samples.js']) {
    vm.runInNewContext(read(script), box);
  }
  const { en, zh } = box.DocPairSamples;
  for (const [dir, data] of [['en',en],['zh-CN',zh]]) {
    for (const [name,text] of data) assert.equal(text,read('examples/' + dir + '/' + name).trimEnd());
  }
  const report = box.DocPairBatch.compare(new Map(en), new Map(zh));
  const rows = Array.from(report.issues, i => [i.code,i.file,i.sourceLine,i.targetLine]);
  assert.deepEqual(rows, [
    ['missing-file', 'faq.md', null, null],
    ['missing-section', 'quickstart.md', 6, null],
    ['empty-section', 'quickstart.md', 9, 6],
    ['untranslated', 'quickstart.md', 13, 9]
  ]);
});

test('both quick start guides pass in both directions', () => {
  const en = read('README.md');
  const zh = read('README.zh-CN.md');
  assert.deepEqual(check(en,zh),[]);
  assert.deepEqual(check(zh,en,{sourceLang:'zh'}),[]);
});

test('technical example flags an option, number and link, then passes after translation fixes', () => {
  const src = read('examples/review/en.md');
  const sample = read('examples/review/zh.md');
  const fixed = read('examples/review/fixed.zh.md');
  const risks = check(src,sample);
  assert.deepEqual(risks.map(i=>[i.code,i.evidence,i.sourceLine]),[
    ['missing-literal','--preview',4],['number-mismatch','30',7],['missing-link','./fields.md',10]
  ]);
  assert.deepEqual(check(src,fixed),[]);
  assert.deepEqual(check(fixed,src,{sourceLang:'zh'}),[]);
  const box={};
  vm.runInNewContext(read('web/samples.js'),box);
  assert.equal(box.DocPairSamples.review.en,src.trimEnd());
  assert.equal(box.DocPairSamples.review.zh,sample.trimEnd());
});
