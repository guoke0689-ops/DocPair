# 整段漏译实验 · Whole-paragraph omissions

**在 1,006 次带技术标记的删除试验中，6.0 有 980 次在对应原文行新增有效提示（97.4%），比 5.0 多 11 次，还有 26 次未命中。** 另外 258 次保留文字、只合并段落的对照，5.0 和 6.0 都未新增缺段提示。另设的无标记正文试验有 144 次删除，正确定位从 52 次增至 138 次。

两组均为开发回归测试。第一组来自 12 个公开项目，第二组复用 24 组合成文档，计分方法不同。开发时查看过错例，不能从这些结果推算未见文档的准确率。

## 带标记正文的删除与合译

| 项目 | 删除次数 | 2.0 命中 | 3.0 命中 | 4.0 命中 | 5.0 命中 | 6.0 命中 | 6.0 明确缺段 | 合译对照 | 6.0 合译新增缺段提示 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| vitepress164 | 81 | 79 | 80 | 80 | 81 | 81 | 60 | 13 | 0 |
| router | 63 | 60 | 62 | 62 | 63 | 63 | 43 | 12 | 0 |
| apisix | 234 | 195 | 204 | 211 | 221 | 223 | 154 | 78 | 0 |
| fastapi | 213 | 186 | 195 | 196 | 205 | 207 | 159 | 109 | 0 |
| pinia | 14 | 14 | 14 | 14 | 14 | 14 | 12 | 2 | 0 |
| tauri-docs | 51 | 50 | 50 | 50 | 50 | 51 | 34 | 25 | 0 |
| ant-design | 118 | 101 | 104 | 112 | 114 | 115 | 48 | 3 | 0 |
| ant-design-vue | 40 | 28 | 29 | 33 | 34 | 37 | 22 | 3 | 0 |
| ant-design-mobile | 65 | 60 | 60 | 63 | 63 | 64 | 40 | 10 | 0 |
| vant | 122 | 118 | 118 | 119 | 119 | 120 | 25 | 3 | 0 |
| arco-design-vue | 4 | 4 | 4 | 4 | 4 | 4 | 1 | 0 | 0 |
| tdesign-vue-next | 1 | 1 | 1 | 1 | 1 | 1 | 0 | 0 | 0 |
| 合计 | 1,006 | 896 | 921 | 945 | 969 | 980 | 598 | 258 | 0 |

1. 采用[定位实验](locations.md)的单行正文样本，排除表格块。每次从原始副本开始，清空一段中文，保留换行与英文原文。用同一引擎检查改动前后的文档，排除规则名、英文行号和证据字符串均相同的原有提示。
2. 对应英文行新增 `missing-paragraph`，或新增 `missing-literal`、`missing-link`、`number-mismatch` 且证据出现在被删行，均计为命中。同一段最多计一次。空章节等宽泛提示不单独计入。
3. 明确提示缺段的次数从 5.0 的 556 增至 598。其余命中来自[技术标记提示](../docs/markers.md)。逐项比对时，5.0 的 969 个命中都保留了。带有相同代码示例或表格的章节有时可以重新定位，重排、重复名称和跨章节合译仍可能漏检。
4. 合译对照选取符合条件的相邻中文段落，保留原句及标点，用一个空格替代段落分隔。只统计是否新增 `missing-paragraph`，不衡量其他规则的误报率。

## 无标记正文

使用[三段式双语样例](independent.js)的 24 组文档，双向各测 6 种变体。这里用完整的三段原文直接检查译文，不向引擎提供旧稿。仅统计 `missing-paragraph`。有缺段时必须只提示一次，且指向正确原文行。将提示指向错误段落、额外提示和漏报分开记录。

| 译文状态 | 试验数 | 命中 5.0 → 6.0 | 错行或多报 5.0 → 6.0 | 未提示 5.0 → 6.0 |
| --- | ---: | ---: | ---: | ---: |
| 中段缺失 | 48 | 10 → 48 | 33 → 0 | 5 → 0 |
| 中段缺失，开头多译者注 | 48 | 0 → 47 | 0 → 0 | 48 → 1 |
| 末段缺失，中段保留 | 48 | 42 → 43 | 1 → 0 | 5 → 5 |

另有中段并入首段、中段并入末段、三段完整各 48 次，两版均未触发缺段提示。合译直接连接原句，保留标点。未覆盖所有缩写和改写。相同题目也用于[增量定位试验](independent.md)，两项结果不能合并。

## 固定复核清单

以 [3.0 清单](inspections-v3.json)的 26 个位置为准。历史状态取自该清单、[4.0 清单](inspections-v4.json)和[5.0 清单](inspections-v5.json)里同一项目、文件、原文行、规则与判定的 `active` 字段。6.0 列由当前引擎重算。判定来自先前的 AI 复核。程序只确认是否仍触发。

| 复核类别 | 记录数 | 3.0 仍提示 | 4.0 仍提示 | 5.0 仍提示 | 6.0 仍提示 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 缺段规则 · 内容遗漏 | 11 | 11 | 11 | 11 | 11 |
| 缺段规则 · 部分差异 | 1 | 1 | 1 | 1 | 1 |
| 缺段规则 · 误报 | 10 | 3 | 0 | 0 | 0 |
| 标记规则 · 内容差异 | 2 | 2 | 2 | 2 | 2 |
| 标记规则 · 待核实 | 1 | 1 | 1 | 1 | 1 |
| 标记规则 · 误报 | 1 | 1 | 0 | 0 | 0 |

## 未改动文档上的提示变化

在[固定版本扫描](field.md)的 778 对原始文档上，缺段提示从 45 增至 51。按项目、路径与原文行对照，AI 复核了 8 个新增位置和 2 个消失的位置。

- APISIX 的 `authz-keycloak.md` 第 206、208 行提到单元测试链接及通过容器查看关联策略的步骤，对应译文中未找到。
- FastAPI 的 `deployment/manually.md` 第 73、77、99、119 行涉及默认附带的服务器、创建并激活虚拟环境、标准安装的依赖关系及启动命令的参数含义。中文出现了启动命令，但没有给出同等的参数说明。
- FastAPI 的 `python-types.md` 第 502 行和 `tutorial/schema-extra-example.md` 第 182 行分别说明未给出默认值的可选类型行为和参数改名。对应段落未找到这些细节。
- FastAPI 的 `tutorial/body-updates.md` 第 51、79 行不再触发。中文保留了对应的调用示例，方法名仍有版本差异，需要另外核查。

此次复核只覆盖发生变化的位置。缺段警告是复核入口，不能直接据此改动译文。具体规则见[离线复核说明](../docs/meaning.md)。

## 本地复跑

按[复现指南](reproduce.md)准备快照。在项目根目录运行以下命令，依次核对 [6.0 结果](omissions-v6.json)及五版原始文档指纹、复查 26 个固定位置、输出当前汇总。无标记对照可以单独运行，无需外部文档。

~~~sh
node eval/omissions.js "$TREES" --check
node eval/omissions.js "$TREES" --audit
node eval/omissions.js "$TREES"
node eval/omissions.js --plain
~~~

若另备有 DocPair 原版源码，可复跑 [2.0](omissions-v2.json)、[3.0](omissions-v3.json)、[4.0](omissions-v4.json) 和 [5.0](omissions-v5.json) 快照以及旧版无标记对照。将路径替换成对应版本的源码目录。[评测脚本](omissions.js)在加载旧版检查模块前会核对 SHA-256。上游 Markdown 仅按文本读取。

~~~sh
node eval/omissions.js "$TREES" --v2 ../DocPair-2/src | cmp eval/omissions-v2.json -
node eval/omissions.js "$TREES" --v3 ../DocPair-3/src | cmp eval/omissions-v3.json -
node eval/omissions.js "$TREES" --v4 ../DocPair-4/src | cmp eval/omissions-v4.json -
node eval/omissions.js "$TREES" --v5 ../DocPair-5/src | cmp eval/omissions-v5.json -
node eval/omissions.js --plain --v5 ../DocPair-5/src
~~~

**English summary.** In 1,006 controlled deletions, 980 produced a new finding at the expected source line, up from 969 in 5.0. Of those, 598 explicitly flagged a missing paragraph. None of the 258 merge controls triggered a new paragraph warning. A separate synthetic test of marker-free prose located 138 of 144 deletions, up from 52. Both sets informed development and cannot establish accuracy on unseen translations.
