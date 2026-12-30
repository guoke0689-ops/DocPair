# 跨领域语义定位 · Local embeddings

## 在浏览器里使用

增强版单页 `DocPair-语义增强版.html` 内含分词表、模型和 WebAssembly 运行时，约 188 MiB。建议在桌面浏览器直接打开下载完成的文件。首次加载会在本机校验文件并启动模型。使用支持 WebAssembly SIMD 和 Web Crypto 的现代浏览器。常规 `DocPair.html` 保持轻量，不含模型。

1. 首页默认展示果园管理示例。原文在修剪枝条和野蜂授粉之间增加了疏花说明，译文开头多了一条注释。
2. 选择“译文 L7 前”查看空隙。两条证据分别将旧原文第 3、5 行对应到中文第 5、7 行。相似度为余弦值，不能解释为概率。
3. 点击“轻量比较”查看通用规则的判断，再点“本地语义定位”比较结果。两种操作都会重新生成变更清单。输入变更会丢弃正在计算的旧结果。
4. 使用自己的文档时，请按上次原文、新版原文、当前译文的顺序粘贴或打开文件。仅英译中及中译英可用模型。先检查译文是否把新句并入了旧段，再决定是否手工调整。

## 本地命令行

将独立的模型包解压出 `model` 目录。在源码根目录用 Node.js 22 或 24 运行下列命令。普通规则引擎保留 Node.js 18 支持。

~~~sh
node bin/local.js ../model before.md after.md current.md en-zh
node bin/local.js ../model before.zh.md after.zh.md current.en.md zh-en
node scripts/enhanced.js ../model ../offline.html
~~~

命令不下载模型，不读取 API 密钥，不请求翻译服务。`local-position` 输出中有文档片段，分享前检查隐私。`local.candidates` 是可比较的空隙数，`passages` 是本次处理的不同片段数。`location.method` 为 `embedding` 时仅给位置，`evidence` 含译文和旧原文行号。`existing` 表示可能已译，`range` 提醒复核冲突。已有可拟稿项仍由普通规则决定，本地模型不能授予写入权限。

## 模型来源与可复现性

- [多语言 MiniLM](https://huggingface.co/sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2) 的 [Xenova ONNX 导出](https://huggingface.co/Xenova/paraphrase-multilingual-MiniLM-L12-v2/tree/2c4055b12046f11709e9df2c122e59ffbdc2f900)，将 `onnx/model_quantized.onnx` 和 `tokenizer.json` 放在模型目录顶层。
- 从 [onnxruntime-web 1.22.0](https://www.npmjs.com/package/onnxruntime-web/v/1.22.0) 的 `dist` 目录复制 `ort.wasm.bundle.min.mjs`、`ort-wasm-simd-threaded.mjs`、`ort-wasm-simd-threaded.wasm`。只加载通过[固定摘要](../src/embeddings.js)核对的资源。参见[第三方说明](../notices/MODEL.txt)。源码中的 MIT 许可不改变模型与运行时的许可。
- 模型按句逐次计算，使用 Unigram 最优路径、NFKC 近似规范化、非填充位置均值的单位向量。与原分词器预编译的 Unicode 规范化可能不同。超过 128 个子词（含起止符）时放弃该句，不截断后猜位置。

## 判定及已知边界

对增量清单中的单个无标记新增段落，要求两侧均在旧原文中连续、唯一且顺序不变。按标题深度和显式锚点约束译文候选，同时对比两侧原文、所新增的段落和可能合译的分句。按顺序给相邻候选联合评分，检查次优位置差距、反向动作及否定含义。词表与模型均不能可靠区分所有同主题的陈述。限定最多 32 个待查空隙、每处 160 个同层候选、每次 512 个不同片段。缺少左右邻段、整个新章节、标题、复杂标记和超限文本均可能只保留轻量检查结果。

[跨领域试验](../eval/domains.md)记录了已译仍被提示插入的案例。整节改名、代码块或多段新增主要由[历史边界规则](../eval/history-v6.md)处理。只有实际申请外部模型审查或联网拟稿时才需另行考虑外发权限与费用。
