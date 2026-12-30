# 安装与离线运行

从 DocPair 源码根目录执行下列命令。只想试用时，直接打开 `index.html` 即可。桌面扩展和 Docker 镜像都只运行离线规则，无需模型密钥。

## 命令行

准备 Node.js 18 或更高版本。源码版无需先安装 npm 依赖。

```sh
node bin/docpair.js examples/release/en.md examples/release/zh.md --glossary examples/release/glossary.json
node bin/docpair.js examples/release/en.md examples/release/fixed.zh.md --glossary examples/release/glossary.json --strict
```

第一条命令应提示否定反转、超时值变化和术语不符。第二条检查已修正的文档，应报告零项问题。默认只有错误导致检查失败，加 `--strict` 后警告也会导致失败。退出码 `0` 代表通过，`1` 代表检查失败，`2` 代表参数或文件异常。

要在其他项目里使用 `docpair`，可以从可信的本地安装包安装。下例假定安装包位于源码目录的上一级，且当前用户有权限写入 npm 的全局安装目录。

```sh
npm install --global --offline --ignore-scripts --no-audit --no-fund ../docpair-6.0.0.tgz
docpair --help
```

## VS Code 桌面版

适用于 VS Code 1.90 或更高的 1.x 版本。在扩展面板的“…”菜单中选择“从 VSIX 安装”，打开 `DocPair-6.0.0.vsix`。这是本地构建的未签名扩展，请先核对文件来源。也可从本仓库自行构建，再用本机的 `code` 命令安装。

```sh
node scripts/distribute.js ../DocPair-6.0.0.vsix
code --install-extension ../DocPair-6.0.0.vsix
```

1. 运行命令面板中的 **DocPair: Review with glossary**，依次选择 [英文原文](../examples/release/en.md)、[中文译文](../examples/release/zh.md)、[术语表](../examples/release/glossary.json) 和 `EN → ZH`。无需词表时选 **DocPair: Review translation pair**。
2. 打开“问题”面板。缺章标在原文上，其余提示尽量定位到译文。展开诊断的关联位置可跳到原文对照。
3. 在译文第 4 行“删除生产数据库。”处执行“快速修复”，对照原文和建议，确认后才会改成“请勿删除生产数据库。”。每次只改一处，保存行为由编辑器设置决定。无明确建议时仅显示诊断。
4. 文档修改或关闭后，旧诊断会失效。运行 **DocPair: Recheck pair** 刷新，或运行 **DocPair: Clear diagnostics** 忘记上次选择。

扩展使用包内的检查器，无需运行工作区脚本。每次检查一组本地文件，支持 `.md`、`.markdown`、`.mdx` 和可选的 JSON 词表，每个文件最多 1 MiB。以编辑器当前文本为准，包含尚未保存的修改。支持英、中、日、法、德、西六种语言，具体覆盖范围见[规则与局限](meaning.md)。大文件和整目录检查请使用命令行。

## Docker 离线检查

构建前需在本地 Docker 构建器中备好 `node:22-alpine` 基础镜像。隔离环境可先用 `docker load` 导入可信的镜像归档。若镜像缺失，构建器仍可能尝试访问镜像仓库。Dockerfile 只复制许可证、离线检查入口和所需模块，不安装依赖。

以下命令使用 POSIX shell，镜像以非 root 的 `node` 用户运行。将待检查的目录只读挂载到 `/docs`，并确保容器用户有读取权限。

```sh
docker build --pull=false --network=none -t docpair:6.0.0 .
docker run --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges \
  -v "$PWD/examples/release:/docs:ro" docpair:6.0.0 \
  en.md zh.md --glossary glossary.json --json > report.json
```

报告由宿主机的 shell 写入当前目录，可能包含原文和译文片段，请按文档保密级别保管。镜像默认入口为 `node /opt/docpair/bin/docpair.js`，不传参数时显示帮助。该镜像仅封装离线检查命令，未包含在线复核或项目同步工具。
