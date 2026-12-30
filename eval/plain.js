'use strict';

// Reconstruct each case from a source-reviewed line map. The score function
// receives the key only after the engine has seen the three documents.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { pairs } = require('./field');
const { archive, gap, score, stats } = require('./insertions');
const projects = require('./projects.json');
const manifest = require('./plain.json');
const frozen = '479c7ee9262858c076f01c8bebd3ad687178e4aff23c2f2f3dc34a6d51448e06';
const frozenHoldout = 'd67c98629f45298d9af213d6a57e1a8c0c7052b156d306b3c524460de1a29205';
const v5Result = '15529634f666d9098a66c874540a42f10f5d8b21648e1f6bcab4711e57caefdb';
const v5Holdout = '2123b40ae46c32a6b797bb703e3fb31e3f7bdd29147ba99d3c2d5ba86744ceaa';
const firstResult = '119d483537e35799266732e4db40c32c3206b5180510acc1ae86b03d4bb2ea4b';
const patchedMain = '865ee58f67bc09867b8fb47071373adb91424728c3c102bd9addbfd92aaa401b';
const patchedHoldout = '467b6fda9827c629266eb4115ba1e03b3c4ccbcc4bb66866d36c1b405a0a93db';
const sha = s => createHash('sha256').update(s).digest('hex');
const normalize = s => s.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
const notes = [
  '译者注：示例沿用项目的默认设置。',
  '译者注：术语与本地化指南保持一致。',
  '译者注：界面文案可能因语言而异。',
  '译者注：本节保留产品原名。'
];
const positive = { missing: '缺少中段', annotated: '另有译者注' };
const negative = { complete: '已单独翻译', left: '并入左段', right: '并入右段', occupied: '中段已译但右段缺失' };

function prose(s, lang) {
  if (!s || s !== s.trim() || s.length > 820) return false;
  if (/[\p{N}\p{Cc}\p{Cf}\p{Extended_Pictographic}`~<>_$@^+*\\/#|=\[\]{}]|https?:|www\.|^(?:[-:!]|import |export )/iu.test(s)) return false;
  if (/\b(?:then|later|subsequent|preceding|immediately|next|previous|following|prior|above|below|after|before|earlier|see|here|this section|this paragraph)\b|然后|接下来|上文|下文|如上|如下|以上|以下|之[前后]|[上下][一面个次段节页表图方]|之前|之后|随后|后续|下面|前面|后面|上面|上例|下例|上述|下述|接着|参见|本节|这里/iu.test(s)) return false;
  return lang === 'en' ? /[a-z]{2}/i.test(s) && !/\p{Script=Han}/u.test(s) : /\p{Script=Han}/u.test(s);
}

function prepare(text, line, lang, holdout = false) {
  const lines = normalize(text).split('\n');
  const index = line - 1;
  if (!Number.isInteger(line) || index < 2 || index + 2 >= lines.length ||
      [-3, -1, 1, 3].some(d => lines[index + d]) || lines[index - 1] !== '' || lines[index + 1] !== '') {
    throw Error('Expected three blank-line-delimited paragraphs.');
  }
  let formatted = false;
  const window = [-2, 0, 2].map(d => {
    const s = lines[index + d];
    const visible = holdout ? s.replace(/\[([^\]]+)\]\([^()\n]+\)/g, '$1') : s;
    let plain = visible.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/\*([^*]+)\*/g, '$1');
    if (holdout) plain = plain.replace(/\p{Extended_Pictographic}\uFE0F?/gu, '').replace(/[ \t]+/g, ' ').trim();
    if (!prose(plain, lang)) throw Error('A reference paragraph contains a disallowed cue.');
    if (s !== plain) formatted = true;
    lines[index + d] = plain;
    return plain;
  });
  if (new Set(window).size !== 3) throw Error('Repeated paragraphs within one window.');
  return { lines, window, index, formatted };
}

function cases(en, zh, sourceLine, targetLine, noteIndex = 0, holdout = false) {
  const a = prepare(en, sourceLine, 'en', holdout), b = prepare(zh, targetLine, 'zh', holdout);
  const english = a.window[1], [left, translation, right] = b.window;
  const before = a.lines.slice();
  before.splice(a.index, 2);
  const common = { before: before.join('\n'), after: a.lines.join('\n'), sourceLine, english, translation };
  function build(window, present, shift = 0) {
    const output = b.lines.slice();
    output.splice(b.index - 2, 5, ...window);
    const target = output.join('\n');
    return { ...common, target, expected: present ? {kind: 'existing', line: present} :
      gap(target, targetLine + shift, 'before') };
  }
  // All conditions share the same source edit. Shift the slot without putting
  // anything inside it. The negative controls vary how the translation is stored.
  const trials = {
    missing: build([left, '', right]),
    annotated: build([notes[noteIndex % notes.length], '', left, '', right], null, 2),
    complete: build([left, '', translation, '', right], targetLine),
    left: build([left + ' ' + translation, '', right], targetLine - 2),
    right: build([left, '', translation + ' ' + right], targetLine),
    occupied: build([left, '', translation], targetLine)
  };
  return { trials, formatted: a.formatted || b.formatted };
}

function catalog(root, holdout = false) {
  const input = createHash('sha256'), seen = new Set(), sourceTexts = new Set(), selections = [];
  const index = new Map();
  for (const { slug, file, target, lines } of manifest.filter(entry => !!entry.holdout === holdout)) {
    const project = projects.find(p => p.slug === slug);
    if (!project) throw Error('Unknown project.');
    if (!index.has(slug)) index.set(slug, new Map(pairs(root, project).paired.map(p => [p.file, p.target])));
    if (index.get(slug).get(file) !== target || seen.has(slug + '/' + file)) throw Error('Unexpected page mapping.');
    seen.add(slug + '/' + file);
    const read = f => normalize(fs.readFileSync(path.join(root, slug, f), 'utf8'));
    const en = read(file), zh = read(target);
    input.update(JSON.stringify([project.commit, slug, file, target, sha(en), sha(zh)]) + '\n');
    for (const [sourceLine, targetLine] of lines) {
      const { trials, formatted } = cases(en, zh, sourceLine, targetLine, selections.length, holdout);
      const ref = { slug, file, target, sourceLine, targetLine, formatted };
      const { before, after, english, translation } = trials.missing;
      if (sourceTexts.has(english)) throw Error('Duplicate source paragraph.');
      sourceTexts.add(english);
      input.update(JSON.stringify([ref, sha(before), sha(after), sha(english), sha(translation)]) + '\n');
      for (const [name, t] of Object.entries(trials)) input.update(JSON.stringify([name, sha(t.target), t.expected]) + '\n');
      selections.push({ ref, trials });
    }
  }
  return { inputs: input.digest('hex'), selections, holdout };
}
function verify(data) {
  if (data.inputs !== (data.holdout ? frozenHoldout : frozen)) throw Error('Snapshot, reference or test input differs from the frozen selection.');
  return data;
}

function evaluate(data, engines) {
  const { inputs, selections } = verify(data);
  const records = selections.map(({ ref, trials }) => {
    const outcomes = {};
    for (const [name, t] of Object.entries(trials)) {
      const result = { expected: t.expected };
      for (const [key, engine] of Object.entries(engines)) {
        const plan = engine.plan(t.before, t.after, t.target, { sourceLang: 'en', targetLang: 'zh' });
        result[key] = score(engine, plan, t);
      }
      outcomes[name] = result;
    }
    return { ...ref, trials: outcomes };
  });
  if (engines.v5 && fingerprint(records, 'v5') !== (data.holdout ? v5Holdout : v5Result)) {
    throw Error('Archived v5 decisions changed.');
  }
  const versions = Object.keys(engines);
  function restore(key, field, expected) {
    const prior = manifest.filter(page => !!page.holdout === data.holdout).flatMap(page => page[field]);
    records.forEach((r,i) => {
      for (const [mode, trial] of Object.entries(r.trials)) trial[key] = prior[i][mode];
    });
    if (prior.length !== records.length || fingerprint(records, key) !== expected) throw Error('Archived decisions changed.');
    if (key === 'first' || !engines.v6 || fingerprint(records, 'v6') !== expected) {
      versions.splice(engines.v6 ? versions.indexOf('v6') : versions.length, 0, key);
    }
  }
  if (!data.holdout) restore('first', 'firstRun', firstResult);
  restore('patched', 'frozenRun', data.holdout ? patchedHoldout : patchedMain);
  return { inputs, records, versions };
}

const fingerprint = (records, v) => sha(JSON.stringify(records.map(r => Object.values(r.trials).map(t => t[v]))));
const names = { v5: '5.0.0', first: '独立首测', patched: '首次修复后', v6: '6.0.0' };
const row = (...values) => '| ' + values.join(' | ') + ' |';
const pages = rows => new Set(rows.map(r => r.slug + '/' + r.file)).size;
const ratio = (n, d) => d ? (100 * n / d).toFixed(1) + '%' : '—';

function markdown({ inputs, records, versions, holdout }) {
  const scopes = [...new Set(records.map(r => r.slug))];
  const formatted = records.filter(r => r.formatted).length;
  const shifted = records.filter(r => r.sourceLine !== r.targetLine).length;
  const main = stats(records, 'v6', 'missing');
  const out = [
    '# 没有技术标记的连续正文 · Plain paragraph recovery', '',
    '从 ' + pages(records) + ' 对真实英中文档里选出 ' + records.length +
      ' 组连续三段，抽走中间一段，再让引擎定位应补回的中文位置。每次使用不同的原文段落。**6.0.0 返回 ' + main.points +
      ' 个明确插入点，命中 ' + main.hits + ' 个，错位 ' + (main.points - main.hits) +
      ' 个。** 其中 ' + main.semantic + ' 个点由 semantic 方法给出，' + main.semanticHits + ' 个命中。', '',
    '这是受控恢复试验。参考行由 AI 对读英中上下文后选定，没有独立人工标注。新组的输入、参考行和 5.0.0 基线先于 6.0.0 判分冻结。样本集中在少数项目，同一页的窗口可能重叠，结果无法代表所有自然提交。', '',
    '本页只比较轻量引擎。[本地模型对照](domains.md)单独报告增强版及其他类别。独立首测、首次修复两栏均为 5.0 研发时期的历史数据，曾发现 2 个重复拟稿位置。5.0 正式版已修复。', '',
    '## 缺少中间段时', '',
    '| 版本 | 条件 | 试验 | 明确点 | 命中 | 错位 | 命中占全部 | 仅范围 | 疑似已译 | 其余 |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |'
  ];
  for (const [mode, label] of Object.entries(positive)) for (const v of versions) {
    const s = stats(records, v, mode);
    out.push(row(names[v], label, s.total, s.points, s.hits, s.points - s.hits, ratio(s.hits, s.total),
      s.range, s.existing, s.none));
  }
  out.push('',
    '只有明确给出行号和方向才算返回点。只读位置与可拟稿位置都要落在左段之后、右段之前的同一空隙。仅范围、疑似已译、无法识别独立新增段等均不算命中。译者注组在左段外侧另加一段中文本地说明，使正确位置下移两行。', '',
    '| 版本 | 条件 | semantic 点 | 其中命中 | 只读错位 | 可拟稿 | 试填成功 | 位置与全文一致 | 另有可写项 |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |');
  for (const [mode, label] of Object.entries(positive)) for (const v of versions) {
    const s = stats(records, v, mode);
    out.push(row(names[v], label, s.semantic, s.semanticHits, s.wrongReadonly, s.eligible, s.applied, s.writableHits, s.extra));
  }
  out.push('',
    '仅在允许拟稿时，使用被抽走的中文段落模拟批准。输出发生变化算试填成功。偏移、行号、方向与复原后的整页文本同时符合参考值，才计入位置与全文一致。模拟只在内存中执行。', '',
    '## 译文中已经有这段内容时', '',
    '| 版本 | 条件 | 试验 | 疑似已译 | 其中行号正确 | 只读插入点 | 可拟稿 | 实际试填 | 仅范围 | 其余 |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |');
  for (const [mode, label] of Object.entries(negative)) for (const v of versions) {
    const s = stats(records, v, mode);
    out.push(row(names[v], label, s.total, s.existing, s.existingHits, s.readonlyPoint, s.eligible, s.applied, s.range, s.none));
  }
  out.push('',
    '这些对照全部保留中文中段。前三种情形分别让它独立成段、接到左段末尾或并入右段开头。最后一种保留中段但抽走右段，让测试窗口内的中文段数恰好与旧英文相同，检验数量相等时的误插风险。出现插入点可能误导维护者。未返回插入点既可能因为识别到了现有内容，也可能因为证据不足。', '',
    '## 参照行从哪里来', '',
    '| 快照 | 入样页 | 窗口 | 6.0.0 缺段命中 | 6.0.0 缺段错位 |', '| --- | ---: | ---: | ---: | ---: |');
  for (const slug of scopes) {
    const rows = records.filter(r => r.slug === slug);
    const s = stats(rows, 'v6', 'missing');
    out.push(row(slug, pages(rows), rows.length, s.hits, s.points - s.hits));
  }
  out.push('',
    '1. 在 [projects.json](projects.json) 的十二个项目中，筛选连续三段单行正文，段落间各有一个空行。用单独的候选扫描和双语对读核对左、中、右的主题顺序。最终清单只覆盖 ' + scopes.length + ' 个项目。' +
      shifted + ' 组英中段落起始行不同。没有用引擎判分结果替换窗口。',
    '2. [plain.json](plain.json) 记录仓库内路径，每个数对是原页英文与中文中段的行号，从 1 开始计数。左右相邻段分别在相应行号减二与加二处。新旧版本比较使用整页上下文。' +
      formatted + ' 组去除了窗口内的星号强调，另外 ' + (records.length - formatted) + ' 组保留原文格式。窗口外文本不改动。',
    '3. 三段均排除数字字符、行内代码、链接语法和指向邻段的方向词。一般技术名称和缩写可能原样保留。其他段落及标题仍可能为定位提供结构或文字线索。因此，方法名和命中率都不能单独证明语义理解能力。',
    '4. 旧英文删去中段，新英文保留中段。中文按六种情形分别构造。判定复用[插入点评测](insertions.md)的逻辑。每组使用同一批窗口，跨条件不能直接相加。',
    '5. 清单中 firstRun、frozenRun 与 lines 逐项对应，保存首测和首次修复后的坐标、判定和试填状态。脚本校验这些历史记录的指纹并重算汇总。当前版和指定的 5.0.0 才会执行定位与试填。', '');
  if (holdout) {
    const rows = holdout.records;
    out.push('## 另留的 ' + pages(rows) + ' 对页面', '',
      '主组首测后独立选出 ' + rows.length + ' 个新窗口，全部来自其他页面，仍用整页上下文。项目为 ' +
      [...new Set(rows.map(r => r.slug))].join('、') + '。清单以 holdout 标记。为扩大候选范围，窗口还允许保留链接可见文字、移除链接地址与表情符号、压缩多余空白，再按相同标准过滤。两组不合并计分。', '',
      '这批窗口在主组首测之后选定，首次修复评测结束前，样本和结果都没有交给引擎开发者。首次修复后和随后一次写入权限调整后的结果逐例相同。结果披露后再调整算法，沿用这里的窗口只能作为开发回归。', '',
      '| 版本 | 条件 | 试验 | 明确点 | 缺段命中 | 已译行命中 | 只读插入点 | 可拟稿 | 实际试填 | 试填命中 |',
      '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |');
    for (const [mode, label] of Object.entries({...positive,...negative})) for (const v of holdout.versions) {
      const s = stats(rows, v, mode);
      out.push(row(names[v], label, s.total, s.points, positive[mode] ? s.hits : '—',
        negative[mode] ? s.existingHits : '—', s.readonlyPoint, s.eligible, s.applied, positive[mode] ? s.writableHits : '—'));
    }
    out.push('', '留出组首次修复后在中段并入右段时，仍有一个只读插入点可能误导维护者。该轮四种已译对照都没有可写重复。缺少插入点不能说明引擎正确识别了已有译文。', '',
      '留出组输入和答案 SHA-256 为 `' + holdout.inputs + '`。', '',
      '| 版本 | 留出组逐例结果 SHA-256 |', '| --- | --- |');
    for (const v of holdout.versions) out.push(row(names[v], '`' + fingerprint(rows, v) + '`'));
    out.push('');
  }
  out.push(
    '## 本地复跑', '',
    'TREES 是当前快照的共同父目录，子目录名使用各项目 slug。只需清单中的快照。--integrity 核对输入和答案，--check 复核当前版逐例结果及报告。加 --v5 同时复跑旧引擎并核验归档指纹。--json 只输出坐标、方法与判定。', '',
    '~~~sh', 'node eval/plain.js TREES --integrity', 'node eval/plain.js TREES --check',
    'node eval/plain.js TREES --json', 'node eval/plain.js TREES --v5 PATH_TO_5.0.0/src/delta.js --check', '~~~', '',
    '输入和答案 SHA-256 为 `' + inputs + '`。', '',
    '| 版本 | 逐例结果 SHA-256 |', '| --- | --- |');
  for (const v of versions) out.push(row(names[v], '`' + fingerprint(records, v) + '`'));
  out.push('',
    'This offline recovery test removes the middle of three corresponding paragraphs from real bilingual pages. Controls keep that translation separate, merge it, or remove a different paragraph. AI checked the line map without independent human labels. The sample is small and concentrated. No source paragraphs are redistributed or sent to a model.', '');
  return out.join('\n');
}

function checkReport(result, text) {
  let lines = text.replace(/\r\n/g, '\n').split('\n');
  if (!result.versions.includes('v5')) lines = lines.filter(line => !line.startsWith('| 5.0.0 | '));
  return lines.join('\n') === markdown(result);
}

module.exports = { prose, prepare, cases, catalog, verify, evaluate, fingerprint, markdown, checkReport };
if (require.main === module) {
  try {
    const [root, ...args] = process.argv.slice(2);
    const usage = 'Usage: node eval/plain.js TREES [--v5 OLD_DELTA_JS] [--integrity | --check | --json]';
    if (!root || root.startsWith('--')) throw Error(usage);
    let flag, v5;
    while (args.length) {
      const arg = args.shift();
      if (arg === '--v5' && !v5 && args[0] && !args[0].startsWith('--')) v5 = args.shift();
      else if (!flag && ['--integrity','--check','--json'].includes(arg)) flag = arg;
      else throw Error(usage);
    }
    const data = verify(catalog(root)), independent = verify(catalog(root, true));
    const engines = v5 ? { v5: archive(v5) } : {};
    if (flag === '--integrity') console.log('Verified ' + data.selections.length + ' plain and ' + independent.selections.length + ' held-out windows.');
    else {
      engines.v6 = require('../src/delta');
      const result = evaluate(data, engines);
      result.holdout = evaluate(independent, engines);
      if (flag === '--json') console.log(JSON.stringify(result, null, 2));
      else if (flag === '--check') {
        if (!checkReport(result, fs.readFileSync(path.join(__dirname, 'plain.md'), 'utf8'))) {
          console.error('Stored result or report differs from the current run.');
          process.exitCode = 1;
        } else console.log('Reproduced ' + result.records.length + ' plain and ' + result.holdout.records.length +
          ' held-out windows for ' + Object.keys(engines).join(' and ') + '. Verified the historical logs.');
      } else process.stdout.write(markdown(result));
    }
  } catch (err) {
    console.error(err.code ? 'Unable to read the pinned snapshots or reference files.' : err.message);
    process.exitCode = 2;
  }
}
