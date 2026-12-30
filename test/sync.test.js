'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { check, snapshot } = require('../src/sync.js');
const { summarize } = require('../src/workspace.js');
const sync = require.resolve('../bin/sync.js');
const cli = require.resolve('../bin/docpair.js');
const root = path.resolve(__dirname, '..');
const demo = { config: 'examples/sync/projects.json', snapshot: 'examples/sync/reviewed.json' };
const pair = { source: 'en', target: 'zh' };

function temporary(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'docpair-sync-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const put = (name, content) => {
    const file = path.join(dir, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content));
  };
  put('en/a.md', '# Test\n\nRead this before you start.\n');
  put('zh/a.md', '# 测试\n\n请在开始前阅读。\n');
  return { dir, put };
}

function run(dir, ...args) {
  const res = spawnSync(process.execPath, [sync, ...args], {
    cwd: dir, encoding: 'utf8', env: { ...process.env, GITHUB_WORKSPACE: dir }
  });
  if (res.error) throw res.error;
  assert.equal(res.signal, null);
  return res;
}

test('sample captures eight status transitions and round-trips through the web importer', () => {
  const result = check(root, demo);
  assert.equal(result.schema, 'docpair-sync-report/v1');
  assert.deepEqual(result, JSON.parse(fs.readFileSync(path.join(root, 'examples/sync/report.json'), 'utf8')));
  assert.deepEqual([result.files, result.paired, result.errors, result.warnings], [7, 5, 2, 2]);
  const [guide, sdk] = result.projects;
  const states = p => Object.fromEntries(p.changes.map(row => [row.file, row.status]));
  assert.deepEqual(states(guide), { 'export.md': 'missing', 'quick.md': 'unchanged', 'start.md': 'stale' });
  assert.deepEqual(states(sdk), {
    'deleted.md': 'deleted', 'install.md': 'added', 'old.md': 'orphan',
    'preview.md': 'updated', 'usage.md': 'review'
  });
  const summary = summarize(result);
  assert.equal(summary.stale, 1);
  assert.equal(summary.paired, 5);
  assert.equal(summary.sources, 6);
  assert.equal(summary.errors, 2);
  assert.equal(summary.warnings, 2);
  assert.doesNotMatch(JSON.stringify(result), /sourceTitle|targetTitle|sourceQuote|evidence|Select a project/);
});

test('snapshot is deterministic, normalizes Windows newlines and stores content hashes only', t => {
  const { dir, put } = temporary(t);
  const previous = snapshot(dir, pair);
  put('en/a.md', '\uFEFF# Test\r\n\r\nRead this before you start.\r\n');
  put('en/.git/test.md', 'Ignored');
  put('en/node_modules/note.md', 'Ignored');
  put('en/notes.txt', 'Ignored');
  assert.deepEqual(snapshot(dir, pair), previous);
  assert.doesNotMatch(JSON.stringify(previous), /Read this|测试/);
  const records = previous.projects[0].files;
  assert.equal(records.length, 1);
  assert.match(records[0].sourceHash, /^[0-9a-f]{64}$/);
  assert.notEqual(records[0].sourceHash, records[0].targetHash);
  assert.equal(check(dir, pair).projects[0].changes[0].status, 'untracked');
  put('base.json', previous);
  assert.equal(check(dir, { ...pair, snapshot: 'base.json' }).projects[0].changes[0].status, 'unchanged');
});

test('review of simultaneous edits fails only in strict mode, restoring a file updates its status', t => {
  const { dir, put } = temporary(t);
  put('en/new.markdown', 'Guide');
  const base = run(dir, 'snapshot', 'en', 'zh');
  assert.equal(base.status, 0);
  put('base.json', base.stdout);
  put('en/a.md', '# Welcome\n\nOpen the newly installed application.');
  put('zh/a.md', '# 欢迎\n\n打开新安装的应用。');
  put('zh/new.markdown', '指南');
  const args = ['check', 'en', 'zh', '--snapshot', 'base.json'];
  const review = run(dir, ...args, '--json');
  assert.equal(review.status, 0, review.stderr + review.stdout);
  const result = JSON.parse(review.stdout);
  assert.equal(result.projects[0].issues[0].code, 'both-changed');
  assert.deepEqual(result.projects[0].changes.map(c => c.status), ['review', 'updated']);
  const strict = run(dir, ...args, '--strict', '--format', 'github');
  assert.equal(strict.status, 1);
  assert.match(strict.stdout, /::warning file=zh\/a.md,line=1,.*both-changed/);
  assert.equal(fs.readFileSync(path.join(dir, 'base.json'), 'utf8'), base.stdout);
});

test('single-file snapshot and multi-project annotations match the example paths', () => {
  const args = ['check', 'examples/sync/guide/en/quick.md', 'examples/sync/guide/zh-CN/quick.md',
    '--snapshot', 'examples/sync/quick-reviewed.json', '--strict'];
  assert.equal(run(root, ...args).status, 0);
  const result = run(root, 'check', '--config', demo.config, '--snapshot', demo.snapshot, '--format', 'github');
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stdout, /::error file=examples\/sync\/guide\/zh-CN\/start.md,line=1,.*source-stale/);
  assert.match(result.stdout, /::error file=examples\/sync\/guide\/en\/export.md,line=1,.*missing-file/);
  assert.doesNotMatch(result.stdout, /Select a project|旧版|Legacy mode/);
});

test('the actual translated filename is used and glossary evidence stays out of CI', t => {
  const { dir, put } = temporary(t);
  put('en.md', 'Select the workspace.');
  put('fr.md', 'Sélectionnez le projet.');
  put('terms.json', [{ source: 'workspace', target: 'espace de travail' }]);
  const args = ['check', 'en.md', 'fr.md', '--to', 'fr', '--glossary', 'terms.json', '--strict'];
  const annotations = run(dir, ...args, '--format', 'github');
  assert.equal(annotations.status, 1, annotations.stderr);
  assert.match(annotations.stdout, /::warning file=fr.md,line=1,.*glossary-mismatch/);
  assert.doesNotMatch(annotations.stdout, /workspace|Sélectionnez|espace de travail/);
  const json = run(dir, ...args, '--json');
  assert.doesNotMatch(json.stdout, /workspace|Sélectionnez|espace de travail/);
});

test('a previous static CLI baseline cannot hide a translation lag', t => {
  const { dir, put } = temporary(t);
  put('en/missing.md', 'Read this guide.');
  put('snapshot.json', snapshot(dir, pair));
  const old = spawnSync(process.execPath, [cli, 'en', 'zh', '--json'], { cwd: dir, encoding: 'utf8' });
  assert.equal(old.status, 1, old.stderr);
  put('static.json', old.stdout);
  put('en/a.md', '# Test\n\nDownload this manual.');
  const result = run(dir, 'check', 'en', 'zh', '--snapshot', 'snapshot.json', '--fail-on-new', 'static.json', '--json');
  assert.equal(result.status, 1, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.suppressed, 1);
  assert.deepEqual(report.projects[0].issues.map(i => i.code), ['source-stale']);
});

test('deleting the last pair is visible when both directories still exist', t => {
  const { dir, put } = temporary(t);
  put('snapshot.json', snapshot(dir, pair));
  fs.unlinkSync(path.join(dir, 'en/a.md'));
  fs.unlinkSync(path.join(dir, 'zh/a.md'));
  const report = check(dir, { ...pair, snapshot: 'snapshot.json' });
  assert.deepEqual(report.projects[0].changes, [{ file: 'a.md', status: 'deleted' }]);
  assert.equal(report.files, 0);
  assert.throws(() => snapshot(dir, pair), /原文目录/);
  assert.throws(() => check(dir, pair), /原文目录/);
});

test('multiple checkouts keep same-named documents and different directions separate', t => {
  const { dir, put } = temporary(t);
  put('repo2/ja/a.md', '# 概要\n\nアプリを開きます。');
  put('repo2/de/a.md', '# Überblick\n\nÖffne die Anwendung.');
  const specs = [
    { ...pair, name: 'docs' },
    { name: 'repo2', source: 'repo2/ja', target: 'repo2/de', from: 'ja', to: 'de' }
  ];
  put('projects.json', { projects: specs });
  put('base.json', snapshot(dir, { config: 'projects.json' }));
  put('repo2/ja/a.md', '# 概要\n\nアプリを開いてください。');
  put('projects.json', { projects: specs.reverse() });
  const report = check(dir, { config: 'projects.json', snapshot: 'base.json' });
  assert.equal(report.paired, 2);
  assert.equal(report.projects[0].name, 'repo2');
  assert.equal(report.projects[0].changes[0].status, 'stale');
  assert.equal(report.projects[1].changes[0].status, 'unchanged');
});

test('invalid snapshots, duplicate projects, bad language pairs and invalid glossary fail closed', t => {
  const { dir, put } = temporary(t);
  const saved = snapshot(dir, pair);
  for (const change of [
    s => { s.schema = 'wrong'; },
    s => { s.projects[0].sourceLang = 'zh'; },
    s => { s.projects[0].target = 'elsewhere'; },
    s => { s.projects[0].files[0].targetHash = 'bad'; },
    s => { s.projects[0].files[0].file = '../outside.md'; },
    s => { s.projects[0].files.push(s.projects[0].files[0]); }
  ]) {
    const bad = structuredClone(saved);
    change(bad);
    put('bad.json', bad);
    assert.throws(() => check(dir, { ...pair, snapshot: 'bad.json' }), /快照/);
  }
  const spec = { name: 'docs', ...pair };
  for (const projects of [[], [spec, spec], [null], [{ ...spec, url: 'remote' }], [{ ...spec, name: '##[warning]' }]]) {
    put('bad.json', { projects });
    assert.throws(() => check(dir, { config: 'bad.json' }), /项目/);
  }
  put('terms.json', [{ source: 'duplicate', target: 'a' }, { source: 'duplicate', target: 'b' }]);
  assert.throws(() => check(dir, { ...pair, glossary: 'terms.json' }), /Duplicate/);
  assert.throws(() => check(dir, { ...pair, from: 'ja' }), /语言/);
  for (const args of [
    [], ['check', 'en', 'zh', '--from', 'en', '--to', 'en'],
    ['check', 'en', 'zh', '--config', 'bad.json'], ['check', 'en', 'zh', '--format', 'xml'],
    ['check', 'en', 'zh', '--snapshot', 'missing'], ['snapshot', 'en', 'zh', '--strict']
  ]) {
    const result = run(dir, ...args);
    assert.equal(result.status, 2, result.stdout);
    assert.equal(result.stdout, '');
  }
});
