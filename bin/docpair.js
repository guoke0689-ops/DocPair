#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { direction } = require('../src/check.js');
const { glossary } = require('../src/workspace.js');
const { compare, diff } = require('../src/batch.js');

const VERSION = '6.0.0';
const HELP = [
  'DocPair ' + VERSION + ' · 多语言 Markdown 译文检查',
  '',
  '用法  docpair <原文文件或目录> <译文文件或目录> [选项]',
  '',
  '单个文件可以不同名。目录按相对路径配对 .md、.mdx 和 .markdown 文件。',
  '扫描时跳过 .git、node_modules 和符号链接。',
  '',
  '  --from CODE                 原文语言 en / zh / ja / fr / de / es，默认 en',
  '  --to CODE                   译文语言，英中默认互译，其他原文必须指定',
  '  --glossary FILE.json        术语数组，每条包含 source 和 target',
  '  --structure-only            只检查结构、原文残留及技术标记',
  '  --format text|json|github   默认输出中文文本，也可输出 JSON 或 GitHub Actions 注释',
  '  --json                      等同于 --format json',
  '  --fail-on-new <基线.json>   只拦截相对已有 JSON 报告新增的问题',
  '  --strict                    将警告也视为检查失败',
  '  --version                   显示版本号',
  '  --help, -h                  显示帮助',
  '',
  '示例',
  '  node bin/docpair.js examples/en/quickstart.md examples/zh-CN/quickstart.md',
  '  node bin/docpair.js docs/zh docs/en --from zh --json > baseline.json',
  '  node bin/docpair.js docs/zh docs/en --from zh --strict --format github --fail-on-new baseline.json',
  '',
  '退出码  0 通过，1 检查失败，2 参数、基线或文件读写错误',
  '有基线时，文本和 GitHub 注释仅列新增项，JSON 保留全量问题与新增项。'
].join('\n');

const labels = {
  'missing-file': '缺少译文文件',
  'extra-file': '译文目录中有额外文件',
  'missing-section': '译文缺少章节',
  'extra-section': '译文多出章节',
  'empty-section': '译文章节为空',
  'untranslated': '疑似未翻译',
  'short-section': '译文篇幅过短',
  'empty-document': '原文文档为空',
  'missing-literal': '译文缺少行内代码',
  'missing-link': '译文缺少链接',
  'number-mismatch': '译文中的数值与原文不符',
  'negation-mismatch': '否定语气可能反转，请核对禁止或许可范围',
  'swapped-content': '两个段落的译文可能互换，请核对两处原文和译文',
  'missing-paragraph': '段落可能缺译，请对照邻近译文检查合译或遗漏',
  'missing-condition': '译文可能省略条件，请检查前提',
  'glossary-mismatch': '术语与词表不符，请检查项目用语'
};

function parseArgs(args) {
  const options = { sourceLang: 'en', strict: false, paths: [] };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--help' || arg === '-h') return { help: true };
    if (arg === '--') {
      options.paths.push(...args.slice(i + 1));
      break;
    }
    if (arg === '--from' || arg === '--to' || arg === '--glossary') {
      const value = args[++i];
      if (!value || value.startsWith('-')) throw new Error(arg + ' 缺少参数');
      options[{'--from':'sourceLang', '--to':'targetLang','--glossary':'terms'}[arg]] = value;
    } else if (arg === '--structure-only') options.meaning = false;
    else if (arg === '--json' || arg === '--format') {
      const format = arg === '--json' ? 'json' : args[++i];
      if (!['text', 'json', 'github'].includes(format)) {
        throw new Error('--format 需要指定 text、json 或 github');
      }
      if (options.format && options.format !== format) throw new Error('请只指定一种输出格式');
      options.format = format;
    } else if (arg === '--fail-on-new') {
      const file = args[++i];
      if (!file || file.startsWith('-') || options.baseline) {
        throw new Error('--fail-on-new 需要指定一个已有 JSON 报告路径');
      }
      options.baseline = file;
    } else if (arg === '--strict') options.strict = true;
    else if (arg.startsWith('-')) throw new Error('未知参数 ' + arg);
    else options.paths.push(arg);
  }
  if (options.paths.length !== 2) throw new Error('请提供原文和译文两个路径');
  return options;
}

function inputType(name) {
  const stat = fs.lstatSync(name);
  if (stat.isDirectory()) return 'directory';
  if (stat.isFile()) return 'file';
  throw new Error('输入路径应为普通文件或目录，不能是符号链接或特殊文件 ' + name);
}

function readDocument(name) {
  const bytes = fs.readFileSync(name);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new Error('文件不是有效的 UTF-8 文本 ' + name);
  }
}

function readDirectory(root) {
  const docs = new Map();
  function walk(dir, prefix) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isSymbolicLink() || entry.name === '.git' || entry.name === 'node_modules') continue;
      const name = path.join(dir, entry.name);
      const relative = prefix + entry.name;
      if (entry.isDirectory()) walk(name, relative + '/');
      else if (entry.isFile() && /\.(md|mdx|markdown)$/i.test(entry.name)) {
        docs.set(relative, readDocument(name));
      }
    }
  }
  walk(root, '');
  return docs;
}

function loadPair(source, target) {
  const type = inputType(source);
  if (type !== inputType(target)) throw new Error('两个路径必须同时为文件或同时为目录');
  if (type === 'file') {
    const key = path.basename(source);
    return {
      type, originals: new Map([[key, readDocument(source)]]),
      translations: new Map([[key, readDocument(target)]])
    };
  }
  const originals = readDirectory(source);
  if (!originals.size) throw new Error('原文目录中没有 Markdown 文档 ' + source);
  return { type, originals, translations: readDirectory(target) };
}

function readBaseline(name) {
  if (inputType(name) !== 'file') throw new Error('基线应为普通 JSON 文件');
  const text = readDocument(name);
  try {
    return JSON.parse(text);
  } catch {
    throw new Error('基线不是有效的 JSON，请使用 --json 保存完整报告');
  }
}

// Terminal output contains untrusted file names and Markdown headings.
function plain(value) {
  return value.replace(/[\x00-\x1f\x7f-\x9f\u2028\u2029]/g, ' ').replaceAll('##[', '# #[');
}

function diagnostic(error) {
  const reason = {
    ENOENT: '找不到文件或目录',
    ENOTDIR: '路径中的某一项不是目录',
    EACCES: '没有访问权限',
    EPERM: '没有操作权限',
    ELOOP: '路径中存在循环符号链接'
  }[error.code];
  return plain(reason && error.path ? reason + ' ' + error.path : error.message);
}

function summary(report) {
  let text = '共 ' + report.files + ' 个文件，已配对 ' + report.paired +
    ' 个，错误 ' + report.errors + ' 个，警告 ' + report.warnings + ' 个';
  if (report.newIssues) text += '。新增错误 ' + report.newErrors + ' 个，新增警告 ' + report.newWarnings + ' 个';
  return text;
}

function formatReport(report) {
  const lines = (report.newIssues || report.issues).map(issue => {
    const location = [];
    if (issue.sourceLine != null) location.push('原文第 ' + issue.sourceLine + ' 行');
    if (issue.targetLine != null) location.push('译文第 ' + issue.targetLine + ' 行');
    const titles = [issue.sourceTitle, issue.targetTitle].filter(Boolean).join(' → ');
    return [
      issue.level === 'error' ? '错误' : '警告',
      plain(issue.file),
      location.join(' / '),
      labels[issue.code] || issue.code,
      plain(titles),
      issue.evidence && plain(issue.evidence),
      issue.suggestion && '建议 ' + plain(issue.suggestion),
      '[' + issue.code + ']'
    ].filter(Boolean).join('  ');
  });
  lines.push(summary(report));
  return lines.join('\n');
}

function relative(root, name) {
  return path.relative(root, name).split(path.sep).join('/') || '.';
}

// Only percent-escape the five characters recognized by the Actions property
// parser. Escaping percent first prevents literal %0A from becoming a newline.
function escapeProperty(value) {
  return value.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A')
    .replaceAll(':', '%3A').replaceAll(',', '%2C')
    .replace(/[\x00-\x1f\x7f-\x9f\u2028\u2029]/g, ' ');
}

function github(report) {
  const { mode, source, target } = report.context;
  const workspace = process.env.GITHUB_WORKSPACE || process.cwd();
  const lines = (report.newIssues || report.issues).map(issue => {
    // Point to the translation where possible, or the original that has no
    // counterpart. A file-level issue belongs to line 1 of the existing file.
    const root = issue.targetLine || issue.code === 'extra-file' ? target : source;
    const file = mode === 'file' ? root : path.join(root, issue.file);
    const name = escapeProperty(relative(workspace, file));
    const line = issue.targetLine || issue.sourceLine || 1;
    const command = '::' + issue.level + ' file=' + name + ',line=' + line + ',title=DocPair::';
    // Keep headings, evidence, and excerpts out of public CI logs.
    return command + labels[issue.code] + ' [' + issue.code + ']';
  });
  lines.push(summary(report));
  return lines.join('\n');
}

function main(args) {
  if (args.length === 1 && args[0] === '--version') { console.log(VERSION); return 0; }
  const options = parseArgs(args);
  if (options.help) {
    process.stdout.write(HELP + '\n');
    return 0;
  }
  const languages = direction(options.sourceLang, options.targetLang);
  if (options.terms && options.meaning === false) throw new Error('--structure-only 与 --glossary 不能一起使用');
  let terms = [];
  if (options.terms) {
    const raw = readDocument(options.terms);
    try { terms = glossary(JSON.parse(raw)); }
    catch { throw new Error('术语表格式无效，请检查 JSON、重复项和长度限制'); }
  }
  const { type, originals, translations } = loadPair(...options.paths);
  const report = compare(originals, translations, {...languages, glossary:terms, meaning: options.meaning});
  const [source, target] = options.paths.map(name => relative(process.cwd(), name));
  report.context = {
    mode: type, source, target, ...languages
  };
  if (options.baseline) {
    const baseline = readBaseline(options.baseline);
    Object.assign(report, diff(report, baseline));
    if (!baseline.context) console.error('旧版基线未记录路径及语言，请确认与当前输入一致');
  }
  let output;
  if (options.format === 'github') output = github(report);
  else if (options.format === 'json') {
    // Even redirected reports may end up in Actions logs. Preserve JSON values
    // without printing a literal legacy workflow command marker.
    output = JSON.stringify(report, null, 2).replaceAll('##[', '\\u0023#[');
  } else output = formatReport(report);
  process.stdout.write(output + '\n');
  const errors = report.newErrors ?? report.errors;
  const warnings = report.newWarnings ?? report.warnings;
  return errors || (options.strict && warnings) ? 1 : 0;
}

process.stdout.on('error', () => {
  process.exitCode = 2;
  console.error('DocPair 无法写入检查结果');
});

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  process.exitCode = 2;
  console.error('DocPair 无法完成检查  ' + diagnostic(error));
  console.error('运行 docpair --help 查看用法');
}
