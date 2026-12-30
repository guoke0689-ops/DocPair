# Checking a public documentation tree · VitePress 1.6.4

DocPair 1.0.0 reproduced the 0.2.0 findings when it checked all **36 English–Chinese Markdown pairs** under `docs/en` and `docs/zh` in [VitePress v1.6.4](https://github.com/vuejs/vitepress/releases/tag/v1.6.4). The snapshot is pinned to [1fc537b](https://github.com/vuejs/vitepress/commit/1fc537b78cda287fa23c1129a815ad9455fd8106). The results describe that historical revision only. This is our own offline check. The upstream project has no stated involvement.

## Findings

All files paired by path. Eleven pairs triggered at least one finding. We inspected all four `missing-section` results against the two files at that commit. Three sections had no counterpart in the corresponding Chinese page. The fourth page contained a translated title with malformed Markdown.

| Topic | English lines | Chinese context | Interpretation |
| --- | --- | --- | --- |
| Container attributes | [Markdown 228–248](https://github.com/vuejs/vitepress/blob/1fc537b78cda287fa23c1129a815ad9455fd8106/docs/en/guide/markdown.md#L228-L248) | [226–230](https://github.com/vuejs/vitepress/blob/1fc537b78cda287fa23c1129a815ad9455fd8106/docs/zh/guide/markdown.md#L226-L230) | The Chinese page jumps to the next heading without the attribute example. |
| Editor integration | [Using Vue 259–291](https://github.com/vuejs/vitepress/blob/1fc537b78cda287fa23c1129a815ad9455fd8106/docs/en/guide/using-vue.md#L259-L291) | [246–256](https://github.com/vuejs/vitepress/blob/1fc537b78cda287fa23c1129a815ad9455fd8106/docs/zh/guide/using-vue.md#L246-L256) | The translated file ends before the editor instructions. |
| Accessibility label | [Theme configuration 447–452](https://github.com/vuejs/vitepress/blob/1fc537b78cda287fa23c1129a815ad9455fd8106/docs/en/reference/default-theme-config.md#L447-L452) | [426–433](https://github.com/vuejs/vitepress/blob/1fc537b78cda287fa23c1129a815ad9455fd8106/docs/zh/reference/default-theme-config.md#L426-L433) | The entry for `skipToContentLabel` is absent between adjacent settings. |
| Migration title | [Migration 1](https://github.com/vuejs/vitepress/blob/1fc537b78cda287fa23c1129a815ad9455fd8106/docs/en/guide/migration-from-vitepress-0.md#L1) | [1](https://github.com/vuejs/vitepress/blob/1fc537b78cda287fa23c1129a815ad9455fd8106/docs/zh/guide/migration-from-vitepress-0.md#L1) | An extra character precedes the heading marker. Fix the markup and keep the translation. |

The remaining 20 warnings comprise seven inline literals, seven possible untranslated passages, five links and one number. They have no complete set of verified labels. In particular, examples often retain English text deliberately. A warning merits inspection and may be harmless.

## Reproduce locally

Download the [pinned source archive](https://github.com/vuejs/vitepress/archive/1fc537b78cda287fa23c1129a815ad9455fd8106.zip) and extract it outside DocPair. Use the directory containing the extracted `docs/` tree as `VP`. From the DocPair root, run these commands with Node.js 18 or newer. They neither install nor run VitePress.

```sh
VP="../vitepress-1fc537b78cda287fa23c1129a815ad9455fd8106"
node bin/docpair.js "$VP/docs/en" "$VP/docs/zh" --format github
```

Expect **exit code 1**, 36 paired paths, four errors and 20 warnings. For the full local evidence, replace `--format github` with `--json`. An invalid path returns 2. No upstream Markdown files are bundled in DocPair or sent to any model.

## What changed during this check

An early build misread [a nested code fence](https://github.com/vuejs/vitepress/blob/1fc537b78cda287fa23c1129a815ad9455fd8106/docs/zh/guide/cms.md#L22-L56) and hid a translated section. Localized links such as [this one](https://github.com/vuejs/vitepress/blob/1fc537b78cda287fa23c1129a815ad9455fd8106/docs/zh/guide/asset-handling.md#L5) were also flagged, and script, style or snippet lines sometimes looked like untranslated prose. The parser now accounts for list indentation, recognizes matching `cn.` hosts and ignores common VitePress code blocks. Small original [regression cases](../test/check.test.js) exercise these behaviors.

This snapshot informed development. No one labeled every passage or searched exhaustively for missed issues. No accuracy estimate, user count or adoption claim follows from the scan. See the separate [synthetic comparison](results.md).

## 中文摘要

使用 DocPair 1.0.0 复跑，提示与 0.2.0 一致。在 VitePress v1.6.4 的 36 对文档中，11 对触发了提示。核对全部 4 条缺章提示后，发现 3 处在同名中文页面没有对应章节，另 1 处标题已经翻译，但 Markdown 标记前多了一个字符。其余 20 条警告尚未完整标注。上表链接都指向当时的具体行，不能据此判断上游当前版本的状态。此次工程试跑用于调试解析器，未获得上游背书，也没有使用付费接口。
