'use strict';

// Recreate the sample without consulting its verdicts. Upstream Markdown is
// local input only. No third-party code or model is used during replay.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { pairs } = require('./field.js');
const projects = require('./projects.json').filter(p => p.prior);
const delta = require('../src/delta.js');

const perProject = 8;
const oldLocated = { vitepress164: 8, router: 3, apisix: 11 };
const verdicts = { correct: '正确', wrong: '错位', uncertain: '证据不足' };
const fields = ['slug', 'file', 'target', 'beforeLine', 'sourceLine', 'targetLine', 'method'];
const rank = r => createHash('sha256').update([r.slug, r.file, r.beforeLine, r.sourceLine].join('\0')).digest('hex');
const add = (rows, key) => rows.reduce((sum, r) => sum + r[key], 0);

function verifyBlock(text, line, block) {
  const lines = text.split('\n');
  if (!Number.isSafeInteger(line) || line < 1 || line > lines.length || !block ||
      lines.slice(line - 1, line - 1 + block.split('\n').length).join('\n') !== block) {
    throw Error('A reported block no longer starts on its recorded line.');
  }
}

function scan(root, p) {
  const previous = new Map(pairs(root, { ...p, slug: p.prior }).paired.map(r => [r.file, r.target]));
  const digest = createHash('sha256');
  const { slug, repo, priorCommit, commit } = p;
  digest.update(JSON.stringify([slug, repo, priorCommit, commit]));
  const summary = { slug, pages: 0, changed: 0, modified: 0, oldLocated: oldLocated[slug],
    located: 0, unlocated: 0, eligible: 0, readonly: 0 };
  const candidates = [];
  for (const { file, target } of pairs(root, p).paired) {
    if (previous.get(file) !== target) continue;
    summary.pages++;
    const read = (dir, name) => delta.normalize(fs.readFileSync(path.join(root, dir, name), 'utf8'));
    const before = read(p.prior, file), source = read(slug, file), translation = read(p.prior, target);
    digest.update(JSON.stringify([file, target, before, source, translation]) + '\n');
    if (before === source) continue;
    summary.changed++;
    const { changes } = delta.plan(before, source, translation, { sourceLang: 'en', targetLang: 'zh' });
    for (const change of changes) {
      if (change.kind !== 'modified') continue;
      summary.modified++;
      const { beforeLine, sourceLine, targetLine, location } = change;
      verifyBlock(before, beforeLine, change.beforeText);
      verifyBlock(source, sourceLine, change.sourceText);
      if (targetLine === null) {
        summary.unlocated++;
        continue;
      }
      if (location?.line !== targetLine || !location.method) throw Error('Inconsistent location metadata.');
      verifyBlock(translation, targetLine, change.targetText);
      summary.located++;
      if (change.eligible) {
        summary.eligible++;
        continue;
      }
      summary.readonly++;
      const row = { slug, file, target, beforeLine, sourceLine, targetLine, method: location.method };
      candidates.push({ row, key: rank(row) });
    }
  }
  candidates.sort((x, y) => x.key < y.key ? -1 : x.key > y.key ? 1 : 0);
  if (candidates.length < perProject || new Set(candidates.map(c => c.key)).size !== candidates.length) {
    throw Error('Not enough distinct review candidates for ' + slug + '.');
  }
  return { summary, inputs: digest.digest('hex'), selected: candidates.slice(0, perProject).map(c => c.row) };
}

function verifySample(selected, locked) {
  if (!Array.isArray(locked) || selected.length !== locked.length) throw Error('Review sample size differs.');
  return selected.map((row, i) => {
    const stored = locked[i];
    if (!stored || fields.some(k => stored[k] !== row[k])) throw Error('Review coordinate or method changed at row ' + (i + 1) + '.');
    if (!Object.hasOwn(verdicts, stored.verdict) || typeof stored.note !== 'string' || !stored.note.trim()) {
      throw Error('Invalid stored verdict at row ' + (i + 1) + '.');
    }
    return { ...row, verdict: stored.verdict, note: stored.note };
  });
}

function run(root) {
  const scans = projects.map(p => scan(root, p));
  const groups = scans.map(s => s.summary);
  const selected = scans.flatMap(s => s.selected);
  const records = verifySample(selected, require('./natural.json'));
  const totals = { slug: '合计' };
  for (const key of Object.keys(groups[0])) if (key !== 'slug') totals[key] = add(groups, key);
  const inputs = createHash('sha256').update(scans.map(s => s.inputs).join('\n')).digest('hex');
  return { groups, totals, inputs, records };
}

function link(p, commit, file, line) {
  const name = file.split('/').map(encodeURIComponent).join('/');
  return '[L' + line + '](https://github.com/' + p.repo + '/blob/' + commit + '/' + name + '?plain=1#L' + line + ')';
}

function markdown({ groups, totals, inputs, records }) {
  const count = key => records.filter(r => r.verdict === key).length;
  const pages = new Set(records.map(r => r.slug + '/' + r.file)).size;
  const row = (...items) => '| ' + items.join(' | ') + ' |';
  const out = [
    '# 真实版本变更的译文定位抽查 · Historical revisions', '',
    '在 VitePress、Vue Router 和 Apache APISIX 的两次快照之间，' + totals.changed + ' 对页面的英文内容发生变化。' +
    '**' + totals.modified + ' 个修改块中，2.0.0 给出旧译文行号的有 ' + totals.oldLocated + ' 个，6.0.0 有 ' + totals.located +
    ' 个。** 3.0 到 6.0 在这组修改块上的覆盖及抽样位置相同。这里只统计是否返回行号，行号是否正确另行抽查。', '',
    '## 定位覆盖', '',
    '| 项目 | 两版共有页 | 英文有改动 | 修改块 | 2.0 定位 | 6.0 定位 | 6.0 无定位 | 6.0 可拟稿 | 6.0 只读定位 |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |'];
  for (const g of [...groups, totals]) {
    out.push(row(g.slug, g.pages, g.changed, g.modified, g.oldLocated, g.located, g.unlocated, g.eligible, g.readonly));
  }
  out.push('',
    '按相同英文路径和两侧英文行号核对，两版识别到的修改块相同。表中只统计 modified，未计新增和删除。旧中文始终来自较早的快照。译文行号指向块的第一行，代码围栏、列表或整张表都可能构成一个块。', '',
    '## 抽查结果', '',
    '从 ' + totals.readonly + ' 个已定位且只读的修改块中，每个项目固定抽 ' + perProject + ' 个，共 ' + records.length + ' 个，覆盖 ' + pages +
    ' 个文件。**AI 逐条比对后的判定为 ' + count('correct') + ' 个正确、' + count('wrong') + ' 个错位、' + count('uncertain') +
    ' 个证据不足。** 尚无独立人工标注。脚本只复现抽样并检查行号、定位方式和已保存的评语，不会自动判定语义对应关系。', '',
    '判定依据是旧英文与旧中文是否属于同一内容块，同时对照新版英文确认改动对象。明确属于别处的记错位，存在一对多等歧义时保留为证据不足。定位正确仍可能存在漏译。APISIX 的插件属性表就缺少新版改动涉及的两行。', '',
    '每个链接都固定到对应提交的 Markdown 源文件。旧英、新英、旧中三列均为块首行。方式为引擎报告的定位线索。');
  for (const p of projects) {
    out.push('', '### ' + p.repo, '',
      '| 文件 | 旧英 | 新英 | 旧中 | 方式 | 判定 | 核对依据 |', '| --- | --- | --- | --- | --- | --- | --- |');
    for (const r of records.filter(r => r.slug === p.slug)) {
      out.push(row(r.file.slice(p.src.length + 1), link(p, p.priorCommit, r.file, r.beforeLine),
        link(p, p.commit, r.file, r.sourceLine), link(p, p.priorCommit, r.target, r.targetLine),
        r.method, verdicts[r.verdict], r.note));
    }
  }
  out.push('', '## 复现抽样', '',
    '1. 依据 [projects.json](projects.json) 准备三个项目各自的两次快照，目录名分别为 slug 和 prior。以 [field.js](field.js) 匹配英中路径，只保留两次都有同一配对路径的页面。读取旧英文、新英文和旧中文，去掉开头 BOM 并统一换行。',
    '2. 对原文发生变化的页面运行 [delta.plan](../src/delta.js)。从修改块中筛出 targetLine 非空且 eligible 为假的候选。不按文本难度、方法、行号相同与否或最终判定挑选。',
    '3. 按 slug、仓库根相对英文路径、旧英文行号、新英文行号的顺序，将各值以一个 NUL 字符连接。行号从 1 开始，使用十进制数字。将 UTF-8 字节的 SHA-256 十六进制字符串按升序排列，每个项目取前 ' + perProject + ' 项。保留同一文件的不同修改块。',
    '4. 与 [natural.json](natural.json) 逐项核对路径、三个行号与定位方式，然后附上已保存的 AI 判定及依据。输入摘要覆盖仓库版本、路径和归一化后的三份文本。', '',
    '从 DocPair 根目录运行，TREES 为六个快照目录的共同父目录。默认输出本页，--json 输出统计与抽样明细，--check 核对已发布的报告。命令仅在本地读取文件。', '',
    '~~~sh', 'node eval/natural.js TREES', 'node eval/natural.js TREES --json', 'node eval/natural.js TREES --check', '~~~', '',
    '输入 SHA-256 为 `' + inputs + '`。', '',
    '2.0.0 列是归档引擎在同一组输入上的实测记录，当前脚本只重跑 6.0.0。复核旧值时，可在 2.0.0 代码中用同样的文件对和三份输入调用 plan，统计 kind 为 modified 且 targetLine 非空的块。旧版 src/delta.js 文件的 SHA-256 为 `41190ceaa580308238b53c3a2d9dc850f113279083959e935f7ac241981aca0e`。', '',
    '## 如何理解结果', '',
    '三个项目的样本量相同，候选总数不同。同一文件可贡献多条，且代码、表格和链接等技术标记有助定位。抽查排除了未定位和可拟稿项，无法判断多少未定位块确有对应译文，也不能据此估计所有行号的正确率、译文质量或自动写入安全性。更多受控对照见[增量定位实验](locations.md)。', '',
    'Coverage counts modified blocks with a reported target line on real historical snapshots. AI reviewed eight read-only locations per repository against both English versions and the old Chinese translation. There was no independent human labeling. The sample excludes unlocated and draftable changes. The links point to pinned source lines. The offline replay validates coordinates and reuses stored verdicts.', '');
  return out.join('\n');
}

module.exports = { rank, scan, verifySample, run, markdown };
if (require.main === module) {
  try {
    const [root, flag, ...extra] = process.argv.slice(2);
    if (!root || root.startsWith('--') || extra.length || flag && !['--json', '--check'].includes(flag)) {
      throw Error('Usage: node eval/natural.js TREES [--json | --check]');
    }
    const result = run(root);
    if (flag === '--json') console.log(JSON.stringify(result, null, 2));
    else if (flag === '--check') {
      const stored = fs.readFileSync(path.join(__dirname, 'natural.md'), 'utf8').replace(/\r\n/g, '\n');
      if (stored !== markdown(result)) {
        console.error('Snapshot, coverage or stored review changed.');
        process.exitCode = 1;
      } else console.log('Reproduced ' + result.records.length + ' read-only locations and coverage for ' + result.totals.modified + ' changes.');
    } else process.stdout.write(markdown(result));
  } catch (err) {
    console.error(err.code ? 'Unable to read the requested files. Check the pinned snapshots.' : err.message);
    process.exitCode = 2;
  }
}
