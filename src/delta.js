// Local, paragraph-level three-way review. No file access, credentials or network.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./context'), require('./history'), require('./placement'));
  else root.DocPairDelta = factory(root.DocPairContext, root.DocPairHistory, root.DocPairPlacement);
})(globalThis, function (context, history, placement) {
  'use strict';
  const originals = new WeakMap();
  const languages = ['en', 'zh', 'ja', 'es', 'fr', 'de'];
  const normalize = text => text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const secret = text => /\b(?:sk-[\w-]{18,}|gh[pousr]_[\w-]{20,}|github_pat_[\w-]{20,})|-----BEGIN [A-Z ]*PRIVATE KEY-----|authorization\s*:\s*bearer\s+\S{8,}/i.test(text);

  // Bind recognized units to their individual values. Sorting the numbers and
  // units separately would allow a translation to swap a timeout and a retry delay.
  const units = [
    ['ms', /^(?:milliseconds?\b|ms\b|毫秒|ミリ秒)/iu],
    ['s', /^(?:seconds?\b|secs?\b|s\b|秒|secondes?\b|segundos?\b|sekunden?\b)/iu],
    ['min', /^(?:minutes?\b|mins?\b|分钟|分鐘|分(?!钟)|minutos?\b|minuten?\b)/iu],
    ['h', /^(?:hours?\b|hrs?\b|h\b|小时|小時|時間|heures?\b|horas?\b|stunden?\b)/iu],
    ['d', /^(?:days?\b|天|日|jours?\b|días?\b|tage?\b)/iu],
    ['week', /^(?:weeks?\b|周|週)/iu], ['month', /^(?:months?\b|个月|個月|か月)/iu],
    ['year', /^(?:years?\b|年)/iu], ['bytes', /^(?:bytes?\b|字节|字節|バイト)/iu],
    ['°C', /^(?:°C\b|℃|摄氏度|攝氏度)/u], ['°F', /^(?:°F\b|℉|华氏度|華氏度)/u]
  ];

  function unit(text) {
    const suffix = text.trimStart();
    const literal = suffix.match(/^(?:[KMGTPE]i?[bB](?:ps|\/s)?\b|[bB]ps\b|[kMG]?Hz\b|[kcm]?m\b|[mk]?g\b|[mµn]s\b|[%％])/u);
    if (literal) return literal[0];
    return units.find(([, pattern]) => pattern.test(suffix))?.[0] || '';
  }

  // Recognize literal spans before extracting numbers. All other markup is manual.
  function prose(text) {
    if (!text || text.length > 1200 || text !== text.trim() ||
        /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(text) || secret(text)) return null;
    // Check raw block prefixes before replacing inline tokens. Extensions such as
    // VitePress containers, admonitions, tabs and MDX imports can affect later lines.
    if (/^(?::|!{3}|\?{3}|={3}|\+{3}|-{3}|(?:import|export)\b)/u.test(text)) return null;
    const tokens = [], measures = [];
    const plain = text.replace(/`[^`\n]+`|\{\{[a-zA-Z_][\w.-]*\}\}|\{[a-zA-Z_][\w.-]*\}|([+±−﹣－＋-]\s*)?(\.)?\d+(?:[.,]\d+)*(?:%|％)?/g,
      (token, sign, point, offset) => {
        const numeric = !/^[`{]/.test(token);
        const suffix = numeric && !/[%％]$/.test(token) ? unit(text.slice(offset + token.length)) : '';
        if (numeric) measures.push(suffix || (/[％%]$/.test(token) ? '%' : ''));
        tokens.push(token + (suffix ? ':' + suffix : ''));
        // Keep leading punctuation visible to the existing list-marker check.
        return (sign || '') + (point || '') + ' ';
      });
    if (!/[\p{L}]/u.test(plain) || /[\[\]{}<>|*~_`\\$]|^(?:#|[-+]\s|\s*[.)]\s)|(?:https?|javascript|data|file|mailto):|www\./iu.test(plain)) return null;
    const measure = measures.length > 0 && measures.every(Boolean) ? JSON.stringify(measures.sort()) : null;
    return { signature: JSON.stringify(tokens.sort()), measure, plain };
  }

  function parse(text) {
    const lines = text.split('\n'), offsets = [0];
    for (const line of lines) offsets.push(offsets.at(-1) + line.length + 1);
    const sections = [];
    let section;
    function begin(head, level, title, anchor) {
      section = { head, level, title, anchor, blocks: [], index: sections.length };
      section.key = !head ? 'root' : anchor ? 'id:' + anchor : level + ':' + title;
      section.number = title.match(/^(\d+(?:\.\d+)*)(?:\s|[.)、])/)?.[1];
      sections.push(section);
    }
    begin(null, 0, '', '');
    const heading = /^ {0,3}(#{1,6})\s+(.+)$/;
    const block = (first, last, complex = false) => {
      const start = offsets[first], end = offsets[last] - 1;
      return { text: text.slice(start, end), line: first + 1, start, end, complex };
    };
    for (let i = 0; i < lines.length;) {
      if (!lines[i].trim()) { i++; continue; }
      const first = i;
      const h = lines[i].match(heading);
      if (h) {
        const anchor = h[2].match(/\s+\{#([\w.:-]+)\}\s*$/);
        begin(block(i, i + 1, true), h[1].length, h[2].slice(0, anchor?.index).trim(), anchor?.[1] || '');
        i++;
        continue;
      }
      const fence = lines[i].match(/^\s*(`{3,}|~{3,})/);
      const meta = !i && /^(---|\+\+\+)$/.test(lines[i].trim());
      const comment = lines[i].includes('<!--');
      const tag = lines[i].match(/^\s*<([a-z][a-z0-9.-]*)(?=\s|>)/i)?.[1];
      if (tag && !/^(?:br|hr|img|input|link|meta|source|wbr|area|base|col|embed|param|track)$/i.test(tag) &&
          !/\/\s*>\s*$/.test(lines[i])) {
        // Never mistake prose between blank lines inside a raw HTML/MDX
        // container for an independently editable paragraph.
        const endTag = '</' + tag.toLowerCase() + '>';
        while (i < lines.length && !lines[i++].toLowerCase().includes(endTag)) { /* keep block together */ }
        section.blocks.push(block(first, i, true));
        continue;
      }
      if (fence || meta || comment) {
        const close = fence ? new RegExp('^' + fence[1][0] + '{' + fence[1].length + ',}$') : null;
        const start = lines[i++].trim();
        if (!(comment && start.includes('-->'))) {
          while (i < lines.length) {
            const line = lines[i++].trim();
            if (fence ? close.test(line) : meta ? line === start || (start === '---' && line === '...') : line.includes('-->')) break;
          }
        }
        section.blocks.push(block(first, i, true));
      } else {
        i++;
        while (i < lines.length && lines[i].trim() && !heading.test(lines[i]) &&
               !/^\s*(`{3,}|~{3,}|<[a-z])/i.test(lines[i]) && !lines[i].includes('<!--')) i++;
        section.blocks.push(block(first, i, i - first > 1));
      }
    }
    return sections;
  }

  function unique(rows, field) {
    const result = new Map();
    for (const row of rows) result.set(row[field], result.has(row[field]) ? null : row);
    return result;
  }

  // Match unchanged paragraphs first. For a small mixed gap, a distinctive
  // shared phrase can isolate a modified paragraph from its new neighbors.
  function overlap(a, b) {
    if (a.complex || b.complex || a.text.length > 1200 || b.text.length > 1200) return 0;
    const grams = value => {
      const text = value.toLowerCase().replace(/\s+/g, ' ');
      const parts = new Set();
      for (let i = 0; i + 2 < text.length; i++) parts.add(text.slice(i, i + 3));
      return parts;
    };
    const left = grams(a.text), right = grams(b.text);
    let shared = 0;
    for (const gram of left) if (right.has(gram)) shared++;
    return shared < 4 ? 0 : 2 * shared / (left.size + right.size);
  }
  function edits(a, b) {
    const m = a.length, n = b.length;
    if (m * n > 1_000_000 || m + n > 8000) throw new Error('章节过长，请拆分后再比较。');
    const table = Array.from({ length: m + 1 }, () => new Uint32Array(n + 1));
    for (let i = m - 1; i >= 0; i--) for (let j = n - 1; j >= 0; j--) {
      table[i][j] = a[i].text === b[j].text ? 1 + table[i + 1][j + 1] :
        Math.max(table[i + 1][j], table[i][j + 1]);
    }
    const steps = [];
    function gap(i, j, x, y) {
      const uncertain = x > i && y > j && (x - i !== 1 || y - j !== 1);
      if (uncertain && x - i <= 12 && y - j <= 12) {
        const candidates = [];
        for (let p = i; p < x; p++) for (let q = j; q < y; q++) {
          candidates.push({ p, q, score: overlap(a[p], b[q]) });
        }
        candidates.sort((u, v) => v.score - u.score);
        const pivot = candidates.find(c => c.score >= 0.6 && candidates.every(other =>
          other === c || (other.p !== c.p && other.q !== c.q) || c.score - other.score >= 0.2));
        if (pivot && !candidates.some(c => (c.p - pivot.p) * (c.q - pivot.q) < 0 && c.score >= 0.6)) {
          gap(i, j, pivot.p, pivot.q);
          steps.push({ old: a[pivot.p], next: b[pivot.q], slot: pivot.p });
          gap(pivot.p + 1, pivot.q + 1, x, y);
          return;
        }
      }
      if (uncertain && x - i !== y - j) {
        // Preserve both sides for review instead of inventing pairings.
        for (; i < x; i++) steps.push({ old: a[i], slot: i, uncertain });
        for (; j < y; j++) steps.push({ next: b[j], slot: i, uncertain });
        return;
      }
      while (i < x || j < y) {
        const slot = i;
        steps.push({ old: i < x ? a[i++] : null, next: j < y ? b[j++] : null, slot, uncertain });
      }
    }
    let i = 0, j = 0, ai = 0, bj = 0;
    while (i < m && j < n) {
      if (a[i].text === b[j].text) {
        gap(ai, bj, i, j);
        steps.push({ same: true });
        ai = ++i; bj = ++j;
      } else if (table[i + 1][j] >= table[i][j + 1]) i++;
      else j++;
    }
    gap(ai, bj, m, n);
    return steps;
  }

  // Location evidence is separate from the original v2 edit checks. A unique link
  // or table key can point a reviewer at a block without making it editable.
  function shape(row) {
    const text = row.text.trimStart();
    const fence = text.match(/^(?:`{3,}|~{3,})\s*([\w+-]*)/);
    if (fence) return 'code:' + fence[1];
    if (/^<!--/.test(text)) return 'comment';
    if (/^</.test(text)) return 'tag:' + text.match(/^<[\w.-]*/)[0];
    const pipe = text.indexOf('|'), firstBreak = text.indexOf('\n');
    if (pipe === 0 || (pipe > 0 && pipe < firstBreak && /^\s*:?-{2,}/.test(text.slice(firstBreak + 1)))) return 'table';
    if (/^(?:[-+*]|\d+[.)])\s/.test(text)) return 'list';
    if (/^(?::+|!{3}|\?{3})/.test(text)) return 'directive';
    return row.complex ? 'multiple' : 'line';
  }

  function keys(row) {
    if (row.shape === 'table') {
      // A translated table may keep its API field names but change the headers.
      const names = [];
      for (const line of row.text.split('\n').slice(2)) {
        const key = line.match(/^\s*\|?\s*`?([a-zA-Z][\w.-]+)`?\s*\|/);
        if (key) names.push('column:' + key[1]);
      }
      return names;
    }
    if (row.shape !== 'line' || row.text.length > 2400) return [];
    return row.text.match(/`[^`\n]+`|\]\([^()\s]+\)|\{\{[a-zA-Z_][\w.-]*\}\}|\{[a-zA-Z_][\w.-]*\}/g) || [];
  }

  function indexRows(sections) {
    const rows = [], tokens = new Map();
    for (const section of sections) {
      section.blocks.forEach((row, i) => {
        row.slot = i;
        row.group = section.index;
        row.shape = shape(row);
        row.keys = keys(row);
        for (const key of row.keys) tokens.set(key, tokens.has(key) ? null : row);
        // Keep repetition counts: sharing one token is weaker than an identical set.
        row.markers = row.keys.length ? JSON.stringify(row.keys.sort()) : '';
        if (!row.markers && row.shape === 'line' && /\d/.test(row.text)) {
          const info = prose(row.text);
          if (info?.measure) row.markers = 'quantity:' + info.signature;
        }
        rows.push(row);
      });
    }
    return { texts: unique(rows, 'text'), markers: unique(rows, 'markers'), tokens };
  }

  function locator(old, current, translated) {
    const source = indexRows(old), target = indexRows(current);
    const outline = old.length === current.length && old.every((s, i) => s.level === current[i].level);
    const anchors = new Set(old.map(s => s.anchor));
    const partners = new WeakMap();
    function partner(row, from, to) {
      if (partners.has(row)) return partners.get(row);
      let found = null;
      for (const key of row.keys) {
        const hit = to.tokens.get(key);
        if (!hit || from.tokens.get(key) !== row) continue;
        if (found && hit !== found) { found = null; break; }
        found = hit;
      }
      partners.set(row, found);
      return found;
    }
    function direct(row) {
      if (!row) return null;
      for (const [field, map, method] of [['text', 'texts', 'exact'], ['markers', 'markers', 'literal']]) {
        const key = row[field], match = target[map].get(key);
        if (key && match && source[map].get(key) === row && row.shape === match.shape) {
          return { row: match, method };
        }
      }
      const partial = partner(row, source, target);
      if (partial && row.shape === partial.shape && partner(partial, target, source) === row) {
        return { row: partial, method: 'literal', partial: true };
      }
      return null;
    }

    return function align(prior, t) {
      const anchor = prior.anchor || prior.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      const linked = t?.anchor && t.anchor === anchor && translated.get(t.key) === t &&
        (prior.anchor || !anchors.has(anchor));
      if (prior.anchor && !linked) return () => null;
      const aligned = t && prior.level === t.level && (!t.anchor || linked) &&
        !(prior.number && t.number && prior.number !== t.number);
      const a = prior.blocks, c = t?.blocks || [];
      const layout = aligned && (linked || outline || !prior.head) && a.length === c.length &&
        a.every((r, i) => r.shape === c[i].shape);
      const distinct = aligned && translated.get(t.key) === t;
      return function find(row) {
        if (!row) return null;
        const i = row.slot, match = direct(row);
        if (!aligned || (match && match.row.group !== t.index)) {
          return match && { ...match, confidence: 'medium' };
        }
        const left = direct(a[i - 1])?.row, right = direct(a[i + 1])?.row;
        // Flanking blocks must bracket exactly one translation.
        const between = left && right && left.group === t.index && right.group === t.index &&
          left.slot + 2 === right.slot && c[left.slot + 1].shape === row.shape ? c[left.slot + 1] : null;
        if (match) {
          const sameSlot = layout && match.row === c[i];
          const agrees = (!left || left.group === t.index && left.slot < match.row.slot) &&
            (!right || right.group === t.index && right.slot > match.row.slot);
          const strong = distinct && !match.partial && agrees && (sameSlot || (!layout && between === match.row));
          return { ...match, confidence: strong ? 'high' : 'medium', strong };
        }
        // If a unique signal leads to a merged translation, position alone can
        // accidentally select a translator's note. Do not guess across the merge.
        if (partner(row, source, target)) return null;
        if (between) return { row: between, method: 'neighbors', confidence: 'medium' };
        if (!layout || !distinct) return null;
        return { row: c[i], method: linked ? 'anchor' : 'structure', confidence: linked ? 'high' : 'medium' };
      };
    };
  }

// An addition can be a new passage, a rename, a rewrite or material that
  // is already in the translation. Only an empty gap can support an edit.
  function additionLocator(old, fresh, current, align, translated, semantic) {
    const id = s => s.anchor || s.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const byName = new Map(), oldByName = new Map(), newByName = new Map();
    const name = s => s.level + ':' + (s.anchor ? '#' + s.anchor : s.title.toLowerCase());
    function headings(list, map) {
      for (const s of list) map.set(name(s), map.has(name(s)) ? null : s);
    }
    headings(old, oldByName); headings(fresh, newByName); headings(current, byName);
    let prefix=0;
    while (prefix<old.length && old[prefix]?.level===current[prefix]?.level) prefix++;
    const sameOutline = old.length === current.length && old.every((s,i) => s.level === current[i].level);
    const matched = new Map(), nextOld = new Map(), targets = new Map();
    const indexed = indexRows(fresh), dst = indexRows(current);
    const endLines=new WeakMap();
    function endLine(row) {
      if(!endLines.has(row)) endLines.set(row,row.line+row.text.split('\n').length-1);
      return endLines.get(row);
    }
    const last = s => s?.blocks.at(-1) || s?.head;
    const boundary = (row, side, method) => ({
      line: side === 'before' ? row.line : endLine(row), side, method, confidence: 'medium'
    });
    const range = (first, last) => first && last && first.line <= last.line ?
      {line:first.line, endLine:endLine(last), method:'range', confidence:'medium'} : null;
    function counterpart(s) {
      const anchored = id(s) && translated.get('id:' + id(s));
      if (anchored && anchored.level === s.level) return { t: anchored, strong:true };
      if (s.anchor) return null;
      const shared = oldByName.get(name(s)) === s && byName.get(name(s));
      if (shared && s.head) return { t:shared, strong:true };
      const t = current[s.index];
      if (!t || t.level !== s.level || t.anchor || (s.number && t.number && s.number !== t.number)) return null;
      const corresponding = align(s,t);
      const groups = new Set();
      for (const block of s.blocks) {
        const hit = corresponding(block);
        if (hit && ['literal','exact'].includes(hit.method)) groups.add(hit.row.group);
      }
      if (groups.size===1) {
        const found = current[[...groups][0]];
        if (s.level===found.level && (!found.anchor || found.anchor===id(s))) return {t:found,strong:true};
      }
      return (sameOutline || !s.head) && !groups.size ? {t, strong:false} : null;
    }
    for (const s of old) {
      const match = counterpart(s);
      if (match) targets.set(s, match);
      else if ((sameOutline || (s.index<prefix && old.length===current.length)) && !s.anchor && !current[s.index].anchor)
        targets.set(s,{t:current[s.index],strong:false,rangeOnly:true});
      const tag = name(s), n = newByName.get(tag);
      if (n && oldByName.get(tag)===s) {
        matched.set(n,s);
        nextOld.set(s,n);
      }
    }

    // A translation can already contain a newly introduced heading.
    // Match only unique headings, never bare ordinal positions.
    const present=new Map();
    for(const s of fresh) if(s.head && newByName.get(name(s))===s && !oldByName.has(name(s))) {
      const t=byName.get(name(s)) || (id(s) && translated.get('id:'+id(s)));
      if(t && t.head && s.level===t.level) present.set(s,t);
    }

    // Identical prefixes stay paired even when new material introduces
    // another "Usage" or "Examples" heading under a different parent.
    for (let i=1;i<Math.min(fresh.length,old.length);i++) {
      if (old[i].key!==fresh[i].key || old[i].level!==fresh[i].level) break;
      matched.set(fresh[i],old[i]);
      nextOld.set(old[i],fresh[i]);
    }

    // Resolve repeated leaf headings under their own parent, independently
    // of absolute position. A new group must not shift later "Parameters".
    function parents(list) {
      const stack=[], result=new Map();
      for(const s of list) {
        while(stack.length && stack.at(-1).level>=s.level) stack.pop();
        const p=stack.at(-1);
        if(p) result.set(s,p);
        stack.push(s);
      }
      return result;
    }
    const op=parents(old), fp=parents(fresh);
    function children(list,parents){
      const groups=new Map();
      for(const s of list){
        const parent=parents.get(s);
        if(!groups.has(parent)) groups.set(parent,[]);
        groups.get(parent).push(s);
      }
      return groups;
    }
    const childrenA=children(old,op), childrenB=children(fresh,fp), childrenT=children(current,parents(current));
    for (const [s,kids] of childrenB) {
      const before=matched.get(s), group=childrenA.get(before);
      if(!before || !group) continue;
      const m1=new Map(),m2=new Map();
      headings(group,m1);headings(kids,m2);
      for(const kid of kids) {
        const prior=m1.get(name(kid));
        if(!prior || m2.get(name(kid))!==kid || nextOld.has(prior) || matched.has(kid)) continue;
        nextOld.set(prior,kid);matched.set(kid,prior);
      }
    }
    for(const [s,kids] of childrenA) {
      const parent=targets.get(s);
      if(!parent?.strong || s.level===0) continue;
      const other=childrenT.get(parent.t);
      if(!other || kids.length!==other.length || kids.some((k,i)=>k.level!==other[i].level ||
         k.anchor && k.anchor!==other[i].anchor || targets.get(k)?.strong && targets.get(k).t!==other[i])) continue;
      for(let i=0;i<kids.length;i++) if(!targets.get(kids[i])?.strong) {
        targets.set(kids[i],{t:other[i],strong:false});
      }
    }

    // With repeated headings (e.g. nested "Examples"), the same name alone
    // is not evidence. Partition unmatched runs by unique surviving headings.
    const zones = new Map();
    for (let i=1;i<fresh.length;) {
      if (matched.has(fresh[i])) {i++; continue;}
      const start=i;
      while(i<fresh.length && !matched.has(fresh[i])) i++;
      const left=matched.get(fresh[start-1]), right=matched.get(fresh[i]);
      const l=targets.get(left), r=targets.get(right);
      if ((!l && left) || (!r && right) || (!l && !r)) continue;
      const lo=left?.index ?? -1, hi=right?.index ?? old.length;
      const from=l?.t.index ?? -1, to=r?.t.index ?? current.length;
      if (hi<=lo || to<=from) continue;
      // A heading moved out of this run. The remaining interval is not empty.
      let conflict=false;
      for(let k=lo+1;k<hi;k++) if(nextOld.has(old[k])) {conflict=true;break;}
      if (conflict) continue;
      let hint;
      if (hi===lo+1 && to===from+1 && (l?.strong || r?.strong) && !l?.rangeOnly && !r?.rangeOnly) {
        const sameHead=fresh.slice(start,i).some(s=>(oldByName.get(name(s)) && !nextOld.has(oldByName.get(name(s)))) || byName.get(name(s)) ||
          (id(s) && translated.has('id:'+id(s))));
        const endTrusted=r || (l && (l.t.anchor || left.title===l.t.title ||
          (left.index>1 && sameOutline && targets.get(old[lo-1])?.strong && left.blocks.length===l.t.blocks.length)));
        if (!sameHead && endTrusted && (r || last(l.t))) {
          hint=r ? boundary(r.t.head,'before','section') : boundary(last(l.t),'after','section');
        }
      } else if (hi>lo+1 && to>from+1 && (l?.strong || r?.strong || ((sameOutline || (from<prefix && current.length===old.length)) && from>0))) {
        const first=current[from+1], end=current[to-1];
        hint=range(first.head || first.blocks[0], last(end));
      }
      if(hint) for(let k=start;k<i;k++) zones.set(fresh[k],hint);
    }

    // An entire group can be appended after a run of untranslated sections.
    // Show only the nearest relevant boundary, never create an editable slot.
    const lastKnown=[...old].reverse().find(s=>targets.get(s)?.strong);
    if(lastKnown && targets.get(lastKnown).t===current.at(-1) && lastKnown.index<old.length-1 &&
       nextOld.get(old.at(-1)) && nextOld.get(lastKnown) && nextOld.get(lastKnown).index<nextOld.get(old.at(-1)).index) {
      const tail=last(current.at(-1));
      for(let i=nextOld.get(old.at(-1)).index+1;i<fresh.length;i++) if(!matched.has(fresh[i]) &&
        !zones.has(fresh[i]) && tail) zones.set(fresh[i],range(current.at(-1).head,tail));
    }

    // Two matching heading levels at the edges can bound a rewrite despite
    // an extra subheading within it. Never turn this fallback into a point.
    for(let i=1;i<fresh.length;i++) {
      if(matched.has(fresh[i]) || zones.has(fresh[i])) continue;
      const before=matched.get(fresh[i-1]);
      if(!before || before.index<1 || before.index>=prefix || !current[before.index+1] ||
         before.index+1>=old.length || old.length!==current.length || current[before.index].anchor ||
         fresh[i].level!==old[before.index+1].level) continue;
      let j=i;
      while(j<fresh.length && !matched.has(fresh[j])) j++;
      if(j<fresh.length || old.slice(before.index+1).some(s=>nextOld.has(s))) continue;
      const first=current[before.index+1], end=last(current.at(-1));
      if(first.level!==fresh[i].level) continue;
      const region=range(first.head,end);
      if(region) for(let k=i;k<j;k++) zones.set(fresh[k],region);
    }
    // Unique new literals can also survive a paragraph merge. Compare against
    // the *old source* so that a reused name is not mistaken for a translation.
    function signals(sections) {
      const result = new Map();
      for(const s of sections) for(const row of s.blocks) {
        if(!['line','list'].includes(row.shape)) continue;
        for(const key of new Set(marks(row)))
          result.set(key,result.has(key)?null:row);
      }
      return result;
    }
    function marks(row) {
      return row.keys.concat(row.text.match(/https?:\/\/[^\s<>()[\]]+/gi)||[], (row.text.match(/\d+(?:[.,]\d+)*/g)||[])
        .filter(n=>n.length>1).map(n=>'n:'+n));
    }
    const previous = signals(old), newer = signals(fresh), visible = signals(current);
    function evidence(row) {
      let novel=false, ambiguous=false;
      const candidates=new Set();
      const same=dst.texts.get(row.text);
      if(same && row.text.trim().length>=5 && indexed.texts.get(row.text)===row &&
         !['comment','directive'].includes(row.shape)) candidates.add(same);
      if(['line','list'].includes(row.shape)) for(const key of marks(row)){
        if(newer.get(key)!==row) continue;
        if(previous.has(key)) {
          if(/^https?:/.test(key) && visible.get(key)) candidates.add(visible.get(key));
          continue;
        }
        novel=true;
        if(!visible.has(key)) continue;
        const found=visible.get(key);
        if(!found) ambiguous=true;
        else if(!key.startsWith('n:') || key.length>=6 || row.markers && row.markers===found.markers) candidates.add(found);
        else ambiguous=true;
      }
      const existing=candidates.size===1 && !ambiguous ? [...candidates][0] : null;
      return { novel, existing, conflict:ambiguous || candidates.size>1 };
    }

    // Resolve adjacent unchanged blocks only once per section. A translator
    // note outside the gap is harmless; an extra block *inside* it is not.
    const local = new Map();
    function track(prior, section) {
      if(local.has(prior)) return local.get(prior);
      const match=targets.get(prior);
      if (!match || match.rangeOnly) return null;
      const {t}=match, a=prior.blocks, c=t.blocks;
      const source=unique(section.blocks,'text'), find=align(prior,t);
      const hits=a.map(row=>find(row));
      const stable=hits.every((hit,i)=>!hit || (hit.row.group===t.index &&
        (!i || !hits[i-1] || hits[i-1].row.slot<hit.row.slot)));
      const fixed=a.map((row,i)=>{
        const hit=hits[i];
        if(!hit || !source.get(row.text) || hit.row.group!==t.index) return null;
        const translated=hit.row;
        const direct=['literal','exact'].includes(hit.method);
        if(direct && hit.method!=='exact') {
          const x=prose(row.text), y=prose(translated.text);
          if(x && y && x.signature!==y.signature) return null;
        }
        return {row:translated,direct,exact:direct && !hit.partial};
      });
      const value={t,a,c,stable,fixed,match};
      local.set(prior,value);
      return value;
    }
    // A candidate may be embedded in the translation of a neighbor. Check
    // sentence boundaries outside links and code before offering any edit.
    const sentences = s => {
      const value=s.replace(/`[^`\n]*`|\]\([^)\n]+\)|https?:\/\/\S+/g,'X').trim();
      return value.split(/[。？！!?]+|\.+(?=\s|$)/u).filter(x=>/[\p{L}\p{N}]/u.test(x)).length;
    };
    function possibleMerge(a,b) {
      if(!a || !b || a.complex || b.complex) return false;
      // A second complete sentence, or text beyond a terminal link or
      // introduction, can hide an unmarked insertion inside an existing row.
      // The old translation is unavailable. Avoid a second insertion.
      const count=sentences(b.text);
      if(count>1 || count>sentences(a.text)) return true;
      if(/(?:\]\([^()]+\)|[:：])\s*$/.test(a.text) &&
        /(?:\]\([^()]+\)|[:：])\s*\p{L}.{3,}[。！？.!?]$/u.test(b.text)) return true;
      return false;
    }
    const prevIndex=indexRows(old);
    function landmark(row){
      if(!row || row.shape!=='line') return null;
      let partner;
      for(const key of row.keys) {
        if(prevIndex.tokens.get(key)!==row || !dst.tokens.get(key)) continue;
        if(partner && partner!==dst.tokens.get(key)) return null;
        partner=dst.tokens.get(key);
      }
      if(!partner || partner.keys.some(k=>prevIndex.tokens.get(k) && prevIndex.tokens.get(k)!==row)) return null;
      return partner;
    }
    // Relative wording can disambiguate whether a note belongs to the block
    // above or below. It never authorizes a patch on its own.
    function relative(text, want, paragraphOnly=false) {
      const clean=text.replace(/`[^`\n]+`/g,' ');
      if(paragraphOnly) {
        return want==='before'
          ? /\b(?:following|next|subsequent)\s+paragraph\b|下一段|次の段落|paragraphe suivant|siguiente p[aá]rrafo|nächsten Absatz/i.test(clean)
          : /\b(?:preceding|previous|prior|above)\s+paragraph\b|上一段|前の段落|paragraphe précédent|p[aá]rrafo anterior|vorigen Absatz/i.test(clean);
      }
      const before=/\b(?:following|next|subsequent)\s+(?:paragraph|example|block|step|table|section|snippet|command|list|code)\b|(?:下一段|下文|下方|下列|如下|次の段落|次の例)|\b(?:paragraphe suivant|siguiente p[aá]rrafo|nächsten Absatz)\b/i.test(clean);
      const after=/\b(?:preceding|previous|prior|above)\s+(?:paragraph|example|block|step|table|section|snippet|command|list|code)\b|(?:上一段|上文|上方|上述|以上示例|前の段落|前の例)|\b(?:paragraphe précédent|p[aá]rrafo anterior|vorigen Absatz)\b/i.test(clean);
      if(want) return want==='before'?before:after;
      return before===after ? null : before?'before':'after';
    }
    function guard(prior,section,slot,row,novel) {
      const adjacent=[prior.blocks[slot-1],prior.blocks[slot]];
      const dir=relative(row.text);
      const clues=adjacent.map(landmark), [l,r]=clues;
      const side = dir==='before'?1:dir==='after'?0:-1;
      if(l && r && (l.group!==r.group || l.slot>=r.slot)) return {blocked:true};
      for(const [i,ref] of clues.entries()){
        if(!ref || (side>=0 && i!==side)) continue;
        const original = adjacent[i], head=current[ref.group];
        if(prior.anchor && head.anchor!==prior.anchor) return {blocked:true};
        if(head.anchor && head.anchor!==id(prior) && !prior.anchor) return {blocked:true};
        const paragraph=dir && relative(row.text,dir,true);
        if(!novel && dir && relative(ref.text,dir,paragraph) && !relative(original.text,dir,paragraph))
          return {method:'existing',line:ref.line,confidence:'medium'};
        if(!novel && !dir && possibleMerge(original,ref)) return {blocked:true};
        if(!novel && sentences(ref.text)>sentences(original.text)) return {blocked:true};
        if(ref.text.includes(row.text)) return {blocked:true};
      }
      if(!dir) {
        if(l && r && l.slot+1!==r.slot) return {blocked:true};
        // Do not keep a legacy ordinal edit when its marker was translated
        // in a different chapter or a different slot.
        const match=targets.get(prior), t=prior.anchor?translated.get(prior.key):current[prior.index];
        if(!novel && t && t.blocks.length===prior.blocks.length && adjacent.some((a,i)=>{
          const candidate=t.blocks[slot-1+i];
          return possibleMerge(a,candidate);
        })) return {blocked:true};
        if(t && (l && l!==t.blocks[slot-1] || r && r!==t.blocks[slot]) &&
          (!match || match.t!==t || match.t.blocks.length===prior.blocks.length)) return {blocked:true};
        return null;
      }
      const focus=clues[side];
      if(!focus || !section.blocks[dir==='before'?row.slot+1:row.slot-1] ||
         section.blocks[dir==='before'?row.slot+1:row.slot-1].text!==adjacent[side]?.text) return {blocked:true};
      if(l && r && l.slot+1!==r.slot) {
        const inside=current[l.group].blocks.slice(l.slot+1,r.slot);
        if(!inside.every(b=>/^(?:译者注|翻译注|translator['’]?s? note|訳注)\s*[:：,，]/i.test(b.text))) return {blocked:true};
      }
      return boundary(focus,dir,'relative');
    }
    function spot(prior,section,slot,row,novel) {
      const ctx=track(prior,section);
      if(!ctx?.stable) return null;
      const {a,c,fixed,match,t}=ctx;
      const l=fixed[slot-1], r=fixed[slot];
      if(!l && !r) return null;
      if((slot>0 && !l) || (slot<a.length && !r)) return null;
      if((l?l.row.slot+1:0)!==(r?r.row.slot:c.length)) return null;
      if(!l?.direct && !r?.direct && !match.strong && !prior.anchor) return null;
      if([l,r].some(x=>x && x.row.text.includes(row.text))) return null;
      const point=r ? boundary(r.row,'before','gap') : boundary(l.row,'after','gap');
      // No new write permission from ordinal alignment or a single landmark.
      const writable=novel && l?.exact && r?.exact && !l.row.complex && !r.row.complex &&
        prose(l.row.text) && prose(r.row.text) && prose(row.text) &&
        !secret(t.head?.text||'') && l.row.keys.length && r.row.keys.length;
      if(writable) {
        point.confidence='high';
        point.position={start:r.row.start,end:r.row.start,line:r.row.line,placement:'before'};
      }
      return point;
    }
    function classify(section, prior, row, slot, stable, uncertain) {
      if(secret(row.text)) return null;
      const evidenceRow=evidence(row);
      if(evidenceRow.existing) return {method:'existing',line:evidenceRow.existing.line,confidence:'medium'};
      if(evidenceRow.conflict) return {blocked:true};
      if(!prior) {
        const t=present.get(section);
        if(t) return row===section.head ? {method:'existing',line:t.head.line,confidence:'medium'} :
          range(t.head,last(t));
        const previous=matched.get(section), hit=targets.get(previous);
        if(hit && previous.head && hit.t.head) return range(hit.t.head,last(hit.t));
        return zones.get(section);
      }
      if(uncertain) {
        const hit=targets.get(prior);
        if(hit && prior.head && hit.t.blocks.length) return range(hit.t.blocks[0],last(hit.t));
        return null;
      }
      // Only marker-free, unambiguous additions use the bilingual matcher.
      // Preserve earlier stop rules for markup, explicit directional cues
      // and merged/deleted content. A new inferred point is read-only.
      let inferred=null;
      if(semantic && !evidenceRow.novel && !relative(row.text) && row.shape==='line') {
        const match=targets.get(prior);
        const markers=[landmark(prior.blocks[slot-1]),landmark(prior.blocks[slot])];
        const t=match?.t || (sameOutline ? current[prior.index] : null);
        inferred=semantic({prior,section,row,slot,t,markers,stable,sentences});
        if(inferred?.blocked || ['range','existing'].includes(inferred?.method)) return inferred;
        // One translated neighbor can replace another without changing the
        // paragraph count. Require both sides of a marker-free interior gap.
        // Even a shared heading ID does not prove its contents still align.
        if(!markers.some(Boolean) && !row.keys.length && slot>0 && slot<prior.blocks.length) {
          return inferred?.method==='semantic' && inferred.evidence.length===2 ? inferred : {blocked:true};
        }
        if(inferred?.method==='semantic' && !prior.anchor) return inferred;
      }
      if(!stable && !relative(row.text)) return inferred;
      const cue=guard(prior,section,slot,row,evidenceRow.novel);
      if(cue?.method==='existing') return cue;
      if(cue?.blocked) return inferred || cue;
      // A matching, explicitly anchored edit may already be independently
      // draftable. Do not grant draft access on semantic evidence alone.
      if(inferred?.method==='semantic') return {...inferred,anchored:true};
      if(!stable) return cue;
      const position=spot(prior,section,slot,row,evidenceRow.novel);
      if(cue && (!position?.position || (cue.side==='before' && position.line!==cue.line))) return cue;
      // A uniquely anchored section with an intact layout can bound
      // additions even if one adjacent paragraph was edited in this revision.
      const m=targets.get(prior);
      if(!position && m?.t.anchor && id(prior)===m.t.anchor &&
        prior.blocks.length===m.t.blocks.length && prior.blocks.length &&
        prior.blocks.every((r,i)=>r.shape===m.t.blocks[i].shape)) {
        const t=m.t, l=t.blocks[slot-1], r=t.blocks[slot];
        return r ? boundary(r,'before','gap') : boundary(l,'after','gap');
      }
      return position || inferred;
    }
    return classify;
  }

  function plan(before, after, target, options = {}) {
    const sourceLang = options.sourceLang || 'en';
    const targetLang = options.targetLang || (sourceLang === 'zh' ? 'en' : 'zh');
    if (!languages.includes(sourceLang) || !languages.includes(targetLang) || sourceLang === targetLang) {
      throw new Error('请指定两种不同的支持语言。');
    }
    if ([before, after, target].some(v => typeof v !== 'string' || v.length > 1_048_576 || v.includes('\0'))) {
      throw new Error('请使用有效的 Markdown 文本，每份不超过 1,048,576 个字符。');
    }
    before = normalize(before); after = normalize(after); target = normalize(target);
    const old = parse(before), fresh = parse(after), current = parse(target);
    const left = unique(old, 'key'), right = unique(fresh, 'key'), translated = unique(current, 'key');
    const summary = { added: 0, modified: 0, deleted: 0, unchanged: 0, eligible: 0 };
    const changes = [];
    const used = new Set(), align = locator(old, current, translated);

    const bilingual=(sourceLang==='zh' && targetLang==='en') || (sourceLang==='en' && targetLang==='zh');
    let locateAddition;
    function add(section, a, b, t, reason, position, hint, gap) {
      const kind = !a ? 'added' : !b ? 'deleted' : 'modified';
      if(kind==='added') {
        locateAddition ??= additionLocator(old, fresh, current, align, translated,
          bilingual ? context?.create(current) : null);
        const hit = locateAddition(section,gap?.prior,b,gap?.slot,gap?.stable,gap?.uncertain);
        if(hit?.blocked || hit?.method==='existing' || secret(b.text)){
          reason='译文可能已含新增内容，或存在冲突标记。请先核对，避免重复插入。';
          hint=hit?.method==='existing' ? hit : null;
          position=null;
        } else if(hit && ((!position && !hint) || hit.method==='relative' || (hit.evidence && !(hit.anchored && position?.line===hit.line && position.placement===hit.side)) || hit.position)){
          hint=hit;
          position=hit.position;
          reason=position ? '' : hit.conflict ? '动作或否定含义可能相反，请逐句核对，暂不插入。' :
            hit.method==='semantic' ? '相邻译文表达了相同的操作或对象。请复核插入点，确认新增内容没有合译。' :
            hit.method==='range' ? '新旧内容存在交叠。请在标示的译文范围内复核，不直接插入。' :
            '仅标注新增内容的插入参考点，请人工核对译文是否已有对应内容。';
        }
      }
      if(kind==='added' && position && !reason && bilingual && context && gap?.prior) {
        const prior=gap.prior;
        const dst=prior.anchor ? translated.get(prior.key) : current[prior.index];
        if(dst && [gap.slot-1,gap.slot].some(i=>
          context.possibleOverlap(b,prior.blocks[i],dst.blocks[i]))) {
          position=null;
          hint=null;
          reason='相邻译文包含新增操作或相反指令，请先核对是否已合译。';
        }
      }
      const eligible = !reason && !!position;
      const id = 'd' + (changes.length + 1);
      const targetLine = position?.line ?? t?.line ?? hint?.line ?? null;
      const location = targetLine === null ? null : Object.freeze({
        line: targetLine, method: hint?.method || (section.anchor ? 'anchor' : 'position'),
        confidence: hint?.confidence || (eligible ? 'high' : 'medium'),
        ...(hint?.evidence ? {evidence:hint.evidence} : {}),
        ...(hint?.conflict ? {conflict:true} : {}),
        ...(hint?.endLine ? {endLine:hint.endLine} : {}),
        ...(hint?.side ? { side: hint.side } : {})
      });
      summary[kind]++;
      if (eligible) summary.eligible++;
      changes.push(Object.freeze({
        id, kind, section: section.title, beforeLine: a?.line ?? null, sourceLine: b?.line ?? null,
        targetLine, location, beforeText: a?.text ?? '',
        sourceText: b?.text ?? '', targetText: t?.text ?? '', eligible,
        reason: reason || '可拟稿。请核对现有译文是否已更新，再决定是否采纳。',
        start: eligible ? position.start : null, end: eligible ? position.end : null,
        placement: eligible ? position.placement : null
      }));
    }

    for (const section of fresh) {
      const duplicate = left.get(section.key) === null || right.get(section.key) === null;
      const prior = duplicate ? old[section.index]?.key === section.key ? old[section.index] : null : left.get(section.key);
      if (!prior) {
        if (section.head) add(section, null, section.head, null, '新增或改名的章节，请人工定位标题。');
        for (const row of section.blocks) add(section, null, row, null, '新章节尚无可靠的译文位置。');
        continue;
      }
      used.add(prior);
      const t = prior.anchor ? translated.get(prior.key) : current[prior.index];
      const headingMatch = !prior.head || (t && prior.level === t.level && (
        prior.anchor || (!t.anchor && old.length === current.length &&
          (old.length === 2 || (prior.number && prior.number === t.number) || prior.title === t.title))));
      const moved = prior.index !== section.index && old.length === fresh.length;
      const changedHeading = prior.head?.text !== section.head?.text;
      if (changedHeading || moved) add(section, prior.head, section.head, t?.head, '标题或章节顺序变化，请人工核对。');
      const a = prior.blocks, b = section.blocks, c = t?.blocks ?? [];
      const locate = align(prior, t);
      const ai = unique(a, 'text'), bi = unique(b, 'text'), ti = unique(c, 'text');
      const repeated = [ai, bi, ti].some(map => [...map.values()].includes(null));
      const sequence = edits(a, b);
      const cross = sequence.some(step => !step.same && (
        (step.old && bi.has(step.old.text)) || (step.next && ai.has(step.next.text))));
      const reason = duplicate || repeated || cross ? '存在重复段落、重复标题或段落移动，请人工核对。' :
        !headingMatch || !t || changedHeading || moved ? '无法可靠匹配译文章节，请核对锚点或标题。' :
        c.length !== a.length ? '译文段数与旧版不符，可能已更新或合并段落。' : '';

      // A read-only reference describes an empty gap, never an existing translation.
      // Both neighbors must survive unchanged. A section boundary replaces one
      // neighbor only when the other is a unique, independently located block.
      let orderIntact;
      function insertion(slot, next) {
        if (!prior.head || !t?.head || prior.index !== section.index || t.index !== prior.index ||
            !a.length || c.length !== a.length || ti.has(next.text) || secret(next.text)) return null;
        orderIntact ??= a.every((row, i) => {
          const hit = locate(row);
          return bi.has(row.text) && (!hit || hit.row === c[i]);
        });
        if (!orderIntact) return null;
        function trusted(i) {
          if (!a[i]) return true;
          const hit = locate(a[i]);
          if (!hit?.strong || hit.row !== c[i] || c[i].text.includes(next.text)) return false;
          if (hit.method === 'exact') return true;
          const original = prose(a[i].text);
          return original && original.signature === prose(c[i].text)?.signature;
        }
        if (!trusted(slot - 1) || !trusted(slot)) return null;
        const right = c[slot], ref = right || c[slot - 1];
        if (!right && ref.complex) return null;
        return { line: ref.line, method: 'insertion', confidence: 'medium', side: right ? 'before' : 'after' };
      }
      for (const step of sequence) {
        if (step.same) { summary.unchanged++; continue; }
        const { old: prev, next, slot, uncertain } = step;
        const hint = locate(prev);
        const legacy = prev && headingMatch && t && c.length === a.length ? c[slot] : null;
        const existing = hint?.row || legacy;
        const nextInfo = next && !next.complex && prose(next.text);
        const oldInfo = prev && !prev.complex && prose(prev.text);
        // New write paths require independent evidence of a stale translation:
        // an unchanged copy of the prior source, or old markers that actually changed.
        const stale = hint?.strong && oldInfo && nextInfo && (hint.method === 'exact' ||
          (hint.method === 'literal' && oldInfo.signature !== nextInfo.signature &&
            (prev.keys.length || oldInfo.measure === nextInfo.measure)));
        const stable = !duplicate && !repeated && !cross && !changedHeading && !moved;
        let why = !next ? '原文已删除，保留现译供人工复核。' :
          uncertain ? '连续改动无法逐段对应，请人工复核。' :
          legacy && hint && legacy !== hint.row ? '段落顺序与匹配证据冲突，请人工复核。' :
          stable && stale ? '' :
          stable && hint && !headingMatch ? '已定位可能的译文，缺少可靠的旧译证据，请人工复核。' : reason;
        if (!why && (!nextInfo || (prev && !oldInfo) ||
          (existing && (existing.complex || !prose(existing.text))))) {
          why = '含代码、复杂结构、多行文本或敏感标记，请人工复核。';
        }
        if (!why && (ti.has(next.text) || (existing && oldInfo.signature !== prose(existing.text).signature))) {
          why = '现译可能已更新，或与旧原文的标记不一致。';
        }
        let position;
        if (!why && existing) {
          position = { start: existing.start, end: existing.end, line: existing.line, placement: 'replace' };
        } else if (!why) {
          const rightBlock = c[slot], leftBlock = c[slot - 1];
          const point = rightBlock?.start ?? leftBlock?.end ?? t.head?.end ?? 0;
          if (rightBlock?.complex || leftBlock?.complex || (!t.head && !c.length && target.trim())) {
            why = '插入点毗邻复杂结构或缺少参照，请人工定位。';
          } else {
            position = { start: point, end: point, line: rightBlock?.line ?? leftBlock?.line ?? t.head?.line ?? 1,
              placement: rightBlock ? 'before' : leftBlock || t.head ? 'after' : 'empty' };
          }
        }
        const point = !prev && why && !uncertain && stable && insertion(slot, next);
        if (point) why = '仅标注新增内容的插入参考点，请人工核对译文是否已有对应内容。';
        add(section, prev, next, existing, why, position, point || hint, {prior,slot,stable,uncertain});
      }
    }
    for (const section of old) if (!used.has(section)) {
      const t = section.anchor ? translated.get(section.key) : current[section.index];
      const locate = align(section, t);
      if (section.head) add(section, section.head, null, null, '章节已删除或改名，不自动删除译文。');
      for (const row of section.blocks) {
        const hint = locate(row);
        add(section, row, null, hint?.row, '章节已删除或改名，不自动删除译文。', null, hint);
      }
    }
    const reviewed=summary.added && history
      ? history.refine(before,after,target,changes,{sourceLang,targetLang}) : changes;
    const result = Object.freeze({ sourceLang, targetLang, summary: Object.freeze(summary), changes: Object.freeze(reviewed) });
    originals.set(result, target);
    return result;
  }

  async function planLocal(before,after,target,options,encoder,progress) {
    const basic=plan(before,after,target,options);
    if(!['en','zh'].includes(basic.sourceLang) || !['en','zh'].includes(basic.targetLang))
      throw Error('Local embeddings support en and zh only.');
    if([before,after,target].some(secret)) throw Error('Remove possible secrets before local analysis.');
    if(typeof encoder!=='function' || !placement) throw Error('Offline encoder unavailable.');
    const result=await placement.refine(...[before,after,target].map(s=>parse(normalize(s))),basic.changes,encoder,progress);
    const {changes,...stats}=result;
    const review=Object.freeze({...basic,changes,local:Object.freeze(stats)});
    originals.set(review,normalize(target));
    return review;
  }

  function validateSuggestions(review, rows) {
    if (!originals.has(review) || !Array.isArray(rows) || rows.length > review.summary.eligible) return null;
    const byId = new Map(review.changes.map(c => [c.id, c]));
    const seen = new Set(), checked = [];
    for (const row of rows) {
      if (!row || typeof row !== 'object' || Object.keys(row).length !== 2 ||
          typeof row.translation !== 'string' || seen.has(row.id)) return null;
      const item = byId.get(row.id), out = prose(row.translation);
      if (!item?.eligible || !out || row.translation === item.sourceText || row.translation === item.targetText ||
          out.signature !== prose(item.sourceText).signature) return null;
      if (review.targetLang === 'zh' && !/\p{Script=Han}/u.test(out.plain)) return null;
      if (review.targetLang === 'ja' && !/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(out.plain)) return null;
      if (!['ja','zh'].includes(review.targetLang) && !/\p{Script=Latin}/u.test(out.plain)) return null;
      seen.add(row.id);
      checked.push({ id: row.id, translation: row.translation });
    }
    return checked;
  }

  function apply(target, review, approvedRows) {
    let text = normalize(target);
    const checked = validateSuggestions(review, approvedRows);
    if (!checked || originals.get(review) !== text) throw new Error('建议无效或译文已变化，请重新比较。');
    const approved = new Map(checked.map(row => [row.id, row.translation]));
    // For equal offsets, replace the old paragraph first, then prepend in reverse source order.
    const changes = review.changes.filter(c => approved.has(c.id))
      .sort((a, b) => b.start - a.start || b.end - a.end || b.sourceLine - a.sourceLine);
    for (const c of changes) {
      const value = approved.get(c.id);
      const replacement = c.placement === 'before' ? value + '\n\n' :
        c.placement === 'after' ? '\n\n' + value : c.placement === 'empty' && text.trim() ? value + '\n\n' : value;
      text = text.slice(0, c.start) + replacement + text.slice(c.end);
    }
    return text;
  }

  return { normalize, plan, planLocal, validateSuggestions, apply, containsSecret: secret };
});
