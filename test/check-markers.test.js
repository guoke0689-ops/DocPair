'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { check } = require('../src/check.js');

const markers = (source, target, options) => check(source, target, options)
  .filter(r => r.code === 'number-mismatch' || r.code === 'missing-literal')
  .map(r => [r.code, r.evidence, r.sourceLine, r.targetLine]);

test('numeric code spans are checked in prose, lists and code-only lines without applying fixes', () => {
  for (const value of ['42', '2.5', '1.2.3', '127.0.0.1', '-1']) {
    const src = '# Guide\n2) Use `' + value + '`.';
    const dst = '# 指南\n- 输入 `60`。';
    assert.deepEqual(markers(src, dst), [['number-mismatch', value, 2, 2]]);
    assert.equal(check(src, dst)[0].suggestion, undefined);
  }
  assert.deepEqual(markers('`42`', '`60`'), [['number-mismatch', '42', 1, 1]]);
  assert.deepEqual(markers('Use `42`.', '未填写。'), [['number-mismatch', '42', 1, 1]]);
  assert.deepEqual(markers('Value `0`. Default 0.', '值为 `1`。默认值 0。'), [['number-mismatch', '0', 1, 1]]);
});

test('backticks can be added or removed without losing the scalar or identifier', () => {
  const a = 'Set `maxCount` to `1,000`. Use `Widget` as the component.';
  const b = '将 maxCount 设为 1000。使用 Widget 组件。';
  assert.deepEqual(markers(a, b), []);
  assert.deepEqual(markers(b, a, { sourceLang: 'zh' }), []);
  assert.deepEqual(markers('Wait `2` seconds.', '等待两秒。'), []);
  assert.deepEqual(markers('See [`12`](#intro).', '参阅[说明](#intro)。'), []);
  assert.deepEqual(markers('`1 + 2`\n~~~\n`33`\n~~~', '`3 + 4`'), []);
});

test('technical title-case identifiers are checked without treating translated buttons as code', () => {
  assert.deepEqual(markers('Load the `Widget` component.', '加载该组件。'), [['missing-literal', 'Widget', 1, 1]]);
  assert.deepEqual(markers('使用 `Widget` 组件。', 'Use the component.', {sourceLang:'zh'}), [['missing-literal', 'Widget', 1, 1]]);
  assert.deepEqual(markers('Select `Save`.', '选择`保存`。'), []);
  assert.deepEqual(markers('Click `Apply`.', '点击应用。'), []);
  assert.deepEqual(markers('| name | Button label | `Next` |', '| name | 按钮标签 | 下一步 |'), []);
});

test('row keys distinguish repeated property types even if rows move or contain escaped pipes', () => {
  const a = '## API\n| first | `Kind` | `mode_id` |\n| second | `X \\| Y` | `mode_id` |';
  const b = '## 接口\n| second | `X \\| Y` | - |\n| first | `Kind` | `mode_id` |';
  assert.deepEqual(markers(a, b), [['missing-literal', 'mode_id', 3, 2]]);
  assert.deepEqual(markers(a, b.replace(' | - |', ' | mode_id |')), []);
  assert.deepEqual(markers('| driver | `Driver` |', '| driver | - |'), [['missing-literal','Driver',1,1]]);
});

test('a flag in another instruction or a name in a shared signature can mask a local omission', () => {
  const a = 'Build with `--safe`.\nDeploy with `--safe`.';
  const b = '使用 `--safe` 构建。\n部署。';
  assert.deepEqual(markers(a, b), [['missing-literal', '--safe', 2, 2]]);
  assert.deepEqual(markers(a, b.replace('部署。','使用 --safe 部署。')), []);
  assert.deepEqual(markers('Use `theme.id` with `theme`.', '使用 `theme.id`。'), [['missing-literal','theme',1,1]]);
  assert.deepEqual(markers('Use `--quiet`.', '运行 `test --quiet`。'), []);
});

test('exact whole-time conversions are accepted while ambiguous or different times require review', () => {
  for (const [source,target] of [
    ['Wait 120 seconds.', '等待两分钟。'], ['Wait 120 minutes.', '等待 2 小时。'],
    ['Wait 3600 seconds.', '等待一小时。'], ['Wait two minutes.', '等待 120 秒。']
  ]) {
    assert.deepEqual(markers(source, target), []);
    assert.deepEqual(markers(target, source, {sourceLang:'zh'}), []);
  }
  for (const target of ['等待 2 秒。', '等待十二分钟。', '等待两分钟半。', '等待 2 分钟或 3 分钟。', '等待两次。']) {
    assert.equal(markers('Wait 120 seconds.', target)[0][0], 'number-mismatch');
  }
  assert.equal(markers('Wait 2 seconds.', '等待两分钟。')[0][0], 'number-mismatch');
  assert.equal(markers('Wait 60 seconds or 120 seconds.', '等待两分钟。')[0][0], 'number-mismatch');
});
