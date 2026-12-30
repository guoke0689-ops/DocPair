# 段落增量同步 · Paragraph updates

从上次已审核的原文出发，对照新版原文和当前译文，找出需要翻译的段落。浏览器可离线检查和人工采纳。独立的 Node.js 命令默认只生成本地计划。**只有显式选择联网拟稿时，才会发送选中的新版原文片段。** 本工具不直接改写文件。

## 6.0 的跨领域定位

英语与中文之间更新单个正文段落时，可用[离线增强版](local.md)同时比较两个邻段与新增内容。只读证据显示旧原文行、译文行和相似度。对于成组增加的示例、改名章节和接口路径，轻量引擎会核对三个版本中的共同边界。参见[历史案例](../eval/history-v6.md)。

## 轻量版的无标记定位

点击“语义示例”。第一条新增内容没有数字、链接和代码。译文多了一段引言，照搬旧原文行号会跳错地方。定位依据列出了两组对应关系。

| 旧原文 | 现译 | 匹配依据 |
| --- | --- | --- |
| 第 5 行 | 第 7 行 | 备份、数据库 |
| 第 7 行 | 第 9 行 | 重启、服务器 |

点击“译文 L9 前”，检查是否应在重启之前补上校验步骤。再看第二条，保存配置文件已经并入第 13 行，适合核对已有译文。两个结果都不会加入补丁。

这项功能仅适用于英语和中文之间的双向比较。它在本地按常见操作、对象、同义表达和否定词查找段落，没有加载语言模型。匹配时对常见词降低权重，要求首选位置与次选位置有明显差异。单段的证据不足时，再用开发文档词表联合比较相邻两段，并核对段落长度、句数和其他候选位置。对没有标记的段间空隙，必须分别找到两侧参照。章节边界只有单侧参照时还要核对段落结构。出现多处同分、顺序颠倒、额外句子或反向动作时，可能给出范围或放弃定位。

`location.evidence` 列出 `sourceLine`、`targetLine`、`via` 和 `terms`。插入参考中的原文行来自旧版，已有内容或冲突提示中的原文行来自新版。`terms` 使用词表的代表词，实际措辞可能不同。`conflict` 表示发现反向动作或否定含义。词表无法覆盖所有领域，合译、积极与消极条件并存等情况仍需逐句核对。参见[无标记正文实验](../eval/plain.md)。

## 新增定位的其他示例

选择“新增示例”。在“只看新增”中，四类结果按新增块计数，包括标题、列表和代码。多块可以共用一个插入点。下列三种位置均可点击查看，缺少足够线索时归入“待定位”。

- **插入点**　由明确的前后关系标明参照行。示例中第 7 行前漏了 `checksum` 校验步骤。采纳后只有这一段进入补丁。
- **复核范围**　示例中章节改名和改写都落在第 9–11 行。点击行号即可选中整段旧译。请对照重写，避免直接追加。
- **疑似已有**　示例中第 17 行已经包含 `dry-run`。匹配标记只提示可能重复，仍需阅读完整句意。

### 修改段落的定位

在增量翻译页点击“错位示例”。译者注使两段译文都向后移动了两行。选择“已定位 · 只读”核对第 5 行，再切换至“可拟稿”查看第 9 行。点击译文行号可选中对应文本。“未定位”需要手工查找。插入提示中的“之前”和“之后”只提供参照，一组新增内容可能共用一个位置。

浏览器导入增量拟稿报告要求 alignmentVersion 为 6，并重新核对语言、输入摘要、选定段落和行号。升级前的报告请保留作人工参考，先用当前版本重跑本地预演。重新请求付费拟稿前请单独确认预算。

## 1. 先看示例

需要 Node.js 18 或更新版本，无需安装依赖。请在 DocPair 根目录运行。

```sh
node bin/delta.js examples/delta/before.en.md examples/delta/after.en.md examples/delta/current.zh.md --from en --to zh
```

三个文件必须依次为[上次原文](../examples/delta/before.en.md)、[新版原文](../examples/delta/after.en.md)、[当前译文](../examples/delta/current.zh.md)。可选 `en`、`zh`、`ja`、`fr`、`es`、`de`，两种语言须不同。输入支持 UTF-8 的 `.md`、`.mdx`、`.markdown` 普通文件，每份最多 1 MiB，不能使用符号链接。

| 编号 | 变化 | 复核动作 |
| --- | --- | --- |
| d1 | 链接失效时间从 24 改为 48 小时 | 核对译文第 3 行，替换这一段 |
| d2 | 增加只有项目所有者才能重新生成链接的条件 | 在译文第 7 行后新增一段，保留原有下载说明 |
| d3 | 删去了归档记录的说明 | 请人工判断是否删除，工具始终保留现译 |

另有一段原文未变。预演结果为 `requests: 0`，`suggestions` 为空。示例的[两条手写建议](../examples/delta/suggestions.json)可用于本地演示，不代表模型输出。

**在网页里操作**　打开首页的「增量翻译」，示例已自动比较。逐条点「采纳此段」，向下查看差异。可下载译文或导出补丁。修改建议后需重新采纳。译文的路径应相对于 Git 仓库根目录。请检查文件名、差异和上下文后先运行 `git apply --check docpair.patch`。

使用自己的文件时，依次选择三个 Markdown 文件，核对语言，点击「比较版本」。可直接手写单行建议，或用「导入拟稿 JSON」读取下文成功联网拟稿后的结果。网页以本地三份输入重新建立计划，核对摘要、语言、标记和编号，不会信任报告内的文件路径或段落偏移量。编辑原文或译文会清空建议和采纳记录，操作前先保存所需结果。

## 2. 理解匹配边界

- 使用空行划分段落。先用 Markdown 的井号标题和稳定锚点匹配章节，再按未变化的段落对应前后版本。建议两种语言都保留同一组唯一锚点，如 `## Access {#access}` 和 `## 访问权限 {#access}`。
- 稳定章节内，旧原文和现译段数一致时按段落位置对应。针对相邻的多段改写，工具尝试用足够相似且无竞争的段落分开处理。无法分辨时会要求人工复核。改名、新增或移除整个章节时，报告还会列出标题变化，计数可能包含标题。
- 已删除、段落移动、重复内容、段数不符、代码块、列表、复杂标记及多行文本可能只供复核。若现译已出现新原文的数字或标记，且不再匹配旧原文，也会暂停拟稿。**段数相同不能证明旧译文尚未更新。** 请先读原文差异，再决定是否替换。
- **先看位置，再看是否允许拟稿。** 每项变化的 `location` 可以是 `null`，也可以是只读对象，如 `{"line":57,"method":"literal","confidence":"high"}`。`line` 与 `targetLine` 一致，从 1 开始计数。新增段落要结合定位方式和方向判断该行的作用。
- 只有 `eligible: true` 的变化能提交单行建议。只读线索的 `start`、`end`、`placement` 均为 `null`。允许拟稿时，`start`、`end` 是规范化译文中的 UTF-16 偏移量，左闭右开。空白分隔符由 `placement` 和应用函数统一处理。
- 本地 JSON 含文档片段与标题。请妥善保存，不要把涉及私有项目的报告附在公开 issue 中。

### 定位依据

| `method` | 如何找到译文 |
| --- | --- |
| `anchor` | 章节锚点匹配，包括与英文标题对应的显式锚点 |
| `structure` | 章节层级、段落顺序、段数和内容类型相符 |
| `literal` | 行内代码、占位符、带单位的数值组合，或页面中唯一的链接、表格字段等 |
| `exact` | 旧原文整段仍原样出现在译文中，两侧都只出现一次 |
| `neighbors` | 与原文前后段落对应的两个位置之间只夹着一个同类型段落 |
| `position` | 沿用原有章节顺序、标题或插入参照行 |
| `insertion` | 既有章节内供人工检查的新增内容插入参考点 |
| `gap` | 插入点落在已对齐的段落之间或稳定锚点界定的边界 |
| `section` | 连续新增章节共享的起点，须核对是否实际为改名 |
| `relative` | 新句中出现指向前后段落的措辞，并在相邻段中找到唯一标记 |
| `embedding` | 两侧句向量支持同一相邻位置，证据中包含余弦相似度，仅供核对 |
| `history` | 跨版本的代码、标题、路径或其他边界能在旧译文找到共同参照，仅供核对 |
| `semantic` | 根据相邻段落的双语概念对应关系定位，只读 |
| `context` | 相邻标记与新增概念的交叉检查支持该位置，只读 |
| `range` | 位于 `line` 到 `endLine` 的闭区间，仅用于查找旧译 |
| `existing` | 新内容的标记、链接或正文可能已在译文出现 |

`confidence` 的 `high` 和 `medium` 表示定位证据的强弱。它们没有经过概率校准，也不能判断译文是否过时。表格字段或单个链接可以帮助找到要检查的段落，整张表和带链接的复杂段落仍需人工修改。

插入点使用 `location.side` 或允许拟稿项的 `placement` 说明方向。`before` 表示在参照行前，`after` 表示在参照行后。`empty` 对应空白内容。区间和疑似已有的结果不带插入方向。检查时请先判断译者是否已经合并了相邻段落。

跨章节定位会先比对前后两版的标题、父子关系及锚点，再核对译文的对应顺序。遇到章节重写、标题错位或新旧内容交叠时，区间可能很宽。方向词只作只读参考。译文有额外句子、标记移动或旧的位置与标记冲突时，会限制拟稿。两侧有可靠的旧段落、空隙完整且新标记有独立证据时，可为部分以前无法处理的单行新增提供拟稿选项。仅采纳通过复核的建议。无标记的意译仍可能被误判，请见[新增实验](../eval/insertions.md)和[历史位置](../eval/additions.md)。

对于标题跨语言、没有共同锚点且原有规则无法确认的位置，工具还会核对旧段落是否原样保留，或旧标记组合是否唯一且随原文更新而变化。新增的拟稿机会要求有一致的结构或前后段落作证。只有段数一致、某个标记相同，或发现合并段落时，请人工判断。可用 `node eval/replay.js TREES` 对[固定快照](../eval/reproduce.md)进行离线回放，需已安装 Git。

## 3. 可选的付费拟稿

先用下列命令核对 `selectedIds`、`changes` 和 `referenceUsd`。未指定 `--ids` 时，默认选取最先符合条件的一批，最多 8 段，总计最多 3,000 个 UTF-16 代码单元。未入选的合格段数见 `remaining`。后续可通过 `--ids` 指定其余段落。输入变化后请重新生成计划，编号仅在本次计划中有意义。

```sh
node bin/delta.js examples/delta/before.en.md examples/delta/after.en.md examples/delta/current.zh.md --ids d1,d2
```

**下一条命令会联网，可能产生费用。** 仅在有权将选中段落发给 OpenAI、确认 API 项目归属和计费后运行。在受信任的环境中设置 `OPENAI_API_KEY`，不要把密钥写进命令、文档或版本库。请确认输出文件名未被占用。

```sh
node bin/delta.js examples/delta/before.en.md examples/delta/after.en.md examples/delta/current.zh.md --from en --to zh --ids d1,d2 --live --max-usd 0.05 > delta-drafts.json
```

一次最多发出一条 [Responses API](https://developers.openai.com/api/reference/resources/responses/methods/create) 请求。文档数据限于所选 ID、新版原文片段、语言方向，另附固定翻译提示及输出格式。旧原文、当前译文、文件名和未变化段落留在本地。不启用工具，使用 `store: false`，拒绝重定向，无自动重试。即使关闭响应存储也会发生外部传输。常见密钥检查不能发现所有敏感内容。

固定使用 [GPT-5.4 mini](https://developers.openai.com/api/docs/models/gpt-5.4-mini) 的 `gpt-5.4-mini-2026-03-17` 快照，参考标准价每百万输入 0.75 美元、输出 4.50 美元。发送前按序列化请求字节数加 1,024 估计输入，预留 3,500 个输出 token。估算超过 `--max-usd` 时阻止请求。实际收费以 API 账单为准，本地预算无法强制限制平台账单。

成功退出码为 0。出现 `error` 时退出码为 2，请勿导入结果。请求失败或缺少用量时，先查账单再决定是否重试。模型明确放弃的条目列在 `declined`，若返回 ID 错位、引入不安全标记或遗失数字，则整批建议作废。

## 4. 本地应用与测试

以下示例仅使用手写建议，先采纳第一条并返回新字符串。实际集成时，应先核对语言及三份文档的 SHA-256，再用当前文本重新计算计划。哈希去除开头的 BOM，将换行规范化为 LF，不裁剪末尾空白。不要信任导入文件中的偏移量。

```js
const fs = require('node:fs');
const delta = require('./src/delta.js');
const read = name => fs.readFileSync('examples/delta/' + name, 'utf8');
const target = read('current.zh.md');
const plan = delta.plan(read('before.en.md'), read('after.en.md'), target);
const manual = JSON.parse(read('suggestions.json'));
const checked = delta.validateSuggestions(plan, manual);
if (!checked) throw new Error('建议无法验证');
const revised = delta.apply(target, plan, [checked[0]]);
console.log(revised);
```

建议必须是单行译文。工具逐项核对阿拉伯数字、紧邻的正负号和百分号、单反引号片段以及 `{name}`、`{{name}}` 形式的占位符，出现次数也须和新版原文一致。例如 `-5°C` 不能改成 `5°C` 或 `+5°C`。符号与数字间的空格也会保留，连字符连接的范围可能因本地化格式变化而需要人工处理。

对于可识别的时长、温度和存储容量等单位，工具会把数值与单位一起核对。例如 `10 seconds` 可以译成“10 秒”，译成“10 分钟”会被拦截。检查只覆盖部分写法，不做单位换算，也无法判断数字描述的是哪个对象。

以 `::: danger`、`!!!`、`???`、`===` 等容器和扩展标记或 MDX 的 `import`、`export` 开头的行留给人工复核。建议中也不能新增这些行首标记。请人工核对时态、否定、权限条件和术语。先预览差异，确认后再保存。重新加载 JSON 时必须重算计划。示例和定位回归可分别通过 `node test/delta.test.js` 和 `node test/delta-location.test.js` 离线复核。

**English quick guide.** Supply the last reviewed source, updated source and current translation in that order. Preview locally before selecting IDs. Only explicit live mode sends selected new source paragraphs for paid drafting. Check every proposal manually. Deleted content stays untouched. An eligible position does not establish that a translation is stale.
