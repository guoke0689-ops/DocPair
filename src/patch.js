// One-file unified diffs for the browser and CLI. No filesystem or network access.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DocPairPatch = factory();
})(globalThis, function () {
  'use strict';

  function checkPath(file) {
    if (typeof file !== 'string' || file.length > 4096 ||
        file.split('/').some(part =>
          !/^[\p{L}\p{M}\p{N}_. @()+-]+$/u.test(part) ||
          /^[ -]|[ .]$/.test(part) ||
          /^(?:\.git|git~\d+|con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(part))) {
      throw new Error('Expected a safe repository-relative path with / separators.');
    }
    return file;
  }

  function header(prefix, file) {
    const name = prefix + '/' + file;
    return name.includes(' ') ? '"' + name + '"' : name;
  }

  // Newline bytes belong to the line so that a missing final LF is a real edit.
  function split(text) {
    if (typeof text !== 'string' || /\0|\r(?!\n)|\p{Cs}/u.test(text)) {
      throw new Error('Expected UTF-8 text with LF or CRLF line endings.');
    }
    return text.match(/[^\n]*\n|[^\n]+$/g) || [];
  }

  // Normal DocPair suggestions preserve line count. Match those by position.
  // For hand edits, find common lines in a bounded table after trimming edges.
  function operations(a, b) {
    const out = [];
    let i = 0, j = 0;
    const emit = sign => {
      out.push(sign + (sign === '+' ? b[j] : a[i]));
      if (sign !== '+') i++;
      if (sign !== '-') j++;
    };
    if (a.length === b.length) {
      while (i < a.length) {
        if (a[i] === b[i]) emit(' ');
        else {
          while (i < a.length && a[i] !== b[i]) emit('-');
          while (j < i) emit('+');
        }
      }
      return out;
    }
    while (i < a.length && a[i] === b[j]) emit(' ');
    let endA = a.length, endB = b.length;
    while (endA > i && endB > j && a[endA - 1] === b[endB - 1]) { endA--; endB--; }
    const m = endA - i, n = endB - j;
    if (m && n && m * n <= 1000000) {
      const start = i, width = n + 1;
      const table = new Uint32Array((m + 1) * width);
      for (let x = m - 1; x >= 0; x--) {
        for (let y = n - 1; y >= 0; y--) {
          const k = x * width + y;
          table[k] = a[start + x] === b[start + y]
            ? 1 + table[k + width + 1] : Math.max(table[k + width], table[k + 1]);
        }
      }
      while (i < endA && j < endB) {
        const k = (i - start) * width + j - start;
        emit(a[i] === b[j] ? ' ' : table[k + width] >= table[k + 1] ? '-' : '+');
      }
    }
    // A very large unequal middle becomes a single replacement, bounding memory.
    while (i < endA) emit('-');
    while (j < endB) emit('+');
    while (i < a.length) emit(' ');
    return out;
  }

  function range(start, count) {
    return String(count ? start + 1 : start) + (count === 1 ? '' : ',' + count);
  }

  function createPatch(file, before, after) {
    checkPath(file);
    if (!/\.(?:md|mdx|markdown)$/i.test(file)) throw new Error('Choose a Markdown target path.');
    const ops = operations(split(before), split(after));
    const hunks = [];
    for (let i = 0; i < ops.length; i++) {
      if (ops[i][0] === ' ') continue;
      const start = Math.max(i - 3, 0), end = Math.min(i + 4, ops.length);
      const previous = hunks[hunks.length - 1];
      if (previous && previous.end >= start) previous.end = end;
      else hunks.push({ start, end });
    }
    if (!hunks.length) return '';
    const a = header('a', file), b = header('b', file);
    const parts = ['diff --git ' + a + ' ' + b + '\n--- ' + a + '\n+++ ' + b + '\n'];
    let offset = 0, oldPos = 0, newPos = 0;
    for (const { start, end } of hunks) {
      oldPos += start - offset;
      newPos += start - offset;
      let removed = 0, added = 0;
      for (let i = start; i < end; i++) {
        if (ops[i][0] !== '+') removed++;
        if (ops[i][0] !== '-') added++;
      }
      parts.push('@@ -' + range(oldPos, removed) + ' +' + range(newPos, added) + ' @@\n');
      for (let i = start; i < end; i++) {
        parts.push(ops[i]);
        if (!ops[i].endsWith('\n')) parts.push('\n\\ No newline at end of file\n');
      }
      oldPos += removed;
      newPos += added;
      offset = end;
    }
    const patch = parts.join('');
    if (/\b(?:sk-[\w-]{18,}|gh[pousr]_[\w-]{20,}|github_pat_[\w-]{20,})|-----BEGIN [A-Z ]*PRIVATE KEY-----|authorization\s*:\s*bearer\s+\S{8,}/i.test(patch)) {
      throw new Error('Possible credential in patch context. Redact it before exporting.');
    }
    return patch;
  }

  return { createPatch, checkPath };
});
