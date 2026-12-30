# 把翻译建议交给维护者审查

DocPair 可以为一个译文文件生成 Git 补丁、复查统计和 PR 正文草稿。命令只读取本地文档，**不会修改原文件，也不会推送代码或打开 PR**。请先审阅每处修改，尤其是涉及删除、权限和操作顺序的句子。

## 1. 用内置示例验证补丁

在 DocPair 根目录运行，需要 Node.js 18 或更高版本。最后两条命令还需要 Git。

```sh
node bin/patch.js examples/pr/en.md examples/pr/zh.md --glossary examples/pr/glossary.json --format json
node bin/patch.js examples/pr/en.md examples/pr/zh.md --glossary examples/pr/glossary.json > candidate.patch
node bin/patch.js examples/pr/en.md examples/pr/zh.md --glossary examples/pr/glossary.json --format pr > pr-body.md
git apply --stat candidate.patch
git apply --check candidate.patch
```

示例原文要求保留共享文件夹，但译文丢失了禁止语气。生成的[示例补丁](../examples/pr/candidate.patch)将“删除共享文件夹。”改为“请勿删除共享文件夹。”，并按术语表将“Workspace”改为“工作区”。本地检查由两条警告降至零。[示例 PR 草稿](../examples/pr/pr-body.md)给出修改位置和待核对事项。

退出码 0 表示候选生成完成，**仍可能有需要人工检查的问题**。无可执行建议时补丁为空，请勿对空文件运行 `git apply`。退出码 2 表示参数、路径、报告或复查失败。使用重定向前请选择新的文件名，避免覆盖旧文件。

## 2. 使用自己的文档

从目标仓库根目录运行脚本。脚本可以放在可信的外部目录。原文、译文、报告和术语表使用相对于当前目录的路径，可包含汉字与内部空格。文档扩展名为 `.md`、`.mdx` 或 `.markdown`，数据文件为 `.json`。每个输入须为不超过 1 MiB 的 UTF-8 普通文件。路径不接受绝对路径、符号链接、控制字符、反斜杠、`.`、`..` 或 `.git` 路径段。

| 选项 | 用途 |
| --- | --- |
| `--from en --to zh` | 指定方向。默认英译中，中译英可仅指定 `--from zh`。支持 en、zh、fr、de、es、ja |
| `--glossary terms.json` | 读取当前方向的术语表，并在复查时使用同一份表 |
| `--review review.json` | 仅使用已保存并通过本地校验的模型建议。不会连接 API |
| `--format patch` | 默认输出单文件 unified diff，保留 LF、CRLF、BOM 和末尾换行状态 |
| `--format json` | 输出 `before`、`after`、`edits`、`skipped`、`remaining`，列出规则和行号，省略正文 |
| `--format pr` | 输出英文 Markdown 草稿，只包含检查结果、规则、行号和复核清单 |

默认仅采用离线规则明确提供的单行替换。找不到原文或译文引文、同一行内引文重复、包含不安全格式或与另一条建议重叠的候选会跳过，原因见 `skipped`。缺失整节等没有明确替换方案的问题留在 `remaining`。脚本在内存中完成替换并重新运行离线规则，若出现新增诊断会停止导出。

已取得[语义审查报告](semantic.md)时，可以离线校验和生成补丁。

```sh
node bin/patch.js docs/en/quickstart.md docs/zh-CN/quickstart.md --review review.json > model.patch
```

报告必须匹配模型版本、翻译方向、两份文档的 SHA-256、唯一引文及行号。预演、报错和文档已变更的报告不能使用。校验无法证明报告来源或建议正确，仍须人工复核。

**补丁包含真实译文及附近上下文。** 导出时会拒绝部分常见凭证格式，仍可能漏检。不要把原始补丁直接输出到公共 CI 日志，也不要把含密钥、内部说明或个人信息的文档上传为构建产物。

## 3. 可选的 GitHub Actions 模板

将工具先放到受信任的基准分支 `tools/docpair/`。按项目要求复核 [工作流模板](../examples/pr/docpair-candidate.yml)，在触发路径和 `inputs` 两处替换示例文档路径，再将模板复制为 `.github/workflows/docpair-candidate.yml`。示例以单对既有文档为单位，适合公开、可共享的文档。若项目要求固定提交版本，请采用组织批准的 Action 引用。

工作流使用 `pull_request` 和 `contents: read`。它分别检出基准提交与 PR 提交，只运行基准提交里的 DocPair，把 PR 里的固定文档当作输入，不执行 PR 提交中的脚本。模板不需要 OpenAI 密钥或仓库写权限。补丁非空且通过 `git apply --check --index` 后，才把候选补丁、复查结果和 PR 草稿保存为带 PR 提交 SHA 的构建产物，保留 3 天。该工作流不创建提交、评论或 PR。

模板位于示例目录，默认不运行。检查外部贡献时也要审查工作流自身的改动。请勿改用 `pull_request_target` 来执行外部贡献者提供的代码。

## 4. 维护者手动审查和提交

下例适用于同仓库的 PR，假设待审分支为 `docs/translation`，另一个可信工具副本位于 `../trusted-docpair`。请先下载构建产物，将其解压到工作区外的 `../review-artifact/`。从干净的工作区开始，确认当前提交 SHA 与构建产物名称一致。不要运行产物中的脚本。

**先预览。** 使用与工作流相同的工具版本及选项重新生成补丁。若任意检查失败、文件内容不一致或工作区有其他改动，请停下核对。

```sh
git status --short
git rev-parse HEAD
node ../trusted-docpair/bin/patch.js docs/en/quickstart.md docs/zh-CN/quickstart.md > ../reviewed.patch
cmp ../reviewed.patch ../review-artifact/candidate.patch
git apply --stat ../reviewed.patch
git apply --check --index ../reviewed.patch
```

使用文本编辑器查看 `../reviewed.patch`，逐句对照原文。确认只包含预期的译文文件。PR 正文也从可信副本重新生成并人工编辑，补充变更原因和已执行的检查。

```sh
node ../trusted-docpair/bin/patch.js docs/en/quickstart.md docs/zh-CN/quickstart.md --format pr > ../reviewed-pr.md
```

**确认修改后再创建本地分支。** 以下命令应用本地重新生成的补丁，并把该文件加入暂存区。暂存后再次检查。

```sh
git switch -c docs/review-zh
git apply --index --include=docs/zh-CN/quickstart.md ../reviewed.patch
git diff --cached --check
git diff --cached -- docs/zh-CN/quickstart.md
node ../trusted-docpair/bin/docpair.js docs/en/quickstart.md docs/zh-CN/quickstart.md --strict
```

**只有已获授权、完成审阅并准备发布时，才执行最后一步。** 以下命令假设已将复核后的 PR 正文保存到 `../reviewed-pr.md`，且 GitHub CLI 已登录。推送和创建草稿 PR 会向远端发送内容。请按实际项目修改远端和目标分支名。外部派生仓库的 PR 另需确认分支所有权和贡献流程。

```sh
git commit -m "docs: correct Chinese quickstart translation"
git push -u origin docs/review-zh
gh pr create --draft --base docs/translation --head docs/review-zh --title "Review Chinese quickstart translation" --body-file ../reviewed-pr.md
```

## 5. 可选的维护者手动工作流

如果维护者希望在 GitHub 界面上审阅候选，然后手动授权创建草稿，可单独安装 [维护者模板](../examples/pr/docpair-maintainer.yml)。它只处理默认分支已有的文档，不接收外部 PR、分支、文件路径或远程脚本。与上一节的命令行方式任选其一。

1. 将可信版本的 DocPair 放入默认分支的 `tools/docpair/`。核对模板中两处原文与译文路径，按组织要求固定 Action 版本。把模板作为单独的工作流提交到 `.github/workflows/`。如需创建 PR，请确认仓库策略允许 GitHub Actions 创建 PR，并为 `docpair-maintainers` 环境设置默认分支限制和人工审批。
2. 在默认分支上手动选择 **Run workflow**。首次保持 `reviewed_commit` 和 `approved_digest` 为空。预览任务只允许仓库角色为 `admin` 或 `maintain` 的发起者继续。无法核实角色时会停止。来自派生仓库、非默认分支或重跑的任务不会发布。
3. 下载运行产物，复核补丁、复查统计和草稿。用 `sha256sum candidate.patch` 或 macOS 的 `shasum -a 256 candidate.patch` 核对任务摘要里的补丁摘要。此时没有推送分支或创建 PR。
4. **决定发布后**，从默认分支再次手动启动。将首次预览里的完整提交 SHA 填入 `reviewed_commit`，将已核对的补丁 SHA-256 填入 `approved_digest`。两者均匹配且通过环境审批后，写入任务会从可信提交重新生成补丁，检查暂存区只修改指定的一个译文文件，再推送新分支并开启草稿 PR。工具不会自动合并。

只有发布任务申请 `contents: write` 和 `pull-requests: write`。如果默认分支更新，请从只读预览重新开始。如果推送成功而 PR 创建受策略限制，远端可能留下新分支，请先检查现有分支再决定下一步。
