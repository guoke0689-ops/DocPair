'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {check}=require('../src/check');
const {compare,diff}=require('../src/batch');
const {score,joinParagraph}=require('../eval/omissions');
const {review}=require('../src/meaning');
const codes=(a,b,o)=>review(a,b,o).map(row=>row.code);

test('a missing plain paragraph is a review hint, not an automatic edit',()=>{
  const a='## Login\nSave your settings before leaving.\n\nWrite down a recovery code.';
  const b='## 登录\n请在离开前保存设置。';
  const finding=check(a,b).find(r=>r.code==='missing-paragraph');
  assert.deepEqual([finding.sourceLine,finding.targetLine,finding.suggestion],[4,2,'']);
  assert.match(finding.reason,/行号仅供参考/);
  assert.deepEqual(check(a,b,{meaning:false}),[]);
  const snapshot=compare(new Map([['a.md',a]]),new Map([['a.md',b]]));
  assert.equal(diff(snapshot,JSON.parse(JSON.stringify(snapshot))).newWarnings,0);
  assert.deepEqual(codes('日志按月归档。\n\n单独记录失败的请求。','Archive logs monthly.',{sourceLang:'zh'}),['missing-paragraph']);
});

test('paragraph merging, rewrapping, and code-only changes are not prose omissions',()=>{
  const a='Write down your name.\n\nChoose a file name.';
  for(const b of ['记录姓名。选择文件名。','记录姓名，并选择文件名。','记录姓名。\n选择文件名。'])assert.deepEqual(codes(a,b),[]);
  assert.deepEqual(codes('Pick a name.\n\n~~~txt\nKeep a printed copy.\n~~~','选择名称。'),[]);
  assert.deepEqual(codes('Run `syncNow` here.\n\nUse `editNow` to change it.','可用 `syncNow` 同步、`editNow` 修改。'),[]);
  assert.deepEqual(codes('Do not share passwords.\n\n# Notes\nOne note.','# 提示\n一条说明。'),[]);
});

test('a missing paragraph anchored by unique inline code points to its original row',()=>{
  const a='## Steps {#one}\n\nStart `buildSite` first.\n\nNext, run `validateLinks`.\n\nFinally call `publishSite`.';
  const b='## 步骤 {#one}\n\n首先执行 `buildSite`。\n\n最后执行 `publishSite`。';
  const item=review(a,b).find(r=>r.code==='missing-paragraph');
  assert.equal(item.sourceLine,5);
  assert.equal(item.suggestion,'');
  assert.ok(b.split('\n')[item.targetLine-1].includes(item.targetQuote));
  assert.deepEqual(codes(a,b.replace('首先执行 `buildSite`。','执行 `buildSite`，然后运行 `validateLinks`。')),[]);
});

test('descriptive prerequisites and locative prohibitions need context',()=>{
  const left='If maintenance mode is enabled, the status panel disappears.';
  assert.deepEqual(codes(left,'状态面板将消失。'),['missing-condition']);
  assert.deepEqual(codes(left,'开启维护模式后，状态面板将消失。'),[]);
  assert.deepEqual(codes('Do not record any requests.','请在日志中记录所有请求。'),['negation-mismatch']);
  assert.deepEqual(codes('Only if you have permission, clear the logs.','清空日志。'),['missing-condition']);
  assert.deepEqual(codes('Do not record this value.','请勿在日志中记录该值。'),[]);
  assert.deepEqual(codes('未经批准，禁止公开展示作品。','Display the work without approval.',{sourceLang:'zh'}),['negation-mismatch']);
});

test('a one-character span never turns text between two literals into a technical key',()=>{
  const a='Install `delta` using version `1` and install `delta` again.\n\nRead this short guide.';
  const b='使用 `1` 安装 `delta`，请再安装 `delta` 并阅读简短指南。';
  assert.deepEqual(codes(a,b),[]);
});

test('deletion scoring excludes existing alerts and tests merged controls separately',()=>{
  const a='Run `firstStep`.\n\nComplete the task with `lastStep`.';
  const b='运行 `firstStep`。\n\n最后执行 `lastStep`。';
  const row={sourceLine:3,targetLine:3};
  assert.equal(joinParagraph(b.split('\n'),2),'运行 `firstStep`。 最后执行 `lastStep`。');
  const [result]=score(check,a,b,[row]);
  assert.equal(result.exact,true);
  assert.equal(result.merge,false);
  const always=()=>[{sourceLine:3,code:'missing-literal',evidence:'lastStep'}];
  assert.equal(score(always,a,b,[row])[0].exact,false);
  assert.equal(joinParagraph(['# Heading','','说明文字。'],2),undefined);
});
