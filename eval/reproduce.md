# DocPair 6.0.0 · 复现公开文档实验

从 DocPair 项目根目录运行。准备 Node.js 18 或以上版本、Python 3.10 或以上版本和区分大小写的本地文件系统。使用 Linux、macOS 或 WSL，脚本依赖目录文件描述符和拒绝跟随符号链接的选项。轻量评测无需安装第三方依赖、构建上游项目或提供模型密钥。第 5 节的本地增强评测另需模型包和 Node.js 22 或 24。

## 1. 查看固定版本

```sh
python3 -I -B eval/fetch.py
```

默认只打印 [projects.json](projects.json) 中 12 个项目和其中 3 个项目的历史版本，共 15 个归档名、仓库名和完整提交 ID。此时不联网，也不创建输出目录。`-I` 隔离 Python 的导入路径，`-B` 避免创建字节码缓存。

## 2. 选择一种方式准备文档

下例将文档放在新目录 `../docpair-trees`。请使用自己控制的已有父目录。脚本拒绝覆盖已有目录。失败时可能留下部分文件，请检查原因，换一个新目录重试。源码包不附带上游文档或归档。

**已有可信归档时，可完全离线执行。** 每个归档应为 GitHub 源码 tar.gz，按第一步输出命名为 `<slug>.tgz` 或 `<prior>.tgz`。例如，VitePress 的两份归档分别命名为 `vitepress164.tgz` 和 `vitepress-prior.tgz`。把它们与其他归档放在同一目录中，再运行以下命令。

```sh
python3 -I -B eval/fetch.py ../docpair-trees --archives ../docpair-archives
```

**没有归档时，下面的命令会联网。** 仅显式使用 `--download` 才会向 `codeload.github.com` 发送 HTTPS GET 请求，路径为 `/<owner>/<repo>/tar.gz/<commit>`。脚本不跟随重定向，不发送本地文档，不保留下载的压缩包。

```sh
python3 -I -B eval/fetch.py ../docpair-trees --download
```

两种方式都按归档逐个在内存中处理，限制压缩包为 64 MiB，展开的 tar 为 128 MiB。脚本核对归档 PAX 元数据中的提交 ID，跳过符号链接、硬链接、`.git`、`node_modules` 和非 UTF-8 内容。只写入单个不超过 2 MiB 的普通 `.md`、`.mdx` 文件，保留原始字节。目录结构类似 `../docpair-trees/vitepress164/docs/en/`。整个流程把上游 Markdown 和 MDX 当作文本，不执行其中的代码。归档元数据可能被伪造，请使用可信来源。

## 3. 比较本地结果

以下命令使用 POSIX shell。若更换过输出目录，请同步修改 `TREES`。请使用新的输出文件名，避免 shell 重定向覆盖已有文件。补丁回放还需要 Git 和可写的临时目录。

```sh
TREES=../docpair-trees
node eval/run.js --check
node eval/omissions.js --plain
node eval/field.js "$TREES" > actual.json
cmp eval/field-summary.json actual.json
node eval/mutations.js "$TREES" --check
node eval/omissions.js "$TREES" --check
node eval/locations.js "$TREES" --check
node eval/natural.js "$TREES" --check
node eval/additions.js "$TREES" --check
node eval/insertions.js "$TREES" --integrity
node eval/insertions.js "$TREES" --check
node eval/plain.js "$TREES" --integrity
node eval/plain.js "$TREES" --check
node eval/omissions.js "$TREES" --audit
node eval/replay.js "$TREES" > replay-actual.json
cmp eval/replay-results.json replay-actual.json
```

- `cmp` 没有输出且返回 0 时，本次结果与[项目汇总](field-summary.json)逐字节一致。若有差异，先运行 `diff -u eval/field-summary.json actual.json`，检查版本、配对范围和内容摘要。`node eval/field.js "$TREES" --detail` 可查看文件路径、规则、行号和历史变更。
- [标记改动实验](mutations.md)从初次检查无提示的文档对出发，每次只改动内存中的一处内容。`--check` 重新生成报告并核对存档。它衡量指定改动触发预期提示的情况，无法据此推断真实译文的错误比例。
- [公开项目复核](field.md)还包含 AI 逐条复核的结论。重跑命令能核对输入与规则输出，仍需对照原文和译文判断具体提示是否成立。上游项目是否采用 DocPair 也无法从这些实验得出。

## 4. 核对位置、抽样与版本对照

- [整段删除](omissions.md)和[受控修改](locations.md)分别测试漏译提示与修改位置。前者的 `--audit` 复查 [3.0 清单](inspections-v3.json)、[4.0 清单](inspections-v4.json)和 [5.0 清单](inspections-v5.json)中的位置。技术标记另有独立抽样，运行 `node eval/mutations.js "$TREES" --json`，查看 `natural.sample` 对应的[复核记录](../docs/markers.md)。
- [受控新增](insertions.md)使用带唯一技术标记的参照段。即使新增句没有版本号和方向词，仍不能代表无标记正文。[连续正文恢复](plain.md)另行测试抽走中间译段后能否找回位置。两者的 `--integrity` 核对输入和参考答案，`--check` 核对当前结果，`--json` 显示逐项判定。各组的冻结时间及适用范围见各自报告。
- [自然版本修改](natural.md)、[历史新增](additions.md)和[补丁回放](replay-results.json)需要历史快照。修改块、新增块和不同的插入点分别计数。脚本能核对抽样与已保存评语，无法自行证明译文位置或含义正确。
- 当前版检查可直接使用随包存档。若手头有可信的旧版源码，可进一步复跑旧引擎。以下假定已解压到相邻目录 `../DocPair-5`、`../DocPair-4`、`../DocPair-3` 和 `../DocPair-2`。脚本核对归档模块摘要后再加载。只执行 DocPair 检查器，上游项目仍只作文本读取。

```sh
node eval/insertions.js "$TREES" --v5 ../DocPair-5/src/delta.js --check
node eval/plain.js "$TREES" --v5 ../DocPair-5/src/delta.js --check
node eval/additions.js "$TREES" --v5 ../DocPair-5/src/delta.js --check
node eval/omissions.js "$TREES" --v5 ../DocPair-5/src | cmp eval/omissions-v5.json -
node eval/omissions.js --plain --v5 ../DocPair-5/src
node eval/independent.js ../DocPair-4/src/delta.js --check
node eval/omissions.js "$TREES" --v4 ../DocPair-4/src > previous-4.json
cmp eval/omissions-v4.json previous-4.json
node eval/omissions.js "$TREES" --v3 ../DocPair-3/src > previous-3.json
cmp eval/omissions-v3.json previous-3.json
node eval/omissions.js "$TREES" --v2 ../DocPair-2/src > previous-2.json
cmp eval/omissions-v2.json previous-2.json
node eval/locations.js "$TREES" --v2 ../DocPair-2/src/delta.js --check
```

插入和新增实验的 `--v5` 接受旧版 `src/delta.js` 文件，删除实验的 `--v5` 接受旧版 `src` 目录。`independent.js` 只核对既有的[双向冻结对照](independent.md)，仍将 4.0 的文件作为位置参数。该项不提供新的独立测试集。

## 5. 复跑本地模型增强实验

从[本地模型说明](../docs/local.md)核对模型和运行时文件。把单独提供的模型包解压成 `../model`，将可信的 5.0.0 源码放在 `../DocPair-5`。在项目根目录使用 Node.js 22 或 24 和第 3 节的 `TREES`。这些命令仅在本地计算，不自动下载模型，不将文本发送给外部服务。

```sh
node eval/domains.js "$TREES" ../model ../DocPair-5/src/delta.js --check
node eval/local-history.js "$TREES" ../model | cmp eval/local-history.json -
```

第一条命令在同样输入上复跑 5.0、6.0 轻量和 6.0 增强方案，核对[跨领域结果](domain-results.json)。旧引擎路径是第三个位置参数。去掉 `--check` 可查看逐项 JSON。[分组说明](domains.md)区分缺段、译注、合译与已有译文等情形。第二条命令对比[历史回放](local-history.json)，只检查模型是否改变这些页面的定位，不验证译文语义或插入点正确性。

## English quick start

Run from the project root on a case-sensitive filesystem. Preview the manifest offline and choose local `--archives` or explicit `--download`. Run section 3 with Node.js 18 or newer. Section 4 uses trusted historical DocPair releases. Section 5 needs Node.js 22 or 24, the separate model directory and the v5 delta module. Both model checks run locally. Interpret controlled edits, position coverage and field observations separately.
