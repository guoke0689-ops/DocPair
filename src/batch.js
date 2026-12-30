(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./check.js'));
  } else {
    root.DocPairBatch = factory(root.DocPair);
  }
})(globalThis, function (checker) {
  'use strict';

  // Both clients pass paths relative to their own document root, separated by /.
  function compare(sourceMap, targetMap, options = {}) {
    options = { sourceLang: 'en', ...options };
    const paths = new Set([...sourceMap.keys(), ...targetMap.keys()]);
    const issues = [];
    let paired = 0;

    // Keep reports identical across directory enumeration orders and locales.
    for (const file of [...paths].sort()) {
      if (!sourceMap.has(file) || !targetMap.has(file)) {
        const missing = !targetMap.has(file);
        issues.push({
          file,
          code: missing ? 'missing-file' : 'extra-file',
          level: missing ? 'error' : 'warning',
          sourceLine: null, targetLine: null,
          sourceTitle: '', targetTitle: ''
        });
        continue;
      }

      paired++;
      const results = checker.check(sourceMap.get(file), targetMap.get(file), options);
      for (const issue of results) issues.push({ ...issue, file });
    }

    const errors = issues.filter(issue => issue.level === 'error').length;
    return { files: paths.size, paired, errors, warnings: issues.length - errors, issues };
  }

  const errors = new Set(['missing-file', 'missing-section', 'empty-section']);
  const warnings = new Set(['extra-file', 'extra-section', 'empty-document', 'untranslated',
    'short-section', 'missing-literal', 'missing-link', 'number-mismatch',
    'negation-mismatch', 'missing-paragraph', 'swapped-content', 'missing-condition', 'glossary-mismatch']);
  const count = n => Number.isSafeInteger(n) && n >= 0;
  const line = n => n === null || (count(n) && n > 0);

  function validIssue(item) {
    if (!item || typeof item.file !== 'string' || item.file.includes('\0') ||
        item.file.split('/').some(s => !s || s === '.' || s === '..') ||
        /^[A-Za-z]:[\\/]/.test(item.file)) return false;
    const level = errors.has(item.code) ? 'error' : warnings.has(item.code) ? 'warning' : null;
    if (!level || item.level !== level || !line(item.sourceLine) || !line(item.targetLine) ||
        typeof item.sourceTitle !== 'string' || typeof item.targetTitle !== 'string' ||
        ('evidence' in item && typeof item.evidence !== 'string')) return false;
    if (item.code === 'missing-file' || item.code === 'extra-file') {
      return item.sourceLine === null && item.targetLine === null && !item.sourceTitle && !item.targetTitle;
    }
    if (item.code === 'missing-section' || item.code === 'empty-document') {
      return item.sourceLine !== null && item.targetLine === null;
    }
    if (item.code === 'extra-section') return item.sourceLine === null && item.targetLine !== null;
    return item.sourceLine !== null && item.targetLine !== null;
  }

  function validateBaseline(base) {
    if (!base || !Array.isArray(base.issues) || !count(base.files) || !count(base.paired) ||
        !count(base.errors) || !count(base.warnings) || base.paired > base.files ||
        base.errors + base.warnings !== base.issues.length) {
      throw new Error('基线报告缺少有效的文件或问题统计');
    }
    const unmatched = new Set();
    const paired = new Set();
    let errorCount = 0;
    for (const [index, item] of base.issues.entries()) {
      if (!validIssue(item)) throw new Error('基线报告的问题记录无效，序号 ' + (index + 1));
      if (item.level === 'error') errorCount++;
      if (item.code === 'missing-file' || item.code === 'extra-file') {
        if (unmatched.has(item.file)) throw new Error('基线报告重复列出了未配对的文件');
        unmatched.add(item.file);
      } else paired.add(item.file);
    }
    if (errorCount !== base.errors || unmatched.size + base.paired !== base.files ||
        paired.size > base.paired || [...paired].some(name => unmatched.has(name))) {
      throw new Error('基线报告的汇总与问题记录不一致');
    }
  }

  // Compare multisets. A previous occurrence can excuse exactly one current
  // occurrence, even if headings repeat or line numbers have shifted.
  function key(item) {
    return JSON.stringify([item.file, item.code, item.level, item.sourceTitle,
      item.targetTitle, item.evidence ?? null, item.targetQuote ?? null, item.suggestion ?? null]);
  }

  function diff(report, baseline) {
    validateBaseline(baseline);
    if ('context' in baseline) {
      const fields = ['sourceLang', 'targetLang', 'source', 'target', 'mode'];
      if (!baseline.context || !report.context ||
          fields.some(f => typeof baseline.context[f] !== 'string' || baseline.context[f] !== report.context[f])) {
        throw new Error('基线的语言方向、输入类型或路径不匹配，请核对后重新生成基线');
      }
    }
    const counts = new Map();
    for (const issue of baseline.issues) {
      const id = key(issue);
      counts.set(id, (counts.get(id) || 0) + 1);
    }
    const newIssues = report.issues.filter(issue => {
      const id = key(issue);
      const remaining = counts.get(id);
      if (!remaining) return true;
      counts.set(id, remaining - 1);
      return false;
    });
    const newErrors = newIssues.filter(issue => issue.level === 'error').length;
    return { newErrors, newWarnings: newIssues.length - newErrors, newIssues };
  }

  return { compare, diff };
});
