'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { review } = require('../src/meaning');
const { check } = require('../src/check');
const { score } = require('../eval/omissions');

const gaps = (...args) => review(...args).filter(i => i.code === 'missing-paragraph');
const swaps = (...args) => review(...args).filter(i => i.code === 'swapped-content');
const reverse = { sourceLang: 'zh', targetLang: 'en' };

test('plain-text actions locate missing initial and interior steps in both directions', () => {
  const a = ['Download the logs.', 'Check the signature.', 'Submit the form.'];
  const b = ['下载日志。', '核对文件签名。', '提交表单。'];
  for (const [from, to, options] of [[a, b], [b, a, reverse]]) {
    for (let i = 0; i < from.length; i++) {
      const target = to.filter((_, k) => k !== i).join('\n\n');
      const rows = gaps(from.join('\n\n'), target, options);
      assert.deepEqual(rows.map(r => [r.sourceLine, r.suggestion]), [[1 + 2 * i, '']]);
      assert.equal(rows[0].sourceQuote, from[i]);
      assert.equal(rows[0].targetQuote, target.split('\n')[rows[0].targetLine - 1]);
    }
  }
});

test('a compressed instruction that retains both actions is not treated as a missing step', () => {
  const source = 'Save the photo.\n\nUpload a copy.';
  assert.deepEqual(gaps(source, '存好照片、上传副本。'), []);
  assert.deepEqual(gaps('Open the file.\n\nPrint the file.', '打开文件后打印文件。'), []);
  assert.deepEqual(gaps('保存照片。\n\n上传副本。', 'Save the photo, upload a copy.', reverse), []);
  assert.equal(gaps(source, '保存照片。')[0].sourceLine, 3);
});

test('emphasized openings are prose, directive labels and bare examples do not replace instructions', () => {
  const text = 'Wait for verification.\n\nOpen the file.';
  assert.deepEqual(gaps(text, '**注意**，请等待验证。\n\n打开文件。'), []);
  assert.deepEqual(gaps('/// note\n\nOpen the file.\n\n///', '*请*打开文件。'), []);
  const source = 'Activate the [sandbox](./test).\n\nInstall the package.';
  const translated = '示例：`setup package`。\n\n安装包。';
  assert.equal(gaps(source, translated)[0].sourceLine, 1);
});

test('directly restated labels and inline values guard against false paragraph alarms', () => {
  for (const [before, after] of [
    ['Read [Service Guide](./old).', '请读 [Service Guide](./new)'],
    ['Set the value to `"ready"`.', '请将值设为 `ready`'],
    ['The default is `= None`.', '默认值为 `None`'],
    ['This field expects a `string`.', '此字段应填**字符串**'],
    ['See the `interval` parameter.', '请查阅 ` interval ` 参数']
  ]) {
    const source = before + '\n\nCheck your input.';
    assert.deepEqual(gaps(source, after + '，检查输入。'), [], before);
    assert.equal(gaps(source, '检查输入。')[0].sourceLine, 1, before);
  }
});

test('a substring inside another identifier is not a preserved instruction', () => {
  const source = 'Inspect `cache`.\n\nRead `cache.path`.';
  assert.equal(gaps(source, '查看 `cache.path`。')[0].sourceLine, 1);
  assert.deepEqual(gaps(source, '检查 cache，查看 `cache.path`。'), []);
});

test('an unrelated sentence split can coexist with a missing marker and an aligned suffix', () => {
  const source = 'Open `origin`.\n\nSend `uploadNow`.\n\nLog `jobId`.\n\nClose `handleId`.';
  const target = '打开 `origin`。\n\n记录 `jobId`。\n\n关闭 `handleId`。任务结束。';
  assert.deepEqual(gaps(source, target).map(i => i.sourceLine), [3]);
  const whole = target.replace('记录', '发送 `uploadNow`。\n\n记录');
  const [control] = score(check, source, whole, [{sourceLine: 3, targetLine: 3}]);
  assert.equal(control.merge, false);
  assert.ok(control.paragraph);
});

test('a translated note wrapper around a lost table explanation can be empty', () => {
  const table = '| Key | Type |\n| --- | --- |\n| width | unit |\n| height | unit |';
  const title = '## Settings\n\n';
  const src = title + table + '\n\nSet either `width` or `height`.';
  const target = '## 设置\n\n' + table + '\n\n:::note\n\n:::';
  assert.equal(gaps(src, target)[0].sourceLine, 8);
  assert.deepEqual(gaps(src, target.replace(':::note', ':::note\n必须填一个尺寸。')), []);
  assert.deepEqual(gaps(src, target.replace('height', 'weight')), []);
});

test('unique anchors distinguish a correct reordering from a reciprocal swap', () => {
  const en = '## New files {#new}\nUpload the report.\n\n## Signed files {#signed}\nDownload the report.';
  const zh = '## 已签名 {#signed}\n上传报告。\n\n## 新文件 {#new}\n下载报告。';
  const fixed = '## 已签名 {#signed}\n下载报告。\n\n## 新文件 {#new}\n上传报告。';
  for (const [source, target, options] of [[en, zh], [zh, en, reverse]]) {
    const rows = swaps(source, target, options);
    assert.deepEqual(rows.map(r => [r.sourceLine, r.targetLine, r.suggestion]), [[2, 5, ''], [5, 2, '']]);
    for (const row of rows) {
      assert.equal(row.sourceQuote, source.split('\n')[row.sourceLine - 1]);
      assert.equal(row.targetQuote, target.split('\n')[row.targetLine - 1]);
      assert.ok(row.reason && row.reasonEn);
    }
    assert.equal(check(source, target, options).find(r => r.code === 'swapped-content').level, 'warning');
    assert.deepEqual(check(source, target, {...options, meaning: false}).filter(r => r.code === 'swapped-content'), []);
  }
  assert.deepEqual(swaps(en, fixed), []);
});

test('opposites without reciprocal one-to-one evidence do not count as a swap', () => {
  const a = '## A {#one}\nUse the west entrance.\n\n## B {#two}\nUse the east entrance.';
  const b = '## 甲 {#one}\n使用东侧入口。\n\n## 乙 {#two}\n使用西侧入口。';
  assert.equal(swaps(a, b).length, 2);
  for (const target of [b.replace('西侧', '东侧'), b.replace('西侧', '北侧'),
    b.replace('使用西侧', '不要使用西侧'), b.replace('西侧入口', '西侧窗口'),
    b.replace('{#one}', ''), b.replace('{#two}', '{#one}'),
    b.replace('西侧', '`西侧`'), b + '\n\n其余入口关闭。']) {
    assert.deepEqual(swaps(a, target), [], target);
  }
  assert.deepEqual(swaps(a, b, {targetLang: 'ja'}), []);
});
