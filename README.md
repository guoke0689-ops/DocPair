# DocPair

[简体中文](README.zh-CN.md) · [MIT](LICENSE) · 6.0.0

DocPair checks translated Markdown for missing passages and changed instructions. Version 6 adds an optional offline multilingual model to locate new paragraphs, including topics outside software. The lightweight checks still run without dependencies or API keys.

[Review an example](examples/release/) · [Update paragraphs](docs/delta.md) · [Install locally](docs/install.md) · [See field results](eval/field.md)

[Build the static demo](docs/site.md) · [Replay historical updates](eval/reproduce.md) · [Check technical markers](docs/markers.md)

## 1. Review a translation

Open `index.html` in a modern browser. The page opens on Updates. Switch to English in the header and select **Review**. The [built-in example](examples/release/) deliberately mistranslates a database migration guide. Try these three checks.

| Line | What to look for | What to do |
| --- | --- | --- |
| 4 | A prohibition became an instruction to delete the production database. | Select the finding, read both sentences and choose **Apply and recheck** to restore the prohibition. |
| 8 | The timeout changed from 30 to 60 seconds. | Check the intended value and correct the translation. |
| 11 | The translation of `dashboard` differs from the [glossary](examples/release/glossary.json). | Use the approved term and compare with the [corrected copy](examples/release/fixed.zh.md). |

Select **Clear**, paste your own pair and press Ctrl/⌘ + Enter. **Folders** compares two roots by case-sensitive relative path. In text mode, download your edited copy before closing. The browser never overwrites the originals. Review paths, quotes and terms before sharing an exported report.

## 2. Check a file or folder

Use Node.js 18 or newer from the project root. The first command shows the demo warnings. The second checks the corrected copy and should pass. The third reports deliberately missing content and exits with code 1.

```sh
node bin/docpair.js examples/release/en.md examples/release/zh.md --glossary examples/release/glossary.json
node bin/docpair.js examples/release/en.md examples/release/fixed.zh.md --glossary examples/release/glossary.json --strict
node bin/docpair.js examples/en examples/zh-CN --json
```

Choose two different languages from English, Chinese, Japanese, German, French and Spanish with `--from` and `--to` (`en`, `zh`, `ja`, `de`, `fr`, `es`). English and Chinese default to each other. Other sources require a target. Folders accept `.md`, `.mdx` and `.markdown`. Exit codes are 0 for pass, 1 for errors or strict warnings, and 2 for invalid input or I/O failure.

A glossary applies to one direction. [Offline review](docs/meaning.md) matches terms across all six languages, recognizes a limited set of commands and checks some English–Chinese conditions. Repeated actions, paraphrases and unit conversions need human judgment. Unique shared heading IDs such as `{#install}` help match reordered sections.

For `swapped-content`, check both sections for instructions that may have traded places. When you see `missing-paragraph`, check whether the translator merged two paragraphs. A surviving identifier elsewhere in the file can hide a local omission. The [marker guide](docs/markers.md) explains how the checker handles repeated identifiers, localized links and table cells. Recheck after each correction because a section can have several differences of the same kind.

## 3. Update paragraphs and prepare a patch

For [paragraph updates](docs/delta.md), supply the last reviewed source, the new source and the current translation, in that order. Pick any supported language pair. Try the [example](examples/delta/) in the browser or preview the plan locally.

```sh
node bin/delta.js examples/delta/before.en.md examples/delta/after.en.md examples/delta/current.zh.md --from en --to zh
```

The updated example extends link validity from 24 to 48 hours, limits link renewal to the project owner and removes a paragraph. Review each suggestion in the browser before accepting it. The translation of the deleted paragraph stays in place for manual review. Export the revised copy as `.md` or the changes as `.patch`. The sample suggestions are handwritten. The CLI preview makes no requests and generates no translations.

**Try the orchard example** in the [offline enhanced edition](docs/local.md). It includes MiniLM and its runtime. The translator added an introduction. Select **Target L7 before** to review the missing step between pruning and pollination. **Quick compare** runs only the rules. **Find gaps locally** adds model evidence without enabling extra drafts.

**Try the Semantic example** in Updates. The translation has an extra introduction. DocPair matches the database backup and server restart on either side of a new archive check. Select **Target L9 before** to see the proposed insertion point. The configuration step is already part of line 13. Both results are read-only. The evidence shows the concepts and line numbers used for each match.

**Try the Insertion example** to review new paragraphs. Choose **Insertion points** to see where the missing `checksum` instruction goes before line 7. **Review ranges** selects lines 9–11 of a rewritten section. **Possibly present** shows the `dry-run` instruction on line 17. Approving only the first paragraph preserves the rest of the translation.

**Try the Shifted example** in Updates. A translator’s note moves the translation down two lines.

1. Select **Located · Read only**. Click **Target L5** to jump from the change on source line 3 to its likely translation. Check the interval change from 20 to 25 minutes manually.
2. Select **Draftable**. Source line 7 maps to translation line 9. Confirm that log retention should change from 15 to 35 days, then click **Approve** and inspect the diff.
3. **Unlocated** shows changes with no reliable line reference. Select **All** to return to the full list.

Location evidence describes the match. You still need to check whether the translation is current. For an addition, a line marked **before** or **after** points to a neighboring block. Several additions can share one reference.

The [patch guide](docs/patch.md) shows how to generate a [candidate patch](examples/pr/candidate.patch) and [PR draft](examples/pr/pr-body.md) from an existing pair. Review the patch for correctness and private context. Run `git apply --check examples/pr/candidate.patch` to test the sample without changing files. The CLI never pushes or opens a PR. The optional maintainer workflow requires separate setup and approval.

## 4. Track changes across projects

In **Overview**, choose **Load sync report** and open [examples/sync/report.json](examples/sync/report.json). Of 6 source files, 5 have translations and 1 of those may be stale. Use **Save totals** to record counts over time. Compare the same scope across runs. Export the history before closing. The browser keeps up to 60 manual entries per session, containing only counts and timestamps.

[Snapshots](docs/sync.md) record the last reviewed file contents by hash. If only the source changes, review its translation. If both change, check whether the translation covers the edit. Update the snapshot after review. The example below intentionally exits with code 1.

```sh
node bin/sync.js check --config examples/sync/projects.json --snapshot examples/sync/reviewed.json
```

For pull requests, use `--format github` for annotations and `--fail-on-new` with a reviewed JSON baseline to gate new findings. The [CI guide](docs/ci.md) covers the [local GitHub Action](action.yml). Keep the issue baseline separate from the sync snapshot.

## 5. Optional model checks

The following commands only preview costs locally. The browser never needs an API key.

```sh
node bin/semantic.js examples/semantic/source.en.md examples/semantic/target.zh.md --from en --to zh
npm run eval:models
```

[Model review](docs/semantic.md) sends **both full documents** to OpenAI in live mode. [Paragraph drafting](docs/delta.md) sends only selected new source passages as document content. Both may cost money. Obtain permission to share the text and spend funds before using `--live`, `--max-usd` and `OPENAI_API_KEY`. The budget check is an estimate.

After a successful live CLI run, open the same inputs in the corresponding browser view and import the JSON report offline. The browser checks the language direction and document hashes. **Model review** also checks quotes and line numbers. Verify every suggestion yourself.

**Upgrading from 5.0** · The browser rejects old paragraph draft reports because the same change ID can refer to a different passage. Rerun the local preview with version 6, review the selected passages and request new drafts only if authorized. You can also enter suggestions by hand.

[Two-model evaluation](docs/model-eval.md) uses bundled synthetic pairs. Compare saved reports from `gpt-5.4-mini` and `gpt-5.4` with `node eval/duel.js mini.json full.json`. Compare only cases scored by both models and inspect exclusions separately. No paid model results are included.

## 6. Install and verify locally

The [installation guide](docs/install.md) covers the local npm archive, VS Code extension and Docker recipe. In VS Code, run **DocPair: Review translation pair** and open Quick Fix to preview supported corrections. We installed the VSIX into an isolated VS Code profile. Editor interactions used a simulated host. We ran the CLI with the files selected by the Dockerfile. Container startup remains unverified. These builds are available locally only.

Run `npm run verify` for tests, bilingual guide checks, reproducible evaluation, offline model previews and a standalone `DocPair.html` build. See [contributing](CONTRIBUTING.md), [privacy](SECURITY.md) and [changes](CHANGELOG.md).

## 7. What the tests measured

Across [12 public repositories](eval/field.md), 345 of 778 English–Chinese file pairs triggered 1,174 findings. The scan identifies candidates for review. We have no estimate of the overall false-positive rate or evidence of upstream adoption.

| Experiment | Version 5 → Version 6 | Scope |
| --- | --- | --- |
| [Historical additions](eval/additions.md) | 87 → 120 of 919 blocks | 17 → 25 distinct read-only sites from structural evidence. See [three cases](eval/history-v6.md). |
| [Unmarked prose](eval/domains.md) | 24 → 39 of 48, and 2 → 7 of 12 | Enhanced edition on two development sets. The lightweight counts are unchanged. |
| [Additional pages](eval/transfer.json) | 18 → 17 of 24 | Reassembled passages from 12 other pages. Misleading points fell from 5 to 0 in 96 controls. |
| [Unseen subjects](eval/unseen.json) | 0 → 38 of 40 | 20 synthetic examples in both directions. 3 misleading read-only points in 160 controls. |
| [Paragraph deletions](eval/omissions.md) | 969 → 980 of 1,006 | No extra paragraph warnings in 258 merge controls. |
| [Technical markers](eval/mutations.md) | 1,364 → 1,366 of 1,377 | No new target warning in 992 formatting controls. |

In [historical edits](eval/natural.md), both versions located 129 of 151 modifications. Seven [patch replays](eval/reproduce.md) passed `git apply --check` and byte comparison. Model placement is read-only. A suggested location can still duplicate an existing translation.
