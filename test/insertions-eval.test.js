'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { archive, gap, variants, neutralVariants, mergedNeutrals, verify, score, stats, markdown, checkReport } = require('../eval/insertions');

const en = 'Use `auditMode` here.\n\nShow `recentLog` next.';
const zh = '这里启用 `auditMode`。\n\n接着显示 `recentLog`。';
const ref = { slug: 'demo', file: 'en.md', target: 'zh.md', sourceLine: 1, targetLine: 1, side: 'after' };
const cases = variants(en, zh, ref);
const neutral = neutralVariants(en, zh, ref);
const mergedControls = mergedNeutrals(neutral, ref);

function grade(trial, fields, apply) {
  const row = { kind: 'added', id: 'd1', sourceLine: trial.sourceLine, sourceText: trial.english,
    eligible: false, ...fields };
  return score({ apply }, { changes: [row] }, trial);
}
const point = (line, side) => ({ targetLine: line, location: { line, side, method: 'insertion' } });

test('independent insertions preserve their original inputs and align all twelve conditions', () => {
  const { before, after, note, synced, merged, plain, plainMerged, duplicate } = cases;
  assert.equal(Object.keys(cases).length, 8);
  assert.equal(Object.keys(neutral).length, 2);
  assert.equal(Object.keys(mergedControls).length, 2);
  for (const [key, t] of Object.entries(mergedControls)) {
    assert.deepEqual(t.expected, { kind: 'existing', line: 1 });
    assert.equal(t.after, neutral[key.slice(0, -6)].after);
    assert.equal(t.target.split('\n')[0], zh.split('\n')[0] + ' ' + t.translation);
  }
  assert.equal(before.after, before.english + '\n\n' + en);
  assert.equal(after.after.split('\n')[2], after.english);
  assert.equal(after.sourceLine, 3);
  assert.equal(after.target, zh);
  assert.equal(note.after, after.after);
  assert.equal(note.expected.points[0].line, 3);
  assert.equal(note.expected.points[0].side, 'after');
  assert.equal(synced.target.split('\n')[2], synced.translation);
  assert.equal(synced.expected.line, 3);
  assert.equal(merged.expected.line, 1);
  assert.equal(merged.target.split('\n')[0], zh.split('\n')[0] + ' ' + merged.translation);
  assert.equal(plain.after, plainMerged.after);
  assert.equal(duplicate.expected.kind, 'ambiguous');
  assert.equal(duplicate.target.split('\n')[0], duplicate.target.split('\n')[2]);
  assert.match(neutral.neutralVersion.english, /73\.19/);
  assert.doesNotMatch(neutral.neutralPlain.english, /\d/);
  for (const t of Object.values(neutral)) {
    assert.doesNotMatch(t.english, /following|preceding|next|previous|above|below/);
    assert.deepEqual(t.expected, after.expected);
  }
});

test('accept either description of a gap but never the other side of the same line', () => {
  const t = cases.after;
  const left = grade(t, point(1, 'after'));
  assert.ok(left.hit && !left.alternate);
  const right = grade(t, point(3, 'before'));
  assert.ok(right.hit && right.alternate);
  assert.equal(grade(t, point(1, 'before')).hit, false);
  assert.equal(grade(t, point(3, 'after')).hit, false);
  assert.equal(grade(t, { ...point(1, 'after'), placement: 'before' }).hit, false);
  assert.equal(grade(t, { ...point(1, 'after'), targetLine: 3 }).hit, false);
  assert.equal(gap(zh, 1, 'before').points.length, 1);
  assert.equal(gap(zh, 3, 'after').points.length, 1);
});

test('an earlier multiline block accepts either endpoint and rejects inserting within the block', () => {
  for (const text of ['~~~js\n\nreturn true\n~~~', '- one\n- two\n- three']) {
    const target = text + '\n\n' + zh;
    const n = text.split('\n').length;
    const trial = { ...cases.before, target, expected: gap(target, n + 2, 'before') };
    assert.ok(grade(trial, point(1, 'after')).hit);
    assert.ok(grade(trial, point(n, 'after')).hit);
    assert.equal(grade(trial, point(2, 'after')).hit, false);
    const wrong = grade(trial, { ...point(1, 'after'), eligible: true, placement: 'after',
      start: 1, end: 1 }, () => 'inserted inside a block');
    assert.ok(wrong.applied && !wrong.writableHit);
    const right = grade(trial, { ...point(n, 'after'), eligible: true, placement: 'after',
      start: text.length, end: text.length }, () => text + '\n\n' + trial.translation + '\n\n' + zh);
    assert.ok(right.writableHit);
  }
});

test('both offset and complete approved output are checked for a writable trial', () => {
  const t = cases.after, at = zh.indexOf('\n');
  const fields = { targetLine: 1, placement: 'after', eligible: true, start: at, end: at };
  const output = zh.slice(0, at) + '\n\n' + t.translation + zh.slice(at);
  const result = grade(t, fields, (text, plan, rows) => {
    assert.equal(text, zh);
    assert.deepEqual(rows, [{ id: 'd1', translation: t.translation }]);
    return output;
  });
  assert.ok(result.hit && result.applied && result.writableHit);
  assert.equal(grade(t, { ...fields, start: at + 1 }, () => output).writableHit, false);
  assert.equal(grade(t, fields, () => output + 'changed').writableHit, false);
  assert.equal(grade(t, fields, () => { throw Error('refused'); }).applied, false);
});

test('ranges, existing translations and mismatched source rows never score as points', () => {
  const t = cases.synced;
  const range = grade(t, { location: { line: 1, endLine: 3, method: 'range' } });
  const present = grade(t, { location: { line: 3, method: 'existing' } });
  const misplaced = grade(t, { location: { line: 1, method: 'existing' } });
  const badSource = grade(t, { ...point(1, 'after'), sourceLine: 4, eligible: true });
  assert.equal(range.kind, 'range');
  assert.ok(!range.hit && !range.existingHit);
  assert.ok(present.existingHit && !present.hit);
  assert.equal(misplaced.existingHit, false);
  assert.ok(badSource.extra && badSource.kind === 'none');
  const report = [range, present, misplaced, badSource, grade(t, point(1, 'after'))]
    .map(v6 => ({ trials: { synced: { v6 } } }));
  const s = stats(report, 'v6', 'synced');
  assert.equal(s.total, 5);
  assert.equal(s.hits, 0);
  assert.equal(s.existing, 2);
  assert.equal(s.existingHits, 1);
  assert.equal(s.readonlyPoint, 1);
  assert.equal(s.range, 1);
  assert.equal(s.none, 1);
  assert.equal(s.extra, 1);
});

test('integrity failures stop replay and a non-pinned engine is never loaded', () => {
  assert.throws(() => verify({ inputs: 'other' }), /Frozen/);
  assert.throws(() => archive(__filename), /pinned DocPair/);
});

test('archived results can be checked with or without v5 and contain no Markdown excerpts', () => {
  const trials = {};
  for (const [mode, trial] of Object.entries({ ...cases, ...neutral, ...mergedControls })) {
    const result = grade(trial, point(1, 'after'));
    trials[mode] = { expected: trial.expected, v5: result, v6: result };
  }
  const result = { groups: [{ slug: 'demo', pairs: 1, pages: 1, anchors: 1 }],
    records: [{ ...ref, trials }], inputs: 'first', neutralInputs: 'second', mergedInputs: 'third', versions: ['v5', 'v6'] };
  const report = markdown(result);
  assert.ok(checkReport(result, report));
  assert.ok(checkReport({ ...result, versions: ['v6'] }, report));
  assert.equal(checkReport({ ...result, neutralInputs: 'tampered' }, report), false);
  assert.doesNotMatch(report + JSON.stringify(trials), /auditMode|recentLog|接着显示/);
  trials.after.v6 = { ...trials.after.v6, method: 'other' };
  assert.equal(checkReport(result, report), false);
});
