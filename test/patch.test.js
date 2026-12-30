'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');
const { createPatch } = require('../src/patch.js');
const { run } = require('../bin/patch.js');
const { review } = require('../src/semantic.js');

const root = path.resolve(__dirname, '..');
const sample = ['examples/pr/en.md', 'examples/pr/zh.md', '--glossary', 'examples/pr/glossary.json'];

function workspace(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'docpair-patch-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function git(t, dir, input, ...args) {
  const env = { ...process.env, GIT_CEILING_DIRECTORIES: path.dirname(dir),
    GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: os.devNull };
  for (const key of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE']) delete env[key];
  const result = spawnSync('git', ['apply', ...args, '-'], { input, cwd: dir, env, encoding: 'utf8' });
  if (result.error?.code === 'ENOENT') {
    t.skip('Git is required for patch round-trip testing');
    return false;
  }
  if (result.error) throw result.error;
  assert.equal(result.status, 0, result.stderr);
  return true;
}

function verify(t, dir, file, before, after, patch) {
  const dest = path.join(dir, file);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, before);
  if (!git(t, dir, patch, '--check')) return;
  assert.equal(fs.readFileSync(dest, 'utf8'), before);
  git(t, dir, patch);
  assert.equal(fs.readFileSync(dest, 'utf8'), after);
  git(t, dir, patch, '--reverse');
  assert.equal(fs.readFileSync(dest, 'utf8'), before);
}

test('browser and Node produce the same multi-hunk patch without distant context', () => {
  const box = {};
  vm.runInNewContext(fs.readFileSync(path.join(root, 'src/patch.js'), 'utf8'), box);
  const before = 'old\n1\n2\n3\nunrelated\n4\n5\n6\nend\n';
  const after = before.replace('old', 'new').replace('end', 'finished');
  const patch = createPatch('guide.md', before, after);
  assert.equal(box.DocPairPatch.createPatch('guide.md', before, after), patch);
  assert.equal((patch.match(/^@@ /gm) || []).length, 2);
  assert.doesNotMatch(patch, /unrelated/);
  assert.equal(createPatch('guide.md', before, before), '');
});

test('Git applies and reverses Unicode paths, insertions, removals and exact line endings', t => {
  const dir = workspace(t);
  const cases = [
    ['', 'new\n'],
    ['remove\n', ''],
    ['end\n', 'end'],
    ['end', 'end\n'],
    ['one\ntwo\nthree', 'zero\none\ntwo\nchanged\nlast'],
    ['\uFEFF标题\r\n旧的\r\n末行', '\uFEFF标题\r\n新的\r\n末行'],
    ['first\n1\n2\n3\n4\n5\n6\n7\nlast', 'top\nfirst\n1\n2\n3\n4\n5\n6\n7\nnew last'],
    ['first\n1\n2\n3\n4\n5\n6\n7\nlast', 'changed\n1\n2\n3\n4\n5\n6\n7\nchanged again'],
    ['Original\n', '--- a/file.md\n+++ b/file.md\n@@ -1 +1 @@\ntext\n'],
    ['old\n'.repeat(1100), 'new\n'.repeat(1101)]
  ];
  for (const [before, after] of cases) {
    const file = '指南/Intro 简介.md';
    verify(t, dir, file, before, after, createPatch(file, before, after));
  }
});

test('reject paths outside a repository, ambiguous file headers, and binary text', () => {
  for (const file of ['../note.md', 'a/../b.md', '/a.md', './a.md', '-x.md',
    'a//b.md', '.GiT/config.md', 'a/b.md\n+++ x.md', 'nul.md', 'C:\\a.md',
    'a\\b.md', 'file.txt', 'file\u202E.md', 'x\t.md', 'a/ /a.md']) {
    assert.throws(() => createPatch(file, 'x', 'y'), Error, file);
  }
  assert.throws(() => createPatch('a.md', 'x\0', 'y'), /UTF-8/);
  assert.throws(() => createPatch('a.md', 'x\rz', 'y'), /UTF-8/);
  const context = 'Authorization: Bearer example-only\n';
  assert.throws(() => createPatch('a.md', context + 'old', context + 'new'), /credential/);
});

test('offline command generates a reviewable proposal, without modifying inputs', async t => {
  const dir = workspace(t);
  const file = sample[1], original = fs.readFileSync(path.join(root, file), 'utf8');
  const patch = await run(sample, root);
  assert.equal(patch, fs.readFileSync(path.join(root, 'examples/pr/candidate.patch'), 'utf8'));
  const json = JSON.parse(await run([...sample, '--format', 'json'], root));
  assert.equal(json.before.warnings, 2);
  assert.deepEqual(json.after, { errors: 0, warnings: 0 });
  assert.deepEqual(json.edits.map(i => i.code), ['negation-mismatch', 'glossary-mismatch']);
  const description = await run([...sample, '--format', 'pr'], root);
  assert.equal(description, fs.readFileSync(path.join(root, 'examples/pr/pr-body.md'), 'utf8'));
  assert.match(description, /Proposed edits 2/);
  assert.doesNotMatch(description + JSON.stringify(json), /Workspace|共享文件夹/);
  assert.equal(fs.readFileSync(path.join(root, file), 'utf8'), original);
  verify(t, dir, file, original, original.replace('删除', '请勿删除').replace('Workspace', '工作区'), patch);
});

test('CLI handles BOM, mixed endings, non-final LF and multiple replacements on one line', async t => {
  const dir = workspace(t);
  const original = '\uFEFF# 文档\r\n\n打开 Workspace 并加载 Settings。';
  fs.writeFileSync(path.join(dir, 'en.md'), '# Guide\n\nOpen Workspace and load Settings.');
  fs.writeFileSync(path.join(dir, 'zh.md'), original);
  fs.writeFileSync(path.join(dir, 'terms.json'), JSON.stringify([
    { source: 'Workspace', target: '工作区' }, { source: 'Settings', target: '设置' }
  ]));
  const args = ['en.md', 'zh.md', '--glossary', 'terms.json'];
  const patch = await run(args, dir);
  assert.match(patch, /No newline at end of file/);
  verify(t, dir, 'zh.md', original, original.replace('Workspace', '工作区').replace('Settings', '设置'), patch);
});

test('overlapping local suggestions are skipped together', async t => {
  const dir = workspace(t);
  fs.writeFileSync(path.join(dir, 'en.md'), 'Do not delete Workspace.');
  fs.writeFileSync(path.join(dir, 'zh.md'), '删除 Workspace。');
  fs.writeFileSync(path.join(dir, 'terms.json'), '[{"source":"Workspace","target":"工作区"}]');
  const args = ['en.md', 'zh.md', '--glossary', 'terms.json'];
  assert.equal(await run(args, dir), '');
  const result = JSON.parse(await run([...args, '--format', 'json'], dir));
  assert.deepEqual(result.skipped.map(i => i.reason), ['overlap', 'overlap']);
});

test('saved semantic report is validated offline; stale or regressing edits are refused', async t => {
  const dir = workspace(t);
  const source = '# Guide\n\nRead the entire report.';
  const target = '# 指南\n\n只阅读摘要。';
  const findings = [{ code: 'omission', sourceQuote: 'Read the entire report.', targetQuote: '只阅读摘要。',
    suggestion: '阅读完整报告。', reason: '原文要求完整阅读。' }];
  let calls = 0;
  const report = await review({
    source, target, sourceLang: 'en', targetLang: 'zh', live: true, maxUsd: '1'
  }, {
    env: { OPENAI_API_KEY: 'offline-mock' },
    transport: async () => {
      calls++;
      return { ok: true, json: async () => ({
        status: 'completed', usage: { input_tokens: 300, output_tokens: 80 },
        output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ findings }) }] }]
      }) };
    }
  });
  assert.equal(calls, 1);
  assert.equal(report.error, undefined);
  fs.writeFileSync(path.join(dir, 'en.md'), source);
  fs.writeFileSync(path.join(dir, 'zh.md'), target);
  const save = () => fs.writeFileSync(path.join(dir, 'review.json'), JSON.stringify(report));
  save();
  const args = ['en.md', 'zh.md', '--review', 'review.json'];
  const patch = await run(args, dir);
  assert.match(patch, /\+阅读完整报告。/);
  verify(t, dir, 'zh.md', target, target.replace('只阅读摘要。', '阅读完整报告。'), patch);
  report.findings[0].suggestion = 'Read the entire report.';
  save();
  await assert.rejects(run(args, dir), /新增问题/);
  report.targetSha256 = 'old';
  save();
  await assert.rejects(run(args, dir), /报告未通过/);
  assert.equal(calls, 1);
});

test('no automatic publication, in-place writes or option injection', async t => {
  const dir = workspace(t);
  fs.writeFileSync(path.join(dir, 'en.md'), 'Read the report.');
  fs.writeFileSync(path.join(dir, 'zh.md'), '阅读报告。');
  assert.equal(await run(['en.md', 'zh.md'], dir), '');
  for (const args of [
    ['en.md', 'zh.md', '--live'], ['en.md', 'zh.md', '--apply'], ['en.md', 'zh.md', '--format', 'txt'],
    ['en.md', 'en.md'], ['en.md', '../zh.md'], ['en.md', 'zh.md', '--review', '../report.json']
  ]) await assert.rejects(run(args, dir));
  try {
    fs.symlinkSync(dir, path.join(dir, 'linked'), 'dir');
  } catch (error) {
    if (error.code === 'EPERM') return;
    throw error;
  }
  await assert.rejects(run(['en.md', 'linked/zh.md'], dir), /符号链接/);
});
