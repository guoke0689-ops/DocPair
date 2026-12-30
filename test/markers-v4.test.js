'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { check } = require('../src/check.js');
const { inspect, markdown, stats } = require('../eval/mutations.js');

const markers = (source, target, options) => check(source, target, options)
  .filter(item => ['missing-literal', 'missing-link', 'number-mismatch'].includes(item.code))
  .map(item => [item.code, item.evidence, item.sourceLine, item.targetLine]);

test('shared spans anchor prose after paragraphs are added or moved', () => {
  const en = 'The retry_limit option is required.\nUse `retry_limit` with `client.go`.';
  const zh = '说明如下。\n\n请使用 `client.go`。\n必须配置 retry_limit 选项。';
  assert.deepEqual(markers(en, zh), [['missing-literal', 'retry_limit', 2, 3]]);
  assert.deepEqual(markers(en, zh.replace('使用', '使用 retry_limit 和')), []);
  assert.deepEqual(markers('请用 `retry_limit` 和 `client.go`。\nretry_limit 是必填项。',
    'Intro.\nUse `client.go`.\nThe retry_limit option is required.', {sourceLang:'zh'}),
    [['missing-literal', 'retry_limit', 1, 2]]);
});

test('ordinary prose can refer back to a method while repeated flags remain actionable', () => {
  const en = 'Call `invoke`.\nCheck `invoke`.\nStop `invoke` with `client.stop()`.';
  const zh = '调用 `invoke`。\n检查 `invoke`。\n通过 `client.stop()` 停止操作。';
  assert.deepEqual(markers(en, zh), []);
  assert.deepEqual(markers(en.replaceAll('invoke', '--sync'), zh.replaceAll('invoke', '--sync')),
    [['missing-literal', '--sync', 3, 3]]);
});

test('a missing field value cannot be supplied by the name on the left', () => {
  const en = '| opts | { kind: `kind`, id: `uid` } |';
  const zh = '| opts | { kind: , id: `uid` } |';
  assert.deepEqual(markers(en, zh), [['missing-literal', 'kind', 1, 1]]);
  assert.deepEqual(markers(en, zh.replace(': ,', ': kind,')), []);
  assert.deepEqual(markers('| ~~return~~ | result: `Result` |', '| ~~return~~ | result: |'),
    [['missing-literal', 'Result', 1, 1]]);
});

test('a lost table key needs corroboration from the next column and the adjacent row', () => {
  const en = '`One` | AA | first value\n`Two` | BB | second value';
  const zh = '| AA | 第一项\n`Two` | BB | 第二项';
  assert.deepEqual(markers(en, zh), [['missing-literal', 'One', 1, 1]]);
  assert.deepEqual(markers(en, 'One ' + zh), []);
  assert.deepEqual(markers(en, zh.replace('AA', 'XX')), []);
});

test('conflicting repeated numeric values can be localized to reordered rows and percentages', () => {
  const en = '| send | 25 |\n| receive | 25 |';
  const zh = '| receive | 55 |\n| send | 25 |';
  assert.deepEqual(markers(en, zh), [['number-mismatch', '25', 2, 1]]);
  assert.deepEqual(markers(en, zh.replace('55','25')), []);
  assert.deepEqual(markers('First 65%.\nSecond 65%.', '一为 65%。\n二为 70%。'),
    [['number-mismatch', '65', 2, 2]]);
  assert.deepEqual(markers('First 65%.\nSecond 70%.', '二为 70%。\n一为 65%。'), []);
  assert.deepEqual(markers('| release | 1.2.0 |\n| prior | 1.2.0 |',
    '| release | 1.2 |\n| prior | 1.2.0 |'), []);
});

test('distinguish repeated links to sections, harmless local suffixes and reordered references', () => {
  const en = '[Basic](./docs.md#basic)\n[All](./docs.md)';
  const zh = '[基本](./docs.md#基础)\n全部';
  assert.deepEqual(markers(en, zh), [['missing-link', './docs.md', 2, 2]]);
  assert.deepEqual(markers(en, '[全部](./docs.md)\n[基本](./docs.md#基础)'), []);
  assert.deepEqual(markers('[A](https://x.test/a) [B](https://x.test/a#more)',
    '[合并](https://x.test/a#其余)'), []);
  assert.deepEqual(markers('[A](https://x.test/spec)', '[甲](https://x.test/spec-cn/)'), []);
  assert.deepEqual(markers('[A](https://x.test/spec)', '<a href = "https://x.test/spec-cn">甲</a>'), []);
  assert.deepEqual(markers('[A](https://x.test/spec) [B](https://x.test/lib)',
    '[甲](https://x.test/spec-cn/)'), [['missing-link', 'https://x.test/lib', 1, 1]]);
});

test('translated captions, technical lists and empty labels remain distinct', () => {
  assert.deepEqual(markers('Choose `North` or `South`.', '选择“北”或者“南”。'), []);
  assert.deepEqual(markers('Use `Vector` and `Matrix`.', '使用 `Vector`。'),
    [['missing-literal', 'Matrix', 1, 1]]);
  assert.deepEqual(markers('Portal [`Portal`](./start)', 'Portal [](./start)'),
    [['missing-literal', 'Portal', 1, 1]]);
  assert.deepEqual(markers('Portal [`Portal`](./start)', 'Portal [Portal](./start)'), []);
});

test('all four inline code categories get independent backtick controls and version comparisons', () => {
  const rows = inspect('Use `--active`, `cacheKey` and `Store` with `35`.',
    '使用 `--active`、`cacheKey`、`Store` 和 `35`。');
  assert.equal(rows.length, 4);
  for (const row of rows) {
    assert.equal(row.control, false);
    assert.equal(row.controlAny, false);
  }
  const report = markdown({ records: rows.map(r => ({...r,v2:false,v3:true})), fingerprint:'example',
    groups:[{slug:'example',paired:1,clean:1,used:1,...stats(rows)}] });
  assert.match(report, /2\.0 命中 .*3\.0 命中 .*4\.0 命中/);
  assert.match(report, /共 4 次对照/);
  assert.doesNotMatch(report, /cacheKey|--active/);
});
