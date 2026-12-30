# 三段式开发文档的新增定位对照

在 96 次真正缺少中段的试验中，4.0 有 47 次定位正确，5.0 有 92 次。**提升主要来自译文开头多了一条译者注的情况。** 无译注时，5.0 比 4.0 少定位了 1 次。另有 192 次中段已译，4.0 错误允许重复拟稿 47 次，5.0 没有允许重复拟稿。5.0 在本组所有试验中均只给出复核信息，没有开放拟稿。

## 六种变体

[脚本与题目](independent.js)中有 24 组自拟双语开发文档，涵盖构建、部署、教程、排障等场景。每组在英译中、中译英两个方向各跑 6 次。旧原文只含首段和末段，新原文增加中段。没有标题、数字、显式锚点或行内代码。每次只改变提供给引擎的译文版本。

| 译文状态 | 次数 | 精确命中 4.0 → 5.0 | 未定 4.0 → 5.0 | 错给插入点 4.0 → 5.0 | 允许拟稿 4.0 → 5.0 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 中段缺失 | 48 | 47 → 46 | 1 → 2 | 0 → 0 | 47 → 0 |
| 中段缺失，文首多译者注 | 48 | 0 → 46 | 48 → 2 | 0 → 0 | 0 → 0 |
| 中段与首段合译 | 48 | 0 → 13 | 48 → 35 | 0 → 0 | 0 → 0 |
| 中段与末段合译 | 48 | 0 → 13 | 48 → 35 | 0 → 0 | 0 → 0 |
| 中段已译，末段缺失 | 48 | 0 → 14 | 1 → 34 | 47 → 0 | 47 → 0 |
| 三段均已译 | 48 | 0 → 13 | 48 → 35 | 0 → 0 | 0 → 0 |

- **中段缺失**时，指向首段之后或末段之前都算命中，必须行号和方向同时正确。5.0 在英译中命中 48/48，中译英命中 44/48，另有 4 次未定位。
- **中段已译**时，只有 `existing` 明确指向含有中段译文的那一行才算命中。5.0 命中 53/192，另有 139 次未定。未给出插入点能减少重复写入风险，无法证明已经找到译文。两版均未返回范围提示。
- **允许拟稿**按 `eligible` 统计。中段已译时的任何插入点都算错误，获得拟稿资格时另计为错误放行。脚本只调用本地规划接口，未实际生成补丁。

## 复现与局限

题目和计分代码在首次比较运行前冻结。出题的 AI 助手曾在早前的代码审查中阅读引擎，拟题时没有重新查阅词表。样例是合成的，同一组三段反复变换，288 次运行并非 288 个独立样本。这里的合译直接连接原句并保留标点，未覆盖复杂改写。这些结果不能据以推断新项目的准确率。

在仓库根目录执行。将示例中的路径替换为 4.0.0 的原版 `src/delta.js`。脚本校验旧版源码和题目哈希。`--check` 对比完整的[逐例结果](independent.json)。省略该参数会输出本次 JSON。

~~~sh
node eval/independent.js --fingerprint
node eval/independent.js ../DocPair-4/src/delta.js --check
~~~

全部变体输入的 SHA-256 为 `b27dde6af9b1dbc2c4bbaf7844b940313f9d42380b9c0ba0360b371537463bcb`。

**English summary.** Correct insertion points rose from 47 to 92 across 96 gaps, with gains concentrated in documents containing a translator note. In 192 cases where the addition was already translated, incorrect draft permissions fell from 47 to zero. Version 5 located the existing translation in 53 cases and left 139 unresolved. All version 5 results here were read-only. The 24 synthetic bilingual examples were reused across directions and variants.
