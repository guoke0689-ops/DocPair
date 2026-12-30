'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const action = require.resolve('../bin/action.js');
const cli = require.resolve('../bin/docpair.js');

function workspace(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'docpair-action-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'en'));
  fs.mkdirSync(path.join(root, 'zh'));
  fs.writeFileSync(path.join(root, 'en/read me.md'), '# Welcome\n\nRead the manual before starting.');
  fs.writeFileSync(path.join(root, 'zh/read me.md'), '# 欢迎\n\n开始前请先阅读手册。');
  return root;
}

function run(root, overrides = {}) {
  const env = {
    ...process.env, GITHUB_WORKSPACE: root, INPUT_SOURCE: 'en', INPUT_TARGET: 'zh',
    GITHUB_STEP_SUMMARY: path.join(root, 'summary.md'),
    INPUT_CONFIG: '', INPUT_SNAPSHOT: '', INPUT_GLOSSARY: '', INPUT_TO: '',
    INPUT_FROM: '', INPUT_STRICT: '', INPUT_BASELINE: '', ...overrides
  };
  const result = spawnSync(process.execPath, [action], { env, encoding: 'utf8' });
  if (result.error) throw result.error;
  assert.equal(result.signal, null);
  return result;
}

test('action uses the workspace, passes literal paths and supports both languages', t => {
  const root = workspace(t);
  assert.equal(run(root).status, 0);
  const name = 'zh/usage $(echo hello).md';
  fs.renameSync(path.join(root, 'zh/read me.md'), path.join(root, name));
  const result = run(root, {
    INPUT_SOURCE: name, INPUT_TARGET: 'en/read me.md', INPUT_FROM: 'zh', INPUT_STRICT: 'true'
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /已配对 1 个/);
});

test('action propagates warnings, errors and a real reviewed baseline', t => {
  const root = workspace(t);
  fs.writeFileSync(path.join(root, 'zh/extra.md'), '额外文件');
  const normal = run(root);
  assert.equal(normal.status, 0);
  assert.match(normal.stdout, /::warning file=zh\/extra.md,line=1/);
  assert.equal(run(root, { INPUT_STRICT: 'true' }).status, 1);
  fs.writeFileSync(path.join(root, 'en/missing.md'), 'Missing');
  assert.equal(run(root).status, 1);
  const base = spawnSync(process.execPath, [cli, 'en', 'zh', '--json'], { cwd: root, encoding: 'utf8' });
  assert.equal(base.status, 1);
  fs.writeFileSync(path.join(root, 'baseline.json'), base.stdout);
  const flags = { INPUT_STRICT: 'true', INPUT_BASELINE: 'baseline.json' };
  const result = run(root, flags);
  assert.equal(result.status, 0, result.stderr);
  assert.doesNotMatch(result.stdout, /::warning|::error/);
  fs.writeFileSync(path.join(root, 'en/new.md'), 'New');
  const changed = run(root, flags);
  assert.equal(changed.status, 1);
  assert.match(changed.stdout, /::error file=en\/new.md,line=1/);
  fs.writeFileSync(path.join(root, 'baseline.json'), '{}');
  assert.equal(run(root, flags).status, 2);
});

test('action rejects traversal, absolute paths, missing inputs and injected options', t => {
  const root = workspace(t);
  for (const inputs of [
    { INPUT_SOURCE: '' }, { INPUT_TARGET: '--help' }, { INPUT_SOURCE: root },
    { INPUT_TARGET: 'C:\\tmp' }, { INPUT_SOURCE: 'en/../en' }, { INPUT_TARGET: '../' },
    { INPUT_BASELINE: '../out.json' }, { INPUT_BASELINE: '--json' }, { INPUT_SOURCE: 'en\n::error::x' },
    { INPUT_FROM: '--help' }, { INPUT_STRICT: 'yes' }, { INPUT_STRICT: 'true\n::error::x' }
  ]) {
    const result = run(root, inputs);
    assert.equal(result.status, 2, JSON.stringify(inputs));
    assert.equal(result.stdout, '');
    assert.doesNotMatch(result.stderr, /::error/);
  }
});

test('action rejects symbolic-link ancestors of input files', t => {
  const root = workspace(t);
  try {
    fs.symlinkSync(path.join(root, 'en'), path.join(root, 'link'), 'dir');
  } catch (error) {
    if (error.code === 'EPERM') return t.skip('Creating symbolic links needs permission');
    throw error;
  }
  const result = run(root, { INPUT_SOURCE: 'link/read me.md', INPUT_TARGET: 'zh/read me.md' });
  assert.equal(result.status, 2);
  assert.match(result.stderr, /符号链接/);
});

test('multi-project PR annotations and step summary report only the actionable metadata', t => {
  const root = workspace(t);
  const config = { projects: [{ name: 'guide', source: 'en', target: 'zh' }] };
  fs.writeFileSync(path.join(root, 'projects.json'), JSON.stringify(config));
  const { snapshot } = require('../src/sync.js');
  const prior = snapshot(root, { config: 'projects.json' });
  fs.writeFileSync(path.join(root, 'reviewed.json'), JSON.stringify(prior));
  fs.writeFileSync(path.join(root, 'en/read me.md'), '# ConfidentialHeading\n\nPrivateSentence.');
  fs.writeFileSync(path.join(root, 'summary.md'), 'Previous step\n');
  const result = run(root, {
    INPUT_SOURCE: '', INPUT_TARGET: '', INPUT_CONFIG: 'projects.json', INPUT_SNAPSHOT: 'reviewed.json'
  });
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stdout, /::error file=zh\/read me\.md,line=1,.*source-stale/);
  const summary = fs.readFileSync(path.join(root, 'summary.md'), 'utf8');
  assert.match(summary, /^Previous step\n## DocPair/);
  assert.match(summary, /guide.*译文未同步 1/);
  assert.match(summary, /source-stale.*对照原文/);
  assert.doesNotMatch(summary + result.stdout, /PrivateSentence|ConfidentialHeading/);
  assert.doesNotMatch(summary, /read me\.md/);
});

test('Action validates nested configuration inputs before reading any outside files', t => {
  const root = workspace(t);
  for (const field of ['source', 'target', 'glossary', 'baseline']) {
    const item = { name: 'docs', source: 'en', target: 'zh', [field]: '../bad' };
    fs.writeFileSync(path.join(root, 'config.json'), JSON.stringify({ projects: [item] }));
    const result = run(root, { INPUT_CONFIG: 'config.json', INPUT_SOURCE: '', INPUT_TARGET: '' });
    assert.equal(result.status, 2, result.stdout);
    assert.match(result.stderr, /相对路径/);
  }
  assert.equal(run(root, { INPUT_SNAPSHOT: '../bad.json' }).status, 2);
  assert.equal(run(root, { INPUT_CONFIG: 'config.json' }).status, 2);
  assert.equal(run(root, { INPUT_TO: 'en' }).status, 2);
});
