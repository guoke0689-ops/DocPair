#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { check, direction } = require('../src/check.js');
const { glossary, importReview } = require('../src/workspace.js');
const { createPatch, checkPath } = require('../src/patch.js');

const HELP = [
  'DocPair · 离线生成一个译文文件的候选补丁',
  '  node bin/patch.js 原文.md 译文.md [--from en --to zh] [选项]',
  '  --glossary 文件.json     按术语表检查及复查',
  '  --review 文件.json       仅采用本地校验通过的模型报告建议，不调用模型',
  '  --format patch|pr|json   输出 Git 补丁、PR 正文草稿或复查统计，默认 patch',
  '  --help, -h               查看帮助',
  '',
  '从仓库根目录运行。仅使用相对路径。不修改工作区，不发送请求。',
  '  node bin/patch.js examples/pr/en.md examples/pr/zh.md > candidate.patch',
  '  git apply --check candidate.patch',
  '无有效建议时，补丁输出为空。退出码 0 表示生成完成，2 表示生成失败。'
].join('\n');

function parse(args) {
  const paths = [], opts = {};
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (!arg.startsWith('-')) {
      paths.push(arg);
      continue;
    }
    if (!['--from', '--to', '--glossary', '--review', '--format'].includes(arg) ||
        Object.hasOwn(opts, arg) || !args[i + 1] || args[i + 1].startsWith('-')) {
      throw new Error('未知、重复或缺少参数的选项。请运行 --help');
    }
    opts[arg] = args[++i];
  }
  if (paths.length !== 2) throw new Error('请指定原文和译文两个 Markdown 文件');
  const format = opts['--format'] || 'patch';
  if (!['patch', 'pr', 'json'].includes(format)) throw new Error('--format 可选 patch、pr 或 json');
  return {
    source: paths[0], target: paths[1], format, terms: opts['--glossary'], review: opts['--review'],
    ...direction(opts['--from'], opts['--to'])
  };
}

function read(root, name, json = false) {
  checkPath(name);
  if (!(json ? /\.json$/i : /\.(?:md|mdx|markdown)$/i).test(name)) {
    throw new Error('输入需要 Markdown 文档或 JSON 数据');
  }
  let file = root;
  for (const part of name.split('/')) {
    file = path.join(file, part);
    if (fs.lstatSync(file).isSymbolicLink()) throw new Error('路径中不能包含符号链接');
  }
  const relative = path.relative(root, fs.realpathSync(file));
  if (path.isAbsolute(relative) || relative.split(path.sep).includes('..')) throw new Error('路径超出仓库');
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.size > 1024 * 1024) throw new Error('仅支持不超过 1 MiB 的普通文件');
  const bytes = fs.readFileSync(file);
  const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  if (json) {
    try {
      return JSON.parse(text.replace(/^\uFEFF/, ''));
    } catch {
      throw new Error('报告或术语表不是有效 JSON');
    }
  }
  if (/\0|\r(?!\n)/.test(text)) throw new Error('请使用 UTF-8 与 LF 或 CRLF 换行');
  return text;
}

function summarize(issues) {
  const errors = issues.filter(i => i.level === 'error').length;
  return { errors, warnings: issues.length - errors };
}

function locate(lines, number, quote) {
  const row = lines[number - 1];
  if (!row || !quote || /[\r\n]/.test(quote)) return -1;
  const start = row.indexOf(quote);
  return start >= 0 && row.indexOf(quote, start + 1) < 0 ? start : -1;
}

function plain(text) {
  return text.length <= 540 && text.trim() === text && /[\p{L}\p{N}]/u.test(text) &&
    !/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}<>\x60\[\]{}|\\*_~$]|(?:https?|javascript|file|data|mailto):|www\.|^(?:#{1,6}|[-+]|\d+[.)])\s/iu.test(text);
}

function proposals(rows, source, target) {
  const accepted = [], skipped = [];
  const candidates = [];
  for (const item of rows) {
    const { code, sourceLine, targetLine, sourceQuote, targetQuote, suggestion } = item;
    if (!suggestion) continue;
    const meta = { code, sourceLine, targetLine };
    const start = locate(target, targetLine, targetQuote);
    if (start < 0 || locate(source, sourceLine, sourceQuote) < 0 ||
        !plain(suggestion) || !plain(targetQuote) || suggestion === targetQuote ||
        /[<>\x60\[\]{}|]/.test(target[targetLine - 1])) {
      skipped.push({ ...meta, reason: 'unsafe-or-ambiguous' });
      continue;
    }
    candidates.push({ meta, start, end: start + targetQuote.length, suggestion });
  }
  // All offsets refer to the original document. Reject both members of a
  // conflict rather than silently picking a winner or applying a partial edit.
  candidates.sort((a, b) => a.meta.targetLine - b.meta.targetLine || a.start - b.start);
  for (let i = 0; i < candidates.length;) {
    const first = candidates[i];
    let end = first.end, j = i + 1;
    while (j < candidates.length && candidates[j].meta.targetLine === first.meta.targetLine &&
           candidates[j].start < end) {
      end = Math.max(end, candidates[j].end);
      j++;
    }
    if (j === i + 1) accepted.push(first);
    else for (const entry of candidates.slice(i, j)) skipped.push({ ...entry.meta, reason: 'overlap' });
    i = j;
  }
  return { accepted, skipped };
}

function rewrite(raw, target, accepted) {
  const lines = [...target];
  for (let i = accepted.length - 1; i >= 0; i--) {
    const { meta, start, end, suggestion } = accepted[i];
    const row = meta.targetLine - 1;
    lines[row] = lines[row].slice(0, start) + suggestion + lines[row].slice(end);
  }
  const endings = raw.match(/\r?\n/g) || [];
  return (raw.startsWith('\uFEFF') ? '\uFEFF' : '') +
    lines.map((line, index) => line + (endings[index] || '')).join('');
}

// Reject new offline findings instead of allowing one fixed error to mask a
// regression elsewhere. Counts preserve distinct occurrences of the same rule.
function recheck(before, after) {
  const id = i => JSON.stringify([i.code, i.sourceLine, i.targetLine, i.evidence]);
  const counts = new Map();
  for (const issue of before) counts.set(id(issue), (counts.get(id(issue)) || 0) + 1);
  for (const issue of after) {
    const key = id(issue);
    if (!counts.get(key)) throw new Error('复查发现新增问题，已停止导出。请手动复核建议');
    counts.set(key, counts.get(key) - 1);
  }
}

function description(data) {
  const { before, after, sourceLang, targetLang, edits, skipped, origin } = data;
  const rows = ['## Translation review', '',
    'Language pair  ' + sourceLang + ' → ' + targetLang, '',
    'Candidate edits from ' + (origin === 'model' ? 'a locally validated model report' : 'offline DocPair rules') + '.',
    'The offline recheck found no new diagnostics. This does not verify translation quality.', '',
    '| Offline check | Errors | Warnings |', '| --- | ---: | ---: |',
    '| Before | ' + before.errors + ' | ' + before.warnings + ' |',
    '| After | ' + after.errors + ' | ' + after.warnings + ' |', '',
    'Proposed edits ' + edits.length + ' · Skipped proposals ' + skipped.length, ''];
  for (const edit of edits.slice(0, 50)) {
    rows.push('- ' + edit.code + ' · source L' + edit.sourceLine + ' → translation L' + edit.targetLine);
  }
  if (edits.length > 50) rows.push('- Remaining edits are listed in the local JSON report.');
  rows.push('', '## Maintainer checklist', '',
    '- [ ] Read every changed passage against the original, including conditions and negations.',
    '- [ ] Check formatting and review any remaining warnings or skipped proposals.',
    '- [ ] Verify that the diff touches only the intended translation.', '');
  return rows.join('\n');
}

async function run(argv, cwd = process.cwd()) {
  if (argv.length === 1 && ['--help', '-h'].includes(argv[0])) return HELP + '\n';
  const opts = parse(argv);
  const root = fs.realpathSync(cwd);
  const normal = s => s.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const source = normal(read(root, opts.source));
  const raw = read(root, opts.target), target = normal(raw);
  if (fs.realpathSync(path.join(root, opts.source)) === fs.realpathSync(path.join(root, opts.target))) {
    throw new Error('原文和译文不能使用同一个文件');
  }
  const { sourceLang, targetLang } = opts;
  const config = { sourceLang, targetLang, glossary: opts.terms ? glossary(read(root, opts.terms, true)) : [] };
  const before = check(source, target, config);
  let rows = before;
  if (opts.review) {
    const saved = read(root, opts.review, true);
    try {
      rows = await importReview(saved, source, target, sourceLang, targetLang);
    } catch {
      throw new Error('模型报告未通过版本、语言或引用校验，请核对文件');
    }
  }
  const lines = target.split('\n');
  const { accepted, skipped } = proposals(rows, source.split('\n'), lines);
  const edited = rewrite(raw, lines, accepted);
  const after = check(source, normal(edited), config);
  recheck(before, after);
  const data = {
    schema: 'docpair-patch/v1', file: opts.target, origin: opts.review ? 'model' : 'rules',
    sourceLang, targetLang, before: summarize(before), after: summarize(after),
    edits: accepted.map(entry => entry.meta), skipped,
    remaining: after.map(({ code, level, sourceLine, targetLine }) => ({ code, level, sourceLine, targetLine }))
  };
  if (opts.format === 'json') return JSON.stringify(data, null, 2) + '\n';
  if (opts.format === 'pr') return description(data);
  return createPatch(opts.target, raw, edited);
}

if (require.main === module) {
  process.stdout.on('error', () => { process.exitCode = 2; });
  run(process.argv.slice(2)).then(text => process.stdout.write(text)).catch(error => {
    console.error('DocPair Patch  ' + (error.code ? '文件读取失败，请核对路径、权限或 UTF-8 编码' : error.message));
    process.exitCode = 2;
  });
}

module.exports = { run };
