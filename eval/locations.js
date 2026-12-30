'use strict';

// Selection and reference lines are independent of both delta engines.
// Only read paired Markdown files. Never import modules from a corpus tree.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { pairs } = require('./field');
const { markers } = require('./mutations');
const projects = require('./projects.json');
const current = require('../src/delta');

const oldDigest = '41190ceaa580308238b53c3a2d9dc850f113279083959e935f7ac241981aca0e';
const frozenInputs = 'e76ece487befb303488e5a0cd28d6cd5930fe49ec6e646e650823585bc1df18d';
const hash = value => createHash('sha256').update(value).digest('hex');
const normalize = s => s.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
const english = ' The default timeout is 7439 seconds.';
const chinese = ' 默认超时为 7439 秒。';
const note = '译者注：本段仅供本地读者参考。';
const cap = 3;

function archived(file) {
  // Verify the bytes we actually run. A path to a repository is never loaded.
  const bytes = fs.readFileSync(file);
  if (hash(bytes) !== oldDigest) throw Error('Expected the pinned DocPair 2.0.0 src/delta.js.');
  const context = {};
  require('node:vm').runInNewContext(bytes.toString('utf8'), context);
  return context.DocPairDelta;
}

function proseLine(lines, index, lang) {
  if (lines[index - 1]?.trim() || lines[index + 1]?.trim()) return false;
  const text = lines[index];
  if (!text || text !== text.trim() || text.length > 1000 ||
      /^(?:[#>!:@*<~+-]|\d+[.)]\s|(?:import|export)\b)|\||<!--/.test(text)) return false;
  const plain = text.replace(/`[^`]+`|\]\([^)]+\)/g, ' ');
  return lang === 'zh' ? /\p{Script=Han}.*\p{Script=Han}/u.test(plain) :
    /[a-z]{2,}\b.*[a-z]{2,}\b/i.test(plain);
}

// A marker must occur once in each whole file, including fenced examples.
// Reject paragraphs with competing links to other rows in either direction.
function paragraphs(source, target) {
  const a = source.split('\n'), b = target.split('\n');
  const left = markers(source), right = markers(target);
  const links = new Map(), inverse = new Map(), matches = [];
  function record(map, from, to) {
    if (!map.has(from)) map.set(from, new Set());
    map.get(from).add(to);
  }
  for (const [key, x] of left) {
    const y = right.get(key);
    if (!x || !y || !['command', 'identifier', 'link'].includes(x.kind)) continue;
    const token = x.kind === 'link' ? '](' + x.value + ')' : '`' + x.value + '`';
    if ([source, target].some(s => s.indexOf(token) < 0 || s.indexOf(token) !== s.lastIndexOf(token))) continue;
    record(links, x.line, y.line);
    record(inverse, y.line, x.line);
    matches.push({ kind: x.kind, sourceLine: x.line, targetLine: y.line });
  }
  const rows = new Map();
  for (const hit of matches) {
    const { sourceLine: s, targetLine: t } = hit;
    if (links.get(s).size !== 1 || inverse.get(t).size !== 1 || rows.has(s)) continue;
    if (proseLine(a, s - 1, 'en') && proseLine(b, t - 1, 'zh')) rows.set(s, hit);
  }
  return [...rows.values()];
}

// Separate complex block control. A shared, page-unique first-column key
// identifies its table. The prediction is graded on its header, not its row.
function tables(text, lang) {
  const found = new Map(), lines = text.split('\n');
  let fence = null;
  for (let i = 0; i + 2 < lines.length; i++) {
    if (fence) { if (fence.test(lines[i].trim())) fence = null; continue; }
    const open = lines[i].trim().match(/^(`{3,}|~{3,})/);
    if (open) { fence = new RegExp('^' + open[1][0] + '{' + open[1].length + ',}$'); continue; }
    if (lines[i - 1]?.trim() || !lines[i].includes('|') ||
        !/^\s*\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(lines[i + 1])) continue;
    for (let j = i + 2; j < lines.length && lines[j].includes('|'); j++) {
      const key = lines[j].match(/^\s*\|?\s*([a-zA-Z][\w.-]+)\s*\|/)?.[1];
      if (!key) continue;
      const valid = lang === 'zh' ? /\p{Script=Han}/u.test(lines[j]) :
        /\b[a-z]{2,}\s+[a-z]{2,}\b/i.test(lines[j].slice(lines[j].indexOf(key) + key.length));
      found.set(key, found.has(key) || !valid ? null : { header: i + 1, row: j + 1 });
    }
  }
  return found;
}

function select(source, target, key) {
  if ([source, target].some(s => s.includes('7439') || s.includes(note))) return [];
  const rank = r => hash([key, r.sourceLine, r.targetLine].join('\0'));
  const rows = paragraphs(source, target).sort((a, b) => rank(a) < rank(b) ? -1 : 1).slice(0, cap);
  const left = tables(source, 'en'), right = tables(target, 'zh');
  for (const [name, x] of left) {
    const y = right.get(name);
    if (!x || !y) continue;
    rows.push({ kind: 'table', sourceLine: x.header, targetLine: y.header, sourceRow: x.row, targetRow: y.row });
    break;
  }
  return rows;
}

function variants(source, target, selected) {
  const { sourceLine, targetLine, sourceRow } = selected;
  const en = source.split('\n'), zh = target.split('\n');
  if (sourceRow) {
    // Add text inside the second cell of the identified row, preserving pipes.
    const row = en[sourceRow - 1], pos = row.indexOf('|', row.search(/[a-zA-Z]/)) + 1;
    en[sourceRow - 1] = row.slice(0, pos) + english + row.slice(pos);
  } else en[sourceLine - 1] += english;
  const after = en.join('\n');
  const base = { sourceLine, after, target, expected: targetLine };
  if (sourceRow) return { table: base };
  const shifted = zh.slice();
  shifted.splice(targetLine - 1, 0, note, '');
  zh[targetLine - 1] += chinese;
  return { edit: base, shifted: { ...base, target: shifted.join('\n'), expected: targetLine + 2 },
    synced: { ...base, target: zh.join('\n') } };
}

function score(changes, { sourceLine, target, expected }) {
  const rows = changes.filter(c => c.kind === 'modified' && c.beforeLine === sourceLine && c.sourceLine === sourceLine);
  const row = rows.length === 1 ? rows[0] : null;
  const line = row?.targetLine ?? null;
  const eligible = !!row?.eligible;
  const lines = target.split('\n'), own = lines[expected - 1];
  const start = lines.slice(0, expected - 1).join('\n').length + (expected > 1 ? 1 : 0);
  const safeRange = row?.placement === 'replace' && row.start === start && row.end === start + own.length;
  const unexpected = changes.some(c => c.eligible && c !== row);
  return { line, status: !line ? 'missing' : line === expected ? 'exact' : 'wrong',
    evidence: row?.location?.line ?? null, method: row?.location?.method ?? null,
    confidence: row?.location?.confidence ?? null, eligible,
    unsafe: unexpected || (eligible && (line !== expected || !safeRange)), unexpected };
}

function measure(engine, before, input) {
  const { changes } = engine.plan(before, input.after, input.target, { sourceLang: 'en', targetLang: 'zh' });
  return score(changes, input);
}

function experiment(root, prior) {
  const engines = prior ? { v2: prior, v6: current } : { v6: current };
  const inputs = createHash('sha256'), groups = [], records = [];
  for (const project of projects) {
    const { slug } = project;
    const paths = pairs(root, project).paired;
    if (!paths.length) throw Error('Missing bilingual files for ' + slug);
    const group = { slug, pairs: paths.length, pages: 0, paragraphs: 0, tables: 0 };
    for (const { file, target } of paths) {
      const read = rel => normalize(fs.readFileSync(path.join(root, slug, rel), 'utf8'));
      const en = read(file), zh = read(target);
      const id = { slug, file, target };
      const selected = select(en, zh, slug + '/' + file);
      inputs.update(JSON.stringify([id, hash(en), hash(zh), selected]) + '\n');
      if (!selected.length) continue;
      group.pages++;
      const controls = {};
      for (const [version, engine] of Object.entries(engines)) {
        controls[version] = engine.plan(en, en, zh, { sourceLang: 'en', targetLang: 'zh' }).changes.length;
      }
      for (const item of selected) {
        group[item.kind === 'table' ? 'tables' : 'paragraphs']++;
        const trials = {};
        for (const [name, input] of Object.entries(variants(en, zh, item))) {
          inputs.update(JSON.stringify([name, hash(input.after), hash(input.target), input.expected]) + '\n');
          const outcomes = { expected: input.expected };
          for (const [version, engine] of Object.entries(engines)) outcomes[version] = measure(engine, en, input);
          trials[name] = outcomes;
        }
        records.push({ ...id, ...item, controls, trials });
      }
    }
    groups.push(group);
  }
  return { inputs: inputs.digest('hex'), versions: Object.keys(engines), groups, records };
}
const modes = { edit: '原译', shifted: '译文前插一段', synced: '译文已同步', table: '表格块' };
const labels = { v2: '2.0.0', v6: '6.0.0' };
function stats(records, version, mode) {
  const selected = records.filter(r => r.trials[mode]);
  const results = selected.map(r => r.trials[mode][version]);
  const count = key => results.filter(r => r.status === key || r[key]).length;
  const evidence = results.filter(r => r.evidence !== null).length;
  const supported = selected.filter(r => r.trials[mode][version].evidence === r.trials[mode].expected).length;
  return {
    total: results.length, exact: count('exact'), missing: count('missing'), wrong: count('wrong'),
    eligible: count('eligible'), unsafe: count('unsafe'), evidence, supported
  };
}

function safeguards(records, version) {
  const pages = new Map();
  for (const r of records) pages.set(r.slug + '/' + r.file, r.controls[version]);
  const draftable = records.filter(r => r.trials.edit?.[version].eligible);
  const protectedCount = draftable.filter(r => !r.trials.synced[version].eligible && !r.trials.synced[version].unexpected).length;
  return { pages: pages.size, changed: [...pages.values()].filter(n => n > 0).length,
    draftable: draftable.length, protected: protectedCount };
}

function fingerprint(records, version) {
  return hash(JSON.stringify(records.map(r => [r.controls[version],
    ...Object.values(r.trials).map(outcomes => outcomes[version])])));
}

function markdown({ inputs, groups, records, versions }) {
  const row = (...cells) => '| ' + cells.join(' | ') + ' |';
  const total = key => groups.reduce((n, group) => n + group[key], 0);
  const prose = records.filter(r => r.kind !== 'table');
  const offset = prose.filter(r => r.sourceLine !== r.targetLine).length;
  const count = kind => prose.filter(r => r.kind === kind).length;
  const lines = [
    '# 增量定位实验 · Controlled paragraph updates', '',
    '在 ' + groups.length + ' 个项目的 ' + total('pairs') + ' 对英中文档中，选出 ' + total('pages') +
      ' 对文档，得到 **' + total('paragraphs') + ' 对正文段落**和 ' + total('tables') + ' 对表格块。正文中有 ' +
      offset + ' 对的原文行号与译文行号不同。每次只在内存里改一处原文，用整页上下文定位译文。', '',
    '**这是开发回归实验。** 正文通过 ' + count('identifier') + ' 个标识符、' + count('command') +
      ' 个命令或选项和 ' + count('link') + ' 个链接确定参考行。新版引擎也能使用这些线索，开发时查看过本组错例。结果只适用于这批受控改动，不应外推到普通段落或自然版本变更。', '',
    '## 能否找到对应段落', '',
    '| 版本 | 条件 | 样本 | 精确行 | 未定位 | 错位 | 可拟稿 | 错位或范围异常可写 | 有定位证据 | 证据行正确 |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |'
  ];
  for (const [mode, label] of Object.entries(modes)) {
    for (const version of versions) {
      const s = stats(records, version, mode);
      lines.push(row(labels[version], label, s.total, s.exact, s.missing, s.wrong,
        s.eligible, s.unsafe, s.evidence, s.supported));
    }
  }
  lines.push('',
    '- **精确行**要求同一旧、新原文起始行有唯一的 modified 变更，且 targetLine 等于参考译文块首行。只读提示也计入。没有这样的变更或无行号计为未定位，有行号却指向另一行计为错位。三类互斥。',
    '- **有定位证据**单列 location.line 的覆盖与匹配数。2.0.0 没有这个字段，仍按 targetLine 正常计分。证据来自引擎，不能独立证明翻译等价。',
    '- **可拟稿**要求对应变更的 eligible 为真。若允许拟稿且行号错误、非原段完整替换范围，或另有无关变更可拟稿，则该试验计入异常可写。脚本没有自动采纳、写回或调用模型。', '',
    '## 已同步保护与零改动对照', '',
    '| 版本 | 原译可拟稿 | 其中同步后禁止拟稿 | 未改原文的文档对 | 仍产生变更的文档对 |',
    '| --- | ---: | ---: | ---: | ---: |');
  for (const v of versions) {
    const s = safeguards(records, v);
    lines.push(row(labels[v], s.draftable, s.protected, s.pages, s.changed));
  }
  lines.push('',
    '保护计数只看原本能拟稿的同一批段落，避免把一直只读的段落算成成功保护。同步测试含明显的新数值，无法据此判断引擎能否识别纯语义更新。', '',
    '## 6.0.0 的定位方式', '',
    '| 条件 | location.method | 有证据 | 证据行正确 | 证据行错误 |',
    '| --- | --- | ---: | ---: | ---: |');
  for (const [mode, label] of Object.entries(modes)) {
    const rows = records.map(r => r.trials[mode]).filter(r => r?.v6.evidence != null);
    for (const method of [...new Set(rows.map(r => r.v6.method))].sort()) {
      const subset = rows.filter(r => r.v6.method === method);
      const hits = subset.filter(r => r.v6.evidence === r.expected).length;
      lines.push(row(label, method, subset.length, hits, subset.length - hits));
    }
  }
  lines.push('', '## 样本来源', '',
    '| 项目 | 文档对 | 入样文档对 | 正文 | 表格 |',
    '| --- | ---: | ---: | ---: | ---: |');
  for (const g of groups) lines.push(row(g.slug, g.pairs, g.pages, g.paragraphs, g.tables));
  lines.push('', '## 取样和控制条件', '',
    '1. 按 [projects.json](projects.json) 的 commit 和 slug 准备本地快照，沿用 [field.js](field.js) 的路径配对。去掉开头 BOM，换行为 LF。只读当前快照。两版共用每个试验的同一组字符串，筛选不读取增量引擎的输出。',
    '2. 通过 [mutations.js](mutations.js) 的独立扫描器，在英中正文里匹配行内标识符、命令或链接目标。标记按相同语法在两页各出现一次，排除对应多个行号的冲突。只选前后是空行或文件边界的单行段落，每页最多 ' + cap +
      ' 对。按项目、相对路径和两侧行号的 SHA-256 排序取样。参考位置来自中文标记所在行。行号从 1 开始。',
    '3. 原译组在英文段末追加 “The default timeout is 7439 seconds.”，保留原译。前插组在对应中文段前另加一段译者注和一个空行，期望位置随之下移两行。同步组在原中文段末追加“默认超时为 7439 秒。”。预先排除含试验数值或注释的文档。三组共享段落，不能作为三份独立样本相加。',
    '4. 表格单列。每页最多选一张有公共首列键的表格，键在各页候选表中唯一。向英文该行第二格加入同一试验句。按目标表格的表头行判分，不要求定位到具体单元格。零改动对照则在每对入样文档上用相同的英文快照作为前后版本。',
    '5. **适用边界**　标记和表格键提供可复查的对应依据，但可能对应了不同的语义。样本偏向含技术标记的短段落，同页样本相关。原文变化由实验构造，不衡量自然提交的真实准确率、翻译质量或实际用户收益。', '',
    '## 离线复现', '',
    '在 DocPair 根目录运行。TREES 是包含各 slug 目录的父目录。默认评估当前版本，--check 核对存档的当前版和输入摘要，--json 可按相对路径和行号复核逐条结果。要重跑旧版，在 --v2 后提供归档版 src/delta.js。只有字节摘要与下方记录完全一致才会载入。', '',
    '~~~sh', 'node eval/locations.js TREES --check', 'node eval/locations.js TREES --json',
    'node eval/locations.js TREES --v2 PATH_TO_2.0.0/src/delta.js --check',
    'node eval/locations.js TREES --v2 PATH_TO_2.0.0/src/delta.js', '~~~', '',
    '输入 SHA-256 覆盖归一化后的全部配对文档、位置选择和各试验输入。输出摘要覆盖逐例定位与拟稿判定。', '',
    '- 输入清单及试验值　`' + inputs + '`',
    '- 旧版引擎文件　`' + oldDigest + '`', '',
    '| 版本 | 输出 SHA-256 |', '| --- | --- |');
  for (const v of versions) lines.push(row(labels[v], '`' + fingerprint(records, v) + '`'));
  lines.push('',
    'Controlled edits on pinned bilingual pages. Unique markers supply reference locations and can also guide the engine. Developers reviewed failures during development. Read-only matches count as locations. Draft eligibility and unsafe ranges are tracked separately. These results do not measure accuracy on natural revisions. No upstream prose is included or sent to a model.', '');
  return lines.join('\n');
}

function checkReport(results, saved) {
  let lines = saved.replace(/\r\n/g, '\n').split('\n');
  if (!results.versions.includes('v2')) lines = lines.filter(line => !line.startsWith('| 2.0.0 | '));
  return lines.join('\n') === markdown(results);
}

module.exports = { archived, paragraphs, select, variants, score, experiment, stats, safeguards, markdown, checkReport };

if (require.main === module) {
  try {
    const [root, ...args] = process.argv.slice(2);
    let v2, flag;
    const usage = 'Usage: node eval/locations.js TREES [--v2 OLD_DELTA_JS] [--check | --json]';
    if (!root || root.startsWith('--')) throw Error(usage);
    while (args.length) {
      const arg = args.shift();
      if (arg === '--v2' && !v2 && args[0] && !args[0].startsWith('--')) v2 = args.shift();
      else if (['--check','--json'].includes(arg) && !flag) flag = arg;
      else throw Error(usage);
    }
    const results = experiment(root, v2 && archived(v2));
    if (results.inputs !== frozenInputs) throw Error('Snapshot or selection changed. Check the pinned trees.');
    if (flag === '--json') console.log(JSON.stringify(results, null, 2));
    else if (flag === '--check') {
      if (!checkReport(results, fs.readFileSync(path.join(__dirname, 'locations.md'), 'utf8'))) {
        console.error('Saved results differ from this run.');
        process.exitCode = 1;
      } else console.log('Reproduced ' + results.records.length + ' reference blocks for ' + results.versions.join(' and ') + '.');
    } else process.stdout.write(markdown(results));
  } catch (error) {
    console.error(error.code ? 'Cannot read the requested snapshots or reference files.' : error.message);
    process.exitCode = 2;
  }
}
