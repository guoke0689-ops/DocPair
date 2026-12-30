'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { check } = require('../src/check.js');

const codes = (a,b,opts) => check(a,b,{...opts,meaning:false}).map(x=>x.code);
const markers = (a,b) => check(a,b,{meaning:false})
  .filter(x=>['missing-literal','number-mismatch','missing-link'].includes(x.code))
  .map(x=>[x.evidence,x.sourceLine]);

test('file include coordinates are ignored without hiding the next numeric requirement', () => {
  const a = '{* ./example/start.py ln[9] hl[10:13,22] *}\nWait 30 seconds.';
  const b = '{* ./example/start-local.py hl[11,15] *}\n等待 30 秒。';
  assert.deepEqual(markers(a,b), []);
  assert.deepEqual(markers(a,b.replace('30','45')), [['30',2]]);
  assert.deepEqual(markers('Use 20 workers. {* example.js hl[9] *}', '启动任务。'), [['20',1]]);
  assert.deepEqual(markers('Version 25 is required.', '请先安装。'), [['25',1]]);
});

test('an explicit reference to the same example can replace a prose method name', () => {
  const sample = '\n\n~~~js\nclient.connect(socket);\n~~~';
  const a = 'Start with `client.connect`.' + sample;
  const b = '通过以下方式连接。' + sample;
  assert.deepEqual(markers(a,b), []);
  for (const changed of [b.replace('socket','pipe'),b.replace('connect','read'),
    b.replace('以下','其他'), b.replace('以下方式','以下 `client.read` 方法'),
    b.replace('~~~js','## 其他\n~~~js'), b.slice(0,-3)]) {
    assert.deepEqual(markers(a,changed), [['client.connect',1]]);
  }
  assert.deepEqual(markers('Do not use `client.connect`.' + sample,b), [['client.connect',1]]);
  assert.deepEqual(markers('Use `--connect`.' + sample,b), [['--connect',1]]);
  assert.deepEqual(markers(sample,sample.replace('socket','pipe')), []);
});

test('translated statuses, UI defaults and acronym capitalization require the right field', () => {
  for (const [en,zh] of [
    ['| description | `optional`. Add a caption |','| description | 可选。添加标题 |'],
    ['| saveText | Button caption | `SAVE` |','| saveText | 按钮说明 | `保存` |'],
    ['| sample | Parse `json` here |','| sample | 在此解析 `JSON` 数据 |']
  ]) assert.deepEqual(markers(en,zh), []);
  assert.deepEqual(markers('| mode | `json` |','| mode | `JSON` |'), [['json',1]]);
  assert.deepEqual(markers('| option | `optional`. Text |','| option | 必填。文本 |'), [['optional',1]]);
  assert.deepEqual(markers('| action | Button value | `SAVE` |','| action | 按钮值 | `保存` |'), [['SAVE',1]]);
  assert.deepEqual(markers('| A | `deprecated`. | \n| B | `deprecated`. |',
    '| A | 已废弃。 |\n| B | 描述。 |'), [['deprecated',2]]);
});

test('a surviving option list does not fill a missing default or unit', () => {
  const a = '| theme | Default is `blue`. Options: blue/red. Schema: `Style` |';
  const b = '| theme | 默认为。可选 blue/red。类型 `Style` |';
  assert.deepEqual(markers(a,b), [['blue',1]]);
  assert.deepEqual(markers(a,b.replace('默认为','默认为 blue')), []);
  assert.deepEqual(markers(a,b.replace('默认为','默认为 `blue`')), []);
  assert.deepEqual(markers('Set `speed` units to `rpm`, displayed on the rpm scale.',
    'rpm 刻度下将 `speed` 的单位设为，完成后保存。'), [['rpm',1]]);
});

test('compact bold headings need independent descriptions and cannot hide technical steps', () => {
  const source = '# Packing\n## Cold\nCarry ice.\n## Warm\nUse insulation.';
  const target = '# 打包\n**冷藏**带上冰块，**保温**使用保温层。';
  assert.deepEqual(codes(source,target), []);
  assert.deepEqual(codes('# Modes\n## Draft\nStart a draft.', '# 模式\n**草稿**\n\n创建草稿。'), []);
  for (const changed of [target.replace('使用保温层',''),target.replace('保温**','冷藏**'),
    target.replace('**保温**',''),target.replace('带上冰块','Carry ice')]) {
    assert.ok(codes(source,changed).includes('missing-section'));
  }
  for (const changed of ['Use `--secure`.', 'Wait 45 seconds.', 'Do not heat.', 'Read [manual](./guide.md).']) {
    assert.ok(codes(source.replace('Carry ice.',changed),target).includes('missing-section'));
  }
});

test('an explicitly quoted sign can stay in the original language', () => {
  const a = '出口有一块提示牌。\n\n紧急集合地点';
  const b = 'Find the sign with the following inscription.\n\n紧急集合地点';
  assert.deepEqual(codes(a,b,{sourceLang:'zh'}), []);
  assert.deepEqual(codes(a,b.replace('sign with the following inscription','exit'),{sourceLang:'zh'}), ['untranslated']);
  assert.ok(codes(a+'。', b+'。',{sourceLang:'zh'}).includes('untranslated'));
});
