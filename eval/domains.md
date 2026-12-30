# 跨领域正文定位 · 6.0

**陌生题材的新增段落，可以借助相邻两段的译文找位置。** 果园示例里，工具先把修剪枝条和野蜂授粉分别对上旧译，再检查中间的疏花说明有没有被合译。读者可以在[本地增强版](../docs/local.md)比较两个模式，或者直接查看下文的失败案例。

## 怎样判分

同一批输入依次交给 5.0、6.0 轻量版和 6.0 增强版。表中前两版在各行的统计一致，合并为一列。测量单位为一次指定方向的插入任务。原文从两段变成三段，中间段落缺译时，要求给出正确的间隙及方向。只有范围、没有结果、标记已有均计为未命中。

每个方向再测一次译文前置说明，以及四个中段已译的对照，分别为独立译出、并入前段、并入后段、中段已译但后段缺失。在已译对照里，任何建议再次插入的点都算误导。另记能明确指向现有译文的次数，弃权不算识别成功。[逐次结果](domain-results.json)中 `occupied` 为这四种对照之和，不是第七种实验。

| 取样 | 缺段命中 5.0 / 轻量 | 缺段命中 增强 | 已译对照数 | 误给插入点 旧 → 增强 | 找到现有译文 旧 → 增强 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 真实连续正文 · 主组 | 24/48 | 39/48 | 192 | 0 → 0 | 32 → 145 |
| 真实连续正文 · 扩展组 | 2/12 | 7/12 | 48 | 1 → 0 | 8 → 32 |
| 软件题材 · 自拟 | 46/48 | 47/48 | 192 | 0 → 0 | 53 → 140 |
| 跨领域 · 开发时自拟 | 0/36 | 30/36 | 144 | 0 → 0 | 0 → 107 |
| 跨领域 · 另拟题材 | 0/40 | 38/40 | 160 | 0 → 3 | 0 → 105 |
| 12 个项目 · 各另选一页 | 18/24 | 17/24 | 96 | 5 → 0 | 22 → 62 |

以上 208 次缺段与 208 次前置说明的分组命中数相同，加上 832 次已译对照，共 1,248 次。缺段组返回的点均与参考匹配，仍有未给明确位置的情况。这些任务都没有放行拟稿。双向、同一上下文的变体和重叠窗口彼此相关，不能当成 1,248 篇独立文档。

## 样本与反例

- [连续正文](plain.md)来自 28 对文件和另选的 11 对文件，均为英译中。主组的 48 个窗口中 46 个来自 FastAPI。窗口中的参照段符合筛选条件，原文和译文已有对应关系。这两组和[软件题材](independent.md)、[跨领域开发样本](domains.json)都在开发时使用过。
- [另外 20 组题材](unseen.json)由 AI 另拟，开发者在定位规则冻结后才查看这批结果。双向缺段定位 38/40。装订的中译英、山地搜救犬的英译中没有返回点。**3 次误导都来自装订样本**，分别为英译中已完整翻译，以及两个方向上中段已译但后段缺失。此时应先核对遗漏的究竟是哪一段。40 次的命中比例不能直接外推到真实行业文档。
- [另选的 12 页](transfer.json)来自同一批固定提交，和连续正文的选页不同。AI 对读后每页选三对句段，去掉列表符、链接地址等格式并重组成短文。三段可以不连续或来自不同小节，保留可见的技术名称。这组检验换页后的迁移，不代表整页自然变更。
- 新页面中，Ant Design Vue 布局页的中译英由正确的点退为范围，增强版少命中一次。同时，已译对照中 5 处重复插入提示消失。对这些退步和误导案例没有再做定向调参。所有参考位置均未经过上游维护者独立验收。

## 新页面逐项对照

链接指向中段在固定快照中的行号。前两列结果按 5.0 → 6.0 增强版排列。“—”表示未给具体位置，“范围”表示只建议复查附近内容。最后一列是每页两个方向、四种已译状态共八次对照中的误导点数。

| 项目与中段 | 英译中 | 中译英 | 已译误导 |
| --- | --- | --- | ---: |
| [vuejs/vitepress](https://github.com/vuejs/vitepress/blob/1fc537b78cda287fa23c1129a815ad9455fd8106/docs/en/guide/getting-started.md#L135) · [中文](https://github.com/vuejs/vitepress/blob/1fc537b78cda287fa23c1129a815ad9455fd8106/docs/zh/guide/getting-started.md#L135) | 命中 → 命中 | 命中 → 命中 | 0 → 0 |
| [vuejs/router](https://github.com/vuejs/router/blob/2d0a79def756db3284fc848098d6fec81ac893a4/packages/docs/guide/advanced/dynamic-routing.md#L41) · [中文](https://github.com/vuejs/router/blob/2d0a79def756db3284fc848098d6fec81ac893a4/packages/docs/zh/guide/advanced/dynamic-routing.md#L41) | — → 范围 | 命中 → 命中 | 0 → 0 |
| [apache/apisix](https://github.com/apache/apisix/blob/75d94c051fc940a174fbdba4ce0588c13fecf864/docs/en/latest/plugins/prometheus.md#L89) · [中文](https://github.com/apache/apisix/blob/75d94c051fc940a174fbdba4ce0588c13fecf864/docs/zh/latest/plugins/prometheus.md#L89) | 命中 → 命中 | 命中 → 命中 | 0 → 0 |
| [fastapi/fastapi](https://github.com/fastapi/fastapi/blob/628c34e0cae200564d191c95d7edea78c88c4b5e/docs/en/docs/tutorial/sql-databases.md#L15) · [中文](https://github.com/fastapi/fastapi/blob/628c34e0cae200564d191c95d7edea78c88c4b5e/docs/zh/docs/tutorial/sql-databases.md#L15) | 命中 → 命中 | 命中 → 命中 | 2 → 0 |
| [vuejs/pinia](https://github.com/vuejs/pinia/blob/2c2bb54f2c353b8451c3da053366019b685313a7/packages/docs/core-concepts/state.md#L35) · [中文](https://github.com/vuejs/pinia/blob/2c2bb54f2c353b8451c3da053366019b685313a7/packages/docs/zh/core-concepts/state.md#L35) | 命中 → 命中 | 命中 → 命中 | 0 → 0 |
| [tauri-apps/tauri-docs](https://github.com/tauri-apps/tauri-docs/blob/12ed333c6a2042c3b64cc2cf85cfa0d11da8ae33/src/content/docs/plugin/updater.mdx#L84) · [中文](https://github.com/tauri-apps/tauri-docs/blob/12ed333c6a2042c3b64cc2cf85cfa0d11da8ae33/src/content/docs/zh-cn/plugin/updater.mdx#L84) | 命中 → 命中 | 命中 → 命中 | 0 → 0 |
| [ant-design/ant-design](https://github.com/ant-design/ant-design/blob/d2b1f878c2579e65858523ff07b9876d2b2b3e58/components/button/index.en-US.md#L20) · [中文](https://github.com/ant-design/ant-design/blob/d2b1f878c2579e65858523ff07b9876d2b2b3e58/components/button/index.zh-CN.md#L21) | — → 范围 | — → 范围 | 0 → 0 |
| [vueComponent/ant-design-vue](https://github.com/vueComponent/ant-design-vue/blob/4a37016f4e3f829838b2e2b3cd128af220d67be8/components/layout/index.en-US.md#L27) · [中文](https://github.com/vueComponent/ant-design-vue/blob/4a37016f4e3f829838b2e2b3cd128af220d67be8/components/layout/index.zh-CN.md#L28) | 命中 → 命中 | 命中 → 范围 | 3 → 0 |
| [ant-design/ant-design-mobile](https://github.com/ant-design/ant-design-mobile/blob/2c73565d4437eee0be13c14c218088f78f7145c3/src/components/infinite-scroll/index.en.md#L48) · [中文](https://github.com/ant-design/ant-design-mobile/blob/2c73565d4437eee0be13c14c218088f78f7145c3/src/components/infinite-scroll/index.zh.md#L48) | 命中 → 命中 | 命中 → 命中 | 0 → 0 |
| [youzan/vant](https://github.com/youzan/vant/blob/bc04c3cd9ebcf93e506926efd3860945a6a6c8f4/packages/vant/src/toast/README.md#L58) · [中文](https://github.com/youzan/vant/blob/bc04c3cd9ebcf93e506926efd3860945a6a6c8f4/packages/vant/src/toast/README.zh-CN.md#L58) | 命中 → 命中 | — → — | 0 → 0 |
| [arco-design/arco-design-vue](https://github.com/arco-design/arco-design-vue/blob/132847cb67fb7d9af549c196a8cea0cd9784a0d4/packages/web-vue/components/select/README.en-US.md#L206) · [中文](https://github.com/arco-design/arco-design-vue/blob/132847cb67fb7d9af549c196a8cea0cd9784a0d4/packages/web-vue/components/select/README.zh-CN.md#L204) | — → 范围 | — → 范围 | 0 → 0 |
| [Tencent/tdesign-vue-next](https://github.com/Tencent/tdesign-vue-next/blob/58e536a0637f594b81837ed9905559bd8313625c/packages/components/icon/icon.en-US.md#L26) · [中文](https://github.com/Tencent/tdesign-vue-next/blob/58e536a0637f594b81837ed9905559bd8313625c/packages/components/icon/icon.md#L32) | 命中 → 命中 | 命中 → 命中 | 0 → 0 |

## 与真实提交的区别

[历史回放](local-history.json)覆盖三个项目的 63 份变更原文。三页命中敏感信息保护规则，沿用轻量结果。其余页面也没有同时满足纯正文、邻段和间隙条件的模型候选。因而这轮多覆盖的 33 个历史新增块全部来自[结构定位](additions.md)，不能作为跨语言模型在真实历史上的增益。可逐行核对[三个实例](history-v6.md)。

## 离线复验

按[说明](reproduce.md)准备固定快照、5.0 源码和[模型目录](../docs/local.md)。在 6.0 项目根目录运行，路径按实际目录调整。

~~~sh
node eval/domains.js "$TREES" ../model ../DocPair-5/src/delta.js --check
node eval/local-history.js "$TREES" ../model | cmp eval/local-history.json -
~~~

**English summary.** The optional offline model recovered 39 of 48 and 7 of 12 held-out middle paragraphs in two development sets of real text. On 12 different pages, reconstructed bilingual tasks dropped from 18 to 17 hits out of 24, with duplicate suggestions down from five to zero in 96 controls. On 20 separately drafted topics, 38 of 40 gaps were located, but three of 160 occupied controls received misleading read-only suggestions. The historical gains came entirely from structural rules.
