'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const cli = require.resolve('../bin/docpair.js');
const en = '# Welcome\n\nRead the manual first, then open the settings page and save your changes.';
const zh = '# 欢迎\n\n请先阅读手册，然后打开设置页面并保存更改。';

function run(cwd, ...args) {
  const result = spawnSync(process.execPath, [cli, ...args], {
    cwd, encoding: 'utf8', env: { ...process.env, GITHUB_WORKSPACE: cwd }
  });
  if (result.error) throw result.error;
  assert.equal(result.signal, null);
  return result;
}

function fixture(t, files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'docpair-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(root, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }
  return root;
}

test('help provides an example without requiring documents', () => {
  const result = run(process.cwd(), '--help');
  assert.equal(result.status, 0);
  assert.match(result.stdout, /示例/);
  assert.match(result.stdout, /--from zh/);
  assert.match(result.stdout, /--format github/);
  assert.match(result.stdout, /--fail-on-new/);
});

test('explicit paths pair files with different names in either direction', t => {
  const root = fixture(t, { 'intro.md': en, '简介.md': zh });
  const result = run(root, '简介.md', 'intro.md', '--from', 'zh', '--strict', '--json');
  assert.equal(result.status, 0, result.stderr + result.stdout);
  assert.equal(result.stderr, '');
  assert.deepEqual(JSON.parse(result.stdout), {
    files: 1, paired: 1, errors: 0, warnings: 0, issues: [],
    context: { source: '简介.md', target: 'intro.md', sourceLang: 'zh', targetLang: 'en', mode: 'file' }
  });
  const forward = run(root, 'intro.md', '简介.md');
  assert.equal(forward.status, 0, forward.stdout);
  assert.match(forward.stdout, /已配对 1 个/);
});

test('folder comparison filters non-documents and keeps nested relative paths', t => {
  const root = fixture(t, {
    'en/guide/start.mdx': en, 'zh/guide/start.mdx': zh,
    'en/ref/start.mdx': en, 'zh/index.MARKDOWN': zh,
    'en/.git/info.md': en, 'zh/lib/node_modules/ignore.md': zh,
    'en/guide/start.txt': en, 'zh/logo.png': Buffer.from([255])
  });
  const result = run(root, '--json', 'en', 'zh');
  assert.equal(result.status, 1, result.stderr + result.stdout);
  assert.doesNotMatch(result.stdout, /\x1b/);
  const { files, paired, errors, warnings, issues } = JSON.parse(result.stdout);
  assert.deepEqual([files, paired, errors, warnings], [3, 1, 1, 1]);
  assert.deepEqual(issues.map(i => [i.file, i.code]), [
    ['index.MARKDOWN', 'extra-file'], ['ref/start.mdx', 'missing-file']
  ]);
});

test('a warning fails only under --strict, with the same report', t => {
  const root = fixture(t, { 'en/a.md': en, 'zh/a.md': zh, 'zh/b.md': zh });
  const normal = run(root, 'en', 'zh');
  const strict = run(root, '--strict', 'en', 'zh');
  assert.equal(normal.status, 0, normal.stderr + normal.stdout);
  assert.equal(strict.status, 1);
  assert.equal(normal.stdout, strict.stdout);
  assert.match(strict.stdout, /警告.*b\.md.*extra-file/);
});

test('missing translated sections show source lines in human and JSON reports', t => {
  const root = fixture(t, {
    'source.md': en + '\n\n## Install {#install}\n\nInstall the application before use.',
    'translated.md': zh
  });
  const result = run(root, 'source.md', 'translated.md');
  assert.equal(result.status, 1, result.stderr + result.stdout);
  assert.match(result.stdout, /错误.*source\.md.*原文第 5 行.*missing-section/);
  const json = run(root, 'source.md', 'translated.md', '--json');
  const finding = JSON.parse(json.stdout).issues.find(i => i.code === 'missing-section');
  assert.equal(finding.file, 'source.md');
  assert.equal(finding.sourceLine, 5);
});

test('empty translation directory reports missing files and empty source fails setup', t => {
  const root = fixture(t, { 'en/a.md': en, 'zh/.keep': '' });
  const result = run(root, 'en', 'zh');
  assert.equal(result.status, 1);
  assert.match(result.stdout, /missing-file/);
  const empty = run(root, 'zh', 'en');
  assert.equal(empty.status, 2);
  assert.match(empty.stderr, /原文目录/);
});

test('diagnostics distinguish an empty original from both sides of a copied passage', t => {
  const root = fixture(t, { 'blank.md': ' ', 'intro.md': en, 'copy.md': '\n' + en });
  const empty = run(root, 'blank.md', 'intro.md');
  assert.match(empty.stdout, /原文文档为空.*empty-document/);
  const copy = run(root, 'intro.md', 'copy.md');
  assert.match(copy.stdout, /原文第 3 行.*译文第 4 行.*untranslated/);
});

test('symbolic links inside document trees are skipped, including cycles', t => {
  const root = fixture(t, { 'en/a.md': en, 'zh/a.md': zh });
  try {
    fs.symlinkSync('a.md', path.join(root, 'en', 'alias.md'), 'file');
    fs.symlinkSync('.', path.join(root, 'zh', 'loop'), 'dir');
  } catch (error) {
    if (error.code === 'EPERM') return t.skip('Creating symbolic links needs permission');
    throw error;
  }
  const result = run(root, 'en', 'zh', '--json');
  assert.equal(result.status, 0, result.stderr + result.stdout);
  assert.equal(JSON.parse(result.stdout).files, 1);
  assert.equal(run(root, 'en/alias.md', 'zh/a.md').status, 2);
});

test('usage and I/O mistakes return 2 with diagnostics only on stderr', t => {
  const root = fixture(t, { 'en/a.md': en, 'bad.md': Buffer.from([255]) });
  for (const args of [
    [], ['--unknown'], ['en', 'en', '--from', 'ja'], ['en', 'en', '--from'],
    ['en', 'en/a.md'], ['en', 'missing'], ['en/a.md', 'bad.md', '--json'],
    ['en', 'en', '--format', 'xml'], ['en', 'en', '--format', 'github', '--json'],
    ['en', 'en', '--fail-on-new'], ['en', 'en', '--fail-on-new', '--json']
  ]) {
    const result = run(root, ...args);
    assert.equal(result.status, 2, args.join(' '));
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /DocPair/);
    assert.doesNotMatch(result.stderr, /\n\s+at /);
  }
});

test('GitHub annotations point to existing files with repository-relative line locations', t => {
  const root = fixture(t, {
    'docs/en/lib/a.md': en + '\n\n## Install\n\nRun the installer.',
    'docs/zh/lib/a.md': zh,
    'docs/en/b.md': en,
    'docs/zh/c.md': zh,
    'docs/en/sub.md': en,
    'docs/zh/sub.md': '# 欢迎\n\n' + en.split('\n')[2]
  });
  const result = run(root, 'docs/en', 'docs/zh', '--format', 'github');
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stdout, /^::error file=docs\/en\/lib\/a\.md,line=5,.*missing-section/m);
  assert.match(result.stdout, /^::error file=docs\/en\/b\.md,line=1,.*missing-file/m);
  assert.match(result.stdout, /^::warning file=docs\/zh\/c\.md,line=1,.*extra-file/m);
  assert.match(result.stdout, /^::warning file=docs\/zh\/sub\.md,line=3,.*untranslated/m);
  assert.doesNotMatch(result.stdout, /Read the manual|Welcome|Install/);
});

test('GitHub single-file reports use the actual target and escape property separators', t => {
  const file = '译文/文档,100%0A.md';
  const root = fixture(t, {
    'original.md': en,
    [file]: '# Private heading ##[warning] ::error::should stay private'
  });
  const result = run(root, 'original.md', file, '--format', 'github');
  assert.equal(result.status, 1);
  assert.match(result.stdout, /^::error file=译文\/文档%2C100%250A\.md,line=1,.+empty-section/m);
  assert.doesNotMatch(result.stdout, /Private|##\[|should stay private/);
});

test('newlines, colons, and terminal escapes in a path cannot start another command',
  { skip: process.platform === 'win32' }, t => {
    const root = fixture(t, {
      'en/a\r\n::warning file=b,line=9::x\x1b.md': en, 'zh/.keep': ''
    });
    const result = run(root, 'en', 'zh', '--format', 'github');
    assert.equal(result.status, 1);
    assert.equal(result.stdout.trim().split('\n').length, 2);
    assert.match(result.stdout, /a%0D%0A%3A%3Awarning file=b%2Cline=9%3A%3Ax/);
    assert.doesNotMatch(result.stdout, /\r|\x1b|::warning/);
  });

test('baseline preserves full reports and counts only newly introduced failures', t => {
  const root = fixture(t, { 'en/a.md': en, 'zh/a.md': '# 欢迎', 'en/old.md': en });
  const base = run(root, 'en', 'zh', '--json');
  assert.equal(base.status, 1);
  assert.equal(run(root, './en', 'zh/', '--format', 'json').stdout, base.stdout);
  fs.writeFileSync(path.join(root, 'baseline.json'), base.stdout);
  const args = ['en', 'zh', '--fail-on-new', 'baseline.json'];
  fs.writeFileSync(path.join(root, 'zh/a.md'), '\n\n# 欢迎');
  const noChanges = run(root, ...args, '--strict', '--json');
  assert.equal(noChanges.status, 0, noChanges.stderr + noChanges.stdout);
  const report = JSON.parse(noChanges.stdout);
  assert.equal(report.errors, 2);
  assert.equal(report.issues.length, 2);
  assert.equal(report.issues[0].targetLine, 3);
  assert.deepEqual(report.newIssues, []);

  fs.writeFileSync(path.join(root, 'zh/new.md'), zh);
  const warn = run(root, ...args, '--format', 'github');
  assert.equal(warn.status, 0);
  assert.match(warn.stdout, /::warning file=zh\/new\.md,line=1/);
  assert.doesNotMatch(warn.stdout, /::error/);
  assert.equal(run(root, ...args, '--strict').status, 1);

  fs.writeFileSync(path.join(root, 'en/todo.md'), en);
  const error = run(root, ...args, '--format', 'json');
  assert.equal(error.status, 1);
  const delta = JSON.parse(error.stdout);
  assert.equal(delta.newErrors, 1);
  assert.equal(delta.newWarnings, 1);
  assert.deepEqual(delta.newIssues.map(i => i.file), ['new.md', 'todo.md']);
  assert.equal(delta.errors, 3);
  assert.equal(delta.warnings, 1);
  // Reusing a reviewed delta report as the next baseline uses its full issues.
  fs.writeFileSync(path.join(root, 'baseline.json'), error.stdout);
  assert.equal(run(root, ...args, '--strict').status, 0);
});

test('legacy baselines work with a notice, invalid or mismatched baselines fail closed', t => {
  const root = fixture(t, { 'en/a.md': en, 'zh/a.md': '# 欢迎', 'other/a.md': '# 欢迎' });
  const base = JSON.parse(run(root, 'en', 'zh', '--json').stdout);
  const file = path.join(root, 'baseline.json');
  const flags = ['--fail-on-new', file, '--json'];
  const args = ['en', 'zh', ...flags];
  assert.equal(run(root, ...args).status, 2);
  fs.writeFileSync(file, JSON.stringify(base));
  assert.equal(run(root, ...args, '--from', 'zh').status, 2);
  assert.equal(run(root, 'en', 'other', ...flags).status, 2);
  delete base.context;
  fs.writeFileSync(file, JSON.stringify(base));
  const old = run(root, ...args);
  assert.equal(old.status, 0);
  assert.match(old.stderr, /旧版基线/);
  for (const invalid of ['{', 'null', '{}', JSON.stringify({ ...base, errors: 0 })]) {
    fs.writeFileSync(file, invalid);
    const result = run(root, ...args);
    assert.equal(result.status, 2, result.stdout);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /基线/);
  }
});

test('marker evidence changes count as new warnings without leaking details to Actions', t => {
  const original = '# Example\n\nUse `--dry-run` for 30 seconds. See [guide](https://docs.example.com/user).';
  const root = fixture(t, { 'source.md': original, 'target.md': '# 示例\n\n运行 15 秒。请查阅指南。' });
  const args = ['source.md', 'target.md'];
  const result = run(root, ...args, '--json');
  assert.equal(result.status, 0);
  const report = JSON.parse(result.stdout);
  assert.deepEqual(report.issues.map(i => i.code).sort(), ['missing-link', 'missing-literal', 'number-mismatch']);
  fs.writeFileSync(path.join(root, 'base.json'), result.stdout);
  args.push('--fail-on-new', 'base.json', '--strict');
  assert.equal(run(root, ...args).status, 0);

  fs.writeFileSync(path.join(root, 'source.md'), original.replace('--dry-run', '--force'));
  const changed = run(root, ...args, '--json');
  assert.equal(changed.status, 1);
  const delta = JSON.parse(changed.stdout);
  assert.equal(delta.warnings, 3);
  assert.deepEqual(delta.newIssues.map(i => i.evidence), ['--force']);
  const github = run(root, ...args, '--format', 'github');
  assert.equal(github.status, 1);
  assert.match(github.stdout, /::warning file=target\.md,line=1,.*missing-literal/);
  assert.doesNotMatch(github.stdout, /Example|--force|docs\.example\.com|missing-link|number-mismatch/);
});

test('standalone CLI version and help agree with the release package',()=>{
  const version=require('../package.json').version;
  assert.equal(run(__dirname,'--version').stdout.trim(),version);
  assert.ok(run(__dirname,'--help').stdout.startsWith('DocPair '+version+' '));
});
