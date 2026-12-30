/* One implementation for the CLI and the local browser app. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./meaning.js'));
  else root.DocPair = factory(root.DocPairMeaning);
})(globalThis, function (meaning) {
  'use strict';

  const anchor = /<a\s+(?:id|name)=["']([^"']+)["']\s*\/?>(?:\s*<\/a>)?/i;
  const explicitID = /\{#([^\s{}]+)\}\s*$/;

  // Pair equal-length runs in linear time, including code which itself contains backticks.
  function matchingTicks(tokens) {
    const previous = new Map(), closing = new Map();
    for (let i = 0; i < tokens.length; i++) {
      const run = tokens[i][0];
      if (run[0] !== '`') continue;
      if (previous.has(run)) closing.set(previous.get(run), i);
      previous.set(run, i);
    }
    return closing;
  }

  // Keep the original line numbers, including lines skipped during parsing.
  function visibleLines(markdown, examples) {
    const lines = markdown.replace(/^\uFEFF/, '').split(/\r\n?|\n/);
    const first = lines[0].trim();
    if (first === '---' || first === '+++') {
      const end = lines.findIndex((s, i) => i > 0 && (s.trim() === first ||
        (first === '---' && s.trim() === '...')));
      if (end > 0) lines.fill('', 0, end + 1);
    }
    let fence = null, block;
    let listIndent = 0;
    let comment = false;
    return lines.map((line, index) => {
      line = line.replace(/^(?: {0,3}>[ \t]?)+/, '');
      if (fence) {
        if (fence.test(line)) {
          if (block.calls.size) examples.set(block.intro, block.calls);
          fence = null;
        } else if (block.intro > 0 && block.calls.size < 32 && line.length <= 256) {
          // Code is never a source of new findings. Record only complete
          // method calls to corroborate a short introduction on both sides.
          const call = line.trim().match(/^(?:await\s+)?([A-Za-z_$][\w$]*(?:\.[\w$]+)+)\([^()]*\);?$/);
          if (call) block.calls.set(call[1], call[0]);
        }
        return '';
      }
      // A fence in a list may have up to three extra spaces relative to
      // the list item's content column. Opening and closing indents can differ.
      if (!comment && line.trim()) {
        const item = line.match(/^ {0,3}(?:[-+*]|\d{1,9}[.)]) {1,4}(?=\S)/);
        if (item) listIndent = item[0].length;
        else if (listIndent && !line.startsWith(' '.repeat(listIndent))) listIndent = 0;
      }
      const start = !comment && line.slice(listIndent).match(/^ {0,3}(`{3,}|~{3,})/);
      if (start) {
        block = { intro: index && lines[index-1].trim() ? index : index-1, calls: new Map() };
        fence = new RegExp('^ {0,' + (listIndent + 3) + '}' + start[1][0] + '{' + start[1].length + ',}\\s*$');
        return '';
      }
      if (!comment && /^(?: {4}|\t)/.test(line)) return '';
      if (!comment && !line.includes('<!--')) return line.trim();

      // Only a matching backtick run opens a code span. Skip its contents when
      // scanning for comments, but leave the span intact for heading alignment.
      const tokens = [...line.matchAll(/`+|<!--|-->/g)];
      const closing = matchingTicks(tokens);
      let text = '', cursor = 0;
      for (let i = 0; i < tokens.length; i++) {
        const token = tokens[i];
        if (comment) {
          if (token[0] !== '-->') continue;
          comment = false;
          cursor = token.index + 3;
        } else if (token[0] === '<!--') {
          text += line.slice(cursor, token.index);
          comment = true;
        } else if (closing.has(i)) {
          i = closing.get(i);
        }
      }
      if (!comment) text += line.slice(cursor);
      return text.trim();
    });
  }

  function prose(line) {
    return line.replace(/<[^<>]+>/g, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  }

  // Only collect markers from section bodies. Drop URLs' private components before
  // constructing keys or display values. Localized locale segments do not identify a page.
  const locale = '(?:en|zh|ja|fr|de|es)(?:[-_](?:hans|hant))?(?:[-_](?:us|gb|cn|tw|hk|jp|fr|de|es|mx))?';
  const localeDir = new RegExp('^' + locale + '$', 'i');
  const localeHost = new RegExp('^(?:' + locale + '|cn)\\.(?=[^.]+\\.)', 'i');
  const localeSuffix = new RegExp('[._-](?:' + locale + '|cn)(?=\\.[a-z]+$|$)', 'i');
  const localeHint = new RegExp('(?:^|[/.])' + locale + '(?:[/.]|$)', 'i');
  const hashRoute = new RegExp('^#/?(?:!\\/)?' + locale + '\\/[^#?\\s]+', 'i');
  function linkTarget(raw) {
    let value = raw.split(/[?#]/, 1)[0].trim();
    if (!value) return;
    const remote = value.match(/^(https?:)?\/\/([^/]+)(.*)$/i);
    if (!remote && /^[a-z][a-z\d+.-]*:/i.test(value)) return;
    let host = '', path = value;
    if (remote) {
      const authority = remote[2].slice(remote[2].lastIndexOf('@') + 1);
      if (!authority) return;
      host = authority.toLowerCase().replace(localeHost, '');
      path = remote[3];
      value = (remote[1] || '') + '//' + authority + path;
    }
    const parts = path.split('/').filter(p => p && p !== '.' && p !== '..' && !localeDir.test(p));
    const page = parts.join('/').replace(localeSuffix, '');
    return { key: host + '/' + (host ? page.replace(/\.html$/i, '') : page), value, host };
  }

  function remember(section, kind, key, value, line, host) {
    const map = section[kind] ??= new Map();
    if (!map.has(key)) map.set(key, { value, line, host, count: 1 });
    else map.get(key).count++;
  }

  function numberKey(value) {
    return value.toLowerCase().replace(/^[v+]/, '').replace(/,/g, '').replace('−', '-');
  }

  function stripCode(raw, section, row) {
    if (!raw.includes('`')) return raw;
    const runs = [...raw.matchAll(/`+/g)];
    const closing = matchingTicks(runs);
    let start = 0, text = '';
    for (let i = 0; i < runs.length; i++) {
      if (!closing.has(i)) continue;
      const open = runs[i];
      i = closing.get(i);
      const close = runs[i];
      text += raw.slice(start, open.index) + ' ';
      start = close.index + close[0].length;
      const value = raw.slice(open.index + open[0].length, close.index).trim().replace(/\s+/g, ' ');
      const span = {value, start:open.index, end:start};
      row.spans.push(span);
      // Only standalone scalar values qualify. Keep numbers embedded in
      // expressions, flags, URLs and snippets out of the prose number check.
      if (/^v?[+\-−]?\d+(?:,\d{3})*(?:\.\d+)*$/i.test(value)) {
        if (raw[open.index-1] === '[' && raw[start] === ']') continue;
        span.kind = 'codeNumbers';
        span.key = numberKey(value);
      } else if (/^[A-Z][a-z]+$/.test(value)) {
        span.kind = 'capitals';
        span.key = value;
      } else {
        if (!/[a-z]{2}|^[-+]{1,2}[a-z]$/i.test(value) || /\p{Script=Han}/u.test(value)) continue;
        if (/^[a-z]+:\/\//i.test(value) || /^[A-Z][a-z]+(?: [A-Za-z]+)*$/.test(value)) continue;
        span.kind = 'literals';
        span.key = value;
      }
      remember(section, span.kind, span.key, value, row.line);
    }
    return text + raw.slice(start);
  }

  const definition = /^\[([^\[\]]+)\]:\s*(?:<([^<>]+)>|(\S+))/;
  const mdLink = /(!?)\[([^\[\]]*)\](?:\(\s*(?:<([^<>]+)>|((?:[^()\s]|\([^()]*\))+))(?:\s+["'][^"']*["'])?\s*\)|\[([^\[\]]*)\])?/g;
  const rawURL = /(?:https?:\/\/|ftp:\/\/|www\.)[^\s<>，。；、！？（）\[\]"'`]+/gi;
  const quantity = /(?<![a-z\d_])v?[+\-−]?\d+(?:,\d{3})*(?:\.\d+)*/gi;

  function readBody(section, raw, line, references) {
    const row = {raw, line, spans: []};
    section.rows.push(row);
    function link(dest) {
      const t = linkTarget(dest);
      if (!t) return;
      remember(section, 'links', t.key, t.value, line, t.host);
      (row.links ??= []).push(t);
      if (dest.includes('#')) section.links.get(t.key).fragment = true;
    }
    // Use a nonnumeric placeholder for labels: they matter for prose, but a
    // localized label or URL must not trigger the number comparison.
    const labels = [];
    let content = stripCode(raw, section, row).replace(mdLink, (full, image, label, angle, path, ref) => {
      const dest = angle || path || references.get((ref || label).toLowerCase());
      if (!dest) return full;
      if (image) return ' ';
      if (label && hashRoute.test(dest)) row.localRoute = true;
      link(dest);
      labels.push(label);
      return '\u0000';
    });
    content = content.replace(/<a\s[^<>]*?\bhref\s*=\s*["']([^"'<>]+)["'][^<>]*>/gi, (_, href) => { link(href); return ' '; })
      .replace(/<https?:\/\/([^<>\s]+)>/gi, url => { link(url.slice(1, -1)); return ' '; })
      .replace(/<[^<>]+>/g, ' ')
      .replace(rawURL, url => {
        if (/^https?:/i.test(url)) link(url.replace(/([^.,;:!?)])[.,;:!?)]+$/, '$1'));
        return ' ';
      });
    const plain = content.replace(/^(?:\(?\d+[.)](?=\s)|\d+、|[-+*]\s)\s*/, '');
    for (const match of plain.matchAll(quantity)) {
      const value = match[0];
      const key = numberKey(value);
      remember(section, 'numbers', key, value, line);
      (row.quantities ??= []).push({key, value});
    }
    let n = 0;
    const words = plain.replace(/\u0000/g, () => labels[n++] || '');
    // CSS property tables often consist entirely of identifiers and
    // formulas. Retain descriptions and numeric values for their own checks.
    let readable = words;
    if (/^\|?\s*--[\w-]+\s*\|/.test(words)) {
      readable = words.replace(/\bvar\(\s*--[\w-]+\s*\)|--[\w-]+/g, ' ')
        .replace(/_[\w ,-]{1,180}(?:sans-serif|serif|monospace)_/gi, ' ');
    } else if (/^\|/.test(words)) {
      readable = words.replace(/(?<=\|)\s*\/[a-z\d_:/.-]+\s*(?=\|)/gi, ' ');
    }
    const text = prose(readable);
    if (text) section.body.push({ line, text, words });
  }

  function section(level, raw, line, priorAnchor = '') {
    const id = raw.match(explicitID)?.[1] || raw.match(anchor)?.[1] || priorAnchor;
    const title = raw.replace(explicitID, '').replace(anchor, '').trimEnd().replace(/\s#+$/, '').trim();
    return {
      line, level, title, id, body: [], rows: [],
      number: title.match(/^(\d+(?:\.\d+)*)(?:[.)、：:]|\s|$)/)?.[1],
      literal: title.match(/`([^`]+)`/)?.[1],
      signature: (title.match(/`[^`]+`/g) || []).join(' '),
      text: prose(title.replace(/`+[^`]*`+/g, ' ')).toLowerCase()
    };
  }

  function parse(markdown) {
    const examples = new Map();
    const lines = visibleLines(markdown, examples);
    // VitePress pages can embed Vue code and import examples by file name.
    // Only ignore paired, standalone blocks. An unmatched tag must not hide
    // subsequent headings. Marking closing lines first keeps the work linear.
    const includes = lines.some(line => /^@import\s+\.\.?\/\S+\.mdx?;?$/.test(line));
    const ends = new Map();
    // A multiline, self-closing component should be treated like the
    // equivalent one-line tag, without mistaking attribute text for prose.
    // Only recognize a complete run of quoted attributes. Preserve href.
    for (let i = 0; i < lines.length; i++) {
      if (!/^<[A-Za-z][\w.-]*$/.test(lines[i])) continue;
      let j = i+1;
      const attr = /^[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*')$/;
      while (j < lines.length && attr.test(lines[j])) j++;
      if (lines[j] !== '/>') continue;
      lines[i] = lines[j] = '';
      for (let k = i+1; k < j; k++) {
        lines[k] = /^href\s*=/i.test(lines[k]) ? '<a ' + lines[k] + '>' : '';
      }
      i = j;
    }
    for (let i = lines.length - 1; i >= 0; i--) {
      const close = lines[i].match(/^<\/(script|style)\s*>$/i);
      if (close) ends.set(close[1].toLowerCase(), i);
      const open = lines[i].match(/^<(script|style)(?:\s+[^<>]*)?>$/i);
      if (open) {
        const tag = open[1].toLowerCase();
        if (ends.has(tag)) lines.fill('', i, ends.get(tag) + 1);
        ends.delete(tag);
      }
      // An italicized attribution on an imported demo page is metadata.
      if (includes && /^\*(?:auto(?:matically)?[- ]translat(?:e|ed)|machine[- ]translated) by [\w -]{1,50}\.?\*$/i.test(lines[i])) lines[i] = '';
      // Ignore standalone MDX module declarations and file-based demo includes.
      // An ordinary sentence that starts with "Import" remains reviewable.
      if (/^import\s+(?:(?:[\w$]+(?:\s*,\s*)?)?(?:\{[^{}]*\}|\*\s+as\s+[\w$]+)?\s+from\s+)?['"][^'"]+['"];?$/.test(lines[i]) ||
          /^@import\s+\.\.?\/\S+\.mdx?;?$/.test(lines[i])) lines[i] = '';
      if (/^<<<\s+(?:@\/|\.\.?\/)\S/.test(lines[i])) lines[i] = '';
      if (/^\{\/\*(?:(?!\*\/).)*\*\/\}$/.test(lines[i]) || /^\{%[^{}]*%\}$/.test(lines[i])) lines[i] = '';
      // File inclusion directives may specify source and highlight line
      // numbers. These coordinates describe snippets, not technical values.
      if (/^\{\*\s+[^\s{}]+\.\w+(?:\s+(?:ln|hl)\[[\d,: -]+\])*\s+\*\}$/.test(lines[i])) lines[i] = '';
    }
    // The preamble can contain translatable text even when the file has no headings.
    const sections = [section(0, '', 1)];
    const references = new Map();
    for (let i = 0; i < lines.length; i++) {
      const def = lines[i].match(definition);
      if (def) {
        references.set(def[1].toLowerCase(), def[2] || def[3]);
        lines[i] = '';
      }
    }
    let pendingID = '';
    for (let i = 0; i < lines.length; i++) {
      const raw = lines[i];
      if (!raw) continue;
      const tag = raw.match(anchor);
      if (tag && tag[0] === raw) {
        pendingID = tag[1];
        continue;
      }
      const heading = raw.match(/^(#{1,6})(?:\s+(.*)|$)/);
      const underline = lines[i + 1]?.match(/^(=+|-+)$/);
      if (heading) {
        sections.push(section(heading[1].length, heading[2] || '', i + 1, pendingID));
      } else if (underline && !/^[-*+]\s|^[-*_]+$/.test(raw)) {
        sections.push(section(underline[1][0] === '=' ? 1 : 2, raw, i + 1, pendingID));
        i++;
      } else {
        const current = sections[sections.length - 1];
        readBody(current, raw, i + 1, references);
        if (examples.has(i+1)) current.rows.at(-1).calls = examples.get(i+1);
      }
      pendingID = '';
    }
    return sections;
  }

  function score(a, b) {
    if (a.id && b.id) return a.id === b.id ? 50 : -1;
    // A different heading depth is acceptable only with a strong anchor.
    // Keep ordinary and numbered headings on their original level.
    if (a.level !== b.level) {
      if (Math.abs(a.level-b.level) !== 1 || a.id || b.id) return -1;
      if (a.signature && a.signature === b.signature) return 8;
      if (a.text && a.text === b.text && /[a-z]{3}/i.test(a.text) && !a.number) return 7;
      return -1;
    }
    let weight = 4;
    if (a.text && a.text === b.text) weight += 10;
    if (a.literal && a.literal === b.literal) weight += 8;
    if (a.number && a.number === b.number) weight += 4;
    return weight;
  }

  // Weighted longest common subsequence. Work backwards so ties favor the first
  // plausible match. Without identifying features, the gap position is an estimate.
  function align(a, b, pairs) {
    const m = a.length, n = b.length;
    if (!m || !n) return;
    // Keep huge, unanchored generated documents within a fixed memory budget.
    if (m * n > 1_000_000) {
      let i = 0, j = 0;
      while (i < m && j < n) {
        if (score(a[i], b[j]) > 0) pairs.set(a[i++], b[j++]);
        else if (j + 1 < n && score(a[i], b[j + 1]) > 0) j++;
        else i++;
      }
      return;
    }
    const steps = new Uint8Array(m * n);
    const best = new Uint32Array(n + 1);
    for (let i = m - 1; i >= 0; i--) {
      let diagonal = 0;
      for (let j = n - 1; j >= 0; j--) {
        const match = diagonal + score(a[i], b[j]);
        const skipA = best[j], skipB = best[j + 1];
        diagonal = skipA;
        best[j] = Math.max(match, skipA, skipB);
        steps[i * n + j] = best[j] === match ? 0 : (skipA >= skipB ? 1 : 2);
      }
    }
    let i = 0, j = 0;
    while (i < m && j < n) {
      const step = steps[i * n + j];
      if (!step) pairs.set(a[i++], b[j++]);
      else if (step === 1) i++;
      else j++;
    }
  }

  function uniqueIDs(sections) {
    const map = new Map();
    for (const item of sections) {
      if (item.id) map.set(item.id, map.has(item.id) ? null : item);
    }
    return map;
  }

  // Explicit, unique IDs can survive a reorder. In the usual ordered case,
  // use the matched IDs as boundaries so ambiguous sections cannot drift past them.
  function pairSections(a, b) {
    const pairs = new Map([[a[0], b[0]]]);
    const left = uniqueIDs(a), right = uniqueIDs(b);
    const positions = new Map(b.map((s, i) => [s, i]));
    const boundaries = [[0, 0]];
    let ordered = true;
    for (let i = 1; i < a.length; i++) {
      const key = a[i].id;
      if (!left.get(key) || !right.get(key)) continue;
      const target = right.get(key);
      pairs.set(a[i], target);
      const j = positions.get(target);
      if (j < boundaries[boundaries.length - 1][1]) ordered = false;
      boundaries.push([i, j]);
    }
    if (ordered) {
      boundaries.push([a.length, b.length]);
      for (let k = 1; k < boundaries.length; k++) {
        const [i, j] = boundaries[k - 1], [x, y] = boundaries[k];
        align(a.slice(i + 1, x), b.slice(j + 1, y), pairs);
      }
    } else {
      const used = new Set(pairs.values());
      align(a.filter(s => !pairs.has(s)), b.filter(s => !used.has(s)), pairs);
    }
    return pairs;
  }

  function stats(text) {
    const han = (text.match(/\p{Script=Han}/gu) || []).length;
    const words = text.match(/[a-z]+/gi) || [];
    // Product names and initialisms (Node.js, React, SDK...) are often unchanged.
    const ordinary = words.filter(word => /^[a-z]{2,}$/.test(word)).length;
    const longHanRun = /\p{Script=Han}{6}/u.test(text);
    return { han, longHanRun, words: words.length, ordinary, size: han / 1.6 + words.length };
  }

  function looksUntranslated(summary, lang, same) {
    if (lang === 'zh') {
      if (same) return summary.han >= 4;
      // Short labels such as 保存 and 开始检查 often remain in localized tutorials.
      return summary.han >= 8 && (summary.ordinary < 6 || summary.longHanRun);
    }
    return !summary.han && summary.ordinary >= 2 && summary.words >= (same ? 4 : 9);
  }

  function issue(code, source, target, sourceLine = source?.line, targetLine = target?.line) {
    return {
      code,
      level: code === 'missing-section' || code === 'empty-section' ? 'error' : 'warning',
      sourceLine: sourceLine ?? null,
      targetLine: targetLine ?? null,
      sourceTitle: source?.title || '',
      targetTitle: target?.title || ''
    };
  }

  // A short original label may be essential for matching a physical sign or
  // an inscription. Require an explicit quotation cue in the translated text.
  function quotedLabel(item, index) {
    if (!index) return false;
    const row = item.body[index];
    if (row.text.length > 64 || /[.!?。！？]/.test(row.words)) return false;
    const intro = item.body[index-1].words;
    return (/\b(?:sign|label|inscription|plaque|caption)\b/i.test(intro) &&
      /\b(?:reads?|says?|marked|written|following|Chinese|English)\b/i.test(intro)) ||
      (/(?:标牌|标签|铭牌|牌子|招牌|标识)/.test(intro) && /(?:写着|所示|原文|英文|中文|如下|以下)/.test(intro));
  }

  // Very short sibling sections can become a single paragraph with one
  // bold label per clause. Do not infer this for numbered instructions,
  // technical content, explicit anchors, or nonempty source introductions.
  function foldedHeadings(sections, pairs, targetLang) {
    const folded = new Set();
    for (let i = 1; i < sections.length; i++) {
      const parent = sections[i], other = pairs.get(parent);
      if (parent.rows.length || !other || !other.rows.length || other.rows.length > 2) continue;
      const standalone = other.rows.length === 2 && /^(\*\*|__)[^*_]{1,40}\1$/.test(other.rows[0].raw);
      if (other.rows.length === 2 && !standalone) continue;
      const line = other.rows.map(row => row.raw).join(' ');
      if (line.length > 360 || !/^(?:\*\*|__)/.test(line)) continue;
      const labels = [...line.matchAll(/(\*\*|__)([^*_]{1,40})\1/g)];
      if (labels.length < (standalone ? 1 : 2) || labels.length > 6 ||
          new Set(labels.map(m=>m[2].trim())).size !== labels.length) continue;
      const children = sections.slice(i+1, i+1+labels.length);
      if (children.length !== labels.length || sections[i+1+children.length]?.level > parent.level) continue;
      if (children.some((child, j) => {
        if (child.level !== parent.level+1 || pairs.has(child) || child.id || child.number ||
            child.literal || child.rows.length !== 1 || child.rows[0].spans.length ||
            child.links || child.numbers || child.body.length !== 1) return true;
        const text = child.body[0].text;
        const clause = line.slice(labels[j].index + labels[j][0].length, labels[j+1]?.index);
        const translated = targetLang === 'zh' ? /\p{Script=Han}{2}/u.test(clause) :
          targetLang === 'en' ? /[a-z]{2,}/i.test(clause) : /\p{L}{2}/u.test(clause);
        return !/\p{L}/u.test(labels[j][2]) || !translated ||
          text.length > 84 || stats(text).size > 12 ||
          /\b(?:not|never|must|except|unless)\b|禁止|不得|切勿|必须/i.test(text);
      })) continue;
      for (const child of children) folded.add(child);
    }
    return folded;
  }

  // The translation may move a paragraph or a table under a new subheading.
  // Require multiple independent technical anchors. A random nonempty child
  // is insufficient to resolve an empty parent.
  function regroup(b, pairs, used) {
    const positions = new Map(b.map((section,i)=>[section,i]));
    for (const [source, target] of pairs) {
      if (!source.level || !source.body.length || target.rows.length) continue;
      const index = positions.get(target)+1;
      const child = b[index];
      if (!child || used.has(child) || child.id || child.level !== target.level+1 || !child.body.length) continue;
      const words = doc => new Set(doc.rows.flatMap(row => row.raw.match(/\b[a-z][a-z\d_$-]{2,}\b/gi) || []));
      const translated = words(child);
      const shared = [...words(source)].filter(word => translated.has(word));
      const anchors = [...(source.literals || new Map()).keys()].filter(key=>child.literals?.has(key));
      if (anchors.length < 2 && !(target.text && source.text === target.text && shared.length >= 3)) continue;
      const group = [child];
      used.add(child);
      // If the same section was split into more than one subheading,
      // retain subsequent unpaired siblings with shared technical terms.
      for (let i=index+1; i<b.length; i++) {
        const next = b[i];
        if (next.level!==child.level || next.id || used.has(next) || !next.literals ||
            ![...next.literals.keys()].some(key=>source.literals?.has(key))) break;
        group.push(next);
        used.add(next);
      }
      const merged = {...target, line:child.line, rows:group.flatMap(g=>g.rows),body:group.flatMap(g=>g.body)};
      for (const kind of ['literals','capitals','links','numbers','codeNumbers']) {
        for (const item of group) for (const [key,entry] of item[kind] || []) {
          merged[kind] ??= new Map();
          const prior = merged[kind].get(key);
          if (prior) prior.count += entry.count;
          else merged[kind].set(key,{...entry});
        }
      }
      pairs.set(source,merged);
    }
  }

  function compareBody(a, b, lang, bilingual) {
    if (!a.body.length) return;
    const original = a.body.map(row => row.text).join(' ');
    const before = stats(original);
    if (!before.size) return;
    if (!b.body.length) return issue('empty-section', a, b);
    const translated = b.body.map(row => row.text).join(' ');
    const after = stats(translated);
    const lines = new Map(a.body.map(row => [row.text, row.line]));
    // Report only the first convincing fragment, not a warning per line of a table.
    for (const [index, row] of b.body.entries()) {
      const same = lines.get(row.text);
      if (same && quotedLabel(b, index)) continue;
      if (bilingual ? looksUntranslated(stats(row.text), lang, !!same) : same && row.text.length >= 28) {
        return issue('untranslated', a, b, same ?? a.line, row.line);
      }
    }
    if (bilingual && original === translated && looksUntranslated(before, lang, true)) {
      return issue('untranslated', a, b, a.body[0].line, b.body[0].line);
    }
    if (bilingual && before.size >= 30 && after.size < before.size / 4) return issue('short-section', a, b);
  }

  function evidence(value) {
    const safe = value.replace(rawURL, url => linkTarget(url)?.value || '…')
      .replace(/((?:password|secret|token|api[_-]?key)(?:\s*[=:]\s*|\s+)|bearer\s+)\S+/gi, '$1…')
      .replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, ' ');
    return safe.length <= 96 ? safe : safe.slice(0, 95).replace(/[\ud800-\udbff]$/, '') + '…';
  }

  function retainedInProse(text, term) {
    let pos = 0;
    while ((pos = text.indexOf(term, pos)) >= 0) {
      const adjacent = (text[pos - 1] || '') + (text[pos + term.length] || '');
      if (!/[\w-]/.test(adjacent)) return true;
      pos += term.length;
    }
    return false;
  }

  // A property name, its type and its default can all repeat in a single
  // section. A copy in another cell is weak evidence about the current cell.
  function tableIndex(rows) {
    const table = new Map();
    for (const row of rows) {
      if (!row.raw.includes('|')) continue;
      const cells = [];
      let start = 0, next = 0;
      for (let i = 0; i < row.raw.length; i++) {
        const span = row.spans[next];
        if (span?.start === i) {
          span.column = cells.length;
          i = span.end - 1;
          next++;
        } else if (row.raw[i] === '|' && row.raw[i-1] !== '\\') {
          cells.push(row.raw.slice(start, i).trim());
          start = i + 1;
        }
      }
      cells.push(row.raw.slice(start).trim());
      if (cells.length < 3) continue;
      if (row.raw.startsWith('|')) {
        cells.shift();
        for (const span of row.spans) if (span.column) span.column--;
      }
      if (row.raw.endsWith('|')) cells.pop();
      const id = cells[0]?.replace(/^(~~|\*\*|`)(.+)\1$/, '$2');
      if (cells.length < 2 || !/^[\w$.:/()-]+$/.test(id)) continue;
      row.cells = cells;
      row.id = id;
      table.set(id, table.has(id) ? null : row);
    }
    return table;
  }

  // Locate paragraphs even if a translator added or reordered rows. Match
  // repeated anchors by occurrence only when both counts agree.
  function spanIndex(rows) {
    const lookup = new Map();
    for (const row of rows) {
      if (row.id) continue;
      if (row.links?.length === 1) {
        const id = '\0' + row.links[0].key;
        lookup.set(id, lookup.has(id) ? null : row);
      }
      for (const span of row.spans) {
        if (!span.key) continue;
        if (!lookup.has(span.key)) lookup.set(span.key, []);
        const matches = lookup.get(span.key);
        span.index = matches.length;
        matches.push(row);
      }
    }
    return lookup;
  }

  function sharedRow(row, left, right) {
    let found;
    for (const {key, index} of row.spans) {
      if (!key || left.get(key).length !== right.get(key)?.length) continue;
      const other = right.get(key)[index];
      if (found && other !== found) return null;
      found = other;
    }
    if (!found && row.links?.length === 1 && row.spans.length===1 &&
        /\b(?:crate|package|library|module)\b|模块|软件包/i.test(row.raw)) {
      const id = '\0' + row.links[0].key;
      if (left.get(id) === row) return right.get(id) || undefined;
    }
    return found;
  }

  // Require an actual conflicting value. Merely spelling a number out or
  // dropping backticks isn't a conflict. Use a second test for positional
  // matches so that reordering paragraphs with the same units stays quiet.
  function conflictingNumber(a, b, row, other, keyed) {
    const from = row.quantities, to = other?.quantities;
    if (!from || from.length !== to?.length) return;
    let changed;
    for (let i = 0; i < from.length; i++) {
      if (from[i].key === to[i].key) continue;
      if (changed || b.codeNumbers?.has(from[i].key)) return;
      if (a.numbers.has(to[i].key) && (!keyed || row.cells.length !== keyed.cells.length ||
          !row.cells.some((cell,j) => cell.includes(from[i].value) && cell.replace(from[i].value,to[i].value) === keyed.cells[j]))) return;
      // Switching between 2.4 and 2.4.0 is common in version columns.
      if (from[i].key.replace(/\.0$/, '') === to[i].key || to[i].key.replace(/\.0$/, '') === from[i].key) return;
      if (!keyed && (!row.raw.includes(from[i].value + '%') || !other.raw.includes(to[i].value + '%'))) return;
      changed = from[i];
    }
    return changed;
  }

  // A translated button caption is normal. Treat single capitalized words
  // as identifiers only when an API context, type slot or code list supports it.
  const uiContext = /\b(?:click|tap|choose|select|press|hits?|button|menu|label|dialog|screen)\b|选择|点击|菜单|按钮|按下/i;
  const technical = /\b(?:class|type|component|function|property|method|parameter|attribute|struct|object|plugin|import|interface|instance|mode|node|event|element|tag|props?)\b|组件|类型|方法|函数|属性|参数|插件|接口|实例|模式|节点|事件|元素|标签/i;
  // Evidence of a missing operand. Avoid interpreting a translated UI
  // label (or a name understood from a signature) as a missing argument.
  const unfinished = /(?:设置为|一组|小于|大于|需要|基于|为|相同的)\s*(?:[，。；]|$)|\b(?:with|using|when|set to|based on|group of|without)\s*(?:[,.;]|\bis\b|$)/i;
  const operand = /(?:和|与|设置了|对应|的)\s*的|(?:当|为|仅在)\s*(?:时|被)|使用\s*替换|基于\s*实现|(?:和|与)\s*共用|渲染到\s*上|加载\s*中的/;
  const parameter = /\b(?:parameter|attribute|property|element|props?|state|corresponding|default|only with|same as)\b|参数|属性|元素|状态|对应|默认|仅在|的值/i;
  const typed = /\b(?:type|component|node|mode)\b|类型|组件|节点|模式/i;

  function lostLiteral(row, other, span, local, repeated) {
    const {key, kind, column} = span;
    const source = local ? row.cells[column] : row.raw;
    const target = local ? other.cells[column] : other?.raw || '';
    const sameCell = s => !local || s.column === column;
    const from = row.spans.filter(sameCell);
    const to = other?.spans.filter(sameCell) || [];
    const values = new Set(to.map(s => s.value));
    const shared = from.some(s => values.has(s.value));
    const token = '`' + key + '`';
    const slot = source === token || /[:：]\s*$/.test(source.split(token, 1)[0]) ||
      (source.startsWith(token) && /^[:：]/.test(source.slice(token.length)) && /^[:：]/.test(target)) ||
      (/^[-+*]\s+/.test(source) && source.slice(1).trim() === token && /^[-+*]$/.test(target));
    const empty = other && !/[\p{L}\d]/u.test(target);
    const api = parameter.test(source) && parameter.test(target);
    const config = (unfinished.test(target) || operand.test(target)) && (from.length > to.length || local && !shared);
    // A literal in the options list does not fill a blank declaration. Only
    // trust an empty slot when the source token occupied that specific role.
    if (from.length === to.length + 1 && !values.has(key) && (shared || local)) {
      const [before, after] = source.split(token, 2);
      if (after !== undefined && /(?:\b(?:default(?: value)?|units?)\b|默认值|单位)[^。.;；]{0,60}$/i.test(before) &&
          /(?:默认(?:值)?|单位|default(?: value)?|units?)(?:变为|设为|为|是|[:：=]|\s+is)\s*(?:[。，.,;；]|$)/i.test(target)) return true;
      if (after !== undefined && /^[:：]/.test(after) && /(?:^|[。；;])\s*[:：]/.test(target)) return true;
    }
    const binding = (typed.test(source) && typed.test(target) && !uiContext.test(source)) ||
      (/^\s*(?:tag\b|标签)/i.test(source.split(token, 2)[1] || '') && /\btag\b|标签/i.test(target));
    const link = row.links && other?.links && row.links.length === other.links.length &&
      row.links.every((t, i) => other.links[i].key === t.key);
    if (from.length > to.length && !values.has(key) && /^[a-zA-Z_$][\w$-]+$/.test(key)) {
      // The same spelling in a link label or a quoted attribute cannot
      // fill a separate missing argument in an instruction.
      if (link && !source.includes('[' + token) &&
          /(?:`\s+(?:package|crate|library|module)\b|`\s*(?:软件包|包|库|模块))/i.test(source) &&
          /\b(?:package|crate|library|module)\b|软件包|包|库|模块/i.test(target) &&
          retainedInProse(target,key) && !retainedInProse(target.replace(mdLink,' '),key)) return true;
      if (local && from.length===1 && source.includes('"' + key + '"') && target.includes('"' + key + '"')) {
        const unquoted = target.replace(/\b[\w-]+\s*=\s*"[^"]*"/g,' ');
        if (!retainedInProse(unquoted,key)) return true;
      }
    }
    if (link && source.includes('[' + token + '](') && !source.includes('[](') &&
        /(?<!!)\[\]\(/.test(target)) return true;
    if (kind === 'capitals') {
      if (to.some(s => !s.kind && /\p{L}/u.test(s.value))) return false;
      if (uiContext.test(row.raw) && !technical.test(row.raw)) return false;
      const related = shared && from.some(s => s.kind && s.kind !== 'codeNumbers' && values.has(s.value)) &&
        /(?:based on|基于)\s*`|`\s*(?:and|or|和|或者)\s*`/i.test(source);
      if (!technical.test(source) && !slot && !empty && !related && !config && !/\[`[^`]+`\]\(|\bby default\b/i.test(source)) return false;
      if (slot && !empty && !shared && /^[\p{L} ]+$/u.test(target)) return false;
    } else {
      // Global absence was checked earlier. Require a reliable local anchor
      // before questioning a name that survives elsewhere in the translation.
      if (!other || (!local && !shared && !repeated && !slot && !link && !binding && !config)) return false;
      if (to.some(s => s.value === key)) return false;
      if (local && !empty && !slot && !config && from.length > to.length + 1) return false;
      const list = shared && /`\s*`/.test(source) && !/\p{L}/u.test(source.replace(/`[^`]+`/g,''));
      if (!list && !config && other.spans.some(s => s.value === key)) return false;
      if (!shared && !slot && !empty && !api && !config && !binding && !/[\w][.:]\w|[_$-]|[a-z][A-Z]/.test(key)) return false;
      if (row.id === key && !empty && !config && !(api && /\b(?:props?|property|attribute|state)\b|属性|状态/i.test(source)) &&
          !(shared && from.length >= 3 && to.length === from.length - 1 && to.every(s => !s.value.includes(' ')))) return false;
      // The argument may still be named in the signature alongside a
      // localized description, even if the description calls it "the value".
      if (local && !empty && !slot && !config && !binding && !(shared && /\bparameter\b|参数/.test(source)) && other.cells.some((c, i) =>
        i !== column && c.includes('=>') && retainedInProse(c, key))) return false;
      if (local && !empty && !slot && /^<\/?[a-z]+>$/i.test(key)) return false;
      if (!local && to.length >= from.length) return false;
    }
    // A file path or function signature shared by both sides can contain
    // the same name without preserving a separate use in the explanation.
    const same = new Set(from.filter(s => s.value !== key && values.has(s.value)).map(s => s.value));
    const words = target.replace(mdLink, (full, image, label, angle, dest) => angle || dest ? (image ? ' ' : label) : full)
      .replace(/`([^`]+)`/g, (full, value) => same.has(value.trim()) ? ' ' : full)
      .replace(/\b[\w$]+\s*:(?=\s*(?:[,}]|$))/g, slot ? ' ' : '$&');
    return !retainedInProse(words, key) && !(kind === 'capitals' && retainedInProse(words.toLowerCase(), key.toLowerCase()));
  }

  // Some authors use code font for labels. Require a matching row and cell,
  // not just the presence of a translated word somewhere on the page.
  const acronym = /^(?:api|cli|css|dom|gui|html|http|https|json|rpc|sql|tcp|uri|url|xml)$/i;
  const caption = /\b(?:button|caption|label|menu|placeholder)\b|按钮|标签|菜单|占位符/i;
  const statusLabels = new Map([
    ['deprecated', /^(?:已)?(?:弃用|废弃|废除|不推荐)/],
    ['optional', /^可选/], ['required', /^必填/], ['experimental', /^实验性/]
  ]);
  const displayTerms = new Map([
    ['type','类型'], ['color','颜色'], ['size','大小'], ['style','样式'], ['text','文字'], ['readonly','只读']
  ]);

  function translatedCell(row, other, span) {
    const {key, column} = span;
    if (column === undefined || column === 0 || row.cells.length !== other.cells.length) return false;
    const from = row.cells[column], to = other.cells[column];
    const plain = to.replace(/^`([^`]+)`$/, '$1');
    const token = '`' + key + '`';
    if (acronym.test(key) && from !== token && !/[=()]/.test(from)) {
      // A prose acronym may change case. Option names and bare values may not.
      return retainedInProse(to.toLowerCase(), key.toLowerCase());
    }
    const status = statusLabels.get(key);
    if (status) {
      const segments = from.split(/<br\s*\/?>/i), translated = to.split(/<br\s*\/?>/i);
      const index = segments.findIndex(s => s.startsWith(token) && /^[.。:： ]/.test(s.slice(token.length)));
      return index >= 0 && status.test(translated[index] || '');
    }
    if (displayTerms.has(key) && row.id.length > key.length && row.id.toLowerCase().endsWith(key) &&
        ((caption.test(from) && caption.test(to)) || (/\battribute\b/i.test(from) && /输入|属性/.test(to))) &&
        to.includes(displayTerms.get(key))) return true;
    // A localized sentence in a UI default column can also be enclosed
    // in backticks. Do not exempt commands, keys, or type declarations.
    if (from !== token || !/^['"]?[A-Za-z]+(?: [A-Za-z]+)*(?:\.{3}|…)?['"]?$/.test(key)) return false;
    if (/(?:label|text|caption|placeholder|title)$/i.test(row.id) && /(?:\.{3}|…)$/.test(key) &&
        /^\p{Script=Han}{1,24}(?:\.{3}|…)?$/u.test(plain)) return true;
    if (/(?:label|text|caption|placeholder|title)$/i.test(row.id) && caption.test(row.raw) &&
        caption.test(other.raw) && /^['"]?\p{Script=Han}{1,12}['"]?$/u.test(plain)) return true;
    return /(?:label|message|text|content)$/i.test(row.id) && key.split(' ').length >= 4 &&
      /^(?:provide|show|display|enter|please|the|a|an)\b/i.test(key) && /^\p{Script=Han}{5,}$/u.test(plain);
  }

  function localizedLiterals(a, b, left, right, anchors, translated) {
    const accepted = new Set();
    if (!a.literals) return accepted;
    const examples = new Map(), localized = new Map(), unresolved = new Set();
    const typeNames = new Map([['list','列表'],['dict','字典'],['tuple','元组'],['str','字符串'],
      ['array','数组'],['set','集合'],['string','字符串'],['object','对象']]);
    for (const [i, row] of b.rows.entries()) {
      if (!row.calls) continue;
      const intro = b.rows.slice(Math.max(0,i-1),i+1).map(r => r.raw).join(' ');
      if (!/(?:以下|如下|下例|下方|示例|示范)|\b(?:following|as shown|example|below)\b/i.test(intro)) continue;
      if (/`[\w$]+\.[\w$]+(?:\(\))?`|\b(?:not|never|avoid)\b|禁止|不得|不要|避免/i.test(row.raw)) continue;
      for (const [key, call] of row.calls) examples.set(key, call);
    }
    let budget = 2_000_000;
    for (const [index,row] of a.rows.entries()) {
      const other = row.id ? (left.get(row.id) === row ? right.get(row.id) : undefined) :
        sharedRow(row,anchors,translated);
      const aligned = a.rows.length===b.rows.length && other===undefined ? b.rows[index] : undefined;
      for (const span of row.spans) {
        if (span.kind !== 'literals') continue;
        const key = span.key;
        if (b.literals?.has(key)) continue;
        budget -= row.raw.length + (other?.raw.length || aligned?.raw.length || 0);
        if (budget < 0) return accepted;
        const call = row.calls?.get(key);
        const typeInProse = !row.id && typeNames.has(key) &&
          /\b(?:a|an|the|of|as)\s+$/i.test(row.raw.slice(0,span.start)) &&
          (other?.raw.includes(typeNames.get(key)) || aligned?.raw.includes('**' + typeNames.get(key) + '**'));
        if (typeInProse || (row.id && other && translatedCell(row, other, span)) ||
            (call && call === examples.get(key) && !/\b(?:not|never|avoid|except|unless)\b|禁止|不得|不要|避免/i.test(row.raw))) {
          span.localized = true;
          const count = (localized.get(key) || 0) + 1;
          localized.set(key, count);
          if (count === a.literals.get(key).count) accepted.add(key);
        } else if (!unresolved.has(key)) {
          // Localizing the first occurrence must not move the diagnostic
          // away from the later occurrence that actually needs review.
          a.literals.get(key).line = row.line;
          unresolved.add(key);
        }
      }
    }
    return accepted;
  }

  function contextualMarkers(a, b, tables, literalFound, numberFound, warn) {
    if (!a.capitals && !a.codeNumbers && !a.literals && !a.numbers) return;
    const {left,right,accepted,leftSpans,rightSpans} = tables;
    let text, budget = 0;
    const changedNumber = a.codeNumbers && b.codeNumbers &&
      [...b.codeNumbers.keys()].some(n => !a.codeNumbers.has(n));
    for (const [i, row] of a.rows.entries()) {
      const keyed = row.id && left.get(row.id) === row && right.get(row.id);
      const anchored = row.id ? undefined : sharedRow(row, leftSpans, rightSpans);
      const aligned = a.rows.length === b.rows.length ? b.rows[i] : undefined;
      const other = keyed || (row.id || anchored === null ? undefined : (anchored || aligned));
      if (!numberFound) {
        const conflict = conflictingNumber(a, b, row, other, keyed);
        if (conflict) {
          warn('number-mismatch', {line:row.line, value:conflict.value}, other.line);
          numberFound = true;
        }
      }
      for (const span of row.spans) {
        const {kind, key, value, column} = span;
        if (!kind || span.localized || accepted.has(key)) continue;
        const numeric = kind === 'codeNumbers';
        if (numeric ? numberFound : literalFound) continue;
        const source = a[kind].get(key), target = b[kind]?.get(key);
        if (target?.count >= source.count) continue;
        const local = keyed && row.cells.length === keyed.cells.length && column !== undefined;
        // Bound the cumulative fallback work on very long generated rows.
        budget += row.raw.length + (other?.raw.length || 0) + 1024;
        if (budget > 2_000_000) return;
        if (numeric) {
          if (target || (!changedNumber && b.numbers?.has(key))) continue;
          text ??= b.body.map(r => r.words).join(' ');
          if (!changedNumber && spelledOut(key, text)) continue;
          warn('number-mismatch', {line: row.line, value}, other?.line);
          numberFound = true;
        } else {
          // An empty first cell cannot be matched by its key. Require the
          // adjacent value and the neighboring row key to remain in place.
          if (!keyed && aligned && column === 0 && row.id === key && left.get(key) === row &&
              !right.has(key) && row.cells[0] === '`' + key + '`' && /[\w\d]/.test(row.cells[1]) &&
              aligned.raw.startsWith('|') && aligned.raw.replace(/^\|\s*\|?\s*/, '').split('|',1)[0].trim() === row.cells[1] &&
              [i-1,i+1].some(j => a.rows[j]?.id && a.rows[j].id === b.rows[j]?.id)) {
            warn('missing-literal', {line:row.line, value}, aligned.line);
            literalFound = true;
            continue;
          }
          if (!other && kind === 'capitals') {
            text ??= b.body.map(r => r.words).join(' ');
            budget += text.length;
            if (retainedInProse(text, key)) continue;
          }
          const repeated = target && source.count > target.count && /^--?[a-z]/i.test(key);
          // Ordinary prose often refers back to an earlier named method.
          // Table entries and explicit flags still need their own value.
          if (!row.id && target?.count >= 2 && !repeated) continue;
          if (!lostLiteral(row, other, span, local, repeated)) continue;
          warn('missing-literal', {line: row.line, value}, other?.line);
          literalFound = true;
        }
        if (numberFound && literalFound) return;
      }
    }
  }

  function localized(link) {
    return !link.host || localeHint.test(link.value) || /\p{Script=Han}|%[a-f\d]{2}/iu.test(link.value);
  }

  // An SPA may replace a reference with its translated guide. Require the
  // original title in the same sentence, an additional shared identifier
  // and a language-qualified hash route. Never excuse an unrelated host.
  function localGuide(a, b, marker) {
    if (!marker.host || marker.count !== 1 || a.links.size !== 1 || b.links) return false;
    const row = a.rows.find(r => r.line === marker.line);
    if (!row || row.raw.length > 2000) return false;
    const labels = [...row.raw.matchAll(mdLink)].filter(m => !m[1] && (m[3] || m[4]));
    if (labels.length !== 1 || !/^[A-Za-z_$][\w$.-]{2,40}$/.test(labels[0][2])) return false;
    const label = labels[0][2];
    const words = row.raw.replace(mdLink, ' ').match(/\b[A-Z][\w$]{2,}\b/g) || [];
    return b.rows.some(line => line.localRoute && line.raw.length <= 2000 &&
      retainedInProse(line.raw.replace(mdLink,' '),label) &&
      words.some(word => word !== label && retainedInProse(line.raw.replace(mdLink,' '),word)));
  }

  // Two links to different parts of a document collapse to one page key.
  // Only compare equal-length sections with one fewer reference, without
  // penalizing duplicate links merged on one line or renamed fragments.
  function repeatedLink(a, b) {
    if (!b.links || a.rows.length !== b.rows.length || a.links.size !== b.links.size) return;
    let missing;
    for (const [key, link] of a.links) {
      const count = b.links.get(key)?.count;
      if (count === link.count) continue;
      if (missing || !link.fragment || count !== link.count - 1) return;
      missing = key;
    }
    if (!missing) return;
    let found;
    for (const [i,row] of a.rows.entries()) {
      const from = row.links || [], to = b.rows[i].links || [];
      let j = 0;
      for (const {key,value} of from) {
        if (key === to[j]?.key) j++;
        else if (!found && key === missing && !to.some(t => t.key === key)) {
          found = {line:row.line, value, targetLine:b.rows[i].line};
        } else return;
      }
      if (j !== to.length) return;
    }
    return found;
  }

  const smallNumbers = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
  const hanNumbers = ['零', '一', '[二两]', '三', '四', '五', '六', '七', '八', '九', '十'];
  function spelledOut(key, text) {
    const word = smallNumbers[key];
    if (!word) return false;
    // Restrict Chinese numerals to count/quantity contexts, not e.g. 一般.
    return new RegExp('\\b' + word + '\\b|(?<![一二三四五六七八九十百])' + hanNumbers[key] +
      '[个項项次行条对秒分小时天周月年页台步份种位字点处组段]', 'i').test(text);
  }

  // Only compare one explicit duration per side. Refuse ranges, multiple
  // quantities, fractions and ambiguous abbreviations rather than guessing.
  function seconds(section) {
    if (section.codeNumbers || section.numbers?.size > 1) return;
    const text = section.body.map(row => row.words).join(' ');
    const matches = text.matchAll(/(?<![\w.+\-−一二三四五六七八九十百千万两])(\d{1,7}|[一二三四五六七八九十两]|one|two|three|four|five|six|seven|eight|nine|ten)\s*(seconds?\b|minutes?\b|hours?\b|小时|分钟|秒)/gi);
    const first = matches.next().value;
    if (!first || !matches.next().done) return;
    const remainder = text.slice(0,first.index) + text.slice(first.index+first[0].length);
    if (/\d|[半至~～–—]|\b(?:between|from|to)\s*(?:one|two|three|four|five|six|seven|eight|nine|ten)\b/i.test(remainder)) return;
    const value = first[1].toLowerCase();
    const count = Number(value) || Math.max(smallNumbers.indexOf(value),
      '零一二三四五六七八九十'.indexOf(value.replace('两','二')));
    if (count <= 0) return;
    const unit = first[2].toLowerCase();
    return count * (unit === '秒' || unit.startsWith('second') ? 1 :
      unit === '分钟' || unit.startsWith('minute') ? 60 : 3600);
  }

  // Offer a narrow numeric correction only for unambiguous, matching time
  // units. Versions, ranges, conversions and multiple values require review.
  function duration(section, marker) {
    if (section.numbers?.size !== 1 || !/^\d{1,7}$/.test(marker.value)) return;
    const words = section.body.find(row=>row.line===marker.line)?.words;
    if (!words || !/^[^\d]*\d+[^\d]*$/.test(words)) return;
    const found = words.match(/(\d+)(\s*)(seconds?\b|minutes?\b|hours?\b|小时|分钟|秒)/i);
    if (!found || found[1] !== marker.value) return;
    const unit = found[3].toLowerCase();
    return {quote:found[0],unit:unit==='秒'||unit.startsWith('second') ? 's' :
      unit==='分钟'||unit.startsWith('minute') ? 'm':'h'};
  }

  function checkMarkers(a, b, issues) {
    const left = tableIndex(a.rows), right = tableIndex(b.rows);
    const leftSpans = spanIndex(a.rows), rightSpans = spanIndex(b.rows);
    const accepted = localizedLiterals(a,b,left,right,leftSpans,rightSpans);
    let literalFound = false, numberFound = false;
    function warn(code, marker, line) {
      issues.push({ ...issue(code, a, b, marker.line, line), evidence: evidence(marker.value) });
      if (code === 'missing-literal') literalFound = true;
      if (code === 'number-mismatch') numberFound = true;
    }
    if (a.literals) {
      let text, scans = 0;
      for (const [key, marker] of a.literals) {
        if (b.literals?.has(key) || accepted.has(key)) continue;
        // Backticks can be dropped in translation. Bound full-text fallback work
        // on generated identifier indexes with thousands of distinct literals.
        if (++scans > 32) break;
        text ??= b.body.map(row => row.words).join(' ').replace(/\s+/g, ' ') +
          '\n' + [...(b.literals?.keys() || [])].join('\n');
        if (retainedInProse(text, key)) continue;
        warn('missing-literal', marker);
        break;
      }
    }
    if (a.links) {
      const lost = repeatedLink(a, b);
      if (lost) warn('missing-link', lost, lost.targetLine);
      const alternatives = new Map();
      for (const [key, target] of b.links || []) {
        if (a.links.has(key)) continue;
        const group = alternatives.get(target.host) || { localized: 0, ordinary: 0 };
        group[localized(target) ? 'localized' : 'ordinary']++;
        alternatives.set(target.host, group);
      }
      for (const [key, marker] of a.links) {
        if (b.links?.has(key)) continue;
        if (localGuide(a,b,marker)) continue;
        // Localized page names can be completely different, even on the same host.
        const group = alternatives.get(marker.host);
        if (group?.ordinary && localized(marker)) { group.ordinary--; continue; }
        if (group?.localized) { group.localized--; continue; }
        warn('missing-link', marker);
        break;
      }
    }
    if (a.numbers) {
      let text;
      for (const [key, marker] of a.numbers) {
        if (b.numbers?.has(key) || b.codeNumbers?.has(key)) continue;
        text ??= b.body.map(row => row.text).join(' ');
        const elapsed = seconds(a);
        const translated = elapsed && seconds(b);
        if (translated ? elapsed === translated : spelledOut(key, text)) continue;
        warn('number-mismatch', marker);
        const item = issues[issues.length-1];
        if (a.numbers.size===1 && b.numbers?.size===1) {
          const other = b.numbers.values().next().value;
          item.targetLine=other.line;
          const left=duration(a,marker), right=duration(b,other);
          if (left && right && left.unit===right.unit && !/^1$/.test(marker.value) && !/^1$/.test(other.value)) {
            Object.assign(item,{sourceQuote:left.quote,targetQuote:right.quote,
              suggestion:marker.value+right.quote.slice(other.value.length),
              reason:'两侧的时间单位相同，但数值发生变化。请核对原文是否仍适用。',
              reasonEn:'The time units match, but the values differ. Verify the intended duration.'});
          }
        }
        break;
      }
    }
    contextualMarkers(a,b,{left,right,leftSpans,rightSpans,accepted},literalFound,numberFound,warn);
  }

  const languages = ['en','zh','ja','fr','de','es'];
  function direction(sourceLang = 'en', targetLang) {
    targetLang ??= sourceLang === 'en' ? 'zh' : sourceLang === 'zh' ? 'en' : null;
    if (!languages.includes(sourceLang) || !languages.includes(targetLang) || sourceLang === targetLang) {
      throw new RangeError('Choose different source and target languages: en, zh, ja, fr, de, es.');
    }
    return {sourceLang, targetLang};
  }

  function check(source, target, options = {}) {
    const {sourceLang, targetLang} = direction(options.sourceLang, options.targetLang);
    const bilingual = [sourceLang, targetLang].every(lang => lang === 'en' || lang === 'zh');
    if (!source.trim()) return [issue('empty-document', null, null, 1)];
    const a = parse(source), b = parse(target);
    const pairs = pairSections(a, b);
    const used = new Set(pairs.values());
    regroup(b,pairs,used);
    const folded = foldedHeadings(a, pairs, targetLang);
    const issues = [];
    for (const item of a) {
      if (folded.has(item)) continue;
      const other = pairs.get(item);
      const found = other ? compareBody(item, other, sourceLang, bilingual) : issue('missing-section', item, null);
      if (found) issues.push(found);
      if (other) checkMarkers(item, other, issues);
    }
    for (const [i,item] of b.entries()) {
      if (used.has(item)) continue;
      // An unanchored, empty grouping heading adds no independent evidence
      // when an unpaired child is already reported in the same branch.
      const child = b[i+1];
      if (!item.id && !item.rows.length && child?.level > item.level && !used.has(child)) continue;
      issues.push(issue('extra-section', null, item));
    }
    if (meaning && options.meaning !== false) {
      const extra = meaning.review(source, target, {sourceLang, targetLang, glossary: options.glossary || []});
      for (const item of extra) {
        issues.push({...item, sourceTitle:'', targetTitle:'', level:'warning',
          evidence:evidence(item.sourceQuote || '')});
      }
    }
    return issues;
  }

  return { check, direction, languages };
});
