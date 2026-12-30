#!/usr/bin/env node
'use strict';

const path = require('node:path');
const { check, snapshot } = require('../src/sync.js');

const HELP = [
  'DocPair · 批量检查与翻译同步',
  '  node bin/sync.js snapshot <原文> <译文> [语言选项] > candidate.json',
  '  node bin/sync.js check <原文> <译文> [选项]',
  '  node bin/sync.js snapshot --config projects.json > candidate.json',
  '  node bin/sync.js check --config projects.json --snapshot reviewed.json --format json',
  '',
  '所有输入使用当前目录内的相对路径。--config 中的项目可以指向不同仓库。',
  '  --from en --to zh           支持 en、zh、fr、de、ja、es。中英文互译可省略目标语言',
  '  --snapshot reviewed.json    与已审核的双侧 SHA-256 快照对比',
  '  --glossary terms.json       使用当前语言方向的术语表',
  '  --fail-on-new base.json     过滤旧静态问题，无法过滤同步提醒',
  '  --strict                    将待复核项也作为失败项',
  '  --format text|json|github   默认中文文本，--json 等同于 --format json',
  '  --help, -h                  查看帮助',
  '',
  'snapshot 只向标准输出写快照，无需联网。审核通过后再替换旧快照。',
  '退出码  0 通过，1 需要处理，2 配置或读取错误'
].join('\n');

const states = {
  untracked: '未对比快照', unchanged: '未变', added: '新增双语文件', stale: '译文未同步',
  review: '两侧均变更', updated: '仅译文更新', missing: '缺译文', orphan: '仅译文存在', deleted: '两侧已删除'
};

function parse(args) {
  const [command] = args;
  if (args.includes('--help') || args.includes('-h')) return { help: true };
  if (!['snapshot', 'check'].includes(command)) throw new Error('请指定 snapshot 或 check');
  const valueFlags = new Map([
    ['--config', 'config'], ['--from', 'from'], ['--to', 'to'], ['--glossary', 'glossary'],
    ['--snapshot', 'snapshot'], ['--format', 'format'], ['--fail-on-new', 'baseline']
  ]);
  const options = { command };
  const paths = [];
  for (let i = 1; i < args.length; i++) {
    const flag = args[i];
    if (!flag.startsWith('-')) {
      paths.push(flag);
      continue;
    }
    const key = flag === '--strict' ? 'strict' : flag === '--json' ? 'format' : valueFlags.get(flag);
    if (!key || Object.hasOwn(options, key)) throw new Error('存在未知或重复的选项');
    if (flag === '--strict') options.strict = true;
    else if (flag === '--json') options.format = 'json';
    else {
      const value = args[++i];
      if (!value || value.startsWith('-')) throw new Error('选项缺少参数');
      options[key] = value;
    }
  }
  if (options.config ? paths.length !== 0 : paths.length !== 2) {
    throw new Error('请提供两个相对路径，或使用 --config 指定项目配置');
  }
  [options.source, options.target] = paths;
  if (options.format && !['text', 'json', 'github'].includes(options.format)) {
    throw new Error('--format 可选 text、json、github');
  }
  if (command === 'snapshot' && (options.snapshot || options.baseline || options.strict ||
      options.glossary || (options.format && options.format !== 'json'))) {
    throw new Error('snapshot 只接受路径、语言和配置，输出为 JSON');
  }
  return options;
}

function clean(text) {
  return text.replace(/[\x00-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069]/g, ' ').replaceAll('##[', '# #[');
}

function property(text) {
  return clean(text.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A')
    .replaceAll(':', '%3A').replaceAll(',', '%2C'));
}

function totals(data) {
  return '共 ' + data.files + ' 个文件，已配对 ' + data.paired +
    ' 个，错误 ' + data.errors + ' 个，待复核 ' + data.warnings + ' 个，基线已过滤 ' + data.suppressed + ' 个';
}

function statusCounts(project) {
  const counts = new Map();
  for (const change of project.changes) {
    counts.set(change.status, (counts.get(change.status) || 0) + 1);
  }
  return [...counts].map(([key, count]) => states[key] + ' ' + count).join('，');
}

function formatReport(report, format, root) {
  const lines = [];
  const workspace = process.env.GITHUB_WORKSPACE || root;
  for (const project of report.projects) {
    lines.push(project.name + ' (' + project.sourceLang + ' → ' + project.targetLang + ')  ' + statusCounts(project));
    if (format !== 'github') {
      for (const change of project.changes) {
        if (['added', 'updated', 'deleted'].includes(change.status)) {
          lines.push('  ' + states[change.status] + '  ' + clean(change.file));
        }
      }
    }
    for (const issue of project.issues) {
      const side = issue.targetLine || issue.code === 'extra-file' ? project.target : project.source;
      const file = project.mode === 'file' ? side : path.posix.join(side, issue.file);
      const line = issue.targetLine || issue.sourceLine || 1;
      const message = issue.hint + ' [' + issue.code + ']';
      if (format === 'github') {
        const name = path.relative(workspace, path.resolve(root, file)).split(path.sep).join('/');
        lines.push('::' + issue.level + ' file=' + property(name) + ',line=' + line + ',title=DocPair::' + message);
      } else {
        lines.push('  ' + (issue.level === 'error' ? '错误' : '警告') + '  ' + clean(file) + ':' + line + '  ' + message);
      }
    }
  }
  lines.push(totals(report));
  return lines.join('\n');
}

// Summary tables contain validated project names and built-in rule descriptions
// only. Grouping by rule avoids repeating document text in workflow logs.
function summary(report, strict) {
  const rows = ['## DocPair · ' + (failed(report, strict) ? '需要处理' : '检查通过'), '',
    totals(report) + (strict ? '（严格模式）' : ''), '',
    '| 项目 | 方向 | 已配对 | 错误 | 待复核 | 同步状态 |', '| --- | --- | ---: | ---: | ---: | --- |'];
  const grouped = new Map();
  for (const project of report.projects) {
    if (rows.length < 106) rows.push('| ' + [project.name, project.sourceLang + ' → ' + project.targetLang,
      project.paired + '/' + project.files, project.errors, project.warnings, statusCounts(project)].join(' | ') + ' |');
    for (const issue of project.issues) {
      const group = grouped.get(issue.code) || { count: 0, hint: issue.hint };
      group.count++;
      grouped.set(issue.code, group);
    }
  }
  if (report.projects.length > 100) rows.push('', '项目表仅展示前 100 个项目。总数包含全部项目。');
  if (grouped.size) {
    rows.push('', '### 复核建议', '');
    for (const [code, group] of grouped) rows.push('- ' + code + ' × ' + group.count + '  ' + group.hint);
  }
  rows.push('', '请在审核后单独更新内容快照。哈希只能识别内容变化。', '');
  return rows.join('\n');
}

function failed(report, strict) {
  return report.errors > 0 || (strict && report.warnings > 0);
}

function main(args) {
  const options = parse(args);
  if (options.help) {
    process.stdout.write(HELP + '\n');
    return 0;
  }
  const root = process.cwd();
  const saving = options.command === 'snapshot';
  const report = saving ? snapshot(root, options) : check(root, options);
  const output = saving || options.format === 'json'
    ? JSON.stringify(report, null, 2).replaceAll('##[', '\\u0023#[')
    : formatReport(report, options.format, root);
  process.stdout.write(output + '\n');
  return !saving && failed(report, options.strict) ? 1 : 0;
}

if (require.main === module) {
  process.stdout.on('error', () => { process.exitCode = 2; });
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    console.error('DocPair Sync  ' + (error.code ? '请检查路径和文件读写权限 ' + error.code : clean(error.message)));
    process.exitCode = 2;
  }
}

module.exports = { formatReport, summary, failed };
