'use strict';

// Both imports resolve inside the VSIX. Never load a workspace's checker or executable.
const { check, languages } = require('../../src/check.js');
const { glossary } = require('../../src/workspace.js');

const messages = {
  'missing-section': ['Section missing from translation', '译文缺少这个章节'],
  'extra-section': ['Extra section in translation', '译文多出一个章节'],
  'empty-section': ['Empty translated section', '译文章节为空'],
  'empty-document': ['Empty source document', '原文为空'],
  'short-section': ['Translation appears unusually short', '译文篇幅过短'],
  'swapped-content': ['Check for swapped paragraphs', '两处译文可能互换'],
  'missing-paragraph': ['Possible missing paragraph', '译文可能遗漏段落'],
  'untranslated': ['Possible untranslated text', '疑似未翻译'],
  'missing-link': ['Check the missing link', '请核对缺少的链接'],
  'missing-literal': ['Check the missing inline code', '请核对缺少的行内代码'],
  'number-mismatch': ['Check the number against the source', '请核对原文中的数字']
};

const directions = languages.flatMap(sourceLang =>
  languages.filter(lang => lang !== sourceLang).map(targetLang => ({
    label: sourceLang.toUpperCase() + ' → ' + targetLang.toUpperCase(), sourceLang, targetLang
  })));

function register(v, context) {
  const { window, workspace, languages: editor, commands } = v;
  const zh = /^zh/i.test(v.env.language);
  const t = (en, cn) => zh ? cn : en;
  const collection = editor.createDiagnosticCollection('DocPair');
  let last, active, epoch = 0;
  const stale = t('DocPair: Recheck the pair first.', 'DocPair 请先重新检查这组文档。');

  function clear() {
    active = undefined;
    epoch++;
    collection.clear();
  }

  function invalidate(doc) {
    if (active?.docs.includes(doc)) clear();
  }

  async function pick(title, json = false) {
    const [uri] = await window.showOpenDialog({
      title, canSelectFiles: true, canSelectFolders: false, canSelectMany: false,
      filters: json ? { JSON: ['json'] } : { Markdown: ['md', 'markdown', 'mdx'] }
    }) || [];
    if (uri && (uri.scheme !== 'file' || !(json ? /\.json$/i : /\.(mdx?|markdown)$/i).test(uri.path))) {
      throw new Error(t('Choose a local file of the requested type.', '请选择指定格式的本地文件。'));
    }
    return uri;
  }

  async function choose(withGlossary) {
    const source = await pick(t('Select the source', '选择原文'));
    if (!source) return;
    const target = await pick(t('Select the translation', '选择译文'));
    if (!target) return;
    if (source.toString() === target.toString()) {
      throw new Error(t('Choose two different files.', '请选择两个不同的文件。'));
    }
    const terms = withGlossary && await pick(t('Select a glossary', '选择术语表'), true);
    if (withGlossary && !terms) return;
    const direction = await window.showQuickPick(directions, { title: t('Source → Translation', '原文 → 译文') });
    if (direction) await review({ uris: [source, target, terms].filter(Boolean), direction });
  }

  function text(doc) {
    const body = doc.getText();
    if (doc.isClosed || Buffer.byteLength(body) > 1024 * 1024) {
      throw new Error(t('Reopen the file or reduce it to 1 MiB.', '请重新打开文件或将文件缩至 1 MiB。'));
    }
    return body;
  }

  // Return a specific span only for a unique, single-line quote.
  function span(doc, line, quote) {
    if (!line || line > doc.lineCount || !quote || /[\r\n]/.test(quote)) return;
    const row = doc.lineAt(line - 1).text;
    const start = row.indexOf(quote);
    if (start < 0 || start !== row.lastIndexOf(quote)) return;
    return new v.Range(line - 1, start, line - 1, start + quote.length);
  }

  function describe(issue) {
    const reason = zh ? issue.reason : issue.reasonEn;
    if (reason) return reason;
    const title = messages[issue.code]?.[zh ? 1 : 0] || issue.code;
    return title + (issue.evidence ? ' · ' + issue.evidence : '');
  }

  async function review(pair) {
    clear();
    if (!pair) return choose(false);
    const token = epoch;
    const docs = [];
    for (const uri of pair.uris) {
      const stat = await workspace.fs.stat(uri);
      if (stat.type !== v.FileType.File || stat.size > 1024 * 1024) {
        throw new Error(t('Select regular files up to 1 MiB each.', '请选择单个不超过 1 MiB 的普通文件。'));
      }
      docs.push(await workspace.openTextDocument(uri));
    }
    const [source, target] = docs;
    if (source === target) throw new Error(t('Choose two different files.', '请选择两个不同的文件。'));
    if (epoch !== token) return;
    await window.showTextDocument(target, { preview: false });
    if (epoch !== token) return;
    const [original, translation, terms] = docs.map(text);
    const issues = check(original, translation, {
      ...pair.direction, glossary: terms === undefined ? [] : glossary(JSON.parse(terms))
    });

    const left = [], right = [], fixes = [];
    for (const issue of issues) {
      const from = span(source, issue.sourceLine, issue.sourceQuote);
      const to = span(target, issue.targetLine, issue.targetQuote);
      const sourceRange = from || source.lineAt((issue.sourceLine || 1) - 1).range;
      const range = issue.targetLine ? to || target.lineAt(issue.targetLine - 1).range : sourceRange;
      const diagnostic = new v.Diagnostic(range, describe(issue),
        issue.level === 'error' ? v.DiagnosticSeverity.Error : v.DiagnosticSeverity.Warning);
      diagnostic.code = issue.code;
      diagnostic.source = 'DocPair';
      if (issue.sourceLine && issue.targetLine) {
        diagnostic.relatedInformation = [new v.DiagnosticRelatedInformation(
          new v.Location(source.uri, sourceRange), t('Compare source', '对照原文'))];
      }
      (issue.targetLine ? right : left).push(diagnostic);
      if (from && to && issue.suggestion && issue.suggestion !== issue.targetQuote &&
          !/[\p{Cc}\p{Cf}`<>{}\[\]|]|https?:/iu.test(issue.suggestion)) {
        fixes.push({ issue, range: to, diagnostic });
      }
    }
    last = pair;
    active = { token, docs, versions: docs.map(d => d.version), fixes };
    collection.set([[source.uri, left], [target.uri, right]]);
    window.setStatusBarMessage('DocPair · ' + issues.length + t(' findings', ' 项提示'), 5000);
  }

  const quickFix = v.CodeActionKind.QuickFix;
  const provider = {
    provideCodeActions(doc, range) {
      if (doc !== active?.docs[1]) return [];
      const actions = [];
      active.fixes.forEach(({ diagnostic, range: targetRange }, i) => {
        if (!targetRange.intersection(range)) return;
        const title = t('DocPair: Preview correction', 'DocPair 预览修复') + ' · ' + diagnostic.code;
        const action = new v.CodeAction(title, quickFix);
        action.diagnostics = [diagnostic];
        action.command = { title, command: 'docpair.confirm', arguments: [active.token, i] };
        actions.push(action);
      });
      return actions;
    }
  };

  // A command can be invoked from other extensions. Accept only an index into the
  // current local review. The edits, URIs and ranges never come from arguments.
  async function confirm(token, i) {
    const run = active;
    const fix = Number.isSafeInteger(i) && token === run?.token && run?.fixes[i];
    if (!fix) throw new Error(stale);
    const { issue, range } = fix;
    const [source, target] = run.docs;
    const valid = () => run === active && run.docs.every((d, n) => !d.isClosed && d.version === run.versions[n]) &&
      span(source, issue.sourceLine, issue.sourceQuote) && span(target, issue.targetLine, issue.targetQuote);
    if (!valid()) throw new Error(stale);
    const apply = t('Apply', '应用');
    const detail = [
      t('Source', '原文') + ' · ' + issue.sourceQuote,
      t('Before', '译文') + ' · ' + issue.targetQuote,
      t('After', '建议') + ' · ' + issue.suggestion
    ].join('\n\n');
    const confirmed = await window.showInformationMessage(
      t('Change line ', '修改译文第 ') + issue.targetLine + t(' in ', ' 行 · ') + target.fileName + '?',
      { modal: true, detail }, apply);
    if (confirmed !== apply) return;
    if (!valid()) throw new Error(stale);
    const edit = new v.WorkspaceEdit();
    edit.replace(target.uri, range, issue.suggestion);
    clear();
    if (!await workspace.applyEdit(edit)) throw new Error(stale);
    window.setStatusBarMessage(t('DocPair: Run Recheck pair to refresh.', 'DocPair 请运行 Recheck pair 重新检查。'), 5000);
  }

  const command = (name, fn) => commands.registerCommand('docpair.' + name, async (...args) => {
    try { await fn(...args); }
    catch (error) { await window.showErrorMessage('DocPair · ' + error.message); }
  });
  context.subscriptions.push(collection,
    command('review', () => choose(false)),
    command('reviewWithGlossary', () => choose(true)),
    command('recheck', () => review(last)),
    command('clear', () => { last = undefined; clear(); }),
    command('confirm', confirm),
    workspace.onDidChangeTextDocument(e => invalidate(e.document)),
    workspace.onDidCloseTextDocument(invalidate),
    editor.registerCodeActionsProvider(
      [{ scheme: 'file', language: 'markdown' }, { scheme: 'file', pattern: '**/*.{md,markdown,mdx}' }],
      provider, { providedCodeActionKinds: [quickFix] })
  );
}

function activate(context) {
  register(require('vscode'), context);
}

module.exports = { activate, register };
