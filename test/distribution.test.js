'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { inflateRawSync } = require('node:zlib');
const { build } = require('../scripts/distribute.js');
const { register } = require('../editors/vscode/extension.js');
const read = file => fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8');

// Read the ZIP central directory independently of the writer.
function unpack(bytes) {
  const files = new Map();
  const end = bytes.length - 22;
  assert.equal(bytes.readUInt32LE(end), 0x06054b50);
  const count = bytes.readUInt16LE(end + 10);
  let cursor = bytes.readUInt32LE(end + 16);
  for (let i = 0; i < count; i++) {
    assert.equal(bytes.readUInt32LE(cursor), 0x02014b50);
    const length = bytes.readUInt16LE(cursor + 28);
    const name = bytes.toString('utf8', cursor + 46, cursor + 46 + length);
    const offset = bytes.readUInt32LE(cursor + 42);
    assert.equal(bytes.readUInt32LE(offset), 0x04034b50);
    assert.equal(bytes.readUInt16LE(offset + 8), 8);
    assert.equal(bytes.toString('utf8', offset + 30, offset + 30 + length), name);
    const from = offset + 30 + length;
    const data = inflateRawSync(bytes.subarray(from, from + bytes.readUInt32LE(cursor + 20)));
    assert.equal(data.length, bytes.readUInt32LE(cursor + 24));
    assert.ok(!files.has(name));
    files.set(name, data.toString('utf8'));
    cursor += 46 + length;
  }
  assert.equal(cursor, end);
  return files;
}

test('VSIX has deterministic bytes, manifest, license and only bundled local checker modules', () => {
  const bytes = build();
  assert.deepEqual(bytes, build());
  const files = unpack(bytes);
  const manifest = JSON.parse(files.get('extension/package.json'));
  assert.equal(manifest.version, '6.0.0');
  assert.equal(manifest.dependencies, undefined);
  assert.ok(files.get('extension.vsixmanifest').includes('Version="' + manifest.version + '"'));
  assert.ok(files.get('extension.vsixmanifest').includes('Path="extension/package.json"'));
  assert.ok(files.get('[Content_Types].xml').includes('Extension="vsixmanifest"'));
  assert.equal(files.get('extension/LICENSE.txt'), read('LICENSE'));
  assert.equal(files.get('extension/README.md'), read('editors/vscode/README.md'));
  assert.equal(files.get(path.posix.join('extension', manifest.main)), read('editors/vscode/extension.js'));
  for (const name of ['check', 'meaning', 'context', 'workspace', 'verify-edits']) {
    const file = 'src/' + name + '.js';
    assert.equal(files.get('extension/' + file), read(file));
  }
  assert.equal(files.size, 11);
});

test('Docker copies only the offline entry point, license and its transitive dependencies', () => {
  const docker = read('Dockerfile');
  assert.match(docker, /^USER node$/m);
  assert.match(docker, /^WORKDIR \/docs$/m);
  assert.match(docker, /^ENTRYPOINT \["node", "\/opt\/docpair\/bin\/docpair\.js"\]$/m);
  assert.doesNotMatch(docker, /^(?:RUN|ADD)\s/im);
  const needed = new Set(['LICENSE', 'bin/docpair.js']);
  for (const name of needed) {
    if (!name.endsWith('.js')) continue;
    for (const [, dep] of read(name).matchAll(/\brequire\(['"]([^'"]+)['"]\)/g)) {
      if (dep.startsWith('node:')) continue;
      assert.ok(dep.startsWith('.'), dep);
      needed.add(path.posix.join(path.posix.dirname(name), dep));
    }
  }
  const copies = [...docker.matchAll(/^COPY (.+) \S+$/gm)].flatMap(m => m[1].split(' '));
  assert.deepEqual(new Set(copies), needed);
  const ignore = read('.dockerignore').split(/\r?\n/).filter(s => s && !s.startsWith('#'));
  assert.equal(ignore[0], '**');
  const included = ignore.filter(s => s.startsWith('!') && !s.endsWith('/')).map(s => s.slice(1));
  assert.deepEqual(new Set(included), needed);
});

class Range {
  constructor(line, start, endLine, end) {
    this.start = { line, character: start };
    this.end = { line: endLine, character: end };
  }
  intersection(other) {
    return this.start.line === other.start.line && other.end.character >= this.start.character &&
      other.start.character <= this.end.character ? this : undefined;
  }
}

function document(name) {
  const uri = { scheme: 'file', path: '/' + name, toString() { return this.scheme + '://' + this.path; } };
  return {
    uri, fileName: uri.path, body: read('examples/' + name), version: 1, isClosed: false,
    getText() { return this.body; },
    get lineCount() { return this.body.split('\n').length; },
    lineAt(i) {
      const text = this.body.split('\n')[i];
      return { text, range: new Range(i, 0, i, text.length) };
    }
  };
}

function host(paths = ['release/en.md', 'release/zh.md', 'release/glossary.json']) {
  const docs = paths.map(document);
  const byUri = uri => docs.find(doc => doc.uri === uri);
  const commands = new Map();
  const errors = [], prompts = [], edits = [], findings = new Map();
  const queue = docs.map(doc => doc.uri);
  const state = { docs, errors, prompts, edits, findings, queue,
    run: (id, ...args) => commands.get('docpair.' + id)(...args),
    perform: ({ command }) => commands.get(command.command)(...command.arguments),
    actions: (code, doc = docs[1]) =>
      state.provider.provideCodeActions(doc, findings.get(doc.uri).find(i => i.code === code).range)
  };
  const api = {
    env: { language: 'en' }, FileType: { File: 1 }, Range,
    DiagnosticSeverity: { Error: 0, Warning: 1 },
    Diagnostic: class { constructor(range, message, severity) { Object.assign(this, { range, message, severity }); } },
    DiagnosticRelatedInformation: class { constructor(location) { this.location = location; } },
    Location: class { constructor(uri, range) { Object.assign(this, { uri, range }); } },
    CodeActionKind: { QuickFix: 'quickfix' },
    CodeAction: class { constructor(title, kind) { Object.assign(this, { title, kind }); } },
    WorkspaceEdit: class { replace(uri, range, value) { Object.assign(this, { uri, range, value }); } },
    window: {
      showOpenDialog() { return queue.length ? [queue.shift()] : undefined; },
      showQuickPick(items) { state.choices = items; return items[0]; },
      showTextDocument() {}, setStatusBarMessage() {},
      showErrorMessage(msg) { errors.push(msg); },
      showInformationMessage(msg, opts, apply) {
        prompts.push({ msg, ...opts });
        state.duringPrompt?.();
        return state.confirm ? apply : undefined;
      }
    },
    workspace: {
      fs: { stat: uri => ({ type: 1, size: Buffer.byteLength(byUri(uri).body) }) },
      openTextDocument: byUri,
      onDidChangeTextDocument(fn) { state.change = doc => fn({ document: doc }); },
      onDidCloseTextDocument(fn) { state.close = fn; },
      applyEdit(edit) { edits.push(edit); return true; }
    },
    commands: { registerCommand(id, fn) { commands.set(id, fn); } },
    languages: {
      createDiagnosticCollection() { return {
        clear: () => findings.clear(),
        set: entries => entries.forEach(([uri, items]) => findings.set(uri, items))
      }; },
      registerCodeActionsProvider(selector, provider) { state.provider = provider; }
    }
  };
  register(api, { subscriptions: [] });
  return state;
}

test('VS Code pairs local buffers, associates source locations, previews and edits only on consent', async () => {
  const h = host();
  const [source, target] = h.docs;
  await h.run('reviewWithGlossary');
  assert.deepEqual(h.errors, []);
  assert.equal(h.choices.length, 30);
  const found = h.findings.get(target.uri);
  assert.equal(found.length, 3);
  const issue = found.find(x => x.code === 'negation-mismatch');
  assert.equal(issue.range.start.line, 3);
  assert.equal(issue.relatedInformation[0].location.uri, source.uri);
  assert.equal(h.actions('glossary-mismatch').length, 0);
  assert.equal(h.actions('number-mismatch').length, 1);
  const [action] = h.actions('negation-mismatch');
  assert.equal(action.kind, 'quickfix');
  assert.equal(action.edit, undefined);
  await h.perform(action);
  assert.equal(h.edits.length, 0);
  assert.equal(h.prompts[0].modal, true);
  assert.match(h.prompts[0].detail, /Do not delete the production database/);
  assert.match(h.prompts[0].detail, /请勿删除生产数据库/);
  h.confirm = true;
  await h.perform(action);
  assert.equal(h.edits.length, 1);
  assert.equal(h.edits[0].uri, target.uri);
  assert.equal(h.edits[0].range, issue.range);
  assert.equal(h.edits[0].value, '请勿删除生产数据库。');
  assert.equal(h.findings.size, 0);
  target.body = read('examples/release/fixed.zh.md');
  await h.run('recheck');
  assert.deepEqual(h.findings.get(target.uri), []);
  await h.run('clear');
  assert.equal(h.findings.size, 0);
});

test('VS Code rejects stale actions before and during confirmation and ignores caller-supplied edits', async () => {
  const h = host();
  await h.run('reviewWithGlossary');
  const action = h.actions('number-mismatch')[0];
  h.confirm = true;
  h.duringPrompt = () => h.change(h.docs[0]);
  await h.perform(action);
  assert.equal(h.findings.size, 0);
  await h.perform(action);
  await h.run('confirm', { uri: 'file:///other', text: 'other' }, 0);
  assert.equal(h.prompts.length, 1);
  assert.equal(h.errors.length, 3);
  await h.run('recheck');
  h.duringPrompt = () => { h.docs[1].version++; };
  await h.perform(h.actions('number-mismatch')[0]);
  assert.equal(h.edits.length, 0);
  assert.equal(h.errors.length, 4);
  h.close(h.docs[2]);
  assert.equal(h.findings.size, 0);
});

test('VS Code locates missing sections on the source and clears stale diagnostics on edits', async () => {
  const h = host(['en/quickstart.md', 'zh-CN/quickstart.md']);
  await h.run('review');
  const [diagnostic] = h.findings.get(h.docs[0].uri);
  assert.equal(diagnostic.code, 'missing-section');
  assert.equal(diagnostic.range.start.line, 5);
  assert.equal(diagnostic.severity, 0);
  h.change(h.docs[1]);
  assert.equal(h.findings.size, 0);
});

test('VS Code rejects nonlocal, duplicate, oversized and malformed inputs and allows cancellation', async () => {
  for (const prepare of [
    h => { h.queue[0].scheme = 'https'; },
    h => { h.queue[1] = h.queue[0]; },
    h => { h.docs[1].body = '界'.repeat(400000); },
    h => { h.docs[2].body = '[{"source":"xyz"}]'; }
  ]) {
    const h = host();
    prepare(h);
    await h.run('reviewWithGlossary');
    assert.equal(h.findings.size, 0);
    assert.equal(h.errors.length, 1);
  }
  const h = host();
  h.queue.length = 1;
  await h.run('review');
  assert.deepEqual(h.errors, []);
  assert.equal(h.findings.size, 0);
});
