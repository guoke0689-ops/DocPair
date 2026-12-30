'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { prose, prepare, cases, verify, markdown, checkReport } = require('../eval/plain');
const { score, stats } = require('../eval/insertions');
const en = 'The forecast depends on local observations.\n\nClouds can hide the summit.\n\nClimbers check the weather.';
const zh = '# 登山\n\n预报依赖本地观测。\n\n云层可能遮住山顶。\n\n登山者会查看天气。';
const ref = { slug: 'sample', file: 'docs/a.md', target: 'docs/b.md', sourceLine: 3, targetLine: 5 };
const { trials } = cases(en, zh, 3, 5);

test('plain window filters exclude cues throughout the window', () => {
  for (const phrase of ['Check the next section.', 'See [news](docs).', 'Requires `open`.', 'Only 7 days.',
    'Available at https://example.test', 'Read below.', 'A <span> here.']) {
    assert.equal(prose(phrase, 'en'), false);
    assert.throws(() => prepare(en.replace(en.split('\n')[4], phrase), 3, 'en'));
  }
  assert.equal(prose('参考下一段的操作。', 'zh'), false);
  assert.equal(prose('本选项只适用于管理员。', 'zh'), true);
  assert.throws(() => prepare(en, 1, 'en'));
  assert.throws(() => prepare(en.replace('\n\n', '\n'), 3, 'en'));
  assert.throws(() => prepare(en.replace('Clouds can hide the summit.', en.split('\n')[0]), 3, 'en'));
});

test('only the selected paragraphs lose emphasis and both languages can have different line numbers', () => {
  const formatted = '**Outside**\n\n' + en.replace('Clouds', '**Clouds**');
  const result = cases(formatted.replace(/\n/g, '\r\n'), zh, 5, 5);
  assert.equal(result.formatted, true);
  assert.equal(result.trials.complete.after, '**Outside**\n\n' + en);
  assert.equal(trials.complete.after, en);
  assert.equal(trials.complete.target, zh);
  assert.equal(trials.missing.sourceLine, 3);
  assert.equal(trials.complete.expected.line, 5);
});

test('six conditions reuse a single revision with independently constructed answers', () => {
  const base = trials.missing;
  assert.equal(Object.keys(trials).length, 6);
  for (const t of Object.values(trials)) {
    assert.equal(base.before, t.before);
    assert.equal(t.after, en);
    assert.equal(t.before, en.split('\n').filter((s,i) => i !== 2 && i !== 3).join('\n'));
    assert.equal(t.translation, zh.split('\n')[4]);
  }
  assert.ok(!base.target.includes(base.translation));
  assert.deepEqual(base.expected.points.map(p => [p.line, p.side]), [[5,'before'],[3,'after']]);
  assert.deepEqual(trials.annotated.expected.points.map(p => [p.line,p.side]), [[7,'before'],[5,'after']]);
  for (const mode of ['complete','occupied','left','right']) {
    const t = trials[mode];
    assert.equal(t.expected.kind, 'existing');
    assert.ok(t.target.split('\n')[t.expected.line - 1].includes(t.translation));
  }
  assert.equal(trials.left.expected.line, 3);
  assert.equal(trials.right.expected.line, 5);
  assert.equal(trials.occupied.target.split('\n').length, base.target.split('\n').length);
  assert.equal(trials.occupied.target.includes(zh.split('\n')[6]), false);
});

test('a semantic match has to report the correct side and line', () => {
  const trial = trials.missing;
  const grade = (line, side) => score({}, { changes: [{
    kind: 'added', sourceLine: 3, sourceText: trial.english, targetLine: line,
    location: { method: 'semantic', line, side }
  }] }, trial);
  const list = [grade(3,'after'),grade(5,'before'),grade(3,'before'),grade(3,null)];
  const results = list.map(v6 => ({trials:{missing:{v6}}}));
  const metrics = stats(results,'v6','missing');
  assert.equal(metrics.semantic, 3);
  assert.equal(metrics.semanticHits, 2);
  assert.equal(metrics.wrongReadonly, 1);
  assert.equal(metrics.none, 1);
});

test('input drift and stored decision changes are detected without embedding upstream text', () => {
  assert.throws(() => verify({inputs:'other'}), /frozen/);
  const record = { ...ref, formatted: false, trials: {} };
  for (const [mode, trial] of Object.entries(trials)) {
    const answer = score({}, {changes:[]}, trial);
    record.trials[mode] = {expected:trial.expected, v5:answer, v6:answer};
  }
  const result = {inputs:'fixture',records:[record],versions:['v5','v6']};
  const report = markdown(result);
  assert.doesNotMatch(report + JSON.stringify(record), /Clouds|预报|summit|登山/);
  assert.ok(checkReport(result, report));
  assert.ok(checkReport({...result,versions:['v6']},report));
  record.trials.left.v6 = {...record.trials.left.v6,method:'semantic'};
  assert.equal(checkReport(result, report), false);
});

test('holdout uses new pages and preserves all previously recorded decisions', () => {
  const { fingerprint } = require('../eval/plain');
  const pages = require('../eval/plain.json');
  assert.equal(new Set(pages.map(page => page.slug + '/' + page.file)).size, pages.length);
  const batches = [pages.filter(page => !page.holdout), pages.filter(page => page.holdout)];
  assert.deepEqual(batches.map(batch => batch.length), [28,11]);
  assert.deepEqual(batches.map(batch => batch.flatMap(page => page.lines).length), [48,12]);
  function historical(batch, field) {
    const records = batch.flatMap(page => {
      assert.equal(page.lines.length, page[field].length);
      return page[field].map(series => {
        assert.deepEqual(Object.keys(series), Object.keys(trials));
        return { trials: Object.fromEntries(Object.entries(series).map(([k,v]) => [k, { archived: v }])) };
      });
    });
    return fingerprint(records, 'archived');
  }
  assert.equal(historical(batches[0], 'firstRun'), '119d483537e35799266732e4db40c32c3206b5180510acc1ae86b03d4bb2ea4b');
  assert.equal(historical(batches[0], 'frozenRun'), '865ee58f67bc09867b8fb47071373adb91424728c3c102bd9addbfd92aaa401b');
  assert.equal(historical(batches[1], 'frozenRun'), '467b6fda9827c629266eb4115ba1e03b3c4ccbcc4bb66866d36c1b405a0a93db');
});

test('expanded holdout keeps visible link labels but rejects directional labels', () => {
  const annotated = en.replace('Clouds', '🌥️ [**Clouds**](weather.html)  ');
  assert.throws(() => prepare(annotated, 3, 'en'));
  assert.equal(prepare(annotated, 3, 'en', true).window[1], 'Clouds can hide the summit.');
  assert.throws(() => prepare(annotated.replace('Clouds', 'Next'), 3, 'en', true));
});
