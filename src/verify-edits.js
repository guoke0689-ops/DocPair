// Shared, offline validation. Pass only the five editable fields for each row.
// Line numbers are computed from the supplied pair, never trusted from a file.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DocPairEdits = factory();
})(globalThis, function () {
  'use strict';

  const MAX_FINDINGS = 8;
  const CODES = ['omission', 'mistranslation', 'untranslated', 'terminology'];
  const LIMITS = { sourceQuote: 360, targetQuote: 360, suggestion: 540, reason: 240 };
  const FIELDS = ['code', ...Object.keys(LIMITS)];

  // Conservative exclusion of code blocks, comments, and non-prose lines. This is
  // a guardrail for proposed edits, not a complete Markdown parser or sanitizer.
  function protectedLines(text) {
    const blocked = new Set();
    const lines = text.split('\n');
    let fence = null, comment = false;
    let metadata = /^(---|\+\+\+)$/.test(lines[0].trim()) ? lines[0].trim() : '';
    for (const [i, line] of lines.entries()) {
      const stripped = line.replace(/^(?: {0,3}>[ \t]?)+/, '');
      const marker = stripped.trim();
      if (metadata) {
        blocked.add(i + 1);
        if (i && (marker === metadata || (metadata === '---' && marker === '...'))) metadata = '';
      } else if (fence) {
        blocked.add(i + 1);
        if (fence.test(marker)) fence = null;
      } else if (comment || stripped.includes('<!--')) {
        blocked.add(i + 1);
        comment = stripped.lastIndexOf('<!--') > stripped.lastIndexOf('-->') ||
          (comment && !stripped.includes('-->'));
      } else {
        const open = marker.match(/^(`{3,}|~{3,})/);
        if (open) fence = new RegExp('^' + open[1][0] + '{' + open[1].length + ',}$');
        if (open || /^(?: {4}|\t)/.test(stripped) || /[`<>\[\]{}|]|https?:\/\//i.test(stripped)) {
          blocked.add(i + 1);
        }
      }
    }
    return blocked;
  }

  function locate(text, quote, blocked) {
    const start = text.indexOf(quote);
    if (start < 0 || text.indexOf(quote, start + 1) >= 0) return null;
    const line = text.slice(0, start).split('\n').length;
    return blocked.has(line) ? null : { start, end: start + quote.length, line };
  }

  function exactKeys(value, fields) {
    return !!value && typeof value === 'object' && !Array.isArray(value) &&
      Object.keys(value).length === fields.length && fields.every(key => Object.hasOwn(value, key));
  }

  function plainText(value, limit) {
    return typeof value === 'string' && value.length <= limit && value.trim() === value &&
      /[\p{L}\p{N}]/u.test(value) &&
      !/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}<>`\[\]{}|\\]|(?:https?|javascript|data|file|mailto):|www\./iu.test(value);
  }

  function validateFindings(payload, source, target) {
    if (!exactKeys(payload, ['findings']) || !Array.isArray(payload.findings) ||
        payload.findings.length > MAX_FINDINGS) return null;
    const sourceBlocked = protectedLines(source), targetBlocked = protectedLines(target);
    const output = [], spans = [];
    for (const row of payload.findings) {
      if (!exactKeys(row, FIELDS) || !CODES.includes(row.code) ||
          !Object.entries(LIMITS).every(([key, limit]) => plainText(row[key], limit))) return null;
      const { code, sourceQuote, targetQuote, suggestion, reason } = row;
      if (/[*_~$]|^(?:#{1,6}|[-+]|\d+[.)])\s/.test(targetQuote)) return null;
      if (suggestion === targetQuote || /[*_~$]|^(?:#{1,6}|[-+]|\d+[.)])\s/.test(suggestion)) return null;
      const from = locate(source, sourceQuote, sourceBlocked);
      const to = locate(target, targetQuote, targetBlocked);
      if (!from || !to || spans.some(s => to.start < s.end && s.start < to.end)) return null;
      spans.push(to);
      output.push({ code, sourceLine: from.line, targetLine: to.line, sourceQuote, targetQuote, suggestion, reason });
    }
    return output.sort((a, b) => a.targetLine - b.targetLine);
  }

  return { validateFindings, MAX_FINDINGS, CODES, LIMITS, FIELDS };
});
