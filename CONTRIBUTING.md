# Contributing to DocPair · 参与贡献

English and Chinese reports are both welcome. A small pair of Markdown snippets that demonstrates a missed translation or a false alarm is especially helpful.

欢迎用中文或英文反馈。请用**可公开的最小原文和译文**复现漏报或误报，注明翻译方向、应提示的行号和实际结果。

## Share a case · 提供样例

1. Start with a synthetic example or material you have permission to publish. Remove private names, links, paths and credentials. Check headings and exported reports too.
2. Keep just enough Markdown to reproduce the behavior. Preserve headings, blank lines, anchors and code fences when they affect the result.
3. State the direction, how you ran the check and what a reviewer should see. For a miss, name the missing instruction. For a false alarm, explain why the translation is complete.

Save the example locally if there is no public issue tracker yet. For a potential vulnerability, see [SECURITY.md](SECURITY.md).

没有公开反馈区时，可先在本地保存样例。涉及漏洞或数据泄露，请按[安全指南](SECURITY.md)私下处理。

## Test a change · 验证改动

Run these from the project root with Node.js 18 or newer. No dependency installation or API key is needed.

```sh
npm test
npm run check:docs
npm run eval
```

- For a rule change, add a regression test and a valid translation that should pass. Try both language directions where relevant. Keep evaluation labels tied to the text, even when the checker disagrees.
- For a UI change, try the smallest example in `index.html`. For changes to the web app or bundled examples, run `npm run build` and check the standalone page too.
- Update both README files when behavior changes. Describe any remaining mistakes in the pull request.

改规则时，请同时提供应提示和应放行的样例。评测标签依据原文与译文确定。常规测试和离线评测无需联网。远程 API 评测须通过独立命令手动启用，贡献代码无需调用 API。
