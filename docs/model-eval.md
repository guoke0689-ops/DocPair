# Optional model evaluation · 可选模型评测

Use the same [48 synthetic English–Chinese pairs](../eval/holdout.json) to compare the offline rules and two model snapshots. This experiment asks for a binary verdict and a supporting quote. The [separate semantic review CLI](semantic.md) reviews your own files and proposes edits.

评测只用内置合成材料。**本次未运行付费请求，没有真实模型准确率或账单数据。** 模拟测试用于验证程序，不能代表模型效果。

## 1. Preview locally · 先离线预演

From the project root, run with Node.js 18 or newer. All four commands below are offline, even with an API key present.

```sh
node eval/duel.js
node eval/model.js --limit 4
node eval/model.js --model gpt-5.4 --limit 4
node test/model.test.js
```

`npm run eval:models` also previews both models. The 48 pairs alternate directions starting with English to Chinese. Each request covers one pair. The estimates below assume the listed standard USD rates per million text tokens.

| Model · 模型 | Pinned snapshot | Input | Output | 4 pairs | 48 pairs |
| --- | --- | ---: | ---: | ---: | ---: |
| [gpt-5.4-mini](https://developers.openai.com/api/docs/models/gpt-5.4-mini) (default) | gpt-5.4-mini-2026-03-17 | $0.75 | $4.50 | $0.00774 | $0.09319 |
| [gpt-5.4](https://developers.openai.com/api/docs/models/gpt-5.4) | gpt-5.4-2026-03-05 | $2.50 | $15.00 | $0.02575 | $0.31004 |

`referenceUsd` uses each serialized request's UTF-8 byte count plus 256 as a conservative input token estimate and reserves 192 output tokens. Testing both snapshots on all 48 pairs gives a combined planning estimate of about **$0.40323**. Actual token counts and charges can differ.

上表是本机预演。联网后，程序根据 API 返回的输入和输出 token 数按标准价估算费用，未扣除缓存折扣。请先核对官方现价，实际金额以 API 账单为准。

## 2. Collect reports · 需要时再付费运行

**Each command in this block sends synthetic data to OpenAI and may incur charges.** Only proceed with an authorized API project. Supply `OPENAI_API_KEY` via your environment or secret manager. Keep secrets out of files and commands. Choose unused report filenames before redirecting output. Keep reports out of version control.

以下两条命令分别请求各自的模型，都需要显式启用联网。建议先用同一批 4 对样本检查输出和费用。执行前请确认保存位置，不要覆盖已有报告。

```sh
node eval/model.js --model gpt-5.4-mini --live --limit 4 --max-usd 0.05 > mini.json
node eval/model.js --model gpt-5.4 --live --limit 4 --max-usd 0.05 > full.json
```

- `--live` requires a key, an explicit `--limit` from 1 to 48, and a positive `--max-usd` with up to six decimal places. Calls run serially without retries. Before each call, known costs plus a reserve for the next call must fit the budget. **This check cannot guarantee a spending cap.**
- The evaluator verifies a fixed digest of the synthetic dataset. Each [structured request](https://developers.openai.com/api/docs/guides/structured-outputs) includes instructions, schema and settings plus only three sample fields, `sourceLang`, `source` and `target`. IDs, labels, categories and rationales stay local. Both snapshots use the same instructions, no tools, reasoning effort `none` and `store: false`.
- Refusal, incomplete output, invalid evidence, missing usage or a request failure stops the run. Exit code 2 indicates a rejected command or interrupted run. When `usageComplete` is false, the last request's charge is unknown. Check billing before retrying. Each invocation starts over.

## 3. Compare offline · 按相同样本离线对照

These commands read saved JSON reports without using an API key or making any requests.

```sh
node eval/compare.js mini.json
node eval/duel.js mini.json full.json
```

`compare.js` reevaluates the local rules on the model's scored cases. `duel.js` expects one live report per snapshot with the same `--limit` and current protocol fingerprint. It reuses those checks to validate case order, labels and exact quotes, then verifies per-case token totals and costs. A matching fingerprint identifies the protocol and cannot authenticate a report.

| Field · 字段 | Interpretation · 读法 |
| --- | --- |
| `overall`, `enToZh`, `zhToEn` | TP, FP, FN, TN, precision and recall on pairs scored by both models. 分母为零时比率显示为 null。 |
| `pairedUsage` | Recorded tokens and standard-rate estimates on that same intersection. 用于比较同一批样本的费用。 |
| `coverage` | Each run's requests, scored and unscored counts, and all known usage, including charged refusals. `unknown` 计入已发请求但用量不明的次数。 |
| `excluded` | IDs skipped or unscored on either side. 从两边的配对统计中同时排除。 |
| `disagreements` | Different verdicts, evidence and the expected label's rationale. 打开原始样本逐条复核。 |

Exit code 1 means incomplete paired coverage, 2 means invalid reports. Each positive prediction must cite an exact nonempty substring of the source. Check whether that quote actually supports the verdict. Both models can make the same mistake.

样本规模有限，且同一语料已公开。请保留原始标签，记录分歧、遗漏和不确定项。不要用这些示例推断真实项目准确率。
