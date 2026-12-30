'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { review } = require('../src/meaning');
const { check } = require('../src/check');
const { score } = require('../eval/omissions');

const gaps = (a, b, options) => review(a, b, options).filter(x => x.code === 'missing-paragraph');
const api = '| Field | Notes |\n| --- | --- |\n| delay | Wait time |\n| mode | Control |';
const translated = '| 字段 | 说明 |\n| --- | --- |\n| delay | 等待时间 |\n| mode | 控制方式 |';

test('a lost explanatory paragraph beside an intact API table points at the table header', () => {
  const a = '## Options\n\nIn `autoMode` the timer starts immediately.\n\n' + api;
  const b = '## 选项\n\n' + translated;
  const found = gaps(a, b);
  assert.equal(found.length, 1);
  const [hit] = found;
  assert.deepEqual([hit.sourceLine, hit.targetLine, hit.suggestion], [3, 3, '']);
  assert.ok(a.split('\n')[2].includes(hit.sourceQuote));
  assert.ok(b.split('\n')[2].includes(hit.targetQuote));
  assert.match(hit.reason, /表格/);
  assert.equal(check(a, b).find(x => x.code === 'missing-paragraph').level, 'warning');
  assert.ok(!check(a, b, { meaning: false }).some(x => x.code === 'missing-paragraph'));
  const reverse = gaps('## 选项\n\n使用 `autoMode`。\n\n' + translated, '## Options\n\n' + api, {sourceLang: 'zh'});
  assert.equal(reverse.length, 1);
});

test('table evidence declines changed schemas, duplicated keys, translated notes and non-prose blocks', () => {
  const source = 'Ready in `automatic` mode.\n\n' + api;
  for (const target of [
    translated.replace('mode', 'anotherKey'), translated.replace('mode', 'delay'),
    translated.replace('| --- | --- |', '| text | text |'),
    '已自动配置。\n\n' + translated, '- 自动配置。\n\n' + translated,
    '~~delete~~\n\n' + translated, 'No data here.', ''
  ]) assert.deepEqual(gaps(source, target), [], target);
  assert.deepEqual(gaps(api, translated), []);
  assert.deepEqual(gaps('~~~txt\nMissing `automatic` mode.\n~~~\n\n' + api, translated), []);
  assert.deepEqual(gaps(source, translated, {targetLang: 'ja'}), []);
});

test('unequal outlines require unambiguous shared context and do not inherit instructional edits', () => {
  const source = '## Work\n\nStart `openDialog`.\n\nBack up `ledgerFile`.\n\nClose `closeDialog`.';
  const target = '## 说明\n\n注意权限。\n\n## 操作\n\n打开 `openDialog`。\n\n关闭 `closeDialog`。';
  assert.deepEqual(gaps(source, target).map(h => [h.sourceLine, h.targetLine]), [[5, 9]]);
  assert.deepEqual(gaps(source, target.replace('`closeDialog`', '其它方式')), []);
  assert.deepEqual(gaps(source, target.replace('注意权限。', '请先备份 `ledgerFile`。')), []);
  assert.deepEqual(gaps(source, target.replace('注意权限。', '请先打开 `openDialog`。')), []);
  assert.deepEqual(gaps(source.replace('Work', 'Work {#primary}'),
    target.replace('操作', '操作 {#secondary}')), []);
  assert.deepEqual(review(source.replace('Start', 'Do not open').replace('Back up `ledgerFile`.\n\n', ''), target), []);
});

test('two matching neighbors locate an unmarked middle sentence and guard against merges', () => {
  const source = 'Open `inputFile`.\n\nKeep the original copy.\n\nClose `outputFile`.';
  const target = '打开 `inputFile`。\n\n关闭 `outputFile`。';
  assert.deepEqual(gaps(source, target).map(r => [r.sourceLine, r.targetLine]), [[3, 3]]);
  for (const folded of [
    target.replace('。', '。保留原件。'), target.replace('。', '，并保留原件。'),
    target.replace('。', '。\n保留原件。'), target.replace('关闭', '保留原件，然后关闭'),
    '关闭 `outputFile`。\n\n打开 `inputFile`。'
  ]) assert.deepEqual(gaps(source, folded), [], folded);
});

test('a link unavailable before a paragraph merge does not become a new omission', () => {
  const src = 'Read `releaseNotes`. Confirm the build.\n\nThen study [restrictions](./limits).';
  const dst = '查看 `releaseNotes` 并确认构建。\n\n然后了解限制。';
  const [result] = score(check, src, dst, [{sourceLine: 1, targetLine: 1}]);
  assert.equal(result.merge, false);
});

test('case changes in ordinary prose can preserve names but distinct code spellings remain distinct', () => {
  assert.deepEqual(gaps('Use `worker` and `manager`.\n\nConfigure both services.',
    '请配置 Worker 和 Manager 两项服务。'), []);
  assert.equal(gaps('Use `widget` on new clients.\n\nOlder clients need `Widget`.',
    '旧客户端需要 `Widget`。').length, 1);
});

test('a localized label introducing the same fenced example remains read-only and unflagged', () => {
  const block = '\n\n~~~txt\noutput: 123\n~~~\n\n';
  const source = 'Here the type is `int`:' + block + 'Read the example again.';
  assert.deepEqual(gaps(source, '这里使用整数类型：' + block), []);
  assert.equal(gaps(source, '这里使用其他类型：' + block.replace('123', 'abc')).length, 1);
});

test('a displaced qualified call can preserve a method name, hidden code cannot', () => {
  const a = '## Usage\n\n`client` exposes `connect()`.\n\nConfigure the system.\n\n## Calls';
  const b = '## 用法\n\n配置系统。\n\n## 调用\n\n';
  assert.deepEqual(gaps(a, b + '`client.connect(address)`'), []);
  for (const hidden of ['<!-- `client.connect(address)` -->', '~~~txt\n`client.connect(address)`\n~~~']) {
    assert.equal(gaps(a, b + hidden).length, 1);
  }
});
