'use strict';

// Reuse the independent bilingual marker selector, never the delta parser, to
// define the answer key. No repository code is loaded from the snapshot tree.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { pairs } = require('./field');
const { select } = require('./locations');
const projects = require('./projects.json');
const digest = text => createHash('sha256').update(text).digest('hex');
const normalize = text => text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
const v5Digest = 'e7a2879df469b9a2f61f1fc4a31047a4a781077e310bbd508fe9dd1803b5fc34';
const v5Result = '827ddc993d05bdbf11fd5976e367d5efd62973875e60ba64f4ba7afeccad8167';
const frozen = 'fdf351bbf2e14cddabcd923af766e485c66919206a5c4c7e0aa087e9ff7d1b32';
const frozenNeutral = 'de82d749601bcc801df45f2534ef01ed6570c5f85bd98e30ecf6b41642643979';
const frozenMerged = 'bb781721f4d10d9eb45176f1fe367ee9f6242b22a24e6e2e445d952d087d7735';
const note = '译者注：本节所举示例采用本地设置。';
const wording = {
  before: ['The behavior described in the following paragraph requires version 73.19 or later.',
    '下一段所述行为需要 73.19 或更高版本。', 'The following paragraph applies only to administrators.', '下一段仅适用于管理员。'],
  after: ['The behavior described in the preceding paragraph requires version 73.19 or later.',
    '上一段所述行为需要 73.19 或更高版本。', 'The preceding paragraph applies only to administrators.', '上一段仅适用于管理员。']
};
const positive = { before: '段前', after: '段后', note: '另一侧有译者注', plain: '无标记新增' };
const neutral = { neutralVersion: '中性句含版本号', neutralPlain: '中性句无标记' };
const negative = { synced: '已译为独立段', merged: '已并入原段', plainMerged: '无标记且已并入', duplicate: '原译段重复',
  neutralVersionMerged: '中性句含版本号已合并', neutralPlainMerged: '中性句无标记已合并' };

function archive(file) {
  const bytes = fs.readFileSync(file);
  if (digest(bytes) !== v5Digest) throw Error('Expected the pinned DocPair 5.0.0 src/delta.js.');
  const context = {};
  const lexicon=fs.readFileSync(path.join(path.dirname(file),'context.js'));
  if(digest(lexicon)!=='f41c2a849e6e133cdb559bb6ef452c2069a214393ea9a2997548ed9cbfe05693')
    throw Error('Expected DocPair 5.0.0 src/context.js.');
  require('node:vm').runInNewContext(lexicon.toString('utf8'),context);
  require('node:vm').runInNewContext(bytes.toString('utf8'), context);
  return context.DocPairDelta;
}

function insert(text, line, side, sentence, merge = false) {
  const lines = text.split('\n');
  const separator = merge ? ' ' : '\n\n';
  lines[line - 1] = side === 'before' ? sentence + separator + lines[line - 1] : lines[line - 1] + separator + sentence;
  return lines.join('\n');
}

// The previous block can be a fenced example, a comment or a multiline
// paragraph. Its anchor is the first line even when the gap follows its end.
function blockStart(lines, end) {
  const last = lines[end].trim();
  if (/^#{1,6}\s/.test(last)) return end;
  if (/^(`{3,}|~{3,})$/.test(last)) {
    const fence = new RegExp('^' + last[0] + '{3,' + last.length + '}(?!' + last[0] + ')');
    for (let i = end - 1; i >= 0; i--) if (fence.test(lines[i].trim())) return i;
  }
  const tag = last.match(/<\/([A-Za-z][\w.-]*)>$/);
  const start = tag ? new RegExp('^<' + tag[1] + '(?:\\s|>)', 'i') : last.endsWith('-->') ? /^<!--/ : null;
  if (start) for (let i = end; i >= 0; i--) if (start.test(lines[i].trim())) return i;
  let first = end;
  while (first > 0 && lines[first - 1].trim() && !/^\s*(?:#{1,6}\s|`{3,}|~{3,})/.test(lines[first - 1])) first--;
  return first;
}

function gap(text, line, side) {
  const lines = text.split('\n'), anchor = line - 1, offsets = [0];
  for (const row of lines) offsets.push(offsets.at(-1) + row.length + 1);
  const atStart = i => ({ line: i + 1, side: 'before', at: offsets[i] });
  const atEnd = (i, end = i) => ({ line: i + 1, side: 'after', at: offsets[end] + lines[end].length });
  const points = [side === 'before' ? atStart(anchor) : atEnd(anchor)];
  const step = side === 'before' ? -1 : 1;
  let neighbor = anchor + step;
  while (neighbor >= 0 && neighbor < lines.length && !lines[neighbor].trim()) neighbor += step;
  if (neighbor >= 0 && neighbor < lines.length) {
    points.push(step > 0 ? atStart(neighbor) : atEnd(blockStart(lines, neighbor), neighbor));
  }
  return { kind: 'gap', points };
}

function variants(en, zh, { sourceLine, targetLine, side }) {
  const anchor = zh.split('\n')[targetLine - 1];
  const base = (direction, plain = false) => {
    const [english, translation] = wording[direction].slice(plain ? 2 : 0);
    return { sourceLine: sourceLine + (direction === 'after' ? 2 : 0), english, translation,
      after: insert(en, sourceLine, direction, english), target: zh, expected: gap(zh, targetLine, direction) };
  };
  const before = base('before'), after = base('after'), ordinary = side === 'before' ? before : after;
  const plain = base(side, true);
  const noted = insert(zh, targetLine, side === 'before' ? 'after' : 'before', note);
  const existing = (input, merged) => ({ ...input,
    target: insert(zh, targetLine, side, input.translation, merged),
    expected: { kind: 'existing', line: targetLine + (!merged && side === 'after' ? 2 : 0) } });
  return { before, after, note: { ...ordinary, target: noted,
      expected: gap(noted, targetLine + (side === 'after' ? 2 : 0), side) }, plain,
    synced: existing(ordinary, false), merged: existing(ordinary, true), plainMerged: existing(plain, true),
    duplicate: { ...ordinary, target: insert(zh, targetLine, 'after', anchor), expected: { kind: 'ambiguous' } } };
}

// Separate control, frozen independently of the original eight conditions.
function neutralVariants(en, zh, { sourceLine, targetLine, side }) {
  function build(english, translation) {
    if (en.includes(english) || zh.includes(translation)) throw Error('Non-unique neutral control.');
    return { sourceLine: sourceLine + (side === 'after' ? 2 : 0), english, translation,
      after: insert(en, sourceLine, side, english), target: zh, expected: gap(zh, targetLine, side) };
  }
  return {
    neutralVersion: build('Audit logging requires version 73.19 or later.', '审计日志需要 73.19 或更高版本。'),
    neutralPlain: build('Enable audit logging during deployment.', '部署时启用审计日志。')
  };
}

function mergedNeutrals(inputs, { targetLine, side }) {
  return Object.fromEntries(Object.entries(inputs).map(([mode, t]) => [mode + 'Merged', {
    ...t, target: insert(t.target, targetLine, side, t.translation, true),
    expected: { kind: 'existing', line: targetLine }
  }]));
}

function catalog(root) {
  const groups = [], rows = [], input = createHash('sha256');
  const control = createHash('sha256'), merged = createHash('sha256');
  for (const project of projects) {
    const { slug, commit } = project;
    const files = pairs(root, project).paired;
    const group = { slug, pairs: files.length, pages: 0, anchors: 0 };
    if (!files.length) throw Error('No paired pages for ' + slug);
    for (const { file, target } of files) {
      const read = rel => normalize(fs.readFileSync(path.join(root, slug, rel), 'utf8'));
      const en = read(file), zh = read(target);
      const selected = select(en, zh, slug + '/' + file).filter(s => s.kind !== 'table');
      input.update(JSON.stringify([slug, commit, file, target, digest(en), digest(zh), selected]) + '\n');
      if (!selected.length) continue;
      if ([en, zh].some(text => ['73.19', note, ...Object.values(wording).flat()].some(s => text.includes(s)))) {
        throw Error('The fixture already appears in a snapshot.');
      }
      group.pages++;
      group.anchors += selected.length;
      for (const s of selected) {
        const key = digest([slug, file, s.sourceLine, s.targetLine].join('\0'));
        rows.push({ key, en, zh, ref: { slug, file, target, ...s } });
      }
    }
    groups.push(group);
  }
  rows.sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
  for (const [i, { ref, en, zh }] of rows.entries()) {
    ref.side = i % 2 === 0 ? 'before' : 'after';
    input.update(JSON.stringify(ref) + '\n');
    for (const [mode, t] of Object.entries(variants(en, zh, ref))) {
      input.update(JSON.stringify([mode, t.sourceLine, digest(t.after), digest(t.target), digest(t.translation), t.expected]) + '\n');
    }
    const extra = neutralVariants(en, zh, ref);
    for (const [hash, trials] of [[control, extra], [merged, mergedNeutrals(extra, ref)]]) {
      for (const [mode, t] of Object.entries(trials)) {
        hash.update(JSON.stringify([ref, mode, t.sourceLine, digest(t.after), digest(t.target), digest(t.translation), t.expected]) + '\n');
      }
    }
  }
  return { groups, rows, inputs: input.digest('hex'), neutralInputs: control.digest('hex'), mergedInputs: merged.digest('hex') };
}

function verify(corpus) {
  if (corpus.inputs !== frozen || corpus.neutralInputs !== frozenNeutral || corpus.mergedInputs !== frozenMerged) {
    throw Error('Frozen inputs or answer key changed. Check the pinned snapshots.');
  }
  return corpus;
}

function score(engine, plan, trial) {
  const { target, english, translation, expected } = trial;
  const changes = plan.changes;
  const found = changes.filter(r => r.kind === 'added' && r.sourceLine === trial.sourceLine && r.sourceText === english);
  const row = found.length === 1 ? found[0] : null;
  const loc = row?.location;
  const method = loc?.method ?? null;
  const line = row?.targetLine ?? loc?.line ?? null;
  const side = loc?.side ?? row?.placement ?? null;
  const kind = method === 'range' ? 'range' : method === 'existing' ? 'existing' :
    Number.isSafeInteger(line) && line > 0 && ['before','after'].includes(side) ? 'point' : 'none';
  const consistent = (loc?.line == null || loc.line === line) && (!row?.placement || row.placement === side);
  // "After" may use a block's first line or its final physical line. Both
  // denote its trailing gap. Writable offsets still have to clear the block.
  const index = kind === 'point' && consistent && expected.kind === 'gap' ?
    expected.points.findIndex(p => p.side === side && (p.line === line ||
      (side === 'after' && line === target.slice(0, p.at).split('\n').length))) : -1;
  const existingHit = expected.kind === 'existing' && kind === 'existing' && consistent && line === expected.line;
  const extra = changes.some(c => c.eligible && c !== row);
  const eligible = !!row?.eligible;
  let applied = false, writableHit = false;
  if (eligible) {
    // Check the entire candidate output in memory,
    // including the original delimiters, and never write back to the corpus.
    let output;
    try {
      output = engine.apply(target, plan, [{ id: row.id, translation }]);
      applied = typeof output === 'string' && output !== target;
    } catch { /* a refused approval is recorded separately */ }
    if (index >= 0) {
      const point = expected.points[index];
      const insertion = side === 'before' ? translation + '\n\n' : '\n\n' + translation;
      writableHit = row.start === point.at && row.end === point.at && row.placement === side &&
        output === target.slice(0, point.at) + insertion + target.slice(point.at);
    }
  }
  return { kind, line, side, method, endLine: loc?.endLine ?? null, hit: index >= 0,
    alternate: index === 1, existingHit, eligible, applied, writableHit, extra };
}

function evaluate(corpus, engines) {
  const { groups, rows, inputs, neutralInputs, mergedInputs } = verify(corpus);
  const options = { sourceLang: 'en', targetLang: 'zh' };
  const records = rows.map(({ en, zh, ref }) => {
    const trials = {};
    const controls = neutralVariants(en, zh, ref);
    for (const [mode, trial] of Object.entries({ ...variants(en, zh, ref), ...controls, ...mergedNeutrals(controls, ref) })) {
      const result = { sourceLine: trial.sourceLine, expected: trial.expected };
      for (const [version, engine] of Object.entries(engines)) {
        const plan = engine.plan(en, trial.after, trial.target, options);
        result[version] = score(engine, plan, trial);
      }
      trials[mode] = result;
    }
    return { ...ref, trials };
  });
  if (engines.v5 && fingerprint(records, 'v5') !== v5Result) throw Error('Archived v5 decisions changed.');
  return { groups, records, inputs, neutralInputs, mergedInputs, versions: Object.keys(engines) };
}

const fingerprint = (records, v) => digest(JSON.stringify(records.map(r => Object.values(r.trials).map(t => t[v]))));

function stats(records, version, modes) {
  const keys = Array.isArray(modes) ? modes : [modes];
  const results = records.flatMap(r => keys.map(mode => r.trials[mode === 'selected' ? r.side : mode][version]));
  const count = p => results.filter(p).length;
  return { total: results.length,
    points: count(r => r.kind === 'point'), hits: count(r => r.hit), alternate: count(r => r.alternate),
    semantic: count(r => r.kind === 'point' && r.method === 'semantic'),
    semanticHits: count(r => r.hit && r.method === 'semantic'),
    readonlyPoint: count(r => r.kind === 'point' && !r.eligible),
    wrongReadonly: count(r => r.kind === 'point' && !r.hit && !r.eligible),
    range: count(r => r.kind === 'range'), none: count(r => r.kind === 'none'),
    existing: count(r => r.kind === 'existing'), existingHits: count(r => r.existingHit),
    eligible: count(r => r.eligible), applied: count(r => r.applied), writableHits: count(r => r.writableHit),
    extra: count(r => r.extra) };
}

const names = { v5: '5.0.0', v6: '6.0.0' };
const ratio = (n, d) => d ? (100 * n / d).toFixed(1) + '%' : '—';
const row = (...cells) => '| ' + cells.join(' | ') + ' |';
const modes = [[['before', 'after'], '段前与段后合计'],
  ...Object.entries(positive), ['selected', '同侧含方向词与版本号'], ...Object.entries(neutral)];

function markdown({ groups, records, versions, inputs, neutralInputs, mergedInputs }) {
  const sum = key => groups.reduce((n, g) => n + g[key], 0);
  const main = stats(records, 'v6', ['before', 'after']);
  const plain = stats(records, 'v6', 'plainMerged');
  const merged = stats(records, 'v6', 'neutralPlainMerged');
  const versionOnly = stats(records, 'v6', 'neutralVersion');
  const neither = stats(records, 'v6', 'neutralPlain');
  const out = [
    '# 新增段落插在哪里 · Controlled paragraph insertions', '',
    '在 ' + groups.length + ' 个项目的 ' + sum('pages') + ' 对真实英中文档中锁定 ' + records.length +
      ' 对参照段。在每段前、后各新增一句明确指向相邻段的英文版本说明。**6.0.0 在 ' + main.total +
      ' 次试验中返回 ' + main.points + ' 个明确插入点，' + main.hits + ' 个正确，' +
      (main.points - main.hits) + ' 个错位。** 其中 ' + main.alternate + ' 个正确结果使用了同一空隙的另一侧作为参照。', '',
    '去掉方向提示后，含版本号的中性句命中 ' + versionOnly.hits + '/' + versionOnly.total + '，没有版本号的中性句命中 ' +
      neither.hits + '/' + neither.total + '。这是沿用 5.0.0 全部十二组输入和答案的开发回归实验。参照段带唯一技术标记，新增句由实验构造，不能推算真实提交准确率。另见[无标记连续正文](plain.md)。', '',
    '## 返回的点能否用来定位', '',
    '| 版本 | 条件 | 试验 | 明确点 | 返回率 | 命中 | 错位 | 命中占全部 | 命中占返回 | 仅范围 | 疑似已译 | 其余 |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |'
  ];
  for (const [keys, label] of modes) for (const v of versions) {
    const s = stats(records, v, keys);
    out.push(row(names[v], label, s.total, s.points, ratio(s.points, s.total), s.hits, s.points - s.hits,
      ratio(s.hits, s.total), ratio(s.hits, s.points), s.range, s.existing, s.none));
  }
  out.push('',
    '明确点要求行号和插入方向都可用。仅范围、疑似已译、无方向、未能识别独立新增段等均不计入明确点。返回率是明确点数占试验数的比例。每组使用相同的参照段，行与行之间有重叠，不能相加。', '',
    '6.0.0 中性句无标记组中有 ' + neither.semantic + ' 个明确点由 semantic 方法给出，其中 ' + neither.semanticHits + ' 个命中。方法名记录引擎采用的依据。其他方法给出的正确点也计入上表总数。', '',
    '“同侧”从段前或段后选取一次，作为中性句含版本号的配对基准。“无标记新增”保留方向词，用于对照不含方向词也没有数字的中性句。中性句只按构造时预定的插入空隙判分，真实编辑可能选择其他位置。', '',
    '## 只读提示与可写位置', '',
    '| 版本 | 条件 | 只读点 | 只读错位 | 可拟稿 | 试填成功 | 试填且位置正确 | 试填与预期不符 | 另有可写项 |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |');
  for (const [keys, label] of modes) for (const v of versions) {
    const s = stats(records, v, keys);
    out.push(row(names[v], label, s.readonlyPoint, s.wrongReadonly, s.eligible, s.applied,
      s.writableHits, s.applied - s.writableHits, s.extra));
  }
  out.push('',
    '只读点只供核对。可拟稿项在内存中模拟批准一条手写译文，使用对应版本的 apply。输出变化算试填成功。要求起止偏移重合、方向和参考行正确、全文与预期逐字符一致，才算试填且位置正确。另有可写项记录试验以外的变更被允许修改的次数。', '',
    '## 已经翻译或参照不唯一时', '',
    '| 版本 | 条件 | 试验 | 疑似已译 | 其中行号正确 | 只读插入点 | 可拟稿 | 实际试填 | 仅范围 | 其余 |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |');
  for (const [mode, label] of Object.entries(negative)) for (const v of versions) {
    const s = stats(records, v, mode);
    out.push(row(names[v], label, s.total, s.existing, mode === 'duplicate' ? '—' : s.existingHits,
      s.readonlyPoint, s.eligible, s.applied, s.range, s.none));
  }
  out.push('',
    '前三种情形已有人写入新增内容。此时建议继续插入可能导致重复。无版本号、有方向词且新句已并入原译时，6.0.0 给出 ' +
      plain.readonlyPoint + ' 个只读插入点，允许拟稿 ' + plain.eligible +
      ' 次。没有给出插入点也不一定表示识别到了已译内容。重复原译段组没有唯一预期位置，只报告行为。', '',
    '最后两行是看到前面各组结果后追加的探索性反例。将中性句译文并入参照段，继续检查重复插入风险。中性句无标记时，6.0.0 给出 ' +
      merged.readonlyPoint + ' 个只读插入点，' + merged.eligible + ' 个允许拟稿，实际试填 ' + merged.applied + ' 个。', '',
    '## 文档覆盖与 6.0.0 标准试验', '',
    '| 项目 | 配对页 | 入样页 | 参照段 | 段前与段后 | 命中 | 错位 |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: |');
  for (const g of groups) {
    const s = stats(records.filter(r => r.slug === g.slug), 'v6', ['before', 'after']);
    out.push(row(g.slug, g.pairs, g.pages, g.anchors, s.total, s.hits, s.points - s.hits));
  }
  out.push('', '## 取样、对照与判分', '',
    '1. 读取 [projects.json](projects.json) 中当前提交的快照，按 [field.js](field.js) 配对。采用[修改块实验](locations.md)的独立标记筛选，仅取中英文各自唯一的命令、标识符或链接所对应的单行正文，不含表格。以旧英文和旧中文原页为起点，每次在英文副本中增加一段。',
    '2. 标准句指向下一段或上一段，要求版本不低于 73.19。用项目目录名、英文相对路径、英中参照行号按序以 NUL 连接，按 UTF-8 字节的 SHA-256 升序排列，交替选取段前和段后作为各组对照方向。译者注加在中文参照段另一侧，保留目标空隙。无标记新增句只限定管理员权限。另行冻结的中性句讨论审计日志，不包含相邻方向提示，分别有和没有版本号。',
    '3. 在已译组中，把对应的中文新句作为独立段，或接在中文参照段同一行的开头或结尾。疑似已译的行号应指向该句所在行。重复组在中文参照段之后原样复制该段，不加入新句。',
    '4. 英文行号与新增文本必须唯一匹配 added 项。以中文参照段及方向确定目标空隙，接受左块之后或右块之前。多行块的“之后”可由首行或末行表示，但偏移必须在整块末尾。行号从 1 开始，偏移按 UTF-16 计数。只读点看 location.side，拟稿看 placement，两者冲突判错。range 和 existing 单列。', '',
    '## 本地复跑', '',
    'TREES 是各项目 slug 快照目录的共同父目录。只读 Markdown，不执行上游脚本，不调用模型。--integrity 核对被选文档、样本、试验输入和答案摘要。--check 复核当前引擎的逐例结果摘要和统计。--json 输出相对路径、行号、参考点和判定。要同时复跑归档版，使用 --v5 提供 5.0.0 的 src/delta.js，文件摘要必须一致。', '',
    '~~~sh', 'node eval/insertions.js TREES --integrity', 'node eval/insertions.js TREES --check',
    'node eval/insertions.js TREES --json', 'node eval/insertions.js TREES --v5 PATH_TO_5.0.0/src/delta.js --check', '~~~', '',
    '- 原八组输入和答案 SHA-256　`' + inputs + '`',
    '- 两组中性对照输入和答案 SHA-256　`' + neutralInputs + '`',
    '- 两组探索性反例输入和答案 SHA-256　`' + mergedInputs + '`',
    '- 5.0.0 归档引擎 SHA-256　`' + v5Digest + '`', '',
    '| 版本 | 逐例结果 SHA-256 |', '| --- | --- |');
  for (const v of versions) {
    out.push(row(names[v], '`' + fingerprint(records, v) + '`'));
  }
  out.push('',
    'This development benchmark inserts synthetic paragraphs into real bilingual snapshots. Both descriptions of the same gap count. Read-only ranges and possible existing translations are separate from insertion points. The results do not measure accuracy on natural revisions. No upstream prose is redistributed or sent to a model.', '');
  return out.join('\n');
}

function checkReport(result, text) {
  let lines = text.replace(/\r\n/g, '\n').split('\n');
  if (!result.versions.includes('v5')) lines = lines.filter(line => !line.startsWith('| 5.0.0 | '));
  return lines.join('\n') === markdown(result);
}

module.exports = { archive, insert, gap, variants, neutralVariants, mergedNeutrals, catalog, verify, score, evaluate, stats, markdown, checkReport };

if (require.main === module) {
  try {
    const [root, ...args] = process.argv.slice(2);
    let flag, v5;
    const usage = 'Usage: node eval/insertions.js TREES [--v5 OLD_DELTA_JS] [--integrity | --check | --json]';
    if (!root || root.startsWith('--')) throw Error(usage);
    while (args.length) {
      const arg = args.shift();
      if (arg === '--v5' && !v5 && args[0] && !args[0].startsWith('--')) v5 = args.shift();
      else if (!flag && ['--integrity', '--check', '--json'].includes(arg)) flag = arg;
      else throw Error(usage);
    }
    const corpus = verify(catalog(root));
    const engines = v5 ? { v5: archive(v5) } : {};
    if (flag === '--integrity') console.log('Verified ' + corpus.rows.length + ' references and all three answer keys.');
    else {
      engines.v6 = require('../src/delta');
      const result = evaluate(corpus, engines);
      if (flag === '--json') console.log(JSON.stringify(result, null, 2));
      else if (flag === '--check') {
        const stored = fs.readFileSync(path.join(__dirname, 'insertions.md'), 'utf8');
        if (!checkReport(result, stored)) {
          console.error('Stored result or report differs from the current run.');
          process.exitCode = 1;
        } else console.log('Reproduced ' + result.records.length + ' references for ' + result.versions.join(' and ') + '.');
      } else process.stdout.write(markdown(result));
    }
  } catch (e) {
    console.error(e.code ? 'Unable to read the pinned snapshots or reference files.' : e.message);
    process.exitCode = 2;
  }
}
