'use strict';

// Offline only. Project paths are relative to one common checkout directory.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

const SNAPSHOT = 'docpair-sync-snapshot/v1';
const REPORT = 'docpair-sync-report/v1';
const languages = new Set(['en', 'zh', 'fr', 'de', 'ja', 'es']);
const hints = {
  'source-stale': '原文已修改，译文未动。对照原文差异更新译文，或人工确认无需修改。',
  'both-changed': '两侧均有修改。核对本次原文变更是否都已译出。',
  'missing-file': '在译文目录补齐同路径文件，或确认文件是否改名。',
  'extra-file': '确认原文是否已删除或改名，检查译文是否需要归档。',
  'missing-section': '补齐原文章节，检查两侧标题层级及锚点。',
  'extra-section': '核对章节顺序、标题层级及锚点。',
  'empty-section': '补译该节正文，检查是否只保留了标题。',
  'untranslated': '核对原文残留，保留必要的产品名和术语。',
  'short-section': '逐段核对原文，检查是否少译步骤。',
  'empty-document': '请确认原文文件是否意外留空。',
  'missing-literal': '核对行内代码、参数和命令是否完整。',
  'missing-link': '核对链接目标，补充缺少的参考链接。',
  'number-mismatch': '核对数值、单位和版本信息。',
  'negation-mismatch': '核对禁止或否定语气，防止译文意思反转。',
  'swapped-content': '核实两处段落的译文是否互换。',
  'missing-paragraph': '核对章节内的段落差异和相邻译文。',
  'missing-condition': '核对前提、例外或条件分支，避免误解适用范围。',
  'glossary-mismatch': '对照该语言方向的术语表，统一译名。'
};

const object = value => value && typeof value === 'object' && !Array.isArray(value);
const keysAllowed = (value, allowed) => object(value) && Object.keys(value).every(k => allowed.includes(k));

function inputPath(root, raw, label) {
  if (typeof raw !== 'string' || !raw.trim() || raw.startsWith('/') ||
      raw.split('/').includes('..') || /[\\:\x00-\x1f\x7f-\x9f\u2028\u2029]/.test(raw)) {
    throw new Error(label + ' 必须是工作区内的相对路径，请用 / 分隔目录');
  }
  const name = path.posix.normalize(raw).replace(/\/$/, '');
  if (name.startsWith('-')) throw new Error(label + ' 不能以短横线开头');
  let current = root;
  for (const part of name.split('/')) {
    current = path.join(current, part);
    if (fs.lstatSync(current).isSymbolicLink()) throw new Error(label + ' 路径不能含有符号链接');
  }
  const relative = path.relative(root, fs.realpathSync(current));
  if (path.isAbsolute(relative) || relative.split(path.sep).includes('..')) {
    throw new Error(label + ' 路径超出工作区');
  }
  return name;
}

function read(file) {
  const bytes = fs.readFileSync(file);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/\r\n?/g, '\n');
  } catch {
    throw new Error('输入文件须为 UTF-8 编码');
  }
}

function readJSON(root, raw, label) {
  const file = path.join(root, inputPath(root, raw, label));
  if (!fs.lstatSync(file).isFile()) throw new Error(label + ' 必须是普通文件');
  const text = read(file);
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(label + ' 不是有效的 JSON');
  }
}

function projects(root, options) {
  let list;
  if (options.config !== undefined) {
    if (options.source || options.target || options.baseline || options.from || options.to || options.glossary) {
      throw new Error('配置模式请在各项目中指定路径、语言、术语表和问题基线');
    }
    const config = readJSON(root, options.config, '项目配置');
    if (!keysAllowed(config, ['projects']) || !Array.isArray(config.projects) ||
        !config.projects.length || config.projects.length > 500) {
      throw new Error('配置的 projects 数组应包含 1 到 500 个项目');
    }
    list = config.projects;
  } else {
    const { source, target, from, to, glossary, baseline } = options;
    list = [{ name: 'docs', source, target, from, to, glossary, baseline }];
  }
  const names = new Set();
  return list.map((entry, i) => {
    const tag = '项目 ' + (i + 1);
    if (!keysAllowed(entry, ['name', 'source', 'target', 'from', 'to', 'glossary', 'baseline']) ||
        typeof entry.name !== 'string' || !/^[\p{L}\p{N}][\p{L}\p{N}_. -]{0,79}$/u.test(entry.name) ||
        names.has(entry.name)) throw new Error(tag + ' 的字段或名称不合法，项目名不可重复');
    names.add(entry.name);
    const { name, from = 'en', to = from === 'en' ? 'zh' : from === 'zh' ? 'en' : null, baseline, glossary } = entry;
    if (!languages.has(from) || !languages.has(to) || from === to) {
      throw new Error(tag + ' 须指定不同的 from / to 语言，可选 en、zh、fr、de、ja、es');
    }
    if (baseline !== undefined && (typeof baseline !== 'string' || !baseline.trim())) {
      throw new Error(tag + ' 的 baseline 必须为相对路径');
    }
    const source = inputPath(root, entry.source, tag + ' source');
    const target = inputPath(root, entry.target, tag + ' target');
    const a = fs.lstatSync(path.join(root, source)), b = fs.lstatSync(path.join(root, target));
    if (!(a.isFile() && b.isFile()) && !(a.isDirectory() && b.isDirectory())) {
      throw new Error(tag + ' 的两侧输入必须同时为文件或同时为目录');
    }
    const mode = a.isFile() ? 'file' : 'directory';
    const context = { name, source, target, sourceLang: from, targetLang: to, mode };
    return { context, baseline, glossary };
  });
}

function documents(dir, prefix = '', files = new Map()) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isSymbolicLink() || ['node_modules', '.git'].includes(entry.name)) continue;
    const name = prefix + entry.name;
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) documents(file, name + '/', files);
    else if (entry.isFile() && /\.(?:md|mdx|markdown)$/i.test(entry.name)) files.set(name, read(file));
  }
  return files;
}

function inputs(root, context) {
  const { source, target, mode } = context;
  return [source, target].map(name => {
    const file = path.join(root, name);
    return mode === 'file' ? new Map([[path.basename(source), read(file)]]) : documents(file);
  });
}

function hash(text) {
  return text === undefined ? null : createHash('sha256').update(text).digest('hex');
}

function manifest(source, target) {
  const files = new Set([...source.keys(), ...target.keys()]);
  return [...files].sort().map(file => ({
    file, sourceHash: hash(source.get(file)), targetHash: hash(target.get(file))
  }));
}

function snapshot(directory, options) {
  const root = fs.realpathSync(directory);
  const entries = projects(root, options).map(({ context }) => {
    const [source, target] = inputs(root, context);
    if (!source.size) throw new Error('原文目录没有 Markdown 文件，未生成快照');
    return { ...context, files: manifest(source, target) };
  });
  return { schema: SNAPSHOT, projects: entries };
}

function loadSnapshot(root, file, specs) {
  if (file === undefined) return null;
  const data = readJSON(root, file, '同步快照');
  const prior = new Map();
  if (!keysAllowed(data, ['schema', 'projects']) || data.schema !== SNAPSHOT ||
      !Array.isArray(data.projects) || data.projects.length !== specs.length) {
    throw new Error('同步快照的格式、版本或项目数不匹配');
  }
  const hashOK = s => s === null || (typeof s === 'string' && /^[0-9a-f]{64}$/.test(s));
  const contexts = new Map(specs.map(s => [s.context.name, s.context]));
  for (const entry of data.projects) {
    const context = contexts.get(entry?.name);
    if (!context || prior.has(entry.name) || !Array.isArray(entry.files) ||
        !keysAllowed(entry, [...Object.keys(context), 'files']) ||
        Object.keys(context).some(k => context[k] !== entry[k])) {
      throw new Error('快照的项目、路径或翻译方向不匹配');
    }
    const files = new Map();
    for (const record of entry.files) {
      if (!keysAllowed(record, ['file', 'sourceHash', 'targetHash']) ||
          typeof record.file !== 'string' || record.file.includes('\0') ||
          record.file.split('/').some(p => !p || p === '.' || p === '..') ||
          files.has(record.file) || !hashOK(record.sourceHash) || !hashOK(record.targetHash) ||
          (!record.sourceHash && !record.targetHash)) throw new Error('快照含无效路径、重复记录或无效 SHA-256');
      files.set(record.file, record);
    }
    if (!entry.files.some(f => f.sourceHash) ||
        (context.mode === 'file' && (files.size !== 1 || !files.get(path.basename(context.source))?.targetHash))) {
      throw new Error('快照缺少原文或文件配对不正确');
    }
    prior.set(entry.name, files);
  }
  return prior;
}

function status(now, old, tracked) {
  if (!now) return 'deleted';
  if (!now.sourceHash) return 'orphan';
  if (!now.targetHash) return 'missing';
  if (!tracked) return 'untracked';
  if (!old?.sourceHash) return 'added';
  const changed = old.sourceHash !== now.sourceHash;
  const translated = old.targetHash !== now.targetHash;
  if (changed) return translated ? 'review' : 'stale';
  return translated ? 'updated' : 'unchanged';
}

function analyze(root, spec, prior) {
  const { compare, diff } = require('./batch.js');
  const { context, baseline } = spec;
  const [source, target] = inputs(root, context);
  if (!source.size && !prior) throw new Error('原文目录没有 Markdown 文件');
  let glossary;
  if (spec.glossary !== undefined) {
    glossary = require('./workspace.js').glossary(readJSON(root, spec.glossary, '术语表'));
  }
  const report = compare(source, target, { ...context, glossary });
  const issues = [];
  let active = report.issues;
  if (baseline) {
    const saved = readJSON(root, baseline, '问题基线');
    active = diff({ ...report, context }, saved).newIssues;
  }
  // Avoid publishing headings, URLs, code excerpts or document bodies in the
  // synchronization report and CI. The original CLI JSON remains local.
  for (const { file, code, level, sourceLine, targetLine } of active) {
    issues.push({ file, code, level, sourceLine, targetLine, hint: hints[code] || '对照原文和译文核对该项。' });
  }
  const now = new Map(manifest(source, target).map(f => [f.file, f]));
  const files = new Set([...now.keys(), ...(prior ? prior.keys() : [])]);
  const changes = [...files].sort().map(file => {
    const state = status(now.get(file), prior?.get(file), !!prior);
    if (state === 'stale' || state === 'review') {
      const code = state === 'stale' ? 'source-stale' : 'both-changed';
      issues.push({ file, code, level: state === 'stale' ? 'error' : 'warning',
        sourceLine: 1, targetLine: 1, hint: hints[code] });
    }
    return { file, status: state };
  });
  const errors = issues.filter(item => item.level === 'error').length;
  return { ...context, files: report.files, paired: report.paired,
    errors, warnings: issues.length - errors, suppressed: report.issues.length - active.length,
    changes, issues };
}

function check(directory, options) {
  const root = fs.realpathSync(directory);
  const specs = projects(root, options);
  const prior = loadSnapshot(root, options.snapshot, specs);
  const totals = { files: 0, paired: 0, errors: 0, warnings: 0, suppressed: 0 };
  const results = specs.map(spec => {
    const project = analyze(root, spec, prior?.get(spec.context.name));
    for (const key of Object.keys(totals)) totals[key] += project[key];
    return project;
  });
  return { schema: REPORT, ...totals, projects: results };
}

module.exports = { check, snapshot };
