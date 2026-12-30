'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { review } = require('../src/meaning.js');
const reverse = { sourceLang: 'zh', targetLang: 'en' };
const glossary = [{ source: 'workspace', target: '工作区' }];
const codes = (...args) => review(...args).map(row => row.code);

test('reversed prohibition provides exact source and target spans for a proposed edit', () => {
  const src = '# Data\r\n\r\n- Do not delete the production database.';
  const dst = '# 数据\r\n- 删除生产数据库。';
  const [risk] = review(src, dst);
  assert.equal(risk.code, 'negation-mismatch');
  assert.equal(risk.sourceLine, 3);
  assert.equal(risk.targetLine, 2);
  assert.equal(risk.sourceQuote, 'Do not delete the production database.');
  assert.equal(risk.targetQuote, '删除生产数据库。');
  assert.equal(risk.suggestion, '请勿删除生产数据库。');
  assert.ok(risk.reason && risk.reasonEn);
});

test('supports Chinese to English, punctuation and both changes in polarity', () => {
  const [risk] = review('不要公开此文件。', 'Publish this file.', reverse);
  assert.equal(risk.suggestion, 'Do not publish this file.');
  assert.equal(review('Delete the temporary files.', '不要删除临时文件。')[0].suggestion, '');
  assert.deepEqual(codes('Never share passwords.', '切勿分享密码。'), []);
  assert.deepEqual(codes('Do not open the door.', '请勿开门。'), []);
  assert.deepEqual(codes('不要关闭浏览器。', 'Do not close the browser.', reverse), []);
});

test('a lost prerequisite needs human translation, not an invented condition', () => {
  const [risk] = review('If the backup is complete, delete the files.', '删除文件。');
  assert.equal(risk.code, 'missing-condition');
  assert.equal(risk.suggestion, '');
  assert.deepEqual(codes('仅当审核通过后，才可以发布文件。', 'Publish the file.', reverse), ['missing-condition']);
  assert.deepEqual(codes('Download the report only if you are signed in.', '下载报告。'), ['missing-condition']);
});

test('equivalent timing and conditions, idioms and optional actions do not trigger', () => {
  assert.deepEqual(codes('If approved, publish the release.', '审核通过后再发布该版本。'), []);
  assert.deepEqual(codes('如果已验证，打开应用。', 'Open the app after verification.', reverse), []);
  assert.deepEqual(codes('Do not forget to save your changes.', '保存更改。'), []);
  assert.deepEqual(codes('You do not need to install it.', '安装应用。'), []);
  assert.deepEqual(codes('Do not delete the files.', '请归档文档。'), []);
});

test('glossary detection finds an untranslated term at a specific row and a translated variant', () => {
  const src = 'Choose a workspace.\nOpen the workspace.';
  const dst = '选择工作区。\n打开 workspace。';
  const [risk] = review(src, dst, { glossary });
  assert.equal(risk.code, 'glossary-mismatch');
  assert.deepEqual([risk.sourceLine,risk.targetLine,risk.sourceQuote,risk.targetQuote,risk.suggestion], [2,2,'workspace','workspace','工作区']);
  const [variant] = review('Choose a workspace.', '选择工作空间。', { glossary });
  assert.equal(variant.suggestion, '');
  assert.equal(variant.targetQuote, '选择工作空间。');
  assert.match(variant.reason, /工作区/);
});

test('glossary uses complete Latin terms, exact punctuation and case-insensitive matching', () => {
  assert.deepEqual(review('Workspaces', '工作空间', { glossary }), []);
  assert.deepEqual(review('WORKSPACE', '工作区', { glossary }), []);
  const opts = { glossary: [{ source: 'C++', target: 'C++' }, {source: 'a.*b', target: 'x'}] };
  assert.deepEqual(codes('C++ and aardvark b', 'C 语言', opts), ['glossary-mismatch']);
  assert.deepEqual(review('abc', '测试', opts), []);
});

test('unambiguous anchors align reordered sections and paragraphs can be rewrapped', () => {
  const src = '## Project {#proj}\nSelect a new\nworkspace.\n## Files {#files}\nDo not delete the originals.';
  const dst = '## 文档 {#files}\n删除原件。\n## 项目 {#proj}\n请选择新工作区。';
  const result = review(src, dst, { glossary });
  assert.deepEqual(result.map(row => [row.code,row.sourceLine,row.targetLine]), [['negation-mismatch', 5, 2]]);
});

test('prose rules do not read code, HTML comments, URLs or metadata', () => {
  const hidden = [
    '---', 'title: workspace', '---', '~~~sh', 'Do not delete data.', 'workspace', '~~~',
    '`workspace`', '    workspace', '<pre>', 'workspace', '</pre>', '<!-- workspace -->',
    '<code>workspace</code>', 'Visit [Docs](https://example.test/workspace).',
    'Go to https://example.test/workspace', '[ref]: https://example.test/workspace'
  ].join('\n');
  assert.deepEqual(review(hidden, '删除数据。', { glossary }), []);
});

test('all six glossary source languages work and regional tags are accepted', () => {
  const terms = {en:'workspace', 'zh-CN':'工作区', ja:'作業領域', de:'Arbeitsbereich', fr:'espace de travail', es:'espacio de trabajo'};
  for (const [sourceLang, source] of Object.entries(terms)) {
    for (const [targetLang, target] of Object.entries(terms)) {
      if (sourceLang === targetLang) continue;
      const opts = { sourceLang, targetLang, glossary:[{source,target}] };
      assert.deepEqual(review(source, target, opts), []);
      assert.deepEqual(codes(source, '…', opts), ['glossary-mismatch']);
    }
  }
});

test('conservative multilingual prohibition cues work without generating unsafe edits', () => {
  for (const [targetLang, text] of [['ja','ファイルを削除してください。'],['fr','Supprimez le fichier.'],['de','Löschen Sie die Datei.'],['es','Elimina el archivo.']]) {
    const risk = review('Do not delete the file.', text, { targetLang });
    assert.deepEqual(risk.map(row => [row.code,row.suggestion]), [['negation-mismatch', '']]);
  }
  for (const [targetLang, text] of [['ja','ファイルを削除しないでください。'],['fr','Ne supprimez pas le fichier.'],['de','Löschen Sie die Datei nicht.'],['es','No elimines el archivo.']]) {
    assert.deepEqual(review('Do not delete the file.', text, { targetLang }), []);
  }
});

test('works offline as an independent browser global', () => {
  const context = {};
  vm.runInNewContext(fs.readFileSync(require.resolve('../src/meaning.js'), 'utf8'), context);
  assert.equal(context.DocPairMeaning.review('Do not share passwords.', '请分享密码。')[0].code, 'negation-mismatch');
});

test('separate code samples do not hide a warning in nearby prose, or generate an edit', () => {
  const [risk] = review('Do not delete `db`.', '删除 `db`。');
  assert.equal(risk.code, 'negation-mismatch');
  assert.equal(risk.suggestion, '');
  assert.equal(risk.sourceQuote, 'Do not delete');
  assert.deepEqual(review('`Do not delete`', '删除文档。'), []);
});

test('a repeated action is ambiguous, a repeated source term does not get a blind edit', () => {
  assert.deepEqual(review('Do not save the draft. Save the original.', '保存草稿。保存原件。'), []);
  const [issue] = review('One workspace per workspace owner.', '只有 workspace 所有者。', { glossary });
  assert.equal(issue.suggestion, '');
});

test('reordered terms and unsafe replacement strings', () => {
  const opts = { glossary: [...glossary, { source: 'team', target: '团队' }] };
  assert.deepEqual(review('Join the team.\nCreate a workspace.', '创建工作区。\n加入团队。', opts), []);
  const unsafe = { glossary: [{source: 'app', target: 'https://demo.test'}] };
  assert.equal(review('Open app.', '打开 app。', unsafe)[0].suggestion, '');
});

test('bundled example has two exact suggested edits and one human-only prerequisite', () => {
  const read = name => fs.readFileSync(require('node:path').join(__dirname, '../examples/meaning/', name), 'utf8');
  const options = { glossary: JSON.parse(read('glossary.json')) };
  const src = read('en.md'), dst = read('zh.md');
  const findings = review(src, dst, options);
  assert.deepEqual(findings.map(x => [x.code, x.sourceLine, x.targetLine, x.suggestion]), [
    ['negation-mismatch', 4, 4, '请勿删除生产数据库。'],
    ['missing-condition', 7, 7, ''],
    ['glossary-mismatch', 10, 10, '工作区']
  ]);
  for (const row of findings) {
    assert.ok(src.split('\n')[row.sourceLine - 1].includes(row.sourceQuote));
    assert.ok(dst.split('\n')[row.targetLine - 1].includes(row.targetQuote));
  }
  assert.deepEqual(review(src, read('fixed.zh.md'), options), []);
});

test('an indirect question with check if is distinct from a prerequisite', () => {
  assert.deepEqual(codes('Use a plugin to check if the service is ready.', '使用插件检查服务是否就绪。'),[]);
  assert.deepEqual(codes('Use this plugin only if the service is ready.', '使用这个插件。'),['missing-condition']);
});
