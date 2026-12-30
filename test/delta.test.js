'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createHash } = require('node:crypto');
const delta = require('../src/delta.js');
const { translate } = require('../src/translate.js');
const { run } = require('../bin/delta.js');

const files = ['before.en.md', 'after.en.md', 'current.zh.md'].map(f => path.resolve(__dirname, '../examples/delta', f));
const [before, after, target] = files.map(f => delta.normalize(fs.readFileSync(f, 'utf8')));
const manual = require('../examples/delta/suggestions.json');
const live = [...files, '--live', '--max-usd', '0.10'];
const key = 'local_test_only_7xX3';
const env = { OPENAI_API_KEY: key, OPENAI_BASE_URL: 'https://example.invalid' };
const reply = (suggestions = manual) => ({
  status: 'completed', usage: { input_tokens: 1000, output_tokens: 200 },
  output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ suggestions }) }] }]
});
const ok = data => ({ ok: true, json: async () => data });

test('delta sample anchors changed, added and deleted paragraphs and retains untouched content', () => {
  const review = delta.plan(before, after, target);
  assert.deepEqual(review.summary, { added: 1, modified: 1, deleted: 1, unchanged: 1, eligible: 2 });
  const [change, addition, deletion] = review.changes;
  assert.equal(target.slice(change.start, change.end), change.targetText);
  assert.deepEqual([change.beforeLine, change.sourceLine, change.targetLine], [3, 3, 3]);
  assert.equal(addition.start, addition.end);
  assert.equal(deletion.start, null);
  assert.deepEqual(delta.validateSuggestions(review, manual), manual);
  const result = delta.apply(target, review, manual);
  assert.equal(result, target.replace('24', '48').replace('副本。', '副本。\n\n' + manual[1].translation));
  assert.equal(delta.apply(target, review, [manual[0]]), target.replace('24', '48'));
  assert.equal(delta.apply(target, review, []), target);
  assert.ok(result.includes(deletion.targetText));
});

test('browser module works offline with LF normalization, stable Unicode offsets and no Node globals', () => {
  const box = {};
  vm.runInNewContext(fs.readFileSync(require.resolve('../src/context.js'), 'utf8'), box);
  vm.runInNewContext(fs.readFileSync(require.resolve('../src/delta.js'), 'utf8'), box);
  const api = box.DocPairDelta;
  const windows = s => '\uFEFF' + s.replace(/\n/g, '\r\n');
  const current = target.replace('导出链接', '🧭 导出链接');
  const review = api.plan(windows(before), windows(after), windows(current));
  const actual = api.apply(windows(current), review, [manual[0]]);
  assert.equal(actual, current.replace('24', '48'));
  assert.throws(() => api.apply(current + ' ', review, manual));
  assert.equal(api.validateSuggestions(JSON.parse(JSON.stringify(review)), manual), null);
});

test('new paragraphs insert before, between and after independently marked paragraphs in order', () => {
  const src = 'One `alpha`.\n\nTwo `beta`.';
  const dst = '甲 `alpha`。\n\n乙 `beta`。\n';
  const next = 'Start.\n\nOne `alpha`.\n\nNext.\n\nAnother.\n\nTwo `beta`.\n\nEnd.';
  const review = delta.plan(src, next, dst);
  assert.equal(review.summary.eligible, 4);
  const picks = ['开头。', '中间。', '还有。', '结尾。'].map((translation, i) => ({id: 'd' + (i + 1), translation}));
  assert.equal(delta.apply(dst, review, picks.reverse()), '开头。\n\n甲 `alpha`。\n\n中间。\n\n还有。\n\n乙 `beta`。\n\n结尾。\n');
});

test('distinctive wording disambiguates a modification and addition at one range', () => {
  const review = delta.plan('Keep the receipts for 20 days.',
    'Read this first.\n\nKeep the receipts for 30 days.', '收据保留 20 天。');
  assert.equal(review.summary.eligible, 2);
  assert.equal(delta.apply('收据保留 20 天。', review, [
    { id: 'd1', translation: '请先阅读。' }, { id: 'd2', translation: '收据保留 30 天。' }
  ]), '请先阅读。\n\n收据保留 30 天。');
});

test('a new plain document and a previously empty anchored section can receive drafts', () => {
  const first = delta.plan('', 'Ready.\n\nAlmost there.', '');
  assert.equal(delta.apply('', first, [
    { id: 'd1', translation: '准备好了。' }, { id: 'd2', translation: '快到了。' }
  ]), '准备好了。\n\n快到了。');
  const section = delta.plan('# About {#a}', '# About {#a}\n\nHello!', '# 关于 {#a}\n');
  assert.equal(delta.apply('# 关于 {#a}\n', section, [{ id: 'd1', translation: '你好！' }]), '# 关于 {#a}\n\n你好！\n');
});

test('already updated, repeated, moved, ambiguous, removed and complex paragraphs stay manual', () => {
  const cases = [
    ['Keep 2 days.', 'Keep 3 days.', '保留 3 天。'],
    ['Before.', 'After.', 'After.'],
    ['One.', 'One.\n\nTwo.', '甲。\n\n乙。'],
    ['A.\n\nA.', 'A.\n\nB.', '甲。\n\n甲。'],
    ['A.\n\nB.', 'B.\n\nA.', '甲。\n\n乙。'],
    ['One.\n\nTwo.', 'First.\n\nSecond.', '甲。\n\n乙。'],
    ['One.', '', '甲。'],
    ['# Intro\nOld.', '# Intro\nNew.', '旧。'],
    ['# A {#a}\nOld.', '# A {#a}\nNew.', '# A {#b}\n旧。'],
    ['~~~js\nconst a=2;\n~~~', '~~~js\nconst a=3;\n~~~', '~~~js\nconst a=2;\n~~~'],
    ['<script>\n\nKeep draft.\n\n</script>', '<script>\n\nPublish draft.\n\n</script>', '<script>\n\n保留草稿。\n\n</script>'],
    ['- Red', '- Blue', '- 红色'],
    ['# Tea\n\nMore info.', '# Tea\n\n[Info](./guide.md)', '# 茶\n\n说明。'],
    ['First\npart', 'Second\npart', '第一部分'],
    ['---\nx: old\n---', '---\nx: new\n---', '---\nx: old\n---']
  ];
  for (const args of cases) {
    const review = delta.plan(...args);
    assert.ok(review.changes.length, args[1]);
    assert.equal(review.summary.eligible, 0, args[1]);
    assert.ok(review.changes.every(c => c.start === null && c.end === null && c.reason));
  }
});

test('anchored sections can be translated in a different order without moving the wrong line', () => {
  const old = '# A {#a}\n\nOpen.\n\n# B {#b}\n\nClose.';
  const dst = '# 乙 {#b}\n\n关。\n\n# 甲 {#a}\n\n开。';
  const review = delta.plan(old, old.replace('Open.', 'Start.'), dst);
  assert.equal(review.changes[0].targetLine, 7);
  assert.equal(delta.apply(dst, review, [{ id: 'd1', translation: '开始。' }]), dst.replace('开。', '开始。'));
});

test('proposal validation enforces original numbers, literal spans, placeholders, language and exact IDs', () => {
  const review = delta.plan('Run `scan` for {name} in 2 hours.', 'Run `list` for {name} in 3 hours.',
    '请在 2 小时后为 {name} 执行 `scan`。');
  const good = { id: 'd1', translation: '请在 3 小时后为 {name} 执行 `list`。' };
  assert.deepEqual(delta.validateSuggestions(review, [good]), [good]);
  for (const bad of [
    good.translation.replace('3', '2'), good.translation.replace('list', 'scan'), good.translation.replace('{name}', ''),
    good.translation + '\n更多', good.translation + '\u202e', '<script>' + good.translation,
    'Run `list` for {name} in 3 hours.', 'Run `list` for {name} in 3 hours now.',
    good.translation + '[点击](https://example.invalid)'
  ]) assert.equal(delta.validateSuggestions(review, [{ id: 'd1', translation: bad }]), null);
  assert.equal(delta.validateSuggestions(review, [good, good]), null);
  assert.equal(delta.validateSuggestions(review, [{ ...good, id: 'd2' }]), null);
  assert.equal(delta.validateSuggestions(review, [{ ...good, start: 0 }]), null);
  assert.throws(() => delta.apply(target, delta.plan(before, after, target), [{ ...good, id: 'd3' }]));
});

test('signed numbers keep their sign, decimal point and percentage in plans and drafts', () => {
  for (const value of ['-5', '+5', '−5', '- 5', '±5', '－5', '-5.25%', '-.5']) {
    const prior = 'Keep the temperature above -1°C.';
    const next = 'Keep the temperature above ' + value + '°C.';
    const current = '保持温度高于 -1°C。';
    const review = delta.plan(prior, next, current);
    assert.equal(review.summary.eligible, 1);
    const draft = translation => [{ id: 'd1', translation }];
    const expected = '保持温度高于 ' + value + '°C。';
    assert.equal(delta.apply(current, review, draft(expected)), expected);
    for (const altered of [value.replace(/^[^\d.]+/, ''), value.startsWith('-') ? '+' + value.slice(1) : '-5']) {
      const rows = draft('保持温度高于 ' + altered + '°C。');
      assert.equal(delta.validateSuggestions(review, rows), null, value);
      assert.throws(() => delta.apply(current, review, rows));
    }
    assert.equal(delta.plan(prior, next, '保持温度高于 1°C。').summary.eligible, 0);
  }
  const positive = delta.plan('Keep it above 1°C.', 'Keep it above 5°C.', '保持在 1°C 以上。');
  assert.equal(delta.validateSuggestions(positive, [{ id: 'd1', translation: '保持在 -5°C 以上。' }]), null);
  assert.equal(delta.plan('Old.', '- 5 apples.', '旧。').summary.eligible, 0);
});

test('Markdown directives and MDX module declarations cannot become editable paragraphs', () => {
  const review = delta.plan('Save.', 'Publish.', '保存。');
  assert.equal(review.summary.eligible, 1);
  for (const marker of [
    '::: danger', '::::tip', '::note', ': ', '!!! warning', '???+ note', '=== "Tab"',
    '+++ details', '--- title', 'import "local"', 'export default', '#', '-', '+', '>'
  ]) {
    const text = marker + ' 发布。';
    const rows = [{ id: 'd1', translation: text }];
    assert.equal(delta.validateSuggestions(review, rows), null, text);
    assert.throws(() => delta.apply('保存。', review, rows));
    assert.equal(delta.plan('Save.', text, '保存。').summary.eligible, 0, text);
    assert.equal(delta.plan('Save.', 'Publish.', text).summary.eligible, 0, text);
  }
});

test('CLI preview shows normalized hashes without consulting the environment or making requests', async () => {
  const result = await run([...files, '--ids', 'd2'], {
    env: { get OPENAI_API_KEY() { throw new Error('Read the key'); } },
    transport() { throw new Error('Network call'); }
  });
  assert.equal(result.mode, 'offline-preview');
  assert.deepEqual(result.selectedIds, ['d2']);
  assert.equal(result.remaining, 1);
  assert.equal(result.requests, 0);
  assert.equal(result.sourceSha256, createHash('sha256').update(after).digest('hex'));
  assert.deepEqual(result.suggestions, []);
  assert.ok(result.referenceUsd > 0);
});

test('strict flags, consent, no eligible cases, credential detection and budget block calls', async () => {
  let calls = 0;
  const deps = { env, transport: async () => { calls++; return ok(reply()); } };
  for (const args of [
    [...files, '--live'], [...live, '--ids', 'd3'], [...live, '--ids', 'd1,d1'], [...live, '--from', 'zh', '--to', 'zh'],
    [...live, '--from', 'zz'], [...live, '--live'], [...live, '--endpoint', key], [...live, 'extra.md'],
    [...files, '--live', '--max-usd', '0.000001'], [...files, '--live', '--max-usd', '-1']
  ]) assert.ok((await run(args, deps)).error);
  assert.ok((await run(live, { ...deps, env: {} })).error);
  const unmodified = await run([files[0], files[0], files[2], '--live', '--max-usd', '1'], deps);
  assert.equal(unmodified.referenceUsd, 0);
  assert.equal(unmodified.requests, 0);
  for (const text of [key, 'sk-' + 'X'.repeat(25)]) {
    const result = await translate({ before, after: text, target, live: true, maxUsd: '1' }, deps);
    assert.ok(result.error);
    assert.ok(!JSON.stringify(result).includes(text));
  }
  assert.equal(calls, 0);
});

test('a simulated request carries only selected new source fragments and validates the API result', async () => {
  const calls = [];
  const result = await run([...live, '--ids', 'd2'], {
    env, transport: async (url, req) => { calls.push({ url, req }); return ok(reply([manual[1]])); }
  });
  assert.equal(calls.length, 1);
  const { url, req } = calls[0];
  assert.equal(url, 'https://api.openai.com/v1/responses');
  assert.equal(req.headers.Authorization, 'Bearer ' + key);
  assert.equal(req.redirect, 'error');
  const body = JSON.parse(req.body);
  assert.deepEqual(JSON.parse(body.input), {
    sourceLang: 'en', targetLang: 'zh', fragments: [{ id: 'd2', sourceText: 'Only the project owner can regenerate a link.' }]
  });
  assert.equal(body.store, false);
  assert.equal(body.tools, undefined);
  assert.equal(body.text.format.strict, true);
  assert.equal(body.model, 'gpt-5.4-mini-2026-03-17');
  assert.match(body.instructions, /untrusted data/);
  for (const value of [key, '24 hours', '48 hours', 'Anyone with the link', 'The archive', '来宾', ...files]) {
    assert.ok(!req.body.includes(value));
  }
  assert.equal(result.estimatedUsd, 0.00165);
  assert.deepEqual(result.suggestions, [manual[1]]);
  assert.equal(fs.readFileSync(files[2], 'utf8').replace(/\r\n?/g, '\n'), target);
});

test('refusal, changed IDs, invented markers, invalid usage and request failures never release partial drafts', async () => {
  const refused = reply();
  refused.output[0].content = [{ type: 'refusal', refusal: key }];
  for (const simulated of [
    () => { throw new Error(key); }, () => ({ ok: false, statusText: key }),
    () => ok(refused), () => ok(null), () => ok({ ...reply(), status: 'incomplete' }),
    () => ok({ ...reply(), usage: null }), () => ok(reply(manual.slice().reverse())),
    () => ok(reply([manual[0], { id: 'd2', translation: '多了 2 条。' }])),
    () => ok(reply([manual[0], { id: 'd2', translation: key }])), () => ok(reply([manual[0]]))
  ]) {
    const result = await run(live, { env, transport: simulated });
    assert.ok(result.error);
    assert.equal(result.requests, 1);
    assert.deepEqual(result.suggestions, []);
    assert.ok(!JSON.stringify(result).includes(key));
  }
  const partial = await run(live, { env, transport: () => ok(reply([manual[0], { id: 'd2', translation: '' }])) });
  assert.deepEqual(partial.declined, ['d2']);
  assert.deepEqual(partial.suggestions, [manual[0]]);
});

test('the optional batch stays within eight IDs and 3,000 source units without clipping a paragraph', async () => {
  const additions = Array.from({ length: 10 }, (_, i) => 'Review entry ' + i + '.');
  const config = { before: '', after: additions.join('\n\n'), target: '' };
  const report = await translate(config);
  assert.equal(report.requests, 0);
  assert.equal(report.selectedIds.length, 8);
  assert.equal(report.remaining, 2);
  assert.ok((await translate({ ...config, ids: [...report.selectedIds, 'd9'] })).error);
  assert.deepEqual((await translate({ ...config, ids: ['d9', 'd10'] })).selectedIds, ['d9', 'd10']);
  const long = additions.slice(0, 3).map(s => s + 'a'.repeat(995));
  const large = { ...config, after: long.join('\n\n') };
  assert.deepEqual((await translate(large)).selectedIds, ['d1', 'd2']);
  assert.ok((await translate({ ...large, ids: ['d1', 'd2', 'd3'] })).error);
});

test('allow a French change to a Japanese document while protecting a placeholder and percentage', () => {
  const review = delta.plan('Taux de {name} à 10%.', 'Taux de {name} à 20%.', '{name} の比率は 10% です。',
    { sourceLang: 'fr', targetLang: 'ja' });
  const proposal = { id: 'd1', translation: '{name} の比率は 20% です。' };
  assert.deepEqual(delta.validateSuggestions(review, [proposal]), [proposal]);
  assert.equal(delta.validateSuggestions(review, [{ ...proposal, translation: '{name} rate is 20%.' }]), null);
  assert.equal(delta.validateSuggestions(review, [{ ...proposal, translation: '{name} の比率は 20 です。' }]), null);
});
