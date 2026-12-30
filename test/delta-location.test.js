'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const delta = require('../src/delta.js');

const en = body => '# Guide\n\n## Settings\n\n' + body;
const zh = body => '# 指南\n\n## 设置\n\n' + body;
const first = review => review.changes[0];
function manual(review) {
  const item = first(review);
  assert.equal(review.summary.eligible, 0);
  assert.equal(item.eligible, false);
  assert.deepEqual([item.start, item.end, item.placement], [null, null, null]);
  assert.equal(delta.validateSuggestions(review, [{id: item.id, translation: '其他内容。'}]), null);
}

test('cross-language structure provides a frozen candidate but never grants edit rights by itself', () => {
  const plan = delta.plan(en('Publish now.'), en('Publish later.'), zh('现在发布。'));
  const row = first(plan);
  assert.deepEqual(row.location, {line: 5, confidence: 'medium', method: 'structure'});
  assert.equal(row.targetLine, row.location.line);
  assert.equal(row.targetText, '现在发布。');
  assert.ok(Object.isFrozen(row.location));
  manual(plan);
  const renamed = delta.plan(en('Visit.'), en('Visit.').replace('Settings', 'Options'), zh('访问。'));
  assert.ok(renamed.changes.every(c => !c.eligible));
  assert.ok(renamed.changes.some(c => c.location === null && c.targetLine === null));
});

test('a unique stale marker set or an exact prior copy can support a single-line replacement', () => {
  const old = en('Open `one` and `two`.'), after = en('Open `new` and `two`.');
  const prior = zh('依次打开 `two` 和 `one`。'), current = zh('依次打开 `two` 和 `new`。');
  const plan = delta.plan(old, after, prior);
  assert.deepEqual(first(plan).location, {line: 5, method: 'literal', confidence: 'high'});
  const draft = [{id: 'd1', translation: '依次打开 `two` 和 `new`。'}];
  assert.equal(delta.apply(prior, plan, draft), current);
  assert.throws(() => delta.apply(current, plan, draft));
  manual(delta.plan(old, after, current));
  manual(delta.plan(old, en('Close `one` and `two`.'), prior));
  manual(delta.plan(old, after, zh('打开 `one` 和 `two`。还有 `three`。')));
  const copy = delta.plan(en('Open now.'), en('Open tomorrow.'), zh('Open now.'));
  assert.equal(first(copy).location.method, 'exact');
  assert.equal(delta.apply(zh('Open now.'), copy, [{id: 'd1', translation: '明天打开。'}]), zh('明天打开。'));
});

test('matching neighbors locate prose after a translator note, but require independent stale evidence for edits', () => {
  const source = value => en('Start `alpha`.\n\n' + value + '\n\nEnd `omega`.');
  const translated = value => zh('仅限本地环境。\n\n开始 `alpha`。\n\n' + value + '\n\n结束 `omega`。');
  const review = delta.plan(source('Save.'), source('Publish.'), translated('保存。'));
  assert.deepEqual(first(review).location, {line: 9, method: 'neighbors', confidence: 'medium'});
  manual(review);
  const old = translated('保存 `one`。');
  const strong = delta.plan(source('Save `one`.'), source('Save `two`.'), old);
  assert.equal(first(strong).targetLine, 9);
  assert.equal(delta.apply(old, strong, [{ id: 'd1', translation: '保存 `two`。' }]), translated('保存 `two`。'));
});

test('shifted, duplicated, reordered and merged rows cannot silently become new writable slots', () => {
  const before = en('Open `x`.\n\nClose `y`.');
  const after = before.replace('`x`', '`z`');
  for (const current of [
    zh('注释。\n\n打开 `x`。\n\n关闭 `y`。'),
    zh('关闭 `y`。\n\n打开 `x`。'),
    zh('打开 `x`。\n\n再次打开 `x`。'),
    zh('注释。\n\n打开 `x`，然后关闭 `y`。')
  ]) manual(delta.plan(before, after, current));
  const merged = delta.plan(before, after, zh('注释。\n\n打开 `x`，然后关闭 `y`。'));
  assert.equal(first(merged).location, null);
  const conflict = delta.plan(before, after, zh('打开 `x`。\n\n关闭 `y`。').replace('设置', '设置 {#other}'));
  manual(conflict);
});

test('links and unique field names can locate shifted Markdown without authorizing edits', () => {
  const before = en('Use [this](./setup).');
  const current = zh('注释。\n\n请看[教程](./setup)。');
  const link = delta.plan(before, before.replace('Use', 'Check'), current);
  assert.equal(first(link).targetLine, 7);
  manual(link);
  const table = en('| Key | Type |\n| --- | --- |\n| lockDelay | int |');
  const dst = zh('注释。\n\n| 键 | 类型 |\n| --- | --- |\n| lockDelay | 整数 |');
  const fields = delta.plan(table, table.replace('int', 'float'), dst);
  assert.equal(first(fields).targetLine, 7);
  assert.equal(first(fields).location.method, 'literal');
  manual(fields);
});

test('numeric candidates keep units bound to their values and cannot convert the measurement silently', () => {
  const prior = zh('等待 10 秒。');
  const plan = delta.plan(en('Wait 10 seconds.'), en('Wait 15 seconds.'), prior);
  assert.equal(delta.apply(prior, plan, [{ id: 'd1', translation: '等待 15 秒。' }]), zh('等待 15 秒。'));
  manual(delta.plan(en('Wait 10 seconds.'), en('Wait 15 seconds.'), zh('等待 15 秒。')));
  manual(delta.plan(en('Wait 10 seconds.'), en('Wait 15 hours.'), prior));
  manual(delta.plan(en('Use 10.'), en('Use 15.'), zh('使用 10。')));
  for (const bad of ['等待 15 分钟。', '等待 15 小时。', '等待 15。', '等待 -15 秒。']) {
    assert.equal(delta.validateSuggestions(plan, [{ id: 'd1', translation: bad }]), null);
  }
  const sizes = delta.plan('Use 2 MB for 5 hours.', 'Use 3 MB for 6 hours.', '使用 2 MB，持续 5 小时。');
  for (const translation of ['使用 3 GB，持续 6 小时。', '使用 3 小时，持续 6 MB。']) {
    assert.equal(delta.validateSuggestions(sizes, [{id: 'd1', translation}]), null);
  }
  assert.ok(delta.validateSuggestions(sizes, [{id: 'd1', translation: '持续 6 小时，使用 3 MB。'}]));
});

test('an addition between unchanged unique neighbors can have a read-only insertion reference', () => {
  const start = 'Start `alpha`.', end = 'End `omega`.';
  const prior = en(start + '\n\n' + end), target = zh('开始 `alpha`。\n\n结束 `omega`。');
  const review = delta.plan(prior, en(start + '\n\nA new paragraph.\n\n' + end), target);
  manual(review);
  const row = first(review);
  assert.equal(row.kind, 'added');
  assert.deepEqual(row.location, {line: 7, method: 'insertion', confidence: 'medium', side: 'before'});
  assert.equal(row.targetLine, 7);
  assert.equal(row.targetText, '');
  assert.ok(Object.isFrozen(row.location));
  assert.throws(() => delta.apply(target, review, [{ id: row.id, translation: '新增。' }]));
  assert.equal(delta.apply(target, review, []), target);
});

test('section edges bound read-only additions; a draftable insertion retains its placement', () => {
  const prior = en('Start `alpha`.'), target = zh('开始 `alpha`。');
  const plan = delta.plan(prior, en('Before.\n\nStart `alpha`.\n\nAfter.\n\nAnother.'), target);
  assert.equal(plan.summary.eligible, 0);
  assert.deepEqual(plan.changes.map(c => [c.location.method, c.location.line, c.location.side, c.placement]), [
    ['insertion', 5, 'before', null], ['insertion', 5, 'after', null], ['insertion', 5, 'after', null]
  ]);
  const writable = delta.plan('# Guide {#a}\n\nStart `alpha`.',
    '# Guide {#a}\n\nStart `alpha`.\n\nMore.', '# 指南 {#a}\n\n开始 `alpha`。');
  assert.ok(first(writable).eligible);
  assert.equal(first(writable).placement, 'after');
  assert.equal(first(writable).location.method, 'anchor');
});

test('insertion references abstain for occupied gaps, merged, moved, repeated, new or ambiguous blocks', () => {
  const old = 'Start `alpha`.\n\nEnd `omega`.', next = old.replace('\n\n', '\n\nNew.\n\n');
  const translated = '开始 `alpha`。\n\n结束 `omega`。';
  for (const [a, b, c] of [
    [old, next, translated.replace('\n\n', '\n\n新增。\n\n')],
    [old, next, translated.replace('\n\n', '\n\n附注。\n\n')],
    [old, next, translated.replace('开始', '等待 5 秒，开始')],
    [old, next, translated.replace('开始', 'New. 开始')],
    [old, next, '结束 `omega`。\n\n开始 `alpha`。'],
    [old, next.replace('End', 'Updated'), translated],
    [old, next + '\n\nStart `alpha`.', translated],
    ['One.\n\nTwo.', 'One.\n\nNew.\n\nTwo.', '一。\n\n二。'],
    [old, old + '\n\n## Other\n\nNew.', translated]
  ]) {
    const additions = delta.plan(en(a), en(b), zh(c)).changes.filter(c => c.kind === 'added');
    assert.ok(additions.length);
    assert.ok(additions.every(c => !c.eligible && c.location === null && c.targetLine === null));
  }
});
