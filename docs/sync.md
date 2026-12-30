# 一次检查多个项目的翻译进度

静态规则可以发现漏掉的标题，却很难识别一句话的改写。DocPair 可记录上次审核时原文与译文的内容摘要。下次检查时，若原文内容发生变化、译文仍与上次相同，就把该文件交给译者复核。工具只读本地文件，不拉取仓库、不调用模型、不写回文档。

## 1. 用两个示例项目试跑

从 DocPair 根目录运行，需要 Node.js 18 或更高版本。

```sh
node bin/sync.js check --config examples/sync/projects.json --snapshot examples/sync/reviewed.json
node bin/sync.js check --config examples/sync/projects.json --snapshot examples/sync/reviewed.json --json > sync-report.json
```

两条命令都会返回 **1**，这是有意保留问题的合成示例。可以直接把 [示例报告](../examples/sync/report.json) 导入网页。当前有 7 个相对路径，其中 6 份原文、5 对文件。另有 1 对文件已从双方删除。

| 项目 | 诊断 | 建议操作 |
| --- | --- | --- |
| guide | `export.md` 缺译文 | 新建对应译文 |
| guide | `start.md` 原文新增了保存设置的步骤 | 核对并补译该步骤 |
| sdk | `usage.md` 原文与译文都修改过 | 确认目录选择步骤已翻译，再通过审核 |
| sdk | `old.md` 只有译文 | 确认旧版页面是否仍要保留 |

## 2. 保存第一次人工审核的结果

单对文档可以直接传两个文件或两个目录。以下示例使用项目随附的已配对文件。

```sh
node bin/sync.js snapshot examples/sync/guide/en/quick.md examples/sync/guide/zh-CN/quick.md > candidate.json
node bin/sync.js check examples/sync/guide/en/quick.md examples/sync/guide/zh-CN/quick.md --snapshot candidate.json --strict
```

先复核当前两侧文档，再把 `candidate.json` 作为审核记录保存到版本库。另有一份可供对照的 [已审核快照](../examples/sync/quick-reviewed.json)。快照记录每个相对路径的两份 SHA-256，文件不存在时该侧为 `null`。哈希在去掉 UTF-8 BOM、将换行统一成 LF 后计算。其余空白、注释、代码块和文件末尾换行的变化也会改变哈希。

每次提交使用上次已审核的快照检查。需要更新快照时，**先写新的候选文件**，确认命令返回 0，再将新旧 JSON 的差异与实际修改逐项对照。只替换已审核文件的记录，或等整批通过后再整体更新。持续集成不应自动把本次输出覆盖到审核记录，否则尚未翻译的变动也可能被标记为已确认。

## 3. 配置多个目录或多个仓库

先把所需仓库检出到同一父目录下。从该目录运行命令。假设有 `DocPair/`、`guide/` 和 `sdk/` 三个目录，把以下内容保存到父目录的 `projects.json`，然后按实际路径和方向调整。

```json
{
  "projects": [
    { "name": "guide", "source": "guide/docs/en", "target": "guide/docs/zh-CN" },
    { "name": "sdk", "source": "sdk/README.ja.md", "target": "sdk/README.en.md", "from": "ja", "to": "en" }
  ]
}
```

```sh
node DocPair/bin/sync.js snapshot --config projects.json > candidate.json
node DocPair/bin/sync.js check --config projects.json --snapshot candidate.json --format json > sync-report.json
```

- 路径均相对于命令的**工作目录**。使用 `/` 分隔，不能使用绝对路径、`..` 路径段或符号链接。每个项目的输入类型要相同。目录按区分大小写的相对路径配对，读取 `.md`、`.mdx` 和 `.markdown`，跳过 `.git`、`node_modules` 和符号链接。
- 每份配置支持 1 到 500 个项目。项目名必须唯一，最多 80 个字符，以字母、汉字或数字开头，可以包含空格、连字符、下划线和英文句点。相同文件在不同项目里各计一次。项目顺序可调整，项目集合、名称、路径、输入类型或语言方向变化后需重新核对快照。
- `from` 和 `to` 可选 `en`、`zh`、`fr`、`de`、`ja`、`es`，两者必须不同。默认英译中。以中文为原文时默认译成英文。其他原文语言要显式写出目标语言。
- 可给项目增加 `glossary` 术语表路径和 `baseline` 静态问题基线路径。单项目模式对应 `--glossary` 和 `--fail-on-new`。基线由原命令 `node bin/docpair.js 原文 译文 --json` 生成，需使用相同工作目录和语言方向。基线只过滤已有静态问题，不能抵消未同步或双侧变更提示。详见 [CI 接入](ci.md)。

## 4. 读懂状态和退出码

| 状态 | 含义 | 对检查的影响 |
| --- | --- | --- |
| `untracked` | 已配对，本次未提供快照 | 仅按静态规则检查 |
| `unchanged` | 与审核快照一致 | 不另加提示 |
| `added` | 新增配对或原文恢复 | 先做静态检查，再人工复核新增内容 |
| `stale` | 原文改动，译文未变 | 错误 `source-stale` |
| `review` | 两侧内容均有改动 | 警告 `both-changed` |
| `updated` | 仅译文改动或已补齐 | 不另加提示 |
| `missing` | 有原文，缺译文 | 静态错误 `missing-file` |
| `orphan` | 有译文，缺原文 | 静态警告 `extra-file` |
| `deleted` | 快照内的路径已从两侧消失 | 列入变更，排除在当前文件总数外 |

不论状态如何，都会重新运行当前静态规则。报告 `docpair-sync-report/v1` 的 `projects[].changes` 包含逐文件状态，`projects[].issues` 记录过滤后仍需关注的问题、行号和修复提示。`files`、`paired`、`errors`、`warnings` 是当前合计，`suppressed` 是被静态基线过滤的数量。报告不包含正文或标题，项目名和路径仍可能敏感。报告、审核快照和静态问题基线三种文件不能互换。

退出码 0 表示通过，1 代表仍有错误或严格模式下的警告，2 表示配置、路径、编码或快照有问题。`--format github` 生成工作流注释。同步问题定位到文件第 1 行，具体差异请用版本控制工具核对。

文件改名会表现为旧路径删除、新路径增加。若某一侧的整个输入根目录被删除，检查会报路径错误，请先确认检出和路径配置。改一个空格也能改变译文哈希，因此两侧都修改过仍需人工审核。快照只能证明文件内容是否改变，无法保证翻译准确。
