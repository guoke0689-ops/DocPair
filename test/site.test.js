'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const vm = require('node:vm');
const { build, writeSite } = require('../scripts/site.js');

const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8').replaceAll('\r\n', '\n');
const source = read('index.html');
const dependencies = [...source.matchAll(/<script src="([^"]+)"><\/script>/g)].map(m => m[1]);

function temporary(t) {
  const folder = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'docpair-site-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  return folder;
}

function fixture(t) {
  const folder = temporary(t);
  for (const file of ['index.html', 'LICENSE', 'web/style.css', ...dependencies]) {
    const target = path.join(folder, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(root, file), target);
  }
  return folder;
}

test('static build inlines only the reviewed dependencies, in page order, with the license', () => {
  const html = build();
  assert.ok(html.includes(read('LICENSE').trim()));
  assert.ok(html.includes(read('web/style.css').trim()));
  assert.ok(html.includes("connect-src 'none'"));
  assert.doesNotMatch(html, /<link\b|<script\s+src=/i);
  const scripts = [...html.matchAll(/<script>\n([\s\S]*?)\n<\/script>/g)].map(m => m[1]);
  assert.equal(scripts.length, dependencies.length);
  for (const [i, file] of dependencies.entries()) {
    assert.equal(scripts[i], read(file).trimEnd().replace(/<\/script/gi, '<\\/script'));
    assert.doesNotThrow(() => new vm.Script(scripts[i], { filename: file }));
  }
  assert.ok(html.includes("location.hash !== '#review'"));
  assert.ok(html.includes("new URLSearchParams(location.search).get('lang') === 'en'"));
});

test('static build creates a single index, accepts an empty folder and never overwrites', t => {
  const folder = temporary(t);
  const dest = path.join(folder, 'site');
  const index = writeSite(dest);
  assert.deepEqual(fs.readdirSync(dest), ['index.html']);
  assert.equal(fs.readFileSync(index, 'utf8'), build());
  fs.writeFileSync(index, 'Keep this.');
  assert.throws(() => writeSite(dest), /empty/);
  assert.equal(fs.readFileSync(index, 'utf8'), 'Keep this.');
  const other = path.join(folder, 'empty');
  fs.mkdirSync(other);
  assert.equal(writeSite(other), path.join(other, 'index.html'));
  assert.throws(() => writeSite(), /Usage/);
  assert.throws(() => writeSite(path.join(folder, '.git')), /separate/);
});

test('inlined offline modules compare the built-in demo and export only a chosen draft', () => {
  const scripts = [...build().matchAll(/<script>\n([\s\S]*?)\n<\/script>/g)];
  const context = vm.createContext({ TextEncoder, TextDecoder });
  for (const [i, name] of dependencies.entries()) {
    if (name.startsWith('src/') || name === 'web/samples.js') {
      vm.runInContext(scripts[i][1], context, { filename: name });
    }
  }
  const example = context.DocPairSamples.delta;
  const session = context.DocPairRevision.prepare({ ...example, sourceLang: 'en', targetLang: 'zh' });
  assert.equal(session.review.summary.eligible, 2);
  assert.throws(() => session.exportEdits('target.md', []));
  const output = session.exportEdits('target.md', [example.suggestions[0]]);
  assert.equal(output.text, example.target.replace('24', '48'));
  assert.match(output.diff, /^diff --git a\/target\.md b\/target\.md/);
});

test('static build excludes unrelated documents and refuses changed fixtures, credentials and new references', t => {
  const folder = fixture(t);
  fs.writeFileSync(path.join(folder, '.env'), 'do-not-ship');
  fs.writeFileSync(path.join(folder, 'report.json'), 'do-not-ship');
  fs.writeFileSync(path.join(folder, 'src', 'extra.js'), 'do-not-ship');
  assert.equal(build(folder), build());
  for (const tag of [
    '<script src="../secrets.js"></script>', '<script src="src/extra.js"></script>',
    '<link rel="stylesheet" href="https://example.invalid/style.css">', '<img src=".env">'
  ]) {
    fs.writeFileSync(path.join(folder, 'index.html'), source + tag);
    assert.throws(() => build(folder), /Unexpected/);
  }
  fs.writeFileSync(path.join(folder, 'index.html'), source);
  fs.appendFileSync(path.join(folder, 'web/samples.js'), 'private report');
  assert.throws(() => build(folder), /Unreviewed/);
  fs.appendFileSync(path.join(folder, 'web/ui.js'), 'sk-' + 'x'.repeat(32));
  assert.throws(() => build(folder), /credential/);
});

test('static build refuses redirected input or output', { skip: process.platform === 'win32' }, t => {
  const folder = fixture(t);
  const link = path.join(folder, 'redirect');
  const empty = path.join(folder, 'empty');
  fs.mkdirSync(empty);
  fs.symlinkSync(empty, link);
  assert.throws(() => writeSite(path.join(link, 'site')), /symbolic/);
  assert.deepEqual(fs.readdirSync(empty), []);
  const file = path.join(folder, 'web/style.css');
  fs.renameSync(file, file + '.saved');
  fs.symlinkSync(file + '.saved', file);
  assert.throws(() => build(folder), /regular/);
});
