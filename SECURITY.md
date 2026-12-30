# Security and privacy · 安全与隐私

## What leaves your device · 数据边界

The browser, ordinary checker, sync CLI, GitHub Action, test suite and offline previews do not send document content to a model. The page keeps its state in memory. Save a copy of your work or export counts before closing it.

- [Semantic review](docs/semantic.md) with explicit live mode sends **both complete input files**, including comments and metadata, to OpenAI. Limit reviews to approved material. Its credential checks are incomplete. Keep keys in the environment of a trusted local process, away from pull requests.
- [Paragraph drafting](docs/delta.md) sends selected new source paragraphs only in explicit live mode. Review the exact passages and permissions first. The preview and JSON report contain excerpts. A patch contains surrounding lines from the translation. Protect all three.
- [Model evaluation](docs/model-eval.md) in live mode sends only the bundled, pinned synthetic evaluation inputs. Neither command automatically retries. Cost estimates cannot enforce a server-side spending cap.
- Exported CLI and Markdown reports may contain file paths, headings, terms, source text, translations and suggestions. Sync reports contain paths, status and diagnostics. Snapshots include content hashes. Review reports before sharing. Do not publish private examples or unredacted reports.
- Model suggestions are untrusted text. File hashes protect against applying a report to a different version. They cannot establish who created the report, translation quality or safety. Review all edits and your downloaded Markdown before publishing or rendering it.
- Use read-only permissions in CI. Review changes to workflows, scripts, terms, snapshots and baselines. Do not supply secrets when running code from untrusted contributors.

网页、本地检查、同步和常规 CI 不会调用模型。只有显式启用付费模式才会发出模型请求。段落拟稿只发送选中的新版原文片段，文档审查会发送两份完整文件，评测命令只发送内置合成样本。摘要匹配无法证明报告来自可信来源。请检查每条建议，不要公开包含私密内容的报告。项目概览的记录只保存时间和数量，关页前须另行导出。

## Report a vulnerability · 私下报告漏洞

If the repository offers private vulnerability reporting, use it. Otherwise, contact the person who provided the package privately to arrange a secure channel. Until one is available, keep the details private.

Include the affected version or revision, operating system, browser or Node.js version, a minimal synthetic example and the observed impact. Replace secrets with placeholders. If a real credential was exposed, revoke or rotate it promptly through its provider.

请勿将漏洞细节、真实密钥或私有文档贴到公开 issue 或拉取请求中。可使用仓库的私密漏洞报告功能，或私下联系源码包提供者。仅用自写样例描述复现过程和影响。
