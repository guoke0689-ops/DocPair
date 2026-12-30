# 历史新增块的插入位置 · Historical insertion sites

在三个仓库的相同 919 个新增块上，**明确的只读插入位置从 17 处增加到 25 处**，涉及 21 个文件。得到位置的块从 87 个增加到 120 个，覆盖率由 9.5% 提高至 13.1%。两个版本都没有开放拟稿权限。

| 项目 | 新增块 | 5.0 有点的块 | 6.0 有点的块 | 不同位置 5.0 → 6.0 | 6.0 仅范围 | 疑似已有 | 无定位 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| vitepress164 | 25 | 24 | 24 | 4 → 4 | 0 | 1 | 0 |
| router | 130 | 3 | 10 | 1 → 6 | 106 | 4 | 10 |
| apisix | 764 | 60 | 86 | 12 → 15 | 552 | 26 | 100 |
| 合计 | 919 | 87 | 120 | 17 → 25 | 658 | 31 | 110 |

## 如何理解这 33 个新定位

- 11 块原先只有区间，22 块原先没有定位。其中 28 块落在 8 处新位置，5 块补到凭证章节原有的同一个位置。以仓库、文件、旧译行号和前后方向区分位置。一次新增整章可能只产生一个位置。
- 新增方法在相邻标题、完整代码示例、接口路径或页首注释的支持下标出边界。代码分组改写只给新增的示例一个相对位置，维护者仍要重排旧示例和分组标记。接口页末尾还可能缺少其他旧内容。
- 针对新增覆盖的 33 块，先用旧英文、新英文和旧中文求位置，再单独换成新中文复跑。AI 对读后判断，**24 块已有对应内容，均未再给出插入点**。另 9 块仍缺，均保留只读位置，其中 6 块来自中文快照未变化的接口页。没有插入点也可能源于证据不足。
- 这批历史文档用于开发和回归。AI 复核了全部 25 处的上下文，包含沿用的 17 处记录，另行复核了凭证章节新增覆盖的块。所有边界都能找到上下文依据，9 处涉及 HTML 元数据。缺少独立人工标注，不能推断自然提交的定位准确率或上游采纳情况。799 块仍无明确点。

## 复跑

使用[固定提交](projects.json)及[本地快照流程](reproduce.md)。每个仓库需有当前与历史两个目录，文件对按仓库内路径取交集。脚本只读取 Markdown，并在内存中运行 DocPair。可选的归档参数先核对两个旧引擎文件的 SHA-256，再执行它们。

~~~sh
node eval/additions.js "$TREES" --check
node eval/additions.js "$TREES" --v5 ../v5.0.0/DocPair/src/delta.js --check
node test/history.test.js
~~~

默认命令重算当前版，并对照已存的 5.0 记录。带 `--v5` 的命令重新执行两个版本。两者都核验输入、逐块决定、全部插入点、复核记录指纹和新版中文复跑结果。程序不能验证评语的内容。参考[位置与基线](additions.json)、[逐项评语](position-review.json)、[无标记正文恢复](plain.md)和[受控插句](insertions.md)。

## 逐处复核

每行一个旧中文边界。新版英文链接指向该组首块。新中文列只跟踪本轮增加的块，仍缺时链接指向相邻参照。

| 文件 | 新英文 | 旧中文位置 | 块数 | 本轮增加 | 新中文 | AI 复核依据 |
| --- | --- | --- | ---: | ---: | --- | --- |
| vitepress164 · markdown.md | [L228](https://github.com/vuejs/vitepress/blob/1fc537b78cda287fa23c1129a815ad9455fd8106/docs/en/guide/markdown.md#L228) | [L228 之前](https://github.com/vuejs/vitepress/blob/78c4d3dda085f31912578237dfbe7b1c62f48859/docs/zh/guide/markdown.md#L228) | 8 | — | — | 容器属性小节及演示共 8 块，接在自定义标签示例之后、原始容器小节之前。新中文在此仍缺该小节。 |
| vitepress164 · routing.md | [L204](https://github.com/vuejs/vitepress/blob/1fc537b78cda287fa23c1129a815ad9455fd8106/docs/en/guide/routing.md#L204) | [L201 之前](https://github.com/vuejs/vitepress/blob/78c4d3dda085f31912578237dfbe7b1c62f48859/docs/zh/guide/routing.md#L201) | 2 | — | — | 函数式路径重写的说明和示例位于路径编译说明之后、相对链接警告之前。旧译第 201 行正是警告起点。 |
| vitepress164 · using-vue.md | [L259](https://github.com/vuejs/vitepress/blob/1fc537b78cda287fa23c1129a815ad9455fd8106/docs/en/guide/using-vue.md#L259) | [L256 之后](https://github.com/vuejs/vitepress/blob/78c4d3dda085f31912578237dfbe7b1c62f48859/docs/zh/guide/using-vue.md#L256) | 11 | — | — | 旧英、旧中都以样式结束标签收尾。新版英文在其后追加编辑器补全小节，11 块共用文末边界，中文快照未更新。 |
| vitepress164 · default-theme-config.md | [L447](https://github.com/vuejs/vitepress/blob/1fc537b78cda287fa23c1129a815ad9455fd8106/docs/en/reference/default-theme-config.md#L447) | [L447 之前](https://github.com/vuejs/vitepress/blob/78c4d3dda085f31912578237dfbe7b1c62f48859/docs/zh/reference/default-theme-config.md#L447) | 3 | — | — | 跳到正文的标签配置新增在语言菜单与外链图标两项之间。旧译第 447 行是后一项的标题。 |
| router · data-fetching.md | [L19](https://github.com/vuejs/router/blob/2d0a79def756db3284fc848098d6fec81ac893a4/packages/docs/guide/advanced/data-fetching.md#L19) | [L17 之前](https://github.com/vuejs/router/blob/13303bd025c1643685cb6f24776edeaebbbe7277/packages/docs/zh/guide/advanced/data-fetching.md#L17) | 1 | 1 | [已补 L19](https://github.com/vuejs/router/blob/2d0a79def756db3284fc848098d6fec81ac893a4/packages/docs/zh/guide/advanced/data-fetching.md#L19) | 旧译以模板和请求脚本两个示例开始，新英文将它们合为后一个选项，并在其前新增组合式写法。新中文第 19 行印证顺序，分组仍需重排。 |
| router · extending-router-link.md | [L14](https://github.com/vuejs/router/blob/2d0a79def756db3284fc848098d6fec81ac893a4/packages/docs/guide/advanced/extending-router-link.md#L14) | [L12 之前](https://github.com/vuejs/router/blob/13303bd025c1643685cb6f24776edeaebbbe7277/packages/docs/zh/guide/advanced/extending-router-link.md#L12) | 1 | 1 | [已补 L14](https://github.com/vuejs/router/blob/2d0a79def756db3284fc848098d6fec81ac893a4/packages/docs/zh/guide/advanced/extending-router-link.md#L14) | 旧译链接组件的选项式脚本与模板可辨认。新中文在对应代码前添加组合式版本，同时重排原示例内部结构。 |
| router · dynamic-matching.md | [L65](https://github.com/vuejs/router/blob/2d0a79def756db3284fc848098d6fec81ac893a4/packages/docs/guide/essentials/dynamic-matching.md#L65) | [L62 之前](https://github.com/vuejs/router/blob/13303bd025c1643685cb6f24776edeaebbbe7277/packages/docs/zh/guide/essentials/dynamic-matching.md#L62) | 1 | 1 | [已补 L65](https://github.com/vuejs/router/blob/2d0a79def756db3284fc848098d6fec81ac893a4/packages/docs/zh/guide/essentials/dynamic-matching.md#L65) | 旧译这里用实例方法监听参数。新中文先列组合式监听，再保留实例写法，与原例之前的参考点一致。 |
| router · dynamic-matching.md | [L102](https://github.com/vuejs/router/blob/2d0a79def756db3284fc848098d6fec81ac893a4/packages/docs/guide/essentials/dynamic-matching.md#L102) | [L78 之前](https://github.com/vuejs/router/blob/13303bd025c1643685cb6f24776edeaebbbe7277/packages/docs/zh/guide/essentials/dynamic-matching.md#L78) | 1 | 1 | [已补 L99](https://github.com/vuejs/router/blob/2d0a79def756db3284fc848098d6fec81ac893a4/packages/docs/zh/guide/essentials/dynamic-matching.md#L99) | 旧译在导航守卫提示后展示组件内守卫。新版加入组合式守卫作为前一选项，区别于上方的监听示例。 |
| router · route-matching-syntax.md | [L117](https://github.com/vuejs/router/blob/2d0a79def756db3284fc848098d6fec81ac893a4/packages/docs/guide/essentials/route-matching-syntax.md#L117) | [L115 之后](https://github.com/vuejs/router/blob/13303bd025c1643685cb6f24776edeaebbbe7277/packages/docs/zh/guide/essentials/route-matching-syntax.md#L115) | 3 | — | — | 可选路由参数的补充规则、示例和演练链接位于原有限制说明后、调试小节前。中文快照未更新。 |
| router · index.md | [L446](https://github.com/vuejs/router/blob/2d0a79def756db3284fc848098d6fec81ac893a4/packages/docs/guide/migration/index.md#L446) | [L441 之前](https://github.com/vuejs/router/blob/13303bd025c1643685cb6f24776edeaebbbe7277/packages/docs/zh/guide/migration/index.md#L441) | 3 | 3 | [仍缺 L448](https://github.com/vuejs/router/blob/2d0a79def756db3284fc848098d6fec81ac893a4/packages/docs/zh/guide/migration/index.md#L448) | 路由属性编码与 TypeScript 两节在旧译中相邻，新增回调变更位于两节之间。新中文第 448 行仍直接进入类型变更，缺少回调小节。 |
| apisix · admin-api.md | [L871](https://github.com/apache/apisix/blob/75d94c051fc940a174fbdba4ce0588c13fecf864/docs/en/latest/admin-api.md#L871) | [L885 之前](https://github.com/apache/apisix/blob/45aa74718b8cc3e9ef818ccb17af9a9861719d19/docs/zh/latest/admin-api.md#L885) | 9 | 5 | [已补 L904](https://github.com/apache/apisix/blob/75d94c051fc940a174fbdba4ce0588c13fecf864/docs/zh/latest/admin-api.md#L904) | 消费者与上游之间的凭证章节原有 4 块定位。新增 5 块为请求参数表及使用示例，均属同一位置。新中文第 885 行开节，第 904 行有参数表，第 925 行起列示例。 |
| apisix · admin-api.md | [L1565](https://github.com/apache/apisix/blob/75d94c051fc940a174fbdba4ce0588c13fecf864/docs/en/latest/admin-api.md#L1565) | [L1511 之前](https://github.com/apache/apisix/blob/45aa74718b8cc3e9ef818ccb17af9a9861719d19/docs/zh/latest/admin-api.md#L1511) | 14 | 14 | [已补 L1575](https://github.com/apache/apisix/blob/75d94c051fc940a174fbdba4ce0588c13fecf864/docs/zh/latest/admin-api.md#L1575) | 旧译的 Vault 示例紧邻应答参数。新中文在两者之间补充两个云服务商的配置、请求与响应，第 1575、1619 行分别开节。 |
| apisix · control-api.md | [L489](https://github.com/apache/apisix/blob/75d94c051fc940a174fbdba4ce0588c13fecf864/docs/en/latest/control-api.md#L489) | [L236 之后](https://github.com/apache/apisix/blob/45aa74718b8cc3e9ef818ccb17af9a9861719d19/docs/zh/latest/control-api.md#L236) | 6 | 6 | [仍缺 L236](https://github.com/apache/apisix/blob/75d94c051fc940a174fbdba4ce0588c13fecf864/docs/zh/latest/control-api.md#L236) | 旧译止于插件元数据接口的响应示例，原文末尾还有未译的重载接口。新增的两个发现接口可排在译文末尾，需预留前者顺序。新中文未变。 |
| apisix · limit-conn.md | [L29](https://github.com/apache/apisix/blob/75d94c051fc940a174fbdba4ce0588c13fecf864/docs/en/latest/plugins/limit-conn.md#L29) | [L27 之后](https://github.com/apache/apisix/blob/45aa74718b8cc3e9ef818ccb17af9a9861719d19/docs/zh/latest/plugins/limit-conn.md#L27) | 1 | — | — | HTML 元数据。旧译第 27 行结束许可注释，新中文在其后、插件简介前加入并发限制页的规范链接。 |
| apisix · limit-count.md | [L29](https://github.com/apache/apisix/blob/75d94c051fc940a174fbdba4ce0588c13fecf864/docs/en/latest/plugins/limit-count.md#L29) | [L28 之后](https://github.com/apache/apisix/blob/45aa74718b8cc3e9ef818ccb17af9a9861719d19/docs/zh/latest/plugins/limit-count.md#L28) | 1 | — | — | HTML 元数据。中文许可注释比英文晚一行结束。新中文第 30 行起的规范链接块印证第 28 行之后的位置。 |
| apisix · opentelemetry.md | [L29](https://github.com/apache/apisix/blob/75d94c051fc940a174fbdba4ce0588c13fecf864/docs/en/latest/plugins/opentelemetry.md#L29) | [L28 之后](https://github.com/apache/apisix/blob/45aa74718b8cc3e9ef818ccb17af9a9861719d19/docs/zh/latest/plugins/opentelemetry.md#L28) | 1 | — | — | HTML 元数据。追踪插件页的规范链接位于许可注释结束处与简介标题之间。新中文第 30 行开始该块。 |
| apisix · opentelemetry.md | [L39](https://github.com/apache/apisix/blob/75d94c051fc940a174fbdba4ce0588c13fecf864/docs/en/latest/plugins/opentelemetry.md#L39) | [L36 之前](https://github.com/apache/apisix/blob/45aa74718b8cc3e9ef818ccb17af9a9861719d19/docs/zh/latest/plugins/opentelemetry.md#L36) | 6 | — | — | 配置小节位于简介与属性表之间，新中文第 38 行也在此开节。6 个定位项共用边界，夹在其中的命令另行核对。 |
| apisix · prometheus.md | [L30](https://github.com/apache/apisix/blob/75d94c051fc940a174fbdba4ce0588c13fecf864/docs/en/latest/plugins/prometheus.md#L30) | [L28 之后](https://github.com/apache/apisix/blob/45aa74718b8cc3e9ef818ccb17af9a9861719d19/docs/zh/latest/plugins/prometheus.md#L28) | 1 | — | — | HTML 元数据。许可注释在中英两页均于第 28 行结束，两份新快照均在下一空隙补充监控插件规范链接。 |
| apisix · proxy-cache.md | [L29](https://github.com/apache/apisix/blob/75d94c051fc940a174fbdba4ce0588c13fecf864/docs/en/latest/plugins/proxy-cache.md#L29) | [L27 之后](https://github.com/apache/apisix/blob/45aa74718b8cc3e9ef818ccb17af9a9861719d19/docs/zh/latest/plugins/proxy-cache.md#L27) | 1 | — | — | HTML 元数据。缓存插件页旧中文许可注释末行与旧英文不同，新中文第 29 行在简介之前加入规范链接。 |
| apisix · proxy-mirror.md | [L29](https://github.com/apache/apisix/blob/75d94c051fc940a174fbdba4ce0588c13fecf864/docs/en/latest/plugins/proxy-mirror.md#L29) | [L27 之后](https://github.com/apache/apisix/blob/45aa74718b8cc3e9ef818ccb17af9a9861719d19/docs/zh/latest/plugins/proxy-mirror.md#L27) | 1 | — | — | HTML 元数据。镜像插件页的规范链接应放在旧中文第 27 行的注释结束符外。新中文已在简介前插入。 |
| apisix · public-api.md | [L29](https://github.com/apache/apisix/blob/75d94c051fc940a174fbdba4ce0588c13fecf864/docs/en/latest/plugins/public-api.md#L29) | [L27 之后](https://github.com/apache/apisix/blob/45aa74718b8cc3e9ef818ccb17af9a9861719d19/docs/zh/latest/plugins/public-api.md#L27) | 1 | — | — | HTML 元数据。旧中文注释结束与第一个正文标题之间原为空白，新中文在该处加入公开接口插件的规范链接。 |
| apisix · real-ip.md | [L30](https://github.com/apache/apisix/blob/75d94c051fc940a174fbdba4ce0588c13fecf864/docs/en/latest/plugins/real-ip.md#L30) | [L28 之后](https://github.com/apache/apisix/blob/45aa74718b8cc3e9ef818ccb17af9a9861719d19/docs/zh/latest/plugins/real-ip.md#L28) | 1 | — | — | HTML 元数据。客户端地址插件的规范链接在新中英文均始于第 30 行，对应旧译第 28 行注释结束之后。 |
| apisix · zipkin.md | [L30](https://github.com/apache/apisix/blob/75d94c051fc940a174fbdba4ce0588c13fecf864/docs/en/latest/plugins/zipkin.md#L30) | [L28 之后](https://github.com/apache/apisix/blob/45aa74718b8cc3e9ef818ccb17af9a9861719d19/docs/zh/latest/plugins/zipkin.md#L28) | 1 | 1 | [已补 L30](https://github.com/apache/apisix/blob/75d94c051fc940a174fbdba4ce0588c13fecf864/docs/zh/latest/plugins/zipkin.md#L30) | HTML 元数据。许可注释只有空格变化，旧译注释结束后即为简介。新中文第 30 行在此插入规范链接。 |
| apisix · zipkin.md | [L40](https://github.com/apache/apisix/blob/75d94c051fc940a174fbdba4ce0588c13fecf864/docs/en/latest/plugins/zipkin.md#L40) | [L36 之前](https://github.com/apache/apisix/blob/45aa74718b8cc3e9ef818ccb17af9a9861719d19/docs/zh/latest/plugins/zipkin.md#L36) | 4 | — | — | 静态配置小节在兼容性说明与属性表之间，新中文第 40 行也从这里开节。4 个定位项共用边界，节内另有一段未计入。 |
| apisix · secret.md | [L196](https://github.com/apache/apisix/blob/75d94c051fc940a174fbdba4ce0588c13fecf864/docs/en/latest/terminology/secret.md#L196) | [L193 之后](https://github.com/apache/apisix/blob/45aa74718b8cc3e9ef818ccb17af9a9861719d19/docs/zh/latest/terminology/secret.md#L193) | 38 | — | — | 原有密钥库示例在旧中文第 193 行收尾。新增的 AWS 与 GCP 两节连续追加，38 块共用一个文末边界。新中文第 197、300 行依次开节。 |

**English summary.** Across three fixed revision pairs, 120 of 919 added blocks received read-only insertion points at 25 distinct sites, up from 87 blocks at 17 sites. Of 33 additional blocks, AI review found 24 represented in the newer translations. None of these 24 retained a point on replay. The other nine remained missing. This is a development regression on a small set with shared boundaries and no independent human labels.
