'use strict';

// Read pinned snapshots as data. No downloads, model calls or upstream commands.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const delta = require('../src/delta.js');
const { checkPath, createPatch } = require('../src/patch.js');
const projects = require('./projects.json');

// Bind each replay to two revision IDs, file paths and four raw inputs.
// Each tuple is [old source, new source, old translation, updated translation].
// The line references are fixed by manual review, independently of the engine.
const cases = [
  { slug: 'apisix', file: 'customize-nginx-configuration.md', lines: [[24, 24, 24, 24]],
    sha256: 'b090e70c31d754428f965da5cf5772fa6d12f0194af6825aada3b581360d6b11' },
  { slug: 'apisix', file: 'FAQ.md', lines: [[759, 759, 763, 763]],
    sha256: '6ab7ec65403e2558ca47696aef1f148437f252104ea4343c4b9d3544be7b8b2f' },
  { slug: 'apisix', file: 'plugin-develop.md', lines: [[442, 442, 412, 420]],
    sha256: '195f506649d65f4c72ba113779dfec425b419c98744ebd9bd1825b68f12f1f65' },
  { slug: 'router', file: 'advanced/composition-api.md', lines: [[57, 53, 57, 53], [61, 57, 61, 57]],
    sha256: '8e13869fc0fa7be3016fc6e66a02e2b7be9dd130b37d7e3868052bf6745f9b38' },
  { slug: 'router', file: 'advanced/data-fetching.md', lines: [[15, 15, 15, 15]],
    sha256: '535c2939ff48b5fb7223af5d42900c3fe46e6d18cf3ddcdb8c78e924d7efcb1e' },
  { slug: 'router', file: 'essentials/passing-props.md', lines: [[8, 8, 8, 8]],
    sha256: '58b4c0566f3a745150bb894366931d812b14d74c72ab4065d90700b4cae7b667' },
  { slug: 'vitepress164', file: 'reference/site-config.md', lines: [[390, 390, 390, 390]], manual: true,
    sha256: '3279e715573b9e93fa413dd26db49252fa221a32375af10afe795fe4ddf755fa' }
];

function requireCheck(condition, message) {
  if (!condition) throw new Error(message);
}

function readSnapshot(root, relative) {
  let file = root;
  for (const part of checkPath(relative).split('/')) {
    file = path.join(file, part);
    requireCheck(!fs.lstatSync(file).isSymbolicLink(), 'Snapshot symlinks are not supported.');
  }
  const stat = fs.lstatSync(file);
  requireCheck(stat.isFile() && stat.size <= 2 * 1024 * 1024, 'Expected a small, regular Markdown file.');
  return fs.readFileSync(file);
}

function load(root, item) {
  const p = projects.find(p => p.slug === item.slug);
  requireCheck(p?.prior && p.priorCommit && p.commit, 'Missing pinned revisions in projects.json.');
  const file = p.src + '/' + item.file, target = p.dst + '/' + item.file;
  const hash = createHash('sha256'), texts = [];
  for (const [slug, commit] of [[p.prior, p.priorCommit], [p.slug, p.commit]]) {
    for (const name of [file, target]) {
      const bytes = readSnapshot(root, slug + '/' + name);
      hash.update(JSON.stringify([slug, commit, name, bytes.length])).update(bytes);
      texts.push(bytes.toString('utf8'));
    }
  }
  requireCheck(hash.digest('hex') === item.sha256, 'Snapshot digest mismatch for ' + p.slug);
  return item.lines.map(([line, sourceLine, targetLine, updatedLine]) => ({
    texts, manual: !!item.manual, info: { slug: p.slug, priorCommit: p.priorCommit, commit: p.commit,
      file, target, line, sourceLine, targetLine, updatedLine }
  }));
}

function verifyPatch(file, original, revised, expected) {
  const patch = createPatch(file, original, revised);
  requireCheck(patch && revised === expected && original !== expected, 'Unexpected edit range.');
  const tmp = fs.realpathSync(os.tmpdir());
  const dir = fs.mkdtempSync(path.join(tmp, 'docpair-replay-'));
  try {
    const copy = path.join(dir, file);
    fs.mkdirSync(path.dirname(copy), { recursive: true });
    fs.writeFileSync(copy, original, { flag: 'wx' });
    fs.writeFileSync(path.join(dir, 'candidate.patch'), patch, { flag: 'wx' });
    // Do not inherit Git repository, worktree, tracing or configuration settings.
    const env = { PATH: process.env.PATH, GIT_CEILING_DIRECTORIES: tmp,
      GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: os.devNull };
    if (process.env.SystemRoot) env.SystemRoot = process.env.SystemRoot;
    for (const check of [true, false]) {
      const args = check ? ['apply', '--check', 'candidate.patch'] : ['apply', 'candidate.patch'];
      const result = spawnSync('git', args, { cwd: dir, env, stdio: 'ignore', timeout: 15000 });
      if (result.error) throw new Error('Could not run Git: ' + result.error.code);
      requireCheck(result.status === 0, 'Git patch verification failed.');
      requireCheck(fs.readFileSync(copy).equals(Buffer.from(check ? original : expected)),
        'Unexpected bytes after git apply.');
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function locate(review, {line, sourceLine}, targetLine, optional = false) {
  const rows = review.changes.filter(c => c.sourceLine === sourceLine);
  const row = rows[0];
  requireCheck(rows.length === 1 && row.kind === 'modified' && row.beforeLine === line &&
    ((optional && row.targetLine === null) || (row.targetLine === targetLine && row.location?.line === targetLine)),
    'Unexpected paragraph mapping.');
  return row;
}

function blocked(target, plan, proposals) {
  try { delta.apply(target, plan, proposals); }
  catch { return; }
  throw new Error('A blocked draft was applied.');
}

function replay({ texts: [before, previous, after, current], info, manual }) {
  const { targetLine, updatedLine, target } = info;
  const oldPlan = delta.plan(before, after, previous), newPlan = delta.plan(before, after, current);
  const oldRow = locate(oldPlan, info, targetLine), newRow = locate(newPlan, info, updatedLine, !manual);
  const result = { ...info, method: oldRow.location.method, confidence: oldRow.location.confidence,
    currentLocation: newRow.targetLine };
  requireCheck(!newRow.eligible && newRow.start === null && newRow.end === null,
    'Unexpected draft allowed for current translation.');
  if (!manual) {
    const lines = previous.split('\n'), replacement = current.split('\n')[updatedLine - 1];
    requireCheck(oldRow.eligible && oldRow.placement === 'replace' && oldRow.targetText === lines[targetLine - 1] &&
      replacement !== lines[targetLine - 1], 'Expected one eligible paragraph in the prior translation.');
    // Simulate a reviewer accepting just this line, not the entire upstream revision.
    const approved = [{ id: oldRow.id, translation: replacement }];
    lines[targetLine - 1] = replacement;
    const revised = delta.apply(previous, oldPlan, approved);
    blocked(current, oldPlan, approved);
    blocked(current, newPlan, [{ id: newRow.id, translation: replacement }]);
    verifyPatch(target, previous, revised, lines.join('\n'));
    return { ...result, prior: 'replace', current: 'blocked', stalePlanBlocked: true,
      changedLines: 1, gitApplyCheck: true, byteMatch: true };
  }
  requireCheck(previous === current && !oldRow.eligible && oldRow.start === null && oldRow.end === null &&
    newRow.sourceText.includes('\n') && newRow.beforeText !== newRow.sourceText,
    'Expected unchanged translation and a manual multi-line review.');
  blocked(current, newPlan, [{ id: newRow.id, translation: '人工复核。' }]);
  return { ...result, prior: 'manual', current: 'manual', targetUnchanged: true };
}

function run(root) {
  const base = fs.realpathSync(root);
  const snapshots = cases.flatMap(item => load(base, item));
  return snapshots.map(replay);
}

if (require.main === module) {
  try {
    requireCheck(process.argv.length === 3 && process.argv[2], 'Usage: node eval/replay.js TREES');
    console.log(JSON.stringify(run(process.argv[2]), null, 2));
  } catch (error) {
    // Never include document text, patch hunks, Git diagnostics or absolute paths.
    console.error('DocPair replay: ' + (error.code ? 'Check snapshot files and permissions.' : error.message));
    process.exitCode = 2;
  }
}

module.exports = { run, verifyPatch, replay };
