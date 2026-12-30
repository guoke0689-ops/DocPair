# Changelog

## 6.0.0 · Cross-domain placement and historical changes

- The [enhanced build](docs/local.md) runs a pinned, quantized multilingual MiniLM on the device. View both adjacent matches, inspect potential merges and compare with the lightweight engine. The model cannot enable a draft. The CLI equivalent is `docpair-local`.
- Recover read-only insertion points from three revisions. Check the [complete history audit](eval/additions.md) and [examples](eval/history-v6.md).
- Improve detection of missing paragraphs, including unmarked prose. Account for translated technical labels, changed heading levels and MDX placeholders. See [regressions and remaining false hints](eval/domains.md).
- **Migration** — regenerate previews before importing drafts. This release expects `alignmentVersion` 6. The source and lightweight site omit third-party weights. See [resource notices](notices/MODEL.txt).

## 5.0.0 · Locate unmarked paragraphs in English and Chinese

- Compare neighboring actions and objects offline. Inspect matched concepts, line references, possible merged translations and conflicting instructions in the new [semantic example](docs/delta.md).
- Preserve read-only results for inferred locations. Block a count-only interior insertion when both adjacent paragraphs lack reliable landmarks. Check for operations already present in a translation before enabling a draft.
- Detect additional paragraph omissions and swapped content. Skip snippet coordinates, recognize equivalent references and reduce false alarms on merged translations.
- **Migration** — regenerate local paragraph previews. The browser requires `alignmentVersion` 5 and rejects earlier draft reports. Review selections before requesting any new paid drafts.
- Re-evaluate [12 pinned projects](eval/field.md). Keep [plain-text recovery](eval/plain.md), [repeated injections](eval/insertions.md) and [historical edits](eval/additions.md) separate.

## 4.0.0 · Locate additions and avoid duplicate work

- Find a proposed insertion point, select a review range or inspect a possible existing translation. The [browser example](docs/delta.md) includes an offset, a rewrite and an already translated command.
- A shared parent can disambiguate repeated headings. Conflicting landmarks and evidence of merged text restrict older position-only edits. Explicit approval remains necessary. Paragraph report imports require alignment version 4 and matching placement. Recreate old plans locally before deciding whether to request new paid drafts.
- Compare [919 historical additions](eval/additions.md) with [controlled insertions](eval/insertions.md). A shared site is counted once in the site column. Read-only ranges never count as insertion points.
- Improved [marker checks](docs/markers.md) and [omission checks](eval/omissions.md). See the [12-project report](eval/field.md) for fixed-version results, development samples, limitations and review notes.

## 3.0.0 · Locate translated passages and review omissions

- Added the **Shifted example**, status filters and translation line jumps to the browser. [Paragraph updates](docs/delta.md) show how each location was found. A read-only match can help a reviewer even when the translation is already current. New paragraphs can share a suggested insertion point.
- **Upgrade note** · The browser rejects paragraph draft reports made with earlier alignment rules. Rerun the local preview, confirm the selected passages and obtain approval before requesting new paid drafts. The browser verifies the alignment version, selected passages, language direction and document hashes before import.
- Added a `missing-paragraph` warning and strengthened [technical marker checks](docs/markers.md) for repeated identifiers, table cells and numbers in code spans. Check surrounding paragraphs for merges and local conventions. Draft validation now binds common units to their values.
- On [1,006 paragraph deletions](eval/omissions.md), new warnings on the matching source line rose from 896 to 921. One of 258 paragraph merges triggered a new missing-paragraph warning. On [1,377 marker changes](eval/mutations.md), matching warnings rose from 1,033 to 1,294. Removing only the backticks in 813 controls produced no new missing-identifier warnings for those terms.
- On the [48 synthetic challenge pairs](eval/results.md), review cases flagged rose from 16 to 23 of 24 and false alarms fell from 3 to 2 of 24 controls compared with 2.0. The generated evaluation table separately compares against 0.1.0. These development samples informed the rules and cannot establish accuracy on unseen documents.
- The [field check](eval/field.md) produced 1,778 findings across 453 of 778 pairs from 12 public projects. In [historical revisions](eval/natural.md) of 3 projects, translation line coverage rose from 22 to 129 of 151 modified blocks. [Seven patch replays](eval/reproduce.md) passed Git checks and byte comparisons. Of 919 additions, only 3 received read-only references, all at the same gap. See the [controlled location tests](eval/locations.md) for results with deliberately shifted translations.

## 2.0.0 · Paragraph updates and patch review

- Added [paragraph comparison](docs/delta.md) across the last reviewed source, new source and current translation. Review suggested updates individually in the browser, keep deletions for manual review and export a Markdown copy or patch.
- Added an offline CLI preview and optional paid drafting for selected new source passages. Import a successful live JSON report locally against the same inputs. The [example suggestions](examples/delta/suggestions.json) are handwritten.
- Added [single-file patches and PR drafts](docs/patch.md) with local rechecks. The optional workflow templates separate read-only review from an approved maintainer publication step.
- Added [local distribution](docs/install.md) through an npm archive, a VS Code extension and a non-root Docker recipe. Editor tests use a simulated host. The Docker file set was tested outside a container. No public registry release is included.
- Added [field notes](eval/field.md) on public documentation trees, historical revisions and selected findings, including false alarms. The checks measure these snapshots only.

## 1.0.0 · Translation review and project tracking

- Added six-language checks and directional [glossaries](docs/meaning.md). Limited offline rules flag possible reversals of common instructions and missing English–Chinese conditions. They can miss paraphrases.
- Added a [migration guide demo](examples/release/). Inspect a lost prohibition, a changed timeout and a nonstandard term. Apply suggested edits individually and recheck before downloading a copy.
- Added [reviewed snapshots](docs/sync.md) and multi-project sync reports. Import reports in Overview, inspect stale files and export timestamped counts before closing. Use a separate [issue baseline](docs/ci.md) for pull requests.
- Added optional [model-assisted review](docs/semantic.md) and [two-model evaluation](docs/model-eval.md). Both default to local previews. A live review sends both complete documents to OpenAI and may incur charges. Imported suggestions are checked against the current documents before human review.
- Reproduced the 0.2.0 offline counts. The [48 synthetic pairs](eval/results.md) yielded 16 flagged review cases and 3 false alarms. The [36 VitePress pairs](eval/vitepress.md) yielded 4 heading reports, covering 3 missing sections and 1 formatting defect. No live model benchmark is included.

## 0.2.0 · Release candidate

- Added checks for inline commands, arguments, changed numbers and lost link targets.
- Added a technical example with an intentionally broken translation and a corrected control.
- Added English browser controls, local translation downloads and finding filters.
- Added GitHub annotations, a local JavaScript action and a baseline gate for new findings.
- Added 48 labeled challenge pairs and a reproducible comparison against 0.1.0. The optional model experiment defaults to offline planning.
- Checked [36 public VitePress page pairs](eval/vitepress.md). Addressed false alarms from localized links, nested code fences, file imports and embedded Vue code.
- Known limits include ambiguous headings, equivalent units, missing conditions and changes in meaning. See [case notes](eval/README.md).

## 0.1.0 · Initial local prototype

- Compared English and Chinese Markdown files and folders using a shared browser and CLI engine.
- Added structural, empty-body and copied-text checks, a 16-pair development set and a standalone HTML build.
