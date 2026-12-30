'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { sample, trial, inspect, stats, markdown } = require('../eval/mutations.js');

const en = [
  '# Shipping',
  'Set `cacheMode` and pass `--trace`.',
  'Read the [guide](./manual.md) within 24 hours.',
  'The `Widget` default is `16`.'
].join('\n');
const zh = [
  '# 发货',
  '设置 `cacheMode`，传入 `--trace`。',
  '请在 24 小时内阅读[指南](./manual.md)。',
  '`Widget` 的默认值为 `16`。'
].join('\n');

test('mutation study changes one marker per fresh pair and checks technical numbers without assuming capitalized labels are code', () => {
  const results = inspect(en, zh);
  assert.equal(results.length, 6);
  const byType = Object.fromEntries(results.map(r => [r.type, r]));
  for (const kind of ['identifier', 'command', 'number', 'link']) assert.ok(byType[kind].detected, kind);
  assert.equal(byType.capital.detected, false);
  assert.equal(byType.numericCode.detected, true);
  assert.equal(byType.identifier.control, false);
  assert.equal(byType.identifier.sourceLine, 2);
  assert.equal(byType.number.targetColumn, 4);
  assert.deepEqual(stats(results), { total: 6, hits: 5, misses: 1, otherOnly: 0, rate: '83.3%' });
  assert.deepEqual(results, inspect('\uFEFF' + en.replace(/\n/g, '\r\n'), zh.replace(/\n/g, '\r')));
});

test('existing warnings exclude the entire page and repeated marker values are excluded', () => {
  assert.equal(inspect(en, zh.replace('24', '30')), null);
  const duplicate = sample(en + '\n\nUse `cacheMode`.', zh, 'doc');
  assert.ok(!duplicate.some(r => r.sourceHit.value === 'cacheMode'));
  assert.ok(duplicate.some(r => r.sourceHit.value === '--trace'));
  assert.ok(!sample(en, zh + '\n\n`cacheMode`', 'doc').some(r => r.sourceHit.value === 'cacheMode'));
});

test('scanner excludes headings, comments, code fences, metadata, scripts and image-only links', () => {
  const text = [
    '---', 'title: `vName`', '---', '# `header`', '<!--', 'Secret `hidden`', '-->', '~~~md',
    'A `command` with 92 options.', '~~~', '<script>', 'const x = `unrelated`', '</script>',
    '![Avatar](./avatar.png)', 'Use `publicToken` here.'
  ].join('\n');
  const found = sample(text, text, 'doc');
  assert.deepEqual(found.map(r => r.sourceHit.value), ['publicToken']);
});

test('selection is deterministic and capped, and scoring requires the right evidence and source line', () => {
  const line = Array.from({ length: 20 }, (_, i) => '`config' + i + '`').join(' ');
  assert.equal(sample(line, line, 'doc').length, 4);
  assert.deepEqual(sample(line, line, 'doc'), sample(line, line, 'doc'));
  const hit = sample(en, zh, 'doc').find(r => r.sourceHit.kind === 'command');
  const wrongLine = { ...hit, sourceHit: { ...hit.sourceHit, line: 1 } };
  const wrongEvidence = { ...hit, sourceHit: { ...hit.sourceHit, value: '--demo' } };
  for (const item of [wrongLine, wrongEvidence]) {
    assert.deepEqual(trial(en, zh, item), { detected: false, otherOnly: true });
  }
});

test('an identical word in prose can mask a deleted inline identifier', () => {
  const [row] = inspect('Set `sampleOption` here.', '在此设置 `sampleOption`。\n\nsampleOption 表示选项。');
  assert.equal(row.alsoElsewhere, true);
  assert.equal(row.detected, false);
  assert.equal(row.control, false);
});

test('report contains counts and coordinates without reproducing case text', () => {
  const records = inspect(en, zh);
  const rendered = markdown({
    records, fingerprint: 'test-only',
    groups: [{ slug: 'example', paired: 1, clean: 1, used: 1, ...stats(records) }]
  });
  assert.ok(rendered.includes('6 次定向改动'));
  for (const raw of ['cacheMode', '--trace', 'manual.md', '发货', 'Widget']) {
    assert.ok(!rendered.includes(raw));
    assert.ok(!JSON.stringify(records).includes(raw));
  }
});
