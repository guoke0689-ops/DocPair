# Semantic review · 多语语义审查

The optional Node.js CLI compares one source and one translation. It proposes edits for **human review** and never writes to either file. It accepts any distinct pair of English (`en`), Chinese (`zh`), Japanese (`ja`), French (`fr`), Spanish (`es`) and German (`de`). The defaults are English to Chinese.

这是独立的可选命令。**默认仅在本机预估费用**，不会生成模型建议。选择联网后，两个文件的完整内容都会发送给 OpenAI。请先确认有权外发，检查正文、注释、元数据、代码和内部链接。检测常见密钥的规则可能漏检。

## 1. Preview locally · 本地预演

Run from the project root with Node.js 18 or later. No package installation or API key is needed.

```sh
node bin/semantic.js examples/semantic/source.en.md examples/semantic/target.zh.md --from en --to zh
node bin/semantic.js examples/semantic/source.en.md examples/semantic/target.zh.md --model gpt-5.4
node test/semantic.test.js
```

The [English example](../examples/semantic/source.en.md) requires approval before viewing a calendar. The [Chinese translation](../examples/semantic/target.zh.md) incorrectly grants access on submission. The preview reports `mode: "offline-preview"`, `requests: 0`, `referenceUsd` and an empty `findings` array. The tests simulate responses without network access.

每个文件须为非空 UTF-8 格式的 `.md`、`.mdx` 或 `.markdown` 普通文件，最大 64 KiB。请勿使用符号链接。编码后的请求过大时，请拆成较短的对应段落。文件内的链接不会被抓取，示例代码不会被执行。

## 2. Opt into a single paid request · 按需联网

**The next command sends both documents and may incur charges.** Only continue with an authorized API project. Set `OPENAI_API_KEY` through a trusted environment or secret manager. Keep it out of source files, command-line arguments and reports. Choose a new output filename to avoid overwriting an existing report.

```sh
node bin/semantic.js examples/semantic/source.en.md examples/semantic/target.zh.md --from en --to zh --model gpt-5.4-mini --live --max-usd 0.05 > review.json
```

`--live`, a positive decimal `--max-usd` and the environment key are all required. The CLI makes at most one [Responses API](https://developers.openai.com/api/reference/resources/responses/methods/create) request. It sends the two normalized texts and language codes with a fixed review instruction and [strict output schema](https://developers.openai.com/api/docs/guides/structured-outputs). File paths stay local. It sets `store: false`, uses no tools, refuses redirects, times out after 75 seconds and never retries automatically.

| Model flag · 模型 | Snapshot · 固定版本 | Input USD / 1M | Output USD / 1M |
| --- | --- | ---: | ---: |
| [gpt-5.4-mini](https://developers.openai.com/api/docs/models/gpt-5.4-mini) (default) | gpt-5.4-mini-2026-03-17 | 0.75 | 4.50 |
| [gpt-5.4](https://developers.openai.com/api/docs/models/gpt-5.4) | gpt-5.4-2026-03-05 | 2.50 | 15.00 |

The preview reserves the serialized request's byte count plus 1,024 as estimated input tokens and 2,400 output tokens, using the listed standard rates. The CLI blocks a request above your local budget estimate. On a completed request, `usage.input` and `usage.output` come from the API. `estimatedUsd` uses these counts without cache discounts.

**预算是本机估算，无法保证实际账单上限。** 请先核对上表链接中的现行价格。若请求超时、返回错误或缺少用量，先查 API 账单再决定是否重试。关闭响应存储仍会发生数据传输。

## 3. Verify and decide · 逐项核对

JSON goes to standard output. Exit 0 means the command completed. Exit 2 and an `error` field mean the review failed. An empty result from a failed request or preview says nothing about translation quality.

A successful live report contains `mode`, `model`, `sourceLang`, `targetLang`, `sourceSha256`, `targetSha256` and up to eight `findings`. The hashes cover UTF-8 text after stripping one leading BOM and converting CRLF or CR to LF. Other whitespace is preserved.

下面是一条手写的示例建议，仅解释字段。此次交付没有调用真实模型。

```json
{
  "code": "omission",
  "sourceLine": 3,
  "targetLine": 3,
  "sourceQuote": "The organizer must approve the request before guests can view the calendar.",
  "targetQuote": "来宾提交申请后就能查看日历。",
  "suggestion": "组织者批准申请后，来宾才能查看日历。",
  "reason": "原译漏掉须经组织者批准的条件。"
}
```

Codes are `omission`, `mistranslation`, `untranslated` and `terminology`. Both quotes must match exactly once in their respective texts. The local validator calculates one-based line numbers and rejects overlapping edits, unsafe markup, ambiguous quotes and malformed output. Any invalid suggestion invalidates the entire response.

只导入无错误且标有 `live` 的报告，核对两份文件的摘要、行号、原文和译文。建议仅替换 `targetQuote` 对应的一处完整片段。报告包含原文摘录，请妥善保存。核对时尤其留意条件、否定词和数量，确认无误后再决定是否采纳。

This review targets single-line prose. Code, links, complex markup, repeated passages and entirely absent sections without a target span can be skipped. Use the regular offline structural checker alongside it. A valid quote proves the location only. Treat the text and every proposed edit as untrusted, and verify the meaning yourself.

## 4. Import in the browser · 导入网页

Open the two original files in text mode with the same translation direction. Use **Model review** to choose a report file or paste its JSON. A change in either file, even a missing final newline, can prevent import. If the browser lacks Web Crypto, use the standalone file in a modern browser or an HTTPS origin. Hash matching checks document identity only. Verify the report's source and each change yourself.

在文本模式打开完全相同的原文和译文，用“模型审查”选择报告文件或粘贴 JSON。引文、行号和文档摘要全部匹配才会显示建议。采纳仅改动编辑区，手工编辑会使旧模型建议失效。请用“下载译文副本”另存，不要把 API 密钥粘贴到网页里。
