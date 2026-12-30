'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { compare } = require('../eval/compare.js');
const { report, markdown } = require('../eval/run.js');
const { verifyPairs } = require('../eval/model.js');
const data = verifyPairs(require('../eval/holdout.json'));
const fs = require('node:fs');
const path = require('node:path');

test('the challenge has balanced labels per direction and a reproducible scorecard', () => {
  const {challenge,development} = report();
  assert.equal(development.cases.length,16);
  assert.equal(challenge.cases.length,48);
  for (const group of [challenge.enToZh,challenge.zhToEn]) {
    assert.equal(group.current.TP + group.current.FN,12);
    assert.equal(group.current.TN + group.current.FP,12);
  }
  const saved = fs.readFileSync(path.resolve(__dirname,'../eval/results.md'),'utf8');
  assert.equal(markdown(report()),saved.replace(/\r\n/g,'\n'));
});

function fakeReport() {
  return {mode:'live',model:'test-only',requests:3,planned:4,scored:2,unscored:2,results:[
    {id:data[0].id,reviewNeeded:false,evidence:'',status:data[0].reviewNeeded?'FN':'TN'},
    {id:data[1].id,reviewNeeded:true,evidence:data[1].source.slice(0,6),status:data[1].reviewNeeded?'TP':'FP'},
    {id:data[2].id,status:'unscored'}
  ]};
}

test('paired comparison excludes skipped cases from both systems and tracks changes', () => {
  const r = compare(fakeReport());
  assert.equal(r.overall.pairs,2);
  assert.equal(r.enToZh.pairs,1);
  assert.equal(r.zhToEn.pairs,1);
  assert.deepEqual(r.unscored,[data[2].id,data[3].id]);
  assert.equal(r.corrected+r.regressed,r.changes.length);
  assert.equal(r.overall.model.TP+r.overall.model.FP+r.overall.model.FN+r.overall.model.TN,2);
});

test('comparison rejects previews, duplicates, label contradictions and fabricated quotes', () => {
  assert.throws(()=>compare({mode:'offline-preview'}));
  for(const patch of [{id:data[0].id},{status:'TN'},{evidence:'not-in-the-original'}]) {
    const input = fakeReport();
    Object.assign(input.results[1],patch);
    assert.throws(()=>compare(input));
  }
});
