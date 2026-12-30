# 如何读一个历史插入点

DocPair 6.0 用旧英文、新英文和旧中文推断位置。得到结果后，再打开同次提交的新中文核对。下面三例都是只读建议，行号和方向始终相对于旧中文。所有链接锁定到对应提交。

## 1. 路由守卫新增一种写法，放在旧中文第 78 行之前

[旧英文 L76–86](https://github.com/vuejs/router/blob/13303bd025c1643685cb6f24776edeaebbbe7277/packages/docs/guide/essentials/dynamic-matching.md#L76-L86) 和 [旧中文 L76–86](https://github.com/vuejs/router/blob/13303bd025c1643685cb6f24776edeaebbbe7277/packages/docs/zh/guide/essentials/dynamic-matching.md#L76-L86) 只有一个选项式组件示例。忽略缩进和整行注释后，能认出相同的守卫函数和数据赋值。页面上方还有监听参数的示例，代码不同。

[新英文 L98–126](https://github.com/vuejs/router/blob/2d0a79def756db3284fc848098d6fec81ac893a4/packages/docs/guide/essentials/dynamic-matching.md#L98-L126) 把示例分成两个标签页。后一个标签页保留原有守卫逻辑，前一个新增组合式写法。因此新增示例应排在已有代码之前。**只给新增示例标一个点**，不会把标签页外框或改写过的旧代码也当作新示例。

[新中文 L95–123](https://github.com/vuejs/router/blob/2d0a79def756db3284fc848098d6fec81ac893a4/packages/docs/zh/guide/essentials/dynamic-matching.md#L95-L123) 已按这一顺序补入，第 99 行为新增写法，第 111 行为原有写法。维护者仍要检查分组语法、脚本边界和两种写法对应的说明，不能直接在旧文件中粘贴单个代码块。

## 2. 两个云服务配置小节，共用旧中文第 1511 行之前的边界

[旧英文 L1493–1502](https://github.com/apache/apisix/blob/45aa74718b8cc3e9ef818ccb17af9a9861719d19/docs/en/latest/admin-api.md#L1493-L1502) 的 Vault 响应示例之后直接进入应答参数。[旧中文 L1504–1513](https://github.com/apache/apisix/blob/45aa74718b8cc3e9ef818ccb17af9a9861719d19/docs/zh/latest/admin-api.md#L1504-L1513) 保留同一段完整示例，紧接着的应答参数标题还带有对应锚点。页面多次出现同名标题，单凭标题文字无法确定是哪一处。

[新英文 L1558–1663](https://github.com/apache/apisix/blob/75d94c051fc940a174fbdba4ce0588c13fecf864/docs/en/latest/admin-api.md#L1558-L1663) 在这两个标记之间加入 AWS 和 GCP 配置。这里有 **14 个新增块，但只有一个插入位置**。两个小节内部的参数表、配置和响应示例还需按原文顺序排好。

[新中文 L1568–1675](https://github.com/apache/apisix/blob/75d94c051fc940a174fbdba4ce0588c13fecf864/docs/zh/latest/admin-api.md#L1568-L1675) 在第 1575、1619 行分别补入两个小节，应答参数移至第 1673 行。复跑时不再给这 14 块插入点。维护者仍需逐项核对字段、适用条件以及各示例所属的服务商。

## 3. 迁移指南新增回调变更说明，放在旧中文第 441 行之前

[旧英文 L433–446](https://github.com/vuejs/router/blob/13303bd025c1643685cb6f24776edeaebbbe7277/packages/docs/guide/migration/index.md#L433-L446) 中路由属性编码与 TypeScript 变更两节相邻。[旧中文 L426–441](https://github.com/vuejs/router/blob/13303bd025c1643685cb6f24776edeaebbbe7277/packages/docs/zh/guide/migration/index.md#L426-L441) 也保留了这两个标题，行号因其他内容和译注而偏移。两侧的技术名称分别提供了定位依据。

[新英文 L433–452](https://github.com/vuejs/router/blob/2d0a79def756db3284fc848098d6fec81ac893a4/packages/docs/guide/migration/index.md#L433-L452) 在两节之间加入导航方法回调变更的标题、解释和原因。旧译的编码说明也提到导航方法，但没有包含这组回调的变更说明。三个块应放在同一个小节内，位于 TypeScript 标题之前。

[新中文 L433–448](https://github.com/vuejs/router/blob/2d0a79def756db3284fc848098d6fec81ac893a4/packages/docs/zh/guide/migration/index.md#L433-L448) 到第 448 行仍直接进入 TypeScript 变更。**该快照中仍缺这一节**，复跑时参考点随标题移到第 448 行之前。维护者应先核对页面适用版本及其他章节是否已有等价说明。

## 复核范围

对照[历史定位清单](additions.json)，另外逐处核对了全部 25 个参考位置的原文起始行、旧译相邻内容、插入方向和只读状态。其中 16 处涉及正文或示例，9 处属于 HTML 元数据。详细依据见[逐处记录](additions.md)。这些判断由 AI 完成，缺少独立人工标注。上游中文快照仅用于复核，不能据此认定上游采纳过工具建议。
