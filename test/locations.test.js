'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { archived, paragraphs, select, variants, score, stats, safeguards, markdown, checkReport } = require('../eval/locations');
const delta = require('../src/delta');

const en = 'Use `messageQueue` for delivery.\n\nCheck the [manual](./guide.md) for details.';
const zh = '本地说明。\n\n查看[手册](./guide.md)了解详情。\n\n使用 `messageQueue` 投递消息。';
const pick = paragraphs(en, zh)[0];

test('reference lines follow the marker instead of row order or source offsets', () => {
  assert.deepEqual(paragraphs(en, zh), [
    { kind: 'identifier', sourceLine: 1, targetLine: 5 },
    { kind: 'link', sourceLine: 3, targetLine: 3 }
  ]);
  const shift = '\n\n';
  assert.equal(paragraphs(en, shift + zh)[0].targetLine, 7);
  assert.equal(paragraphs(en, zh + '\n\n~~~\n`messageQueue`\n~~~').length, 1);
  assert.deepEqual(paragraphs('Use `firstToken` and `secondToken`.', '使用 `firstToken`。\n\n保留 `secondToken`。'), []);
  assert.deepEqual(paragraphs('Use `firstToken` here.\n\nKeep `secondToken` here.', '使用 `firstToken` 和 `secondToken`。'), []);
  assert.deepEqual(paragraphs('# Use `messageQueue` here.', zh), []);
  assert.deepEqual(paragraphs('Use `messageQueue` here.\nAnother line.', zh), []);
});

test('sampling caps page contribution, rejects contaminated controls and is deterministic', () => {
  const page = lang => Array.from({ length: 10 }, (_, n) => lang === 'en' ?
    'Keep `testFlag' + n + '` here.' : '保留 `testFlag' + n + '`。').join('\n\n');
  const rows = select(page('en'), page('zh'), 'demo/page');
  assert.equal(rows.length, 3);
  assert.deepEqual(rows, select(page('en'), page('zh'), 'demo/page'));
  assert.deepEqual(select(en, zh + '7439', 'demo'), []);
});

test('each update starts from the same originals and sync control translates the new condition', () => {
  const { edit, shifted, synced } = variants(en, zh, pick);
  assert.equal(edit.after, shifted.after);
  assert.equal(edit.after, synced.after);
  assert.equal(edit.target, zh);
  assert.equal(edit.expected, 5);
  assert.equal(shifted.expected, 7);
  assert.equal(shifted.target.split('\n')[6], zh.split('\n')[4]);
  assert.match(synced.target, /默认超时为 7439 秒。/);
  assert.doesNotMatch(synced.target, /default timeout/);
  assert.match(edit.after, /7439 seconds/);
  assert.equal(edit.after.split('\n')[2], en.split('\n')[2]);
  const plan = delta.plan(en, synced.after, synced.target);
  assert.equal(plan.summary.eligible, 0);
});

test('complex controls use the translated table header and never a data row number', () => {
  const source = '| Name | Meaning |\n| --- | --- |\n| dockSide | Show the dock. |';
  const target = '本地版本。\n\n名称 | 说明\n--- | ---\ndockSide | 显示面板。';
  const [table] = select(source, target, 'demo');
  assert.deepEqual(table, { kind: 'table', sourceLine: 1, targetLine: 3, sourceRow: 3, targetRow: 5 });
  const trial = variants(source, target, table).table;
  assert.equal(trial.expected, 3);
  assert.equal(trial.target, target);
  assert.match(trial.after.split('\n')[2], /^\| dockSide \| The default/);
  assert.deepEqual(select(source, target + '\ndockSide | 同名行。', 'demo'), []);
  assert.deepEqual(select('~~~md\n\n' + source + '\n~~~', target, 'demo'), []);
});

test('grading separates read-only locations, independent evidence, unsafe writes and missing rows', () => {
  const input = { sourceLine: 8, expected: 3, target: '序\n\n目标。' };
  const item = { beforeLine: 8, sourceLine: 8, targetLine: 3, kind: 'modified' };
  const trial = fields => score([{ ...item, ...fields }], input);
  assert.equal(trial({}).status, 'exact');
  assert.equal(trial({}).evidence, null);
  assert.equal(trial({}).eligible, false);
  assert.equal(trial({ targetLine: 2, location: { line: 3 } }).status, 'wrong');
  assert.equal(trial({ targetLine: 2, location: { line: 3 } }).evidence, 3);
  assert.equal(trial({ targetLine: null }).status, 'missing');
  assert.equal(trial({ beforeLine: 9 }).status, 'missing');
  assert.equal(score([item, item], input).status, 'missing');
  const valid = { eligible: true, placement: 'replace', start: 3, end: 6 };
  assert.equal(trial(valid).unsafe, false);
  assert.equal(trial({ ...valid, end: 7 }).unsafe, true);
  assert.equal(trial({ ...valid, targetLine: 1 }).unsafe, true);
  assert.equal(trial({ ...valid, placement: 'after' }).unsafe, true);
  assert.equal(trial({ ...valid, kind: 'added' }).unexpected, true);
});

test('only originally eligible locations qualify for sync protection and controls count documents once', () => {
  const record = (eligible, sync) => ({
    slug: 'demo', file: 'demo.md', controls: { v6: 0 },
    trials: { edit: { expected: 1, v6: { status: 'exact', evidence: 1, eligible } },
      synced: { expected: 1, v6: { eligible: sync } } }
  });
  const records = [record(true, true), record(true, false), record(false, false)];
  assert.deepEqual(safeguards(records, 'v6'), { pages: 1, changed: 0, draftable: 2, protected: 1 });
  assert.deepEqual(stats(records, 'v6', 'edit'), {
    total: 3, exact: 3, missing: 0, wrong: 0, eligible: 2, unsafe: 0, evidence: 3, supported: 3
  });
});

test('reports can verify current-only runs without an archived engine or copied text', () => {
  const trials = {};
  for (const [mode, variant] of Object.entries(variants(en, zh, pick))) {
    const result = score(delta.plan(en, variant.after, variant.target).changes, variant);
    trials[mode] = { expected: variant.expected, v6: result, v2: { ...result, evidence: null } };
  }
  const records = [{ slug: 'demo', file: 'file.md', ...pick, controls: { v2: 0, v6: 0 }, trials }];
  const all = { groups: [{ slug: 'demo', pairs: 1, pages: 1, paragraphs: 1, tables: 0 }],
    records, inputs: 'sample', versions: ['v2', 'v6'] };
  const stored = markdown(all);
  assert.doesNotMatch(stored + JSON.stringify(records), /messageQueue|guide\.md|投递消息/);
  assert.ok(checkReport(all, stored));
  assert.ok(checkReport({ ...all, versions: ['v6'] }, stored));
  assert.equal(checkReport({ ...all, inputs: 'changed' }, stored), false);
  assert.equal(checkReport(all, stored.replace('2.0.0 | 原译', '2.0.0 | 修改')), false);
  assert.throws(() => archived(__filename), /pinned DocPair/);
});
