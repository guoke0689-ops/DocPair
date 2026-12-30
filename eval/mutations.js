'use strict';

// Read Markdown as text only. Never execute upstream code, write into a
// checkout or emit the extracted spans. This experiment uses no API.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { check } = require('../src/check.js');

const baseline = require('./mutations-v2.json');
const previous = require('./mutations-v3.json');
const v4 = require('./mutations-v4.json');
const v5 = require('./mutations-v6.json'); // v6 comparison input, captured with the archived v5 engine
const kinds = {
  command: ['命令及短横线开头的键', 'missing-literal'],
  identifier: ['行内标识符', 'missing-literal'],
  link: ['链接目标', 'missing-link'],
  number: ['正文数字或版本', 'number-mismatch'],
  capital: ['首字母大写的单词', 'missing-literal'],
  numericCode: ['行内代码中的数字', 'number-mismatch']
};
const options = { sourceLang: 'en', targetLang: 'zh' };
const cap = 4;
const digest = value => createHash('sha256').update(value).digest('hex');
const normalize = value => value.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');

function literalType(value) {
  if (/^(?:--?[a-zA-Z][\w-]*(?:=[\w.-]+)?|(?:git|npm|pnpm|npx|pip|python3?|yarn|cargo|curl|docker|go|node|vue|deno|bun|tauri|uv) [\w./@: =-]+)$/.test(value)) return 'command';
  if (/^\d+(?:\.\d+)*$/.test(value)) return 'numericCode';
  if (/^[A-Z][a-z]+$/.test(value)) return 'capital';
  if (/^[a-zA-Z_$][\w$]*(?:[.:/-][\w$-]+)*(?:\(\))?$/.test(value) && /[a-z]{2}/i.test(value)) return 'identifier';
}

// A deliberately small, independent recognizer. Keep original offsets by
// masking code and links before looking for numeric text in the same line.
function markers(text) {
  const found = new Map();
  let offset = 0, fence = null, hidden = false, header = '', tag = '';
  for (const [i, row] of text.split('\n').entries()) {
    const base = offset;
    offset += row.length + 1;
    const line = row.replace(/^(?: {0,3}>[ \t]?)+/, '').trim();
    if (!i && /^(?:---|\+\+\+)$/.test(line)) { header = line; continue; }
    if (header) {
      if (line === header || (header === '---' && line === '...')) header = '';
      continue;
    }
    if (fence) { if (fence.test(line)) fence = null; continue; }
    if (tag) { if (line.toLowerCase().includes('</' + tag + '>')) tag = ''; continue; }
    if (hidden || line.includes('<!--')) {
      hidden = line.endsWith('-->') ? false : line.lastIndexOf('<!--') > line.lastIndexOf('-->') ||
        (hidden && !line.includes('-->'));
      continue;
    }
    const open = line.match(/^(`{3,}|~{3,})/);
    if (open) { fence = new RegExp('^' + open[1][0] + '{' + open[1].length + ',}$'); continue; }
    const html = line.match(/^<(script|style|pre|code)(?=\s|>)/i);
    if (html && !line.toLowerCase().includes('</' + html[1].toLowerCase() + '>')) {
      tag = html[1].toLowerCase(); continue;
    }
    if (!line || /^#{1,6}\s|^<|^@?import\s|^\[[^\]]+\]:/.test(line) || /^(?: {4}|\t)/.test(row) ||
        row.includes('``') || row.includes('\\`') || (row.match(/`/g) || []).length % 2) continue;
    function put(kind, value, start, width, replacement) {
      if (!kind || value.length > 85 || !value) return;
      const key = kind + '\0' + value;
      const hit = { kind, value, line: i + 1, column: start + 1, start: base + start, end: base + start + width, replacement };
      found.set(key, found.has(key) ? null : hit);
    }
    const bump = value => value.replace(/\d$/, c => String((Number(c) + 1) % 10));
    let plain = row.replace(/`([^`]+)`/g, (all, value, start) => {
      const kind = literalType(value);
      put(kind, value, start, all.length, kind === 'numericCode' ? '`' + bump(value) + '`' : '');
      return ' '.repeat(all.length);
    });
    plain = plain.replace(/(!?)\[([^\[\]\n]+)\]\(([^()\s]+)\)/g, (all, image, label, url, start) => {
      if (!image && !/[?#@<>]/.test(url) && !/[^\x21-\x7e]/.test(url) &&
          /^(?:https?:\/\/|\.{0,2}\/|[\w.-]+(?:\/|\.md))/.test(url) && !row.slice(start, start + all.length).includes('`')) {
        put('link', url, start, all.length, label);
      }
      return ' '.repeat(all.length);
    });
    // Avoid list ordinals, URLs, HTML attributes and dates embedded in paths.
    if (/[<>\[\]]|https?:\/\//i.test(plain)) continue;
    for (const m of plain.matchAll(/(?<![\w+./-])v?\d+(?:\.\d+)*(?![\w/-]|\.\d)/gi)) {
      const prefix = plain.slice(0, m.index), suffix = plain.slice(m.index + m[0].length);
      if ((!prefix.trim() && /^[.)、]/.test(suffix)) || /\d,$/.test(prefix) || /^,\d/.test(suffix)) continue;
      if (/^\d$/.test(m[0]) && !/^\s*(?:%|秒|分钟|小时|天|次|ms\b|seconds?\b|minutes?\b|hours?\b|days?\b)/i.test(suffix)) continue;
      put('number', m[0], m.index, m[0].length, bump(m[0]));
    }
  }
  return found;
}

function sample(source, target, key) {
  const a = markers(source), b = markers(target), groups = new Map();
  for (const [marker, sourceHit] of a) {
    const targetHit = b.get(marker);
    if (!sourceHit || !targetHit) continue;
    const { kind } = sourceHit;
    const rank = digest([key, kind, sourceHit.start, targetHit.start].join('\0'));
    if (!groups.has(kind)) groups.set(kind, []);
    groups.get(kind).push({ sourceHit, targetHit, rank });
  }
  return [...groups.values()].flatMap(rows => rows.sort((x, y) => x.rank < y.rank ? -1 : 1).slice(0, cap));
}

function trial(source, target, selected, control = false, existing = []) {
  const { sourceHit: a, targetHit: b } = selected;
  const replacement = control ? b.value : b.replacement;
  const changed = target.slice(0, b.start) + replacement + target.slice(b.end);
  if (changed === target || changed.split('\n').length !== target.split('\n').length) throw new Error('Invalid edit.');
  // Score only new findings. A pre-existing match cannot count as a success.
  const hits = check(source, changed, options).filter(h=>!existing.some(x=>
    x.code===h.code && x.sourceLine===h.sourceLine && x.evidence===h.evidence));
  const detected = hits.some(h => h.code === kinds[a.kind][1] && h.sourceLine === a.line && h.evidence === a.value);
  return { detected, otherOnly: !detected && hits.length > 0 };
}

function inspect(source, target, key = '', frozen = false) {
  source = normalize(source); target = normalize(target);
  const existing=check(source,target,options);
  if (!frozen && existing.length) return null;
  const results = [];
  for (const item of sample(source, target, key)) {
    const { sourceHit: a, targetHit: b } = item;
    const record = { type: a.kind, sourceLine: a.line, sourceColumn: a.column,
      targetLine: b.line, targetColumn: b.column, ...trial(source, target, item, false, existing) };
    if (a.kind !== 'link' && a.kind !== 'number') {
      const control = trial(source, target, item, true, existing);
      record.control = control.detected;
      record.controlAny = control.detected || control.otherOnly;
    }
    if (a.kind === 'identifier') {
      record.alsoElsewhere = target.slice(0, b.start).includes(b.value) || target.slice(b.end).includes(b.value);
    }
    results.push(record);
  }
  return results;
}

function stats(rows) {
  const total = rows.length;
  const hits = rows.filter(r => r.detected).length;
  return { total, hits, misses: total - hits, otherOnly: rows.filter(r => r.otherOnly).length,
    rate: total ? (100 * hits / total).toFixed(1) + '%' : '—' };
}

function experiment(root) {
  const { pairs } = require('./field.js');
  const projects = require('./projects.json');
  const records = [], groups = [];
  const fingerprint = createHash('sha256');
  const original = new Map();
  const markerCodes = new Set(Object.values(kinds).map(([, code]) => code));
  for (const project of projects) {
    const { slug } = project;
    const pagePairs = pairs(root, project).paired.slice().sort((a,b) => a.file < b.file ? -1 : a.file > b.file ? 1 : 0);
    if (!pagePairs.length) throw new Error('No bilingual pairs for ' + slug);
    let clean = 0, used = 0;
    const rows = [];
    for (const { file, target } of pagePairs) {
      const read = name => normalize(fs.readFileSync(path.join(root, slug, name), 'utf8'));
      const en = read(file), zh = read(target);
      fingerprint.update(JSON.stringify([slug, file, target, digest(en), digest(zh)]) + '\n');
      for (const item of check(en,zh,{...options,meaning:false})) {
        const key = digest(JSON.stringify([slug,file,item.code,item.sourceLine,item.evidence,
          item.code==='extra-section' ? item.targetLine : null]));
        original.set(key,item.code);
      }
      if (!baseline.files[slug].includes(file)) continue;
      const observations = inspect(en, zh, slug + '/' + file, true);
      if (!observations) continue;
      clean++;
      if (observations.length) used++;
      for (const obs of observations) rows.push({ slug, file, target, ...obs });
    }
    records.push(...rows);
    groups.push({ slug, paired: pagePairs.length, clean, used, ...stats(rows) });
  }
  const signature=fingerprint.digest('hex');
  const coords=records.map(r=>[r.slug,r.file,r.type,r.sourceLine,r.sourceColumn,r.targetLine,r.targetColumn]);
  const coordinates = digest(JSON.stringify(coords));
  for (const [name, saved] of [['v2',baseline],['v3',previous],['v4',v4],['v5',v5]]) {
    if (signature!==saved.fingerprint || coordinates!==saved.coordinates ||
        records.length!==saved.hits.length || /[^01]/.test(saved.hits)) {
      throw Error('Corpus or selected edit positions differ from ' + name + '.');
    }
    records.forEach((r,i)=>{r[name]=saved.hits[i]==='1';});
  }
  const prior = new Map(Object.entries(v5.original));
  const removed = [...prior.keys()].filter(key => !original.has(key)).sort();
  const added = [...original.keys()].filter(key => !prior.has(key)).sort();
  const count = input => [...input.values()].filter(code=>markerCodes.has(code)).length;
  const sample = [...new Set(prior.values())].flatMap(code=>removed.filter(key=>prior.get(key)===code).slice(0,4)).sort();
  return { groups, records, fingerprint: signature, natural: {
    old:prior.size, current:original.size, oldMarkers:count(prior), newMarkers:count(original), removed, added, sample
  } };
}

module.exports = { markers, sample, trial, inspect, stats, experiment };

function markdown({ records, groups, fingerprint, natural }) {
  const n = field => groups.reduce((sum, g) => sum + g[field], 0);
  const all = stats(records);
  const primary = stats(records.filter(r => !['capital', 'numericCode'].includes(r.type)));
  const identifiers = records.filter(r => r.type === 'identifier');
  const still = stats(identifiers.filter(r => r.alsoElsewhere));
  const gone = stats(identifiers.filter(r => !r.alsoElsewhere));
  const controls = identifiers.filter(r => r.control).length;
  const extended = records.filter(r => typeof r.controlAny === 'boolean');
  const row = (label, r) => '| ' + [label, r.total, r.hits, r.misses, r.otherOnly, r.rate].join(' | ') + ' |';
  const out = [
    '# 从真实双语文档中逐项删除标记 · Controlled mutations',
    '',
    '在 ' + n('paired') + ' 对英中文档中，2.0 版检查未提示问题的有 ' + n('clean') +
      ' 对。其中 ' + n('used') + ' 对包含符合条件的标记，来自 ' + groups.filter(g => g.used).length + ' 个项目。',
    '',
    '每次仅改动中文副本中的一处，随后从未改动的副本重新开始。**' + all.total + ' 次定向改动中，' +
      all.hits + ' 次检出了对应标记，' + all.misses + ' 次未命中。** 其中 ' + all.otherOnly +
      ' 次虽有其他提示，但没有指出预期标记，计入未命中。',
    '',
    '## 哪些变化容易漏掉',
    '',
    '| 改动类型 | 次数 | 命中 | 未命中 | 仅有其他提示 | 检出率 |',
    '| --- | ---: | ---: | ---: | ---: | ---: |'
  ];
  for (const [kind, [label]] of Object.entries(kinds)) {
    out.push(row(label, stats(records.filter(r => r.type === kind))));
  }
  out.push(row('合计', all), '');
  if (records.length && records.every(r=>typeof r.v2==='boolean' && typeof r.v3==='boolean')) {
    out.push('## 固定样本上的版本对照','',
      '| 类型 | 2.0 命中 | 3.0 命中 | 4.0 命中 | 5.0 命中 | 6.0 命中 | 较 5.0 新增命中 | 较 5.0 退化 |',
      '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |');
    for (const kind of [...Object.keys(kinds),null]) {
      const subset=records.filter(r=>!kind || r.type===kind);
      out.push('| '+[kind?kinds[kind][0]:'合计',subset.filter(r=>r.v2).length,subset.filter(r=>r.v3).length,
        subset.filter(r=>r.v4).length,subset.filter(r=>r.v5).length,stats(subset).hits,
        subset.filter(r=>!r.v5&&r.detected).length,subset.filter(r=>r.v5&&!r.detected).length].join(' | ')+' |');
    }
    out.push('','[2.0](mutations-v2.json)、[3.0](mutations-v3.json)、[4.0](mutations-v4.json) 和 [6.0 对照所用的 5.0 基线](mutations-v6.json) 由原发布包在相同快照上复跑得到。各版使用同一批文件、同一组改动和同样的命中要求。','');
  }
  out.push(
    '前四类合计 ' + primary.hits + '/' + primary.total + '（' + primary.rate +
      '）。后两类用于检查规则边界。本轮同时评测可能是自然语言标签的首字母大写单词和反引号内的纯数字。总数保留这些改动。', '',
    '行内标识符删去后，如果同一字符串仍出现在该页别处，命中 ' + still.hits + '/' + still.total +
      '（' + still.rate + '）。页面其他位置找不到同一字符串时，命中 ' + gone.hits + '/' + gone.total +
      '（' + gone.rate + '）。这里按大小写敏感的子串区分，可能包含其他单词的一部分。规则允许在同节正文中保留标识符，因此仍需检查每次出现的语境。', '',
    '## 格式对照', '',
    '沿用 ' + identifiers.length + ' 次格式对照，只去掉标识符两侧的反引号，保留字符本身。其中 ' + controls +
      ' 次新增了指向同一标识符的缺失提示。', '',
    '纳入命令、大写单词与行内数值后，共 ' + extended.length + ' 次对照（含前述 ' + identifiers.length +
      ' 次）。' + extended.filter(r=>r.control).length + ' 次新增同规则、同原文行、同证据提示。若将任意规则新增提示都计入，共 ' +
      extended.filter(r=>r.controlAny).length + ' 次。对照不计入上表，也不能估计其他改写的误报率。', '',
    '## 各项目覆盖范围', '',
    '| 目录 | 文档对 | 原始无提示 | 入样文档对 | 改动 | 命中 | 未命中 |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: |');
  for (const g of groups) out.push('| ' + [g.slug,g.paired,g.clean,g.used,g.total,g.hits,g.misses].join(' | ') + ' |');
  if (natural) {
    out.push('', '## 在未改动的页面上核对变化', '',
      '全部 ' + n('paired') + ' 对原始页面的三类技术标记提示从 5.0 的 ' + natural.oldMarkers + ' 条变为 6.0 的 ' +
      natural.newMarkers + ' 条。加上章节、未翻译和短章节规则后，两版分别为 ' + natural.old + ' 和 ' +
      natural.current + ' 条。此处关闭独立语义与缺段模块（`meaning:false`）。其中 ' + natural.removed.length + ' 条不再出现，' + natural.added.length +
      ' 条首次出现。同节同类只显示一条，排除靠前的提示可能让后续问题显现。数量变化不能直接解释成误报变化。', '',
      '复跑按 SHA-256 核对每条提示。输入为 UTF-8 编码的 `JSON.stringify([slug,file,code,sourceLine,evidence,extraLine])`。仅 extra-section 的 extraLine 为译文行号，其余用 null。' +
      '对不再出现的提示分规则按完整十六进制摘要升序各取前四条，不足四条全部保留，共 ' + natural.sample.length +
      ' 条。`--json` 的 `natural.sample` 保存排序后的抽样摘要，前八位如下。判断依据见[标记复核记录](../docs/markers.md)。', '',
      natural.sample.map(key=>'`'+key.slice(0,8)+'`').join(' '), '');
  }
  out.push('', '## 复现与判分', '',
    '1. 按 [projects.json](projects.json) 指定的仓库和 commit 准备快照，每个项目放在同一父目录下对应的 slug 文件夹内。只读取当前快照的 Markdown，不需要 prior 目录。使用与 [field.js](field.js) 相同的路径配对方式。',
    '2. 沿用 [2.0 入样清单](mutations-v2.json)，锁定当时整页零提示的文档对。核对内容与每个改动坐标的摘要，禁止新版重新筛选页面。评分扣除新版改动前已有的同规则、同原文行和同证据提示。独立扫描中英文正文，略过常见标题、代码块、元数据和注释。只接受两边都出现且在各自的同类候选中恰好出现一次的相同值。解析范围见 [mutations.js](mutations.js)。',
    '3. 每页每类最多取 ' + cap + ' 处。将项目目录、相对路径、类型和两侧起始偏移量组成固定输入，按 SHA-256 排序取前若干项。选择不使用变异后的检测结果。',
    '4. 在内存中删除一个完整行内代码片段，或将普通链接改成原来的显示文字，或使一个数值的末位加一并在 9 后回到 0。正文主要选取多位数、版本号和部分带单位的个位数。所有试验独立，不改动磁盘文件。',
    '5. 仅当新提示的规则编码、英文行号与原始证据值三项完全匹配时算命中。规则分别为 `missing-literal`、`missing-link`、`number-mismatch`。未要求中文定位行正好指向删除点，部分规则只定位到所在章节。', '',
    '从 DocPair 根目录运行。将 `TREES` 替换为上述父目录。默认输出本页，`--check` 逐字核对存档，`--json` 给出可复核的路径、行列与判定，不输出原文片段。行和列从 1 开始，列按 UTF-16 代码单元计数。', '',
    '```sh', 'node eval/mutations.js TREES', 'node eval/mutations.js TREES --check',
    'node eval/mutations.js TREES --json', '```', '',
    '输入摘要（SHA-256，统一换行并去掉开头 BOM）为 `' + fingerprint + '`。', '',
    '## 结果边界', '',
    '真实的是文档上下文，错误由实验人为引入。零提示不证明原文或译文正确，也不保证两处相同字符串在语义上对应。筛选排除了所有已报警页面，多个样本可能来自同一页。此结果不衡量真实错误发生频率、译文质量、模型能力或生产环境准确率。', '',
    'All five versions use the same v2 cohort. Each trial changes a fresh copy. A hit requires a new finding with the expected rule, source line and evidence. The controls remove backticks only. These development data measure sensitivity to specific edits. The separate audit of unchanged pages covers all paired files and excludes the meaning module. No upstream text is redistributed here or sent to a model.', '');
  return out.join('\n');
}

if (require.main === module) {
  const [root, flag, ...rest] = process.argv.slice(2);
  if (!root || rest.length || (flag && !['--json', '--check'].includes(flag))) {
    console.error('Usage: node eval/mutations.js TREES [--json | --check]');
    process.exitCode = 2;
  } else {
    try {
      const results = experiment(root);
      if (flag === '--json') console.log(JSON.stringify(results, null, 2));
      else if (flag === '--check') {
        const saved = fs.readFileSync(path.join(__dirname, 'mutations.md'), 'utf8').replace(/\r\n/g, '\n');
        if (saved !== markdown(results)) { console.error('Saved report differs. Review input snapshots and rules.'); process.exitCode = 1; }
        else console.log('Reproduced ' + results.records.length + ' independent marker edits.');
      } else process.stdout.write(markdown(results));
    } catch {
      console.error('Unable to run benchmark. Check the snapshot directories in eval/projects.json.');
      process.exitCode = 2;
    }
  }
}

module.exports.markdown = markdown;
