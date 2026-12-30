'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {review} = require('../src/meaning');
const {check} = require('../src/check');
const {plain} = require('../eval/omissions');

const missing = (...args) => review(...args).filter(r => r.code === 'missing-paragraph');
const a = 'The browser displays a warning.\n\nThe database connection failed.\n\nThe server returns an error.';
const b = '浏览器显示警告。\n\n服务器返回错误。';

test('a unique gap can be located from shared topics, even with a translator note', () => {
  for (const [target, ref] of [[b, 3], ['译者注：措辞略有调整。\n\n' + b, 5]]) {
    const rows = missing(a, target);
    assert.deepEqual(rows.map(x => [x.sourceLine, x.targetLine, x.suggestion]), [[3, ref, '']]);
    assert.equal(rows[0].sourceQuote, a.split('\n')[2]);
    assert.equal(rows[0].targetQuote, target.split('\n')[ref - 1]);
  }
  assert.deepEqual(missing('打开数据库连接。\n\n发送客户端请求。\n\n记录服务器错误。',
    'Open the database connection.\n\nLog the server error.', {sourceLang:'zh'}).map(x => x.sourceLine), [3]);
  assert.deepEqual(missing(a, '浏览器显示警告。\n\n数据库连接失败。').map(x => x.sourceLine), [5]);
  assert.ok(!check(a, b, {meaning:false}).some(r => r.code === 'missing-paragraph'));
});

test('punctuated merges and condensed clauses do not make the final paragraph look missing', () => {
  for (const target of [
    '浏览器显示警告。数据库连接失败。\n\n服务器返回错误。',
    '浏览器显示警告，数据库连接失败。\n\n服务器返回错误。',
    '浏览器显示警告。\n\n数据库连接失败；服务器返回错误。',
    '浏览器显示警告。\n\n数据库连接失败。\n\n服务器返回错误。'
  ]) assert.deepEqual(missing(a, target), [], target);
});

test('a matching fenced example reinforces a shared marker across unequal outlines', () => {
  const example = '\n\n~~~txt\nThis is a unique example.\n~~~';
  const left = '## Work\n\nRun `publishAsset`.\n\nSave `outFile`.' + example;
  const right = '## 注意事项\n\n注意。\n\n## 演示\n\n使用 `publishAsset`。' + example;
  assert.deepEqual(missing(left, right).map(x => [x.sourceLine, x.targetLine]), [[5, 7]]);
  assert.deepEqual(missing(left, right.replace('unique', 'different')), []);
  assert.deepEqual(missing(left, right.replace('注意。', '保存 `outFile`。')), []);
  assert.deepEqual(missing(left, right.replace('注意。', '注意。' + example)), []);
});

test('a moved link with an equivalent relative path and localized fragment is not an omission', () => {
  const src = 'Read [reference](./../help.md#docs).\n\nPress `runNow`.';
  const dst = '请按 `runNow`。\n\n## 注意\n\n参阅[帮助](../help.md#配置)。';
  assert.deepEqual(missing(src, dst), []);
  assert.equal(missing(src, dst.replace('../help.md', '../other.md'))[0].sourceLine, 1);
});

test('a renamed method can preserve the paragraph, unrelated calls do not', () => {
  const src = 'Attach a label.\n\nLike `chart.add(index=first)`.';
  assert.deepEqual(missing(src, '比如 `chart.insert(index=first)`。'), []);
  for (const call of ['graph.insert(index=first)', 'chart.add(index=last)']) {
    assert.equal(missing(src, '比如 `' + call + '`。')[0].sourceLine, 3);
  }
});

test('a missing footnote remains visible beside a table with a separate lead-in', () => {
  const src = '## Fields\n\nOptions exposed by `editor`:\n\n| Key | Info |\n| --- | --- |\n| mode | Label |\n\nThe old `lang` property is removed.';
  const dst = '## 字段\n\n| 键 | 含义 |\n| --- | --- |\n| mode | 标签 |';
  assert.deepEqual(missing(src, dst).map(r => [r.sourceLine, r.targetLine]), [[9, 3]]);
  assert.deepEqual(missing(src, dst.replace('mode', 'width')), []);
  assert.deepEqual(missing(src, dst + '\n\n其他属性同 `editor`，但已移除 `lang`。'), []);
});

test('standalone browser fallback needs no Node module, full browser matches Node', () => {
  const context = {}, load = file => vm.runInNewContext(fs.readFileSync(require.resolve(file), 'utf8'), context);
  load('../src/meaning');
  assert.doesNotThrow(() => context.DocPairMeaning.review(a, b));
  load('../src/context');
  load('../src/meaning');
  assert.equal(JSON.stringify(context.DocPairMeaning.review(a, b)), JSON.stringify(review(a, b)));
});

test('the plain experiment penalizes wrong source lines and warnings on intact prose', () => {
  const alwaysMiddle = () => [{code:'missing-paragraph',sourceLine:3}];
  const {summary} = plain(alwaysMiddle);
  assert.equal(summary.missing.exact, 48);
  assert.equal(summary.missingRight.wrong, 48);
  assert.equal(summary.translated.wrong, 48);
  assert.equal(summary.mergedLeft.wrong, 48);
});
