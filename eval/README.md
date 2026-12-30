# DocPair 6.0.0 · 复现离线评测

从项目根目录运行，使用 Node.js 18 或以上版本。内置合成样本无需下载，不访问网络，也不读取 API 密钥。

```sh
node eval/run.js
node eval/run.js --json
node eval/run.js --check
```

[各版本与逐例结果](results.md) · [公开项目复现命令](reproduce.md) · [可选的模型对比方案](../docs/model-eval.md)

## 如何读这些结果

| 实验 | 6.0.0 的观察 | 范围与限制 |
| --- | --- | --- |
| [合成回归](results.md) | 开发组 16 对、挑战组 48 对均与标签一致 | 两组在开发时均已可见。任何一条提示都算整对命中，不能证明具体规则与位置正确。 |
| [原始文档](field-summary.json) | 12 个项目、778 对英中文档中，345 对产生 1,174 条提示 | 含 233 条错误级、941 条警告级提示。5.0 在同批输入上有 1,367 条。未全面标注，提示减少不等于误报等量减少。 |
| [技术标记](mutations.md) | 在固定 1,377 次改动中检出 1,366 次，992 次格式对照没有新增提示 | 要求新增提示的规则、原文行、证据三项匹配。另见[原始页面抽查](../docs/markers.md)。 |
| [整段删除](omissions.md) | 980/1,006 次在原文行新增有效提示，其中 598 次明确报缺段。258 次合段对照无新增缺段提示 | 参照段带唯一标记。另测无标记合成正文，定位正确 138/144。两组判分方法不同，均用于开发。 |
| [受控修改](locations.md) | 原译组精确定位 999/1,006，另有 7 次未定位，错位 0 次 | 评估位置。定位正确仍需复核修改建议。 |
| [受控新增](insertions.md) | 无方向词、无版本号的中性句开发组命中 846/1,006 | 中性句由实验构造，参照段本身仍有技术标记。 |
| [无标记连续正文](plain.md) | 轻量版主组 24/48，扩展组 2/12 | 抽掉中间译文再定位。参考位置由 AI 对读，窗口可能重叠。应区分先冻结的组与已见开发样本。 |
| [双向自拟样本](independent.md) | 历史对照保留 4.0 与 5.0 的 24 组双向样本，每个方向各测 6 种变体 | 同一句话在两个方向重复使用，主要增益来自额外译注。 |
| [历史修改](natural.md)和[历史新增](additions.md) | 历史修改中 129/151 个块得到旧译文行号。新增的 919 个块中，120 个得到位置，共 25 处只读插入点 | 三个项目各取两次快照。给出行号与行号正确须分开统计。 |

这些实验的单位分别包括文档对、标记、段落、修改块和插入点。请按各报告的分母解读，避免合并成一个总准确率。真实文档背景下的人工改动也不能衡量自然错误率或项目采用情况。

## 本地语义定位

[跨领域试验](domains.md)的[存档](domain-results.json)包含 1,248 次试验，比较 5.0、6.0 轻量规则与本地模型增强结果。下表只看缺少中段且无额外译注的情形。每个分数的分母包括没有返回位置的样本。

| 分组 | 5.0 | 6.0 轻量 | 6.0 本地增强 |
| --- | ---: | ---: | ---: |
| 真实连续正文主组 | 24/48 | 24/48 | 39/48 |
| 真实连续正文扩展组 | 2/12 | 2/12 | 7/12 |
| 软件领域合成组 | 46/48 | 46/48 | 47/48 |
| 其他领域合成组 | 0/36 | 0/36 | 30/36 |
| 另行冻结的非软件样本 | 0/40 | 0/40 | 38/40 |
| 12 个项目各取一页的迁移组 | 18/24 | 18/24 | 17/24 |

迁移组少命中 1 次。另行冻结的非软件样本在 160 次已有译文的对照中，增强版仍给出 3 个插入点，均未开放拟稿。双向试验重复使用原句，变体也复用上下文，不能把 1,248 次试验视为独立文档。标注与抽查没有经过独立人工验证。

[历史回放](local-history.json)覆盖 63 个变更页面，本地模型候选数为 0，增强结果与轻量规则一致。历史新增定位的提升来自[边界规则](history-v6.md)。模型只在本机运行，资源与限制见[本地模型说明](../docs/local.md)。

## 合成回归的判分

[开发组](pairs.json)有 16 对。[挑战组](holdout.json)有 12 类，每类在英译中和中译英方向各有一对需复核样本与一对无需复核样本，共 48 对。样本由 AI 辅助构造，没有独立人工准确率研究。等值换算、合理改写和独立主题重排允许通过。丢失要求、命令或链接目标，以及数值错误，应提示复核。

6.0 的挑战组中，需复核的 24 对均触发提示，另 24 对均未触发。与 5.0 相同。开发时已查看过方位颠倒、短标题合并和明确引用标牌原文等已知案例。结果只适用于这组公开的回归用例，无法推算六种语言的总体表现。

The unit is a document pair. Any finding counts as a positive. Precision is TP / (TP + FP). Recall is TP / (TP + FN). A correct verdict alone leaves the rule, evidence and location unverified. Both synthetic sets are public development data.

[The archived 0.1.0 predictions](baseline-0.1.0.json) contain issue codes by case ID. To recreate them, run that release’s `check(source, target, {sourceLang})` on both JSON arrays. Keep the labels fixed. Use `node eval/run.js --markdown` to inspect the current report before updating any archive.

## Data handling

Field experiments require separate snapshots. See [reproduction steps](reproduce.md) for local archives, optional downloads, historical engines and Git patch replay. The offline checks run locally and read upstream documents as text. The [optional model evaluation](../docs/model-eval.md) uses the pinned synthetic challenge set and requires explicit authorization for live requests. Ordinary tests and CI make no paid requests.
