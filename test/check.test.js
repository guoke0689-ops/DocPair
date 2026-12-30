'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { check } = require('../src/check.js');

function codes(...args) {
  return check(...args).map(issue => issue.code);
}

test('no findings for translated text, including a lead paragraph', () => {
  const en = 'Start here.\n\n# Getting started\n\n## Installation\nInstall the package.';
  const zh = '从这里开始。\n\n# 快速上手\n\n## 安装\n安装软件包。';
  assert.deepEqual(check(en, zh), []);
  assert.deepEqual(check(zh, en, { sourceLang: 'zh' }), []);
});

test('numbering prevents a middle omission from moving all later sections', () => {
  const src = '# Guide\n## 1. Start\n## 2. Run\nStart the app.\n## 3. Stop\nStop the app.';
  const dst = '# 指南\n## 1. 开始\n## 3. 停止\n停止应用。';
  assert.deepEqual(check(src, dst), [{
    code: 'missing-section', level: 'error', sourceLine: 3, targetLine: null,
    sourceTitle: '2. Run', targetTitle: ''
  }]);
});

test('pairs an HTML anchor with an explicit Markdown ID even after reordering', () => {
  const src = '## Alpha {#a}\nOne.\n## Beta {#b}\nTwo.\n## Charlie {#c}\nThree.';
  const dst = '<a id="c"></a>\n## 丙\n三。\n\n<a name="a"></a>\n## 甲\n一。';
  const issues = check(src, dst);
  assert.equal(issues.length, 1);
  assert.equal(issues[0].sourceTitle, 'Beta');
});

test('explicit IDs disambiguate a replaced section, excluding the anchors from titles', () => {
  const issues = check('## A {#intro}', '## B {#faq}');
  assert.deepEqual(issues.map(x => x.code), ['missing-section', 'extra-section']);
  assert.deepEqual(issues[1], {
    code: 'extra-section', level: 'warning', sourceLine: null, targetLine: 1,
    sourceTitle: '', targetTitle: 'B'
  });
});

test('stable anchor boundaries preserve unmarked sections', () => {
  const src = '## Start\n## Run {#run}\n## Info\n## End {#end}';
  const dst = '## 执行 {#run}\n## 参考\n## 结束 {#end}';
  assert.equal(check(src, dst)[0].sourceTitle, 'Start');
});

test('Setext headings, CRLF and inline code provide alignment clues', () => {
  const src = 'Guide\r\n=====\r\n## Install\r\n## Use `test`\r\nRun the test.';
  const dst = '# 指南\n使用 `test`\n----------\n运行测试。';
  assert.equal(check(src, dst).length, 1);
  assert.equal(check(src, dst)[0].sourceLine, 3);
});

test('missing nested heading and extra heading are localized by depth', () => {
  const src = '# Main\n## Rules\n### Advanced\n## Support';
  const dst = '# 主页\n## 规则\n## 帮助';
  assert.equal(check(src, dst)[0].sourceTitle, 'Advanced');
  assert.equal(check(dst, src, { sourceLang: 'zh' })[0].targetTitle, 'Advanced');
});

test('empty target body ignores comments, inline code and a fenced example', () => {
  const src = '# How it works\nThis feature lets you sync documents.';
  const dst = '# 工作原理\n<!-- TODO -->\n`install`\n~~~sh\n# this is not a title\n~~~';
  assert.deepEqual(check(src, dst), [{
    code: 'empty-section', level: 'error', sourceLine: 1, targetLine: 1,
    sourceTitle: 'How it works', targetTitle: '工作原理'
  }]);
});

test('a comment opener in inline code does not hide the rest of the document', () => {
  const src = 'Start with `<!--`.\n\n## Installation\nInstall the package.';
  const dst = '以 `<!--` 开始。';
  assert.deepEqual(check(src, dst), [{
    code: 'missing-section', level: 'error', sourceLine: 3, targetLine: null,
    sourceTitle: 'Installation', targetTitle: ''
  }]);
});

test('inline code retains heading clues and does not interfere with real comments', () => {
  const src = '## First\n## Open `<!--`\nUse ``a ` <!--``. <!-- hidden\n# Hidden\n-->\n## Next';
  const dst = '## 开启 `<!--`\n示例。\n## 下一步';
  assert.deepEqual(check(src, dst).map(x => x.sourceTitle), ['First']);
});

test('ignores front matter, multiline comments, indented code, quote fences and nested fences', () => {
  const src = [
    '\uFEFF---', 'title: Guide', '# Title', '---', '<!--', '# hidden', '-->',
    '    # comment', '> ~~~md', '> # title', '> ~~~', '````js', '```', '# text', '````',
    '# Visible', 'Click to continue.'
  ].join('\n');
  assert.deepEqual(check(src, '# 可见\n点击继续。'), []);
  assert.equal(check(src, '')[0].sourceLine, 16);
});

test('URL, code snippets, product names and badges are not untranslated prose', () => {
  const body = [
    'Node.js React OpenAI SDK', 'https://example.test/a/path/how/to/get/here',
    '[![badge](https://a.org/i.svg)](https://a.org)', '`let a = someFunction(x, y, z)`',
    '[docs]: https://example.test/a/path', '<!-- Full text that should never cause a warning. -->'
  ].join('\n');
  assert.deepEqual(check(body, body), []);
});

test('locates the first copied line inside a partially translated section', () => {
  const copy = 'Review your changes before publishing the site.';
  const src = '# Publish\n\nClick Review.\n' + copy;
  const dst = '# 发布\n点击审核。\n' + copy;
  assert.deepEqual(check(src, dst), [{
    code: 'untranslated', level: 'warning', sourceLine: 4, targetLine: 3,
    sourceTitle: 'Publish', targetTitle: '发布'
  }]);
});

test('works without headings and across line wraps in both directions', () => {
  assert.deepEqual(codes('Turn on\nthe setting.', 'Turn on the setting.'), ['untranslated']);
  assert.deepEqual(codes('设置界面', '设置界面', { sourceLang: 'zh' }), ['untranslated']);
  assert.deepEqual(codes('开始运行。', 'Start the app.', { sourceLang: 'zh' }), []);
  assert.deepEqual(codes('Before you start.', ''), ['empty-section']);
});

test('flags long untranslated prose and very short bodies as warnings', () => {
  assert.deepEqual(codes('Read this document.', 'This version of the guide still needs a complete translation.'), ['untranslated']);
  const text = 'Read the usage guide and install the app. '.repeat(5);
  const [issue] = check(text, '安装。');
  assert.equal(issue.code, 'short-section');
  assert.equal(issue.level, 'warning');
  assert.deepEqual(codes('Read the instructions.', '阅读。'), []);
});

test('empty source is a single warning and unknown languages fail clearly', () => {
  assert.deepEqual(codes('  \n\t', '# 示例\n正文'), ['empty-document']);
  assert.throws(() => check('x', 'y', { sourceLang: 'de' }), RangeError);
});

test('large unanchored chapters do not require a quadratic table', () => {
  const many = Array.from({ length: 1100 }, (_, i) => `## Section ${i}`);
  assert.deepEqual(codes(many.join('\n'), many.slice(0, -1).join('\n')), ['missing-section']);
});

test('the same checker is exposed as DocPair.check without CommonJS', () => {
  const context = {};
  vm.runInNewContext(fs.readFileSync(require.resolve('../src/check.js'), 'utf8'), context);
  const issues = context.DocPair.check('# A\ntext', '# B');
  assert.equal(issues[0].code, 'empty-section');
});

test('Chinese UI labels in an English tutorial do not count as a Chinese paragraph', () => {
  const options = { sourceLang: 'zh' };
  const src = '点清空后粘贴两份文档，运行检查，最后导出报告。';
  const translated = 'Select 清空 to clear the demo, paste both documents, then use 开始检查 and 导出报告 to save the results.';
  assert.deepEqual(check(src, translated, options), []);
  const leftInChinese = 'Select the next button, then 点击保存并重新启动应用程序 to see the results.';
  assert.deepEqual(codes(src, leftInChinese, options), ['untranslated']);
});

test('technical markers are reported once per kind in each matched section', () => {
  const src = '# Build\n\nRun `npm run docs` with `--watch`.\nSee [instructions](https://example.com/start).\nWait 30 seconds, then wait 45.';
  const dst = '# 构建\n运行构建工具。\n请阅读说明。\n等待 60 秒。';
  const result = check(src, dst);
  assert.deepEqual(result.map(x => [x.code, x.evidence, x.sourceLine, x.targetLine]), [
    ['missing-literal', 'npm run docs', 3, 1],
    ['missing-link', 'https://example.com/start', 4, 1],
    ['number-mismatch', '30', 5, 1]
  ]);
  assert.ok(result.every(x => x.level === 'warning' && x.sourceTitle === 'Build' && x.targetTitle === '构建'));
});

test('pure code lines, double backticks and plain text fallbacks work in both directions', () => {
  assert.deepEqual(codes('`--no-cache`', '`--cache`'), ['missing-literal']);
  assert.equal(check('``run `test` --fix``', '')[0].evidence, 'run `test` --fix');
  const zh = '运行 `npm test`，请检查 `cache_dir`。';
  const en = 'Run npm test and check cache_dir.';
  assert.deepEqual(check(zh, en, { sourceLang: 'zh' }), []);
  assert.equal(check(zh, 'Run npm test and check cache_directory.', { sourceLang: 'zh' })[0].evidence, 'cache_dir');
  assert.deepEqual(check('Select `Save`.', '选择 `保存`。'), []);
});

test('moving a flag to another section does not hide a local omission', () => {
  const src = '## Build {#build}\nUse `--prod`.\n## Preview {#preview}\nRead the result.';
  const dst = '## 预览 {#preview}\n查看 `--prod` 的结果。\n## 构建 {#build}\n执行构建。';
  const [risk] = check(src, dst);
  assert.deepEqual([risk.code, risk.sourceLine, risk.targetLine], ['missing-literal', 2, 3]);
});

test('website targets ignore locales, credentials, query strings and fragment changes', () => {
  const src = 'Read [help](https://user:pass@example.org/en-US/docs/start?key=secret#first).';
  const dst = '阅读[帮助](https://example.org/zh-CN/docs/start#第一步)。';
  assert.deepEqual(check(src, dst), []);
  const [risk] = check(src, '阅读[帮助](https://elsewhere.org/docs/start)。');
  assert.equal(risk.evidence, 'https://example.org/en-US/docs/start');
  assert.doesNotMatch(JSON.stringify(risk), /secret|user:pass/);
  const url = 'https://test.org/' + 'a'.repeat(500);
  assert.equal(check(`See <${url}>.`, '请阅读。')[0].evidence.length, 96);
});

test('local link renames are tolerated but a missing second link is actionable', () => {
  const src = '[Overview](README.md) and [Setup](./en/install.md#step2).';
  assert.deepEqual(check(src, '[说明](README.zh-CN.md) 与[安装](入门.md)。'), []);
  assert.equal(check(src, '[说明](README.zh-CN.md)。')[0].evidence, './en/install.md');
  assert.deepEqual(check('Read [Step](#part-23).', '阅读[步骤](#第二步)。'), []);
});

test('reference links use their prose line and skip unused definitions', () => {
  const src = '看一下[教程][guide]。\n\n[guide]: https://demo.org/v7/doc "Title"\n[other]: https://other.org/v8';
  const options = { sourceLang: 'zh' };
  assert.deepEqual(check(src, 'See [Guide](https://demo.org/v7/doc).', options), []);
  const result = check(src, 'Read the tutorial.', options);
  assert.deepEqual(result.map(x => [x.code, x.evidence, x.sourceLine]), [['missing-link', 'https://demo.org/v7/doc', 1]]);
});

test('numbers support decimal quantities, versions, thousands and reordered English text', () => {
  const zh = '需要 1,000 MB，最低版本 v2.4.3，超时 2.5 秒。';
  const opts = { sourceLang: 'zh' };
  const en = 'Timeout is 2.5 s. Version 2.4.3 needs 1000 MB.';
  assert.deepEqual(check(zh, en, opts), []);
  assert.equal(check(zh, en.replace('2.5 s', '5 s'), opts)[0].evidence, '2.5');
  assert.equal(check(zh, en.replace('2.4.3', '2.4.4'), opts)[0].code, 'number-mismatch');
  assert.equal(check('Wait 30s.', '等待片刻。')[0].evidence, '30');
});

test('do not inspect heading numbers, list ordinals, comments, links or fenced examples', () => {
  const src = '# 1. Start\n1. Read [version 9](#v2).\n2) Use `42`.\n<!-- `--api` 21 -->\n~~~md\n`--ignored` https://example.com/7 88\n~~~';
  const dst = '# 7. 初始\n- 查看[版本](#版本)。\n- 输入 `42`。';
  assert.deepEqual(check(src, dst), []);
});

test('many repeated or malformed markup tokens do not multiply warnings', () => {
  const source = 'Read ' + '`--x` 123 '.repeat(12000) + '!['.repeat(8000) + '[](<'.repeat(12000);
  assert.deepEqual(codes(source, '阅读。'), ['missing-literal', 'number-mismatch']);
});

test('an unrelated web path is not a translation, and URL is not a required global', () => {
  const box = {};
  vm.runInNewContext(fs.readFileSync(require.resolve('../src/check.js'), 'utf8'), box);
  const page = 'Read [help](https://example.org/help).';
  const changed = '请阅读[文档](https://example.org/releases)。';
  assert.equal(box.DocPair.check(page, changed)[0].code, 'missing-link');
  assert.equal(box.DocPair.check(page, '阅读[帮助](https://example.org/帮助)。').length, 0);
});

test('secrets in command URLs are not echoed and retained command options can move', () => {
  const src = 'Run `curl https://root:pass@example.org/docs?id=private --token SECRET`. ';
  const [issue] = check(src, '运行命令。');
  assert.equal(issue.code, 'missing-literal');
  assert.doesNotMatch(issue.evidence, /root|pass|private|SECRET/);
  assert.deepEqual(check('Use `--watch`.', '运行 `npm test --watch`。'), []);
});

test('spelling out small quantities can be a valid localization', () => {
  assert.deepEqual(check('Wait 2 seconds.', '等待两秒。'), []);
  assert.deepEqual(check('共 3 次。', 'Three attempts.', { sourceLang: 'zh' }), []);
  assert.deepEqual(codes('Wait 1 second.', '一般需要稍等。'), ['number-mismatch']);
});

test('a list fence can close one space deeper without hiding the next heading', () => {
  const src = '1. Print the result.\n\n   ~~~sh\n   # example\n   ~~~\n\n## Next\nSave.';
  const dst = '1. 打印结果。\n\n   ~~~sh\n   # 示例\n    ~~~\n\n## 下一步\n保存。';
  assert.deepEqual(check(src, dst), []);
  assert.deepEqual(codes(src, dst.split('##')[0]), ['missing-section']);
  assert.deepEqual(codes('~~~\n    ~~~\n# Still code\n~~~\n# End', '# 结束'), []);
});

test('cn language hosts match only the corresponding site, in both directions', () => {
  const en = 'Read [Guide](https://docs.example.org/install).';
  const zh = '阅读[指南](https://cn.docs.example.org/install)。';
  assert.deepEqual(check(en, zh), []);
  assert.deepEqual(check(zh, en, {sourceLang:'zh'}), []);
  assert.deepEqual(codes(en, zh.replace('install', 'other')), ['missing-link']);
  assert.deepEqual(codes(en, zh.replace('example.org', 'other.org')), ['missing-link']);
});

test('Vue setup, style blocks and VitePress file includes are not translated prose', () => {
  const vue = [
    '<script setup lang="ts">', "import Widget from './Widget.vue'", '# invisible', '</script>',
    '<style scoped>', '--theme-accent-color: red;', '</style>',
    '<<< @/snippets/example-with-a-long-name.js'
  ].join('\n');
  assert.deepEqual(check(vue + '\n## Help\nRead.', vue + '\n## 帮助\n阅读。'), []);
  const [issue] = check(vue + '\n## Help\nRead.', vue + '\n## 帮助');
  assert.deepEqual([issue.code, issue.sourceLine], ['empty-section',9]);
  assert.deepEqual(codes('<style>\n## Keep me', ''), ['missing-section']);
  assert.deepEqual(codes('## Learn\nRead the full tutorial before starting.', '## 学习\nRead the full tutorial before starting.'), ['untranslated']);
});

test('MDX modules and imported examples are not untranslated prose', () => {
  const declarations = "import Banner from '@docs/ui/Banner.astro';\nimport { Card, Tabs } from '@docs/cards';\n@import ./examples/start.md";
  assert.deepEqual(codes(declarations,declarations),[]);
  const prose = declarations + '\nImport every available account before starting your session.';
  assert.equal(check(prose,prose).find(x=>x.code==='untranslated').sourceLine,4);
});

test('localized web pages with an optional .html ending retain the same link', () => {
  const en = 'Read the [example](https://tools.example.org/api/start#first).';
  assert.deepEqual(codes(en,'请参阅[示例](https://cn.tools.example.org/api/start.html#first)。'),[]);
  assert.ok(codes(en,'请参阅[示例](https://other.example.org/api/start.html#first)。').includes('missing-link'));
});

test('a generator credit on an included demo page does not imply an empty translation', () => {
  const include = '@import ./demo/start.md';
  const text = '*Automatically translated by Example.*\n\n' + include;
  assert.deepEqual(codes(text,include),[]);
  assert.ok(codes(text+'\n\nAlways sign out before leaving.',include).includes('empty-section'));
});
