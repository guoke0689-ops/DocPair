'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const projects = require('../eval/projects.json');
const { run, verifyPatch, replay } = require('../eval/replay.js');

test('historical replay rejects mismatched snapshots before patching and leaves inputs untouched', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'docpair-replay-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const p = projects.find(p => p.slug === 'apisix');
  const inputs = [];
  for (const slug of [p.prior, p.slug]) {
    for (const folder of [p.src, p.dst]) {
      const file = path.join(root, slug, folder, 'customize-nginx-configuration.md');
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, 'Synthetic document.\n');
      inputs.push(file);
    }
  }
  assert.throws(() => run(root), /^Error: Snapshot digest mismatch for apisix$/);
  for (const file of inputs) assert.equal(fs.readFileSync(file, 'utf8'), 'Synthetic document.\n');
  assert.deepEqual(fs.readdirSync(root).sort(), [p.prior, p.slug].sort());
});

test('replay verifies the complete patched bytes against an independent expected edit', t => {
  const file = 'docs/zh/example.md';
  const before = '保留首行。\n\n旧译。\n\n保留末行。\n';
  const after = before.replace('旧译', '新译');
  assert.throws(() => verifyPatch('../outside.md', before, after, after), /relative path/);
  assert.throws(() => verifyPatch(file, before, after, after.trim()), /Unexpected edit range/);
  assert.throws(() => verifyPatch(file, before, before, before), /Unexpected edit range/);
  try { verifyPatch(file, before, after, after); }
  catch (error) {
    if (error.message === 'Could not run Git: ENOENT') return t.skip('Git is required for patch replay');
    throw error;
  }
});

test('replay checks independent old and new source and translation line numbers', t => {
  const before = '# Setup\n\n## Flag\n\nRun `old`.\n';
  const after = 'Preface.\n\n' + before.replace('`old`', '`new`');
  const previous = '说明。\n\n# 设置\n\n## 标记\n\n运行 `old`。\n';
  const current = previous.slice('说明。\n\n'.length).replace('`old`', '`new`');
  const texts = [before, previous, after, current];
  const info = { line: 5, sourceLine: 7, targetLine: 7, updatedLine: 5, target: 'doc/zh.md' };
  assert.throws(() => replay({texts, info: {...info, targetLine: 5}}), /mapping/);
  try {
    const result = replay({texts, info});
    assert.equal(result.method, 'literal');
    assert.equal(result.stalePlanBlocked, true);
    assert.equal(result.current, 'blocked');
    assert.equal(result.changedLines, 1);
    assert.equal(result.byteMatch, true);
    assert.doesNotMatch(JSON.stringify(result), /说明|Preface|Run/);
  } catch (error) {
    if (error.message === 'Could not run Git: ENOENT') return t.skip('Git is required for patch replay');
    throw error;
  }
});

test('manual review still blocks multi-line changes in an otherwise stable section', () => {
  const before = '# Example\n\n- First value\n- Second value';
  const previous = '# 样例\n\n- 第一项\n- 第二项';
  const info = { line: 3, sourceLine: 3, targetLine: 3, updatedLine: 3, target: 'doc/zh.md' };
  const texts = [before, previous, before.replace('First', 'Updated'), previous];
  const result = replay({texts, info, manual: true});
  assert.equal(result.prior, 'manual');
  assert.equal(result.current, 'manual');
  assert.equal(result.targetUnchanged, true);
});
