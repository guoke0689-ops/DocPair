# DocPair

Review a pair of local Markdown files without sending text to a server. This extension bundles its own checker and never runs binaries or scripts from your project.

1. Open the Command Palette and run **DocPair: Review translation pair**. Select the source, translation and language direction. To include a list of preferred terms, choose **DocPair: Review with glossary** and select a JSON array such as `[{"source":"dashboard","target":"控制台"}]`.
2. Open **Problems** to locate findings. Missing sections appear on the source. Other findings point to the translation when possible. Follow the related location to compare the original.
3. On a supported finding, open **Quick Fix → DocPair: Preview correction**. Compare the source and both versions before choosing **Apply**. The extension edits one occurrence in the translation buffer. Saving follows your editor settings.
4. Changes or a document closing invalidate the review. Use **DocPair: Recheck pair** to refresh or **DocPair: Clear diagnostics** to forget the pair.

Choose distinct languages from EN, ZH, JA, FR, DE and ES. Checks are heuristic. The most specific sentence checks cover English and Chinese. Review suggestions for context. Each local file must be no larger than 1 MiB. The extension reads current editor buffers, including unsaved edits.

## 中文快速入门

在命令面板运行 **DocPair: Review with glossary**，依次选择原文、译文、JSON 术语表和语言方向。无需术语表时，运行 **DocPair: Review translation pair**。在“问题”面板查看诊断。缺章会标在原文上。对有明确建议的译文，打开“快速修复”，预览后再确认应用。修改或关闭文档后，使用 **DocPair: Recheck pair** 刷新，或使用 **DocPair: Clear diagnostics** 清除记录。

仅处理本地文件，每个文件上限为 1 MiB。检查会读取编辑器内尚未保存的内容。规则有漏报和误报，请结合原文判断。扩展不调用外部服务。
