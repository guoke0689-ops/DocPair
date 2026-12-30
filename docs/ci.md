# 在已有文档库中接入 DocPair

仓库里已有漏译时，可以把当前问题保存为**基线**。以后每次提交仍检查全部文档，但只用新增问题决定是否通过。以下命令在 DocPair 根目录执行，需要 Node.js 18 或更高版本。示例使用随项目提供的 `examples/en` 和 `examples/zh-CN`，接入时请换成自己的原文和译文路径。

## 1. 建立并复核第一份基线

以下示例适用于 Bash。它把完整报告写到临时文件，防止参数错误或读写失败时覆盖已有基线。

```bash
(
  set -eu
  tmp=$(mktemp ./docpair-report.XXXXXX)
  trap 'rm -f "$tmp"' EXIT
  status=0
  node bin/docpair.js examples/en examples/zh-CN --json > "$tmp" || status=$?
  if [ "$status" -gt 1 ]
  then
    exit "$status"
  fi
  mv "$tmp" docpair-candidate.json
)
```

示例应报告 3 个错误、1 个警告，检查命令返回 1。只有确认 `docpair-candidate.json` 中的问题都可以暂时保留后，才将它改名为 `docpair-baseline.json` 并一起提交评审。首次接入可执行以下命令，已有同名文件时先核对差异。

```bash
mv -i docpair-candidate.json docpair-baseline.json
node bin/docpair.js examples/en examples/zh-CN --fail-on-new docpair-baseline.json --strict
```

如果示例未变，第二条命令的退出码应为 0，汇总仍显示原来的 3 个错误和 1 个警告。需要检查中译英时，交换输入顺序并在创建基线和后续检查时都加上 `--from zh`。每个方向单独保存一份基线。

## 2. 在 GitHub Actions 中标注新增问题

把这一步放在检出仓库、配置好 Node.js 之后。示例假设命令从仓库根目录运行，且基线已随代码提交。若 DocPair 放在子目录，请调整脚本路径，并保持生成基线与执行检查时的工作目录一致。

```yaml
- name: Check new translation issues
  run: >-
    node bin/docpair.js examples/en examples/zh-CN
    --format github --fail-on-new docpair-baseline.json --strict
```

该步骤直接向日志写入 GitHub Actions 的 `::error` 和 `::warning` 注释，无需令牌或写入权限。有对应译文行时标在译文上，缺少章节时标在原文标题上。缺文件或多文件时标在现有文件的第 1 行。路径相对于 `GITHUB_WORKSPACE`，本地默认相对于当前目录。注释含路径、行号和规则名，省略标题、正文和证据。不要在检查步骤末尾加 `|| true`。

| 退出码 | 未使用基线 | 使用 `--fail-on-new` |
| --- | --- | --- |
| 0 | 没有需要拦截的问题 | 没有需要拦截的新增问题 |
| 1 | 有错误，或严格模式下有警告 | 有新增错误，或严格模式下有新增警告 |
| 2 | 参数或文件读写失败 | 也包括基线缺失、无效、路径或方向不符 |

`--strict` 只改变退出码。警告仍标为警告。若希望显示并拦截所有问题，去掉 `--fail-on-new` 及其路径。

## 3. 读报告和更新基线

- `--json` 与 `--format json` 等效。顶层 `files`、`paired`、`errors`、`warnings`、`issues` 始终覆盖当前全量结果。使用基线时，另有 `newErrors`、`newWarnings`、`newIssues`。文本和 GitHub 注释只列新增项，并保留全量统计。
- `context` 记录语言方向、文件或目录模式，以及相对于运行目录的两侧路径。旧版基线没有这些字段时，命令行会提示手工确认。单文件的 `issues[].file` 取原文文件名，实际译文路径见 `context.target`。
- 同一问题按区分大小写的相对路径、规则、级别、两侧标题和可选证据匹配。行号变化不影响结果。每个旧记录最多匹配一次，例如原来有两处相同警告，现在有三处，会新增一处。标题改名或证据改变也可能产生新增项。
- 同一标题下的两处问题如果没有不同的证据，工具可能无法分辨它们。修复旧问题后，建议及时复核、缩减基线，否则以后同类问题重新出现时可能被忽略。更新时应检查完整的 `issues`，避免自动把新问题加入基线。

JSON 含路径、标题及可能出现的命令片段、链接或数值。提交前请检查敏感信息。公开日志优先使用 `--format github`。

## 4. 在其他仓库使用本地 Action

把解压后的 DocPair 项目放到目标仓库的 `tools/docpair/` 并提交。确认 `tools/docpair/action.yml`、`tools/docpair/bin/` 和 `tools/docpair/src/` 都在检出后的工作区里。网页单文件不含命令行工具。以下步骤放在已有工作流的检出步骤之后，可替代第 2 节的命令行步骤。

```yaml
- name: Check translated documentation
  uses: ./tools/docpair
  with:
    source: docs/en
    target: docs/zh-CN
    from: en
    strict: 'true'
    # baseline: docpair-baseline.json
```

如果就在 DocPair 自身仓库里验证，使用根目录的 Action。

```yaml
- name: Check DocPair guides
  uses: ./
  with:
    source: README.md
    target: README.zh-CN.md
    strict: 'true'
```

- 单项目模式下 `source` 和 `target` 必填，分别指向原文和译文。两者须同时为目录或同时为文件。所有路径以检出的仓库根目录为起点，使用 `/`，不能含 `..` 路径段、绝对路径或符号链接。
- `from` 和 `to` 支持 `en`、`zh`、`fr`、`de`、`ja`、`es`。默认英译中。中译英可只设置 `from: zh`。其他原文语言需指定 `to`。可用 `glossary` 指定术语表 JSON 路径。`strict` 可选 `'false'`（默认）或 `'true'`。Action 固定输出 GitHub 注释。
- `baseline` 默认留空。先按第 1 节生成并复核报告，再取消上面示例中的注释。生成报告时请在目标仓库根目录运行 `node tools/docpair/bin/docpair.js docs/en docs/zh-CN --json` 并按第 1 节保存输出。

Action 使用运行器提供的 Node.js 24，无需另装 npm 依赖或提供令牌。建议用 `pull_request` 事件和 `contents: read` 权限。评审时请检查本地 Action、脚本及基线的变更，避免用未经复核的新基线放行问题。

## 5. 在 PR 中跟踪原文变动

先按照[同步检查指南](sync.md)在已审核的版本上建立快照。对于单对文档，在第 4 节示例的 `with` 中增加 `snapshot: reviewed.json`。如果要一次检查多个语言方向，用以下步骤替换单项目步骤。这里假设已检出项目配置与审核快照。

```yaml
- name: Review translation changes
  uses: ./tools/docpair
  with:
    config: projects.json
    snapshot: reviewed.json
    strict: 'false'
```

使用 `config` 时，把 `source`、`target`、`from`、`to`、`glossary` 和 `baseline` 分别设在各项目内。配置路径和项目路径都以工作区根目录为起点。`snapshot` 可省略，此时只检查当前文件。静态问题基线仍生效。

Action 把汇总追加到 GitHub Actions 的任务摘要，按项目列出错误、待复核数及文件同步状态，再按规则汇总修复方向。文件注释用于定位，摘要省略路径、标题、正文和证据。没有写权限时也可查看这些结果，工具不会向 PR 发布评论。

审核者先处理 `source-stale`，再核对 `both-changed`。前者默认拦截，后者只在严格模式下拦截。确认改动完整后，随同译文提交审核过的快照差异。对允许外部贡献的项目，建议让维护者单独复核基线、快照和工作流文件，避免未审改动直接消除警告。
