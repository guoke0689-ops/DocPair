# 准备可离线打开的静态演示

在 DocPair **源码根目录**使用 Node.js 18 或更新版本运行以下命令。输出目录可以是空目录，或已有父目录下尚不存在的新目录。

```sh
node scripts/site.js ../docpair-site
```

成功后，`../docpair-site/` 下只有一个 `index.html`。样式、脚本、内置演示数据和 MIT 许可都在文件内。可以直接用浏览器打开，不需要安装依赖、启动服务器、联网或提供 API 密钥。构建命令只在本地生成文件，不会发布站点，也不会创建 GitHub Actions 工作流。

## 本地验收

每次测试一个地址时，请在新标签页打开或刷新。网页载入时读取语言参数和页面入口。

| 地址末尾 | 打开的界面 |
| --- | --- |
| `index.html` | 中文增量翻译，显示上次原文、新版原文和当前译文 |
| `index.html#review` | 中文文档审查，检查一对译文或两个目录 |
| `index.html?lang=en` | 英文增量翻译 |
| `index.html?lang=en#review` | 英文文档审查 |

在默认示例中核对链接有效期从 24 小时变为 48 小时。只点击这项的“采纳此段”，补丁预览应仅包含这项修改。新权限限制仍待确认，已删除的段落留给人工处理。详细步骤见[段落更新](delta.md)。

## 公开前检查

- 脚本只读取固定清单内的网页资源和许可。构建使用已审核的内置示例，包含虚构的文档和项目统计。不会收集用户文档、个人报告、申请稿、密钥或上游项目快照，也不会打包整个源码目录。
- 请使用可信的原始源码。脚本会核对 `web/samples.js` 的内容摘要，拒绝未知引用、链接文件和部分常见凭证格式。它无法识别写入源代码的所有隐私数据。若示例校验失败，请恢复已审核的公开示例并检查改动。
- 输出目录已有文件时，命令会停止。重新构建时请选择新的空目录。不要在源码、评测目录或包含私人文件的目录上直接开启静态托管。

需要公开演示时，在取得发布授权并核对成品后，仅将生成的 `index.html` 放到 GitHub Pages 等静态主机的站点根目录，保留文件内的许可。使用支持内联脚本和样式的 HTTPS 主机，不附加统计或第三方脚本。在线访问会向主机请求页面，主机可能记录访问日志。DocPair 在浏览器本地处理用户选择的文档。处理敏感文档时，建议使用已核验的本地副本。

## English quick start

Run `node scripts/site.js ../docpair-site` from a trusted source checkout. The destination must be new or empty. Open the generated `index.html?lang=en` for paragraph updates or `index.html?lang=en#review` for translation review. The standalone page works offline. The command does not publish anything. If authorized, inspect and deploy only the generated HTML file.
