'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {check} = require('../src/check.js');
const result = (source,target) => check(source,target,{meaning:false});
const codes = (source,target) => result(source,target).map(r=>r.code);

test('a translated hash route needs retained referents and cannot mask an unrelated host', () => {
  const a = 'Read [inject](https://tools.example/api) for TaskRunner.';
  const b = '使用 inject 配置 TaskRunner，详见[注入指南](#/zh-CN/guide#inject)。';
  assert.deepEqual(codes(a,b), []);
  for (const changed of [b.replace('inject 配置','配置'), b.replace('TaskRunner','任务'),
    b.replace('#/zh-CN/guide','#guide'), b.replace('#/zh-CN/','https://other.example/zh-CN/')]) {
    assert.ok(codes(a,changed).includes('missing-link'));
  }
  assert.deepEqual(codes('[Setup](https://x.example/en/install)',
    '[安装](https://x.example/ja-JP/install)'), []);
});

test('preserve link targets inside complete multiline components without treating attributes as paragraphs', () => {
  const tag = '<Tutorial\n  href="https://example.org/guide"\n  title="An introduction to the shell"\n/>';
  assert.deepEqual(codes(tag,tag), []);
  const changed = result(tag,tag.replace('guide','news'));
  assert.deepEqual(changed.map(r=>[r.code,r.sourceLine]), [['missing-link',2]]);
  const sentence = 'We should verify each address before continuing.';
  assert.ok(codes(tag+'\n'+sentence,tag+'\n'+sentence).includes('untranslated'));
  const partial = '<Tutorial\n'+sentence;
  assert.ok(codes(partial,partial).includes('untranslated'));
});

test('CSS identifiers, path cells and hidden template metadata do not hide real instructions', () => {
  const inputs = [
    '| --dark-panel-border-color | _var(--panel-level-1)_ | - |',
    '| /users/:name | /users/guest |',
    '{/* Remove this temporary note before publication. */}',
    '{% for each item in collection %}'
  ];
  for (const input of inputs) assert.deepEqual(codes(input,input), []);
  const withText = '| --panel-border | Check the selected border style before saving. |';
  assert.ok(codes(withText,withText).includes('untranslated'));
  assert.deepEqual(codes('| --panel-padding | 12px |', '| --panel-padding | 18px |'), ['number-mismatch']);
  assert.deepEqual(codes('## Notes\nUse safe defaults.', '## 说明\n{/* TODO: translate this section */}\n<Stub />'),
    ['empty-section']);
});

test('a heading can move one level when its technical anchors agree', () => {
  const a = '### Use `getMode`\nRead the settings.';
  assert.deepEqual(codes(a,'## 使用 `getMode`\n读取设置。'), []);
  assert.deepEqual(codes(a,'## 使用 `getMode` 与 `setMode`\n读取设置。'), ['missing-section','extra-section']);
  assert.deepEqual(codes(a,'## 使用默认值\n读取设置。'), ['missing-section','extra-section']);
});

test('an empty wrapper can contain the translated material under matched subheadings', () => {
  const en = '## Launch\nUse `loadEnv` with `files`.\nThen choose `initMode`.';
  const zh = '## 启动\n### 准备\n用 `loadEnv` 加载 `files`。\n### 选择\n选择 `initMode`。';
  assert.deepEqual(codes(en,zh), []);
  assert.ok(codes(en,zh.replace('initMode','wrongMode')).includes('missing-literal'));
  assert.ok(codes(en,'## 启动\n### 其他\n未提供资料。').includes('empty-section'));
  const extra = result('# Origin','# 原文\n## 说明\n### 打印\n再次打印。');
  assert.deepEqual(extra.map(r=>[r.code,r.targetLine]), [['extra-section',3]]);
});

test('an ordinary translated data type still requires an anchor or emphasis', () => {
  const en = 'The `shapes` option accepts a `list`.';
  assert.deepEqual(codes(en,'`shapes` 选项接受列表。'), []);
  assert.ok(codes(en,'`shapes` 选项接受字典。').includes('missing-literal'));
  assert.deepEqual(codes('Run `list`.', '列出列表。'), ['missing-literal']);
});

test('an unchanged link or attribute alone cannot mask a separate dropped term', () => {
  const a = 'Use the `marble` package. [marble docs](https://docs.example/marble).';
  const b = '请使用软件包。[marble 文档](https://docs.example/marble)。';
  assert.deepEqual(codes(a,b), ['missing-literal']);
  assert.deepEqual(codes(a,b.replace('使用','使用 marble ')), []);
  const row = '| id | Bind `view` using name="view" |';
  assert.deepEqual(codes(row,'| id | 使用 name="view" 绑定 |'), ['missing-literal']);
  assert.deepEqual(codes(row,'| id | 使用 name="view" 绑定 view |'), []);
});
