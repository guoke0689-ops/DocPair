# 真实版本变更的译文定位抽查 · Historical revisions

在 VitePress、Vue Router 和 Apache APISIX 的两次快照之间，63 对页面的英文内容发生变化。**151 个修改块中，2.0.0 给出旧译文行号的有 22 个，6.0.0 有 129 个。** 3.0 到 6.0 在这组修改块上的覆盖及抽样位置相同。这里只统计是否返回行号，行号是否正确另行抽查。

## 定位覆盖

| 项目 | 两版共有页 | 英文有改动 | 修改块 | 2.0 定位 | 6.0 定位 | 6.0 无定位 | 6.0 可拟稿 | 6.0 只读定位 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| vitepress164 | 36 | 15 | 48 | 8 | 48 | 0 | 0 | 48 |
| router | 23 | 15 | 41 | 3 | 36 | 5 | 4 | 32 |
| apisix | 140 | 33 | 62 | 11 | 45 | 17 | 3 | 42 |
| 合计 | 199 | 63 | 151 | 22 | 129 | 22 | 7 | 122 |

按相同英文路径和两侧英文行号核对，两版识别到的修改块相同。表中只统计 modified，未计新增和删除。旧中文始终来自较早的快照。译文行号指向块的第一行，代码围栏、列表或整张表都可能构成一个块。

## 抽查结果

从 122 个已定位且只读的修改块中，每个项目固定抽 8 个，共 24 个，覆盖 18 个文件。**AI 逐条比对后的判定为 23 个正确、0 个错位、1 个证据不足。** 尚无独立人工标注。脚本只复现抽样并检查行号、定位方式和已保存的评语，不会自动判定语义对应关系。

判定依据是旧英文与旧中文是否属于同一内容块，同时对照新版英文确认改动对象。明确属于别处的记错位，存在一对多等歧义时保留为证据不足。定位正确仍可能存在漏译。APISIX 的插件属性表就缺少新版改动涉及的两行。

每个链接都固定到对应提交的 Markdown 源文件。旧英、新英、旧中三列均为块首行。方式为引擎报告的定位线索。

### vuejs/vitepress

| 文件 | 旧英 | 新英 | 旧中 | 方式 | 判定 | 核对依据 |
| --- | --- | --- | --- | --- | --- | --- |
| guide/deploy.md | [L124](https://github.com/vuejs/vitepress/blob/78c4d3dda085f31912578237dfbe7b1c62f48859/docs/en/guide/deploy.md?plain=1#L124) | [L124](https://github.com/vuejs/vitepress/blob/1fc537b78cda287fa23c1129a815ad9455fd8106/docs/en/guide/deploy.md?plain=1#L124) | [L124](https://github.com/vuejs/vitepress/blob/78c4d3dda085f31912578237dfbe7b1c62f48859/docs/zh/guide/deploy.md?plain=1#L124) | structure | 正确 | 部署工作流的触发分支和发布步骤一致，定位在 YAML 块首。新版补充了包管理器版本选项。 |
| reference/default-theme-search.md | [L27](https://github.com/vuejs/vitepress/blob/78c4d3dda085f31912578237dfbe7b1c62f48859/docs/en/reference/default-theme-search.md?plain=1#L27) | [L27](https://github.com/vuejs/vitepress/blob/1fc537b78cda287fa23c1129a815ad9455fd8106/docs/en/reference/default-theme-search.md?plain=1#L27) | [L27](https://github.com/vuejs/vitepress/blob/78c4d3dda085f31912578237dfbe7b1c62f48859/docs/zh/reference/default-theme-search.md?plain=1#L27) | literal | 正确 | 搜索弹窗后的替代方案段落相符。旧译列出两款插件，新版改用列表并补充第三款。 |
| guide/deploy.md | [L277](https://github.com/vuejs/vitepress/blob/78c4d3dda085f31912578237dfbe7b1c62f48859/docs/en/guide/deploy.md?plain=1#L277) | [L279](https://github.com/vuejs/vitepress/blob/1fc537b78cda287fa23c1129a815ad9455fd8106/docs/en/guide/deploy.md?plain=1#L279) | [L277](https://github.com/vuejs/vitepress/blob/78c4d3dda085f31912578237dfbe7b1c62f48859/docs/zh/guide/deploy.md?plain=1#L277) | exact | 正确 | 译文指向站点根目录配置示例首行，新版在代码围栏上补了文件名。 |
| guide/ssr-compat.md | [L68](https://github.com/vuejs/vitepress/blob/78c4d3dda085f31912578237dfbe7b1c62f48859/docs/en/guide/ssr-compat.md?plain=1#L68) | [L67](https://github.com/vuejs/vitepress/blob/1fc537b78cda287fa23c1129a815ad9455fd8106/docs/en/guide/ssr-compat.md?plain=1#L67) | [L68](https://github.com/vuejs/vitepress/blob/78c4d3dda085f31912578237dfbe7b1c62f48859/docs/zh/guide/ssr-compat.md?plain=1#L68) | exact | 正确 | 两边都是服务端渲染条件下按需加载插件的 TypeScript 示例，文件名标注位置有变。 |
| reference/default-theme-nav.md | [L168](https://github.com/vuejs/vitepress/blob/78c4d3dda085f31912578237dfbe7b1c62f48859/docs/en/reference/default-theme-nav.md?plain=1#L168) | [L168](https://github.com/vuejs/vitepress/blob/1fc537b78cda287fa23c1129a815ad9455fd8106/docs/en/reference/default-theme-nav.md?plain=1#L168) | [L167](https://github.com/vuejs/vitepress/blob/78c4d3dda085f31912578237dfbe7b1c62f48859/docs/zh/reference/default-theme-nav.md?plain=1#L167) | structure | 正确 | 导航自定义组件的菜单层级和传参方式相同，候选行为示例开头。 |
| guide/markdown.md | [L25](https://github.com/vuejs/vitepress/blob/78c4d3dda085f31912578237dfbe7b1c62f48859/docs/en/guide/markdown.md?plain=1#L25) | [L25](https://github.com/vuejs/vitepress/blob/1fc537b78cda287fa23c1129a815ad9455fd8106/docs/en/guide/markdown.md?plain=1#L25) | [L25](https://github.com/vuejs/vitepress/blob/78c4d3dda085f31912578237dfbe7b1c62f48859/docs/zh/guide/markdown.md?plain=1#L25) | literal | 正确 | 内链转换和子目录首页规则均对应，英文只调整了路由链接的单复数。 |
| guide/extending-default-theme.md | [L145](https://github.com/vuejs/vitepress/blob/78c4d3dda085f31912578237dfbe7b1c62f48859/docs/en/guide/extending-default-theme.md?plain=1#L145) | [L139](https://github.com/vuejs/vitepress/blob/1fc537b78cda287fa23c1129a815ad9455fd8106/docs/en/guide/extending-default-theme.md?plain=1#L139) | [L144](https://github.com/vuejs/vitepress/blob/78c4d3dda085f31912578237dfbe7b1c62f48859/docs/zh/guide/extending-default-theme.md?plain=1#L144) | exact | 正确 | 同一布局扩展示例，插槽位置相同。新版把文件名从注释移到代码围栏。 |
| guide/deploy.md | [L13](https://github.com/vuejs/vitepress/blob/78c4d3dda085f31912578237dfbe7b1c62f48859/docs/en/guide/deploy.md?plain=1#L13) | [L13](https://github.com/vuejs/vitepress/blob/1fc537b78cda287fa23c1129a815ad9455fd8106/docs/en/guide/deploy.md?plain=1#L13) | [L13](https://github.com/vuejs/vitepress/blob/78c4d3dda085f31912578237dfbe7b1c62f48859/docs/zh/guide/deploy.md?plain=1#L13) | exact | 正确 | 定位在构建与预览脚本示例首行，新版为代码块添加文件名。 |

### vuejs/router

| 文件 | 旧英 | 新英 | 旧中 | 方式 | 判定 | 核对依据 |
| --- | --- | --- | --- | --- | --- | --- |
| essentials/named-routes.md | [L43](https://github.com/vuejs/router/blob/13303bd025c1643685cb6f24776edeaebbbe7277/packages/docs/guide/essentials/named-routes.md?plain=1#L43) | [L39](https://github.com/vuejs/router/blob/2d0a79def756db3284fc848098d6fec81ac893a4/packages/docs/guide/essentials/named-routes.md?plain=1#L39) | [L43](https://github.com/vuejs/router/blob/13303bd025c1643685cb6f24776edeaebbbe7277/packages/docs/zh/guide/essentials/named-routes.md?plain=1#L43) | literal | 正确 | 命名冲突时的保留规则和指向动态路由的链接均对应，新版修改了链接后缀。 |
| advanced/dynamic-routing.md | [L114](https://github.com/vuejs/router/blob/13303bd025c1643685cb6f24776edeaebbbe7277/packages/docs/guide/advanced/dynamic-routing.md?plain=1#L114) | [L114](https://github.com/vuejs/router/blob/2d0a79def756db3284fc848098d6fec81ac893a4/packages/docs/guide/advanced/dynamic-routing.md?plain=1#L114) | [L114](https://github.com/vuejs/router/blob/13303bd025c1643685cb6f24776edeaebbbe7277/packages/docs/zh/guide/advanced/dynamic-routing.md?plain=1#L114) | structure | 正确 | 查看已有路由的两个方法顺序相同，候选行为该列表首项。 |
| advanced/composition-api.md | [L3](https://github.com/vuejs/router/blob/13303bd025c1643685cb6f24776edeaebbbe7277/packages/docs/guide/advanced/composition-api.md?plain=1#L3) | [L3](https://github.com/vuejs/router/blob/2d0a79def756db3284fc848098d6fec81ac893a4/packages/docs/guide/advanced/composition-api.md?plain=1#L3) | [L3](https://github.com/vuejs/router/blob/13303bd025c1643685cb6f24776edeaebbbe7277/packages/docs/zh/guide/advanced/composition-api.md?plain=1#L3) | exact | 正确 | 组合式接口课程组件及课程地址相同，新版改动了标题大小写。 |
| advanced/dynamic-routing.md | [L23](https://github.com/vuejs/router/blob/13303bd025c1643685cb6f24776edeaebbbe7277/packages/docs/guide/advanced/dynamic-routing.md?plain=1#L23) | [L23](https://github.com/vuejs/router/blob/2d0a79def756db3284fc848098d6fec81ac893a4/packages/docs/guide/advanced/dynamic-routing.md?plain=1#L23) | [L23](https://github.com/vuejs/router/blob/13303bd025c1643685cb6f24776edeaebbbe7277/packages/docs/zh/guide/advanced/dynamic-routing.md?plain=1#L23) | literal | 正确 | 同一组路径示例都渲染文章组件，随后引入新增路由的情形。 |
| essentials/dynamic-matching.md | [L10](https://github.com/vuejs/router/blob/13303bd025c1643685cb6f24776edeaebbbe7277/packages/docs/guide/essentials/dynamic-matching.md?plain=1#L10) | [L10](https://github.com/vuejs/router/blob/2d0a79def756db3284fc848098d6fec81ac893a4/packages/docs/guide/essentials/dynamic-matching.md?plain=1#L10) | [L10](https://github.com/vuejs/router/blob/13303bd025c1643685cb6f24776edeaebbbe7277/packages/docs/zh/guide/essentials/dynamic-matching.md?plain=1#L10) | structure | 正确 | 定位在动态用户路径的示例开头，新版改为从文件导入用户组件。 |
| advanced/meta.md | [L41](https://github.com/vuejs/router/blob/13303bd025c1643685cb6f24776edeaebbbe7277/packages/docs/guide/advanced/meta.md?plain=1#L41) | [L41](https://github.com/vuejs/router/blob/2d0a79def756db3284fc848098d6fec81ac893a4/packages/docs/guide/advanced/meta.md?plain=1#L41) | [L41](https://github.com/vuejs/router/blob/13303bd025c1643685cb6f24776edeaebbbe7277/packages/docs/zh/guide/advanced/meta.md?plain=1#L41) | literal | 正确 | 匹配记录数组及父子路由元信息合并逻辑对应，新版调整了路由对象写法。 |
| essentials/dynamic-matching.md | [L108](https://github.com/vuejs/router/blob/13303bd025c1643685cb6f24776edeaebbbe7277/packages/docs/guide/essentials/dynamic-matching.md?plain=1#L108) | [L148](https://github.com/vuejs/router/blob/2d0a79def756db3284fc848098d6fec81ac893a4/packages/docs/guide/essentials/dynamic-matching.md?plain=1#L148) | [L108](https://github.com/vuejs/router/blob/13303bd025c1643685cb6f24776edeaebbbe7277/packages/docs/zh/guide/essentials/dynamic-matching.md?plain=1#L108) | structure | 正确 | 同一未找到页面的跳转示例，保留查询和片段的处理一致。新版调整对象引用。 |
| essentials/dynamic-matching.md | [L76](https://github.com/vuejs/router/blob/13303bd025c1643685cb6f24776edeaebbbe7277/packages/docs/guide/essentials/dynamic-matching.md?plain=1#L76) | [L98](https://github.com/vuejs/router/blob/2d0a79def756db3284fc848098d6fec81ac893a4/packages/docs/guide/essentials/dynamic-matching.md?plain=1#L98) | [L76](https://github.com/vuejs/router/blob/13303bd025c1643685cb6f24776edeaebbbe7277/packages/docs/zh/guide/essentials/dynamic-matching.md?plain=1#L76) | literal | 正确 | 两边都在说明用路由更新守卫取消导航，英文仅补充人称。 |

### apache/apisix

| 文件 | 旧英 | 新英 | 旧中 | 方式 | 判定 | 核对依据 |
| --- | --- | --- | --- | --- | --- | --- |
| benchmark.md | [L143](https://github.com/apache/apisix/blob/45aa74718b8cc3e9ef818ccb17af9a9861719d19/docs/en/latest/benchmark.md?plain=1#L143) | [L143](https://github.com/apache/apisix/blob/75d94c051fc940a174fbdba4ce0588c13fecf864/docs/en/latest/benchmark.md?plain=1#L143) | [L142](https://github.com/apache/apisix/blob/45aa74718b8cc3e9ef818ccb17af9a9861719d19/docs/zh/latest/benchmark.md?plain=1#L142) | literal | 正确 | 高并发压测下的连接上限说明相符，新版改动配置来源并要求重载。 |
| plugins/zipkin.md | [L32](https://github.com/apache/apisix/blob/45aa74718b8cc3e9ef818ccb17af9a9861719d19/docs/en/latest/plugins/zipkin.md?plain=1#L32) | [L36](https://github.com/apache/apisix/blob/75d94c051fc940a174fbdba4ce0588c13fecf864/docs/en/latest/plugins/zipkin.md?plain=1#L36) | [L32](https://github.com/apache/apisix/blob/45aa74718b8cc3e9ef818ccb17af9a9861719d19/docs/zh/latest/plugins/zipkin.md?plain=1#L32) | literal | 正确 | 插件简介中的调用链采集、上报和规范链接对应，新版改写了上报过程。 |
| plugins/limit-req.md | [L98](https://github.com/apache/apisix/blob/45aa74718b8cc3e9ef818ccb17af9a9861719d19/docs/en/latest/plugins/limit-req.md?plain=1#L98) | [L98](https://github.com/apache/apisix/blob/75d94c051fc940a174fbdba4ce0588c13fecf864/docs/en/latest/plugins/limit-req.md?plain=1#L98) | [L104](https://github.com/apache/apisix/blob/45aa74718b8cc3e9ef818ccb17af9a9861719d19/docs/zh/latest/plugins/limit-req.md?plain=1#L104) | exact | 正确 | 组合变量限流的配置示例从此行开始，新版速率从 1 改为 3。 |
| plugins/azure-functions.md | [L122](https://github.com/apache/apisix/blob/45aa74718b8cc3e9ef818ccb17af9a9861719d19/docs/en/latest/plugins/azure-functions.md?plain=1#L122) | [L122](https://github.com/apache/apisix/blob/75d94c051fc940a174fbdba4ce0588c13fecf864/docs/en/latest/plugins/azure-functions.md?plain=1#L122) | [L128](https://github.com/apache/apisix/blob/45aa74718b8cc3e9ef818ccb17af9a9861719d19/docs/zh/latest/plugins/azure-functions.md?plain=1#L128) | literal | 证据不足 | 英文一段在旧译中分成两段。第 126 行引出协议示例，第 128 行是本次改动涉及的端口配置，无法确定唯一段首。 |
| plugins/zipkin.md | [L34](https://github.com/apache/apisix/blob/45aa74718b8cc3e9ef818ccb17af9a9861719d19/docs/en/latest/plugins/zipkin.md?plain=1#L34) | [L38](https://github.com/apache/apisix/blob/75d94c051fc940a174fbdba4ce0588c13fecf864/docs/en/latest/plugins/zipkin.md?plain=1#L38) | [L34](https://github.com/apache/apisix/blob/45aa74718b8cc3e9ef818ccb17af9a9861719d19/docs/zh/latest/plugins/zipkin.md?plain=1#L34) | literal | 正确 | 两个兼容的追踪系统及所支持的接口版本相符，新版调整了顺序与链接。 |
| building-apisix.md | [L50](https://github.com/apache/apisix/blob/45aa74718b8cc3e9ef818ccb17af9a9861719d19/docs/en/latest/building-apisix.md?plain=1#L50) | [L50](https://github.com/apache/apisix/blob/75d94c051fc940a174fbdba4ce0588c13fecf864/docs/en/latest/building-apisix.md?plain=1#L50) | [L49](https://github.com/apache/apisix/blob/45aa74718b8cc3e9ef818ccb17af9a9861719d19/docs/zh/latest/building-apisix.md?plain=1#L49) | exact | 正确 | 安装版本赋值示例的首行正确，新版将版本由 3.10.0 升至 3.12.0。 |
| plugins/kafka-logger.md | [L38](https://github.com/apache/apisix/blob/45aa74718b8cc3e9ef818ccb17af9a9861719d19/docs/en/latest/plugins/kafka-logger.md?plain=1#L38) | [L38](https://github.com/apache/apisix/blob/75d94c051fc940a174fbdba4ce0588c13fecf864/docs/en/latest/plugins/kafka-logger.md?plain=1#L38) | [L36](https://github.com/apache/apisix/blob/45aa74718b8cc3e9ef818ccb17af9a9861719d19/docs/zh/latest/plugins/kafka-logger.md?plain=1#L36) | literal | 正确 | 定位在对应的插件属性表首行。旧译缺少本次改动涉及的请求体和响应体上限两行，只能确认表格位置。 |
| plugin-develop.md | [L120](https://github.com/apache/apisix/blob/45aa74718b8cc3e9ef818ccb17af9a9861719d19/docs/en/latest/plugin-develop.md?plain=1#L120) | [L120](https://github.com/apache/apisix/blob/75d94c051fc940a174fbdba4ce0588c13fecf864/docs/en/latest/plugin-develop.md?plain=1#L120) | [L112](https://github.com/apache/apisix/blob/45aa74718b8cc3e9ef818ccb17af9a9861719d19/docs/zh/latest/plugin-develop.md?plain=1#L112) | neighbors | 正确 | 优先级说明后的启用插件列表引言相符，新版将默认配置文件说明改为默认启用情况。 |

## 复现抽样

1. 依据 [projects.json](projects.json) 准备三个项目各自的两次快照，目录名分别为 slug 和 prior。以 [field.js](field.js) 匹配英中路径，只保留两次都有同一配对路径的页面。读取旧英文、新英文和旧中文，去掉开头 BOM 并统一换行。
2. 对原文发生变化的页面运行 [delta.plan](../src/delta.js)。从修改块中筛出 targetLine 非空且 eligible 为假的候选。不按文本难度、方法、行号相同与否或最终判定挑选。
3. 按 slug、仓库根相对英文路径、旧英文行号、新英文行号的顺序，将各值以一个 NUL 字符连接。行号从 1 开始，使用十进制数字。将 UTF-8 字节的 SHA-256 十六进制字符串按升序排列，每个项目取前 8 项。保留同一文件的不同修改块。
4. 与 [natural.json](natural.json) 逐项核对路径、三个行号与定位方式，然后附上已保存的 AI 判定及依据。输入摘要覆盖仓库版本、路径和归一化后的三份文本。

从 DocPair 根目录运行，TREES 为六个快照目录的共同父目录。默认输出本页，--json 输出统计与抽样明细，--check 核对已发布的报告。命令仅在本地读取文件。

~~~sh
node eval/natural.js TREES
node eval/natural.js TREES --json
node eval/natural.js TREES --check
~~~

输入 SHA-256 为 `e7dd84d577688ceb84dfef5bd57239f08dc4df2f40d5803947b74e333d1e1afd`。

2.0.0 列是归档引擎在同一组输入上的实测记录，当前脚本只重跑 6.0.0。复核旧值时，可在 2.0.0 代码中用同样的文件对和三份输入调用 plan，统计 kind 为 modified 且 targetLine 非空的块。旧版 src/delta.js 文件的 SHA-256 为 `41190ceaa580308238b53c3a2d9dc850f113279083959e935f7ac241981aca0e`。

## 如何理解结果

三个项目的样本量相同，候选总数不同。同一文件可贡献多条，且代码、表格和链接等技术标记有助定位。抽查排除了未定位和可拟稿项，无法判断多少未定位块确有对应译文，也不能据此估计所有行号的正确率、译文质量或自动写入安全性。更多受控对照见[增量定位实验](locations.md)。

Coverage counts modified blocks with a reported target line on real historical snapshots. AI reviewed eight read-only locations per repository against both English versions and the old Chinese translation. There was no independent human labeling. The sample excludes unlocated and draftable changes. The links point to pinned source lines. The offline replay validates coordinates and reuses stored verdicts.
