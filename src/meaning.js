// Offline, deterministic review of high-signal instructions and user-defined terms.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./context.js'));
  else root.DocPairMeaning = factory(root.DocPairContext);
})(globalThis, function (context) {
  'use strict';

  const languages = ['en', 'zh', 'ja', 'de', 'fr', 'es'];
  function language(tag) {
    const code = String(tag).toLowerCase().split(/[-_]/)[0];
    if (!languages.includes(code)) throw new RangeError('Unsupported language: ' + tag);
    return code;
  }

  // NUL separates noncontiguous spans. Quotes must be exact substrings of one line.
  function prose(text, state) {
    if (state.fence) {
      if (state.fence.test(text)) state.fence = null;
      return '';
    }
    const fence = !state.hidden && text.match(/^(`{3,}|~{3,})/);
    if (fence) {
      state.fence = new RegExp('^' + fence[1][0] + '{' + fence[1].length + ',}\\s*$');
      return '';
    }
    if (state.hidden) {
      const end = text.toLowerCase().indexOf(state.hidden);
      if (end < 0) return '';
      text = text.slice(end + state.hidden.length);
      state.hidden = '';
    }
    if (!text || /^\[[^\]]+\]:/.test(text)) return '';
    if (text.includes('`')) {
      const ticks = Array.from(text.matchAll(/`+/g));
      const next = new Map(), ends = new Map();
      for (let i = ticks.length - 1; i >= 0; i--) {
        const n = ticks[i][0].length;
        if (next.has(n)) ends.set(i, next.get(n));
        next.set(n, i);
      }
      let out = '', start = 0;
      for (let i = 0; i < ticks.length; i++) {
        if (!ends.has(i)) continue;
        out += text.slice(start, ticks[i].index) + '\0';
        i = ends.get(i);
        start = ticks[i].index + ticks[i][0].length;
      }
      text = out + text.slice(start);
    }
    const blocks = /<!--|<(pre|code|script|style)\b[^<>]*>/gi;
    let tag, out = '', index = 0;
    const lower = text.toLowerCase();
    while ((tag = blocks.exec(text))) {
      out += text.slice(index, tag.index) + '\0';
      const close = tag[1] ? '</' + tag[1].toLowerCase() + '>' : '-->';
      const end = lower.indexOf(close, blocks.lastIndex);
      if (end < 0) {
        state.hidden = close;
        return out;
      }
      index = blocks.lastIndex = end + close.length;
    }
    return (out + text.slice(index))
      .replace(/<[^<>]*>|!\[[^\[\]]*\]|\](?:\([^()]*\)|\[[^\[\]]*\])|(?:https?:\/\/|www\.)[^\s<>，。！？]+/gi, '\0')
      .replace(/\{#[^{}\s]+\}\s*$/, '').trim();
  }

  function sections(markdown, qualified) {
    const lines = markdown.replace(/^\uFEFF/, '').split(/\r\n?|\n/);
    const head = lines[0].trim();
    let start = 0;
    if (head === '---' || head === '+++') {
      const end = lines.findIndex((s, i) => i && (s.trim() === head || (head === '---' && s.trim() === '...')));
      if (end > 0) start = end + 1;
    }
    const groups = [{ level: 0, rows: [] }];
    const state = {};
    for (let i = start; i < lines.length; i++) {
      const raw = lines[i].replace(/^(?: {0,3}>\s?)+/, '');
      if (!state.hidden && !state.fence && /^(?: {4}|\t)/.test(raw) && !/^\s*(`{3}|~{3})/.test(raw)) continue;
      const insideFence = !!state.fence;
      const text = prose(raw.trim(), state);
      if (!insideFence && state.fence) state.start = i;
      if (insideFence && !state.fence && i - state.start <= 80) {
        const body = lines.slice(state.start + 1, i).join('\n').trim();
        if (body.length >= 20 && body.length <= 4000) (groups.at(-1).examples ??= []).push(body);
      }
      if (!text) continue;
      const heading = text.match(/^(#{1,6})\s+/);
      if (qualified && !heading && text.includes('\0') && !/<!--|<(?:code|pre|script|style)\b/i.test(raw)) {
        collectCalls(raw, qualified);
      }
      if (heading) groups.push({level: heading[1].length, id: raw.match(/\{#([^{}\s]+)\}\s*$/)?.[1], rows: []});
      const visible = text.replace(/^(?:#{1,6}|[-+*]|\d+[.)])\s+/, '').replace(/^\[[ xX]\]\s+/, '');
      const parts = visible.split('\0').map(part => part.trim()).filter(Boolean);
      if (parts.length) {
        const row = {line: i + 1, parts, raw:raw.trim(), heading: !!heading, plain: !visible.includes('\0')};
        if (/[:：]$/.test(row.raw) && !lines[i + 1]?.trim()) {
          const next = lines[i + 2]?.trim() || '';
          if (/^(?:`{3,}|~{3,})/.test(next)) row.example = lines[i + 3]?.trim();
          else row.example = next.match(/^[-+*]\s+`([^`]+)`/)?.[1];
        }
        groups[groups.length - 1].rows.push(row);
      }
    }
    return groups;
  }

  // A matched explicit anchor takes precedence over position. Do not guess an
  // unanchored counterpart when the two outlines have different sizes.
  function anchors(groups) {
    const ids = new Map();
    for (const g of groups) if (g.id) ids.set(g.id, ids.has(g.id) ? null : g);
    return ids;
  }

  // Each row groups forms of the same action. Unknown and ambiguous verbs are
  // deliberately skipped. The columns follow the language order above.
  const verbs = [
    ['delete remove erase clear','删除 移除 清除 擦除 清空','削除 消去','löschen entfernen','supprimez supprimer effacez effacer','elimina elimine elimines borra borre borrar eliminar'],
    ['record log','记录 记下 登记','記録','protokollieren','enregistrer','registrar'],
    ['display show','展示 显示 展出','表示','anzeigen','afficher','mostrar'],
    ['share','分享 共享','共有','teilen','partagez partager','comparte comparta compartas compartir'],
    ['publish release','发布 公开','公開','veröffentlichen','publiez publier','publica publique publiques publicar'],
    ['send','发送','送信','senden','envoyez envoyer','envía envíe envíes enviar'],
    ['open','打开 开启','開いて 開かない','öffnen','ouvrez ouvrir','abre abra abras abrir'],
    ['close','关闭','閉じて 閉じない','schließen','fermez fermer','cierra cierre cierres cerrar'],
    ['install','安装','インストール','installieren','installez installer','instala instale instales instalar'],
    ['restart reboot','重新启动 重启','再起動','neustarten','redémarrez redémarrer','reinicia reinicie reinicies reiniciar'],
    ['run execute','运行 执行','実行','führen','exécutez exécuter','ejecuta ejecute ejecutes ejecutar'],
    ['enable activate','启用 激活','有効化','aktivieren','activez activer','activa active actives activar'],
    ['disable deactivate','禁用 停用','無効化','deaktivieren','désactivez désactiver','desactiva desactive desactives desactivar'],
    ['upload','上传','アップロード','hochladen','téléversez téléverser','sube suba subas subir'],
    ['download','下载','ダウンロード','herunterladen','téléchargez télécharger','descarga descargue descargues descargar'],
    ['save','保存','保存','speichern','enregistrez enregistrer','guarda guarde guardes guardar'],
    ['copy','复制','コピー','kopieren','copiez copier','copia copie copies copiar'],
    ['export','导出','エクスポート','exportieren','exportez exporter','exporta exporte exportes exportar'],
    ['change modify edit','修改 更改 编辑','変更 編集','ändern','modifiez modifier','cambia cambie cambies cambiar'],
    ['use','使用','使用','verwenden','utilisez utiliser','usa use uses usar'],
    ['allow permit','允许','許可','erlauben','autorisez autoriser','permite permita permitas permitir'],
    ['create','创建 新建','作成','erstellen','créez créer','crea cree crees crear'],
    ['merge','合并','マージ','verbinden','fusionnez fusionner','combina combine combines combinar'],
    ['commit submit','提交','コミット','übermitteln','soumettez soumettre','presenta presente presentar'],
    ['reset','重置','リセット','zurücksetzen','réinitialisez réinitialiser','restablece restablezca restablecer'],
    ['overwrite','覆盖','上書き','überschreiben','écrasez écraser','sobrescribe sobrescriba sobrescribir'],
    ['expose reveal disclose','暴露 泄露 披露','開示','offenlegen','révélez révéler','revela revele revelar'],
    ['click','点击 单击','クリック','klicken','cliquez cliquer','pulsa pulse pulsar'],
    ['select choose','选择 选中','選択','wählen','choisissez choisir','elige elija elegir'],
    ['grant','授予','付与','gewähren','accordez accorder','otorga otorgue otorgar'],
    ['revoke','撤销 吊销','失効','widerrufen','révoquez révoquer','revoca revoque revocar']
  ];
  const vocabulary = Object.fromEntries(languages.map((lang, i) => {
    const forms = new Map();
    for (const row of verbs) for (const word of row[i].split(' ')) forms.set(word, row[0]);
    return [lang, forms];
  }));

  const qualifiers = {
    en: /\b(if|unless|until|after|before|when|once|provided|except|without|following|upon|requires?|only|as long as)\b/i,
    zh: /如果|假如|仅当|只有|除非|之前|之后|一旦|否则|若|只要|才|前提|条件|获准|须先|请先|^(?:当|先|在)|(?:前|后|时)(?:[，,]|请|再|可|应|必须|就)/,
    ja: /場合|なら|とき|のみ|後に|前に|までは/,
    de: /\b(wenn|falls|sofern|nach|bevor|erst|nur)\b/i,
    fr: /\b(si|avant|après|lorsque|uniquement)\b/i,
    es: /\b(si|cuando|después|antes|solo)\b/i
  };

  // Split only explicit prerequisites with a recognizable action clause.
  function mainClause(s, lang) {
    if (lang === 'en') {
      const start = /^(?:(?:only )?if|unless|provided that|as long as|when|once)\s+[^,]+,\s*(.+)$/i.exec(s);
      if (start) return start[1];
      const end = /^(.+?)\s+(?:(?:only )?if|unless|provided that|as long as)\s+\S/i.exec(s);
      // "Use a tool to check if …" asks a question, not a prerequisite.
      if (end && /\b(?:check|verify|determine|test|see|find out)$/i.test(end[1]) &&
          /^\s+if\s/i.test(s.slice(end[1].length))) return '';
      if (end) return end[1];
    } else if (lang === 'zh') {
      const restricted=/^(?:未经|未获|没有).{1,48}?[，,]\s*((?:请勿|切勿|禁止|不要|不得|不可|不能).+)$/u.exec(s);
      if(restricted) return restricted[1];
      const start = /^(?:如果|若|只有|只要|仅当|除非|假如|一旦|当).{1,120}?(?:[，,]\s*(?:则|就|才)?|才)(.+)$/.exec(s);
      if (start) return start[1];
    }
    return '';
  }

  function instruction(s, lang) {
    let text = s.toLowerCase().replace(/[’]/g, "'");
    const clause = mainClause(text, lang);
    text = clause || text;
    const words = vocabulary[lang];
    let action, negative;
    if (lang === 'en') {
      text = text.replace(/^(?:please |you |users? |administrators? )/, '');
      const neg = text.match(/^(?:do not|don't|must not|mustn't|should not|shouldn't|never|cannot|can't|may not)\s+/);
      negative = !!neg;
      text = neg ? text.slice(neg[0].length) : text.replace(/^(?:must|should|may|can|always|need to)\s+/, '');
      action = words.get(text.match(/^[a-z]+\b/)?.[0]);
      if (/\b(?:not|never|except|instead of|rather than)\b/.test(text)) return;
    } else if (lang === 'zh') {
      text = text.replace(/^(?:您|你|用户|管理员|请)/, '');
      const neg = text.match(/^(?:请勿|切勿|严禁|禁止|勿|不要|不得|不应当|不应|不可以|不可|不能|千万不要|不允许)/);
      negative = !!neg;
      text = neg ? text.slice(neg[0].length) : text.replace(/^(?:可以|可|必须|应当|应该|需要|务必|立即|直接)/, '');
      text=text.replace(/^在[^，。！？]{1,28}?(?:上|中|内|里)(?=(?:记录|登记|展示|显示|保存|填写|提交|发布|删除))/, '')
        .replace(/^公开(?=展示|显示|展出)/,'');
      for (const [verb, id] of words) if (text.startsWith(verb)) { action = id; break; }
      if (/不要|禁止|请勿|而非|而不是|无需|未必/.test(text)) return;
    } else if (lang === 'ja') {
      if (!/(?:ください|しなさい|禁止|してはいけません|するな)[。！]?$/.test(text)) return;
      negative = /ないで|禁止|してはいけません|するな/.test(text);
      for (const [verb, id] of words) if (text.includes(verb)) action = id;
    } else {
      if (lang === 'de') {
        negative = /\b(?:nicht|nie|niemals|kein(?:e|en|er|em|es)?)\b/.test(text);
        text = text.replace(/^(?:bitte|niemals|nie|nicht)\s+/, '');
      } else if (lang === 'fr') {
        negative = /\b(?:pas|jamais)\b/.test(text);
        text = text.replace(/^(?:ne\s+|n')(?:pas\s+)?/, '');
      } else {
        negative = /^(no|nunca)\s/.test(text);
        text = text.replace(/^(?:no|nunca)\s+/, '');
      }
      action = words.get(text.match(/^\p{L}+/u)?.[0]);
    }
    if (!action) return;
    return { action, negative, condition: !!clause, qualified: qualifiers[lang].test(s) };
  }

  function commands(rows, lang) {
    const found = new Map();
    for (const row of rows) {
      if (row.heading) continue;
      const sentences = row.parts[0].split(/(?<=[。！？])|(?<=[.!?])\s+/);
      for (const quote of sentences) {
        if (quote.length > 280) continue;
        const item = instruction(quote.trim(), lang);
        if (!item) continue;
        if (!row.plain && row.parts.some(part => qualifiers[lang].test(part))) item.qualified = true;
        found.set(item.action, found.has(item.action) ? null : { ...item, quote, line: row.line, plain: row.plain });
      }
    }
    return found;
  }

  function proposedProhibition(a, b, lang) {
    if (!a.plain || !b.plain || !a.negative || b.negative ||
        /[,，:：;；、]|\b(?:and|or|but)\b|并且|然后|以及|且|或/i.test(a.quote + ' ' + b.quote)) return '';
    if (lang === 'zh' && /^(?:请)?[\p{Script=Han}a-zA-Z0-9 ]+[。！]?$/u.test(b.quote)) {
      const bare = b.quote.replace(/^请/, '');
      for (const verb of vocabulary.zh.keys()) if (bare.startsWith(verb)) return '请勿' + bare;
    }
    if (lang === 'en') {
      const bare = b.quote.replace(/^Please /i, '');
      if (vocabulary.en.has(bare.split(' ')[0].toLowerCase()) && /^[a-z][a-z0-9 -]*[.!]?$/i.test(bare)) {
        return (bare === b.quote ? 'Do not ' : 'Please do not ') + bare[0].toLowerCase() + bare.slice(1);
      }
    }
    return '';
  }

  function compareInstructions(a, b, from, to, result) {
    const source = commands(a, from), target = commands(b, to);
    for (const [action, left] of source) {
      const right = target.get(action);
      if (!left || !right) continue;
      const shared = { sourceLine: left.line, targetLine: right.line, sourceQuote: left.quote, targetQuote: right.quote };
      if(left.negative && !right.negative && from==='zh' && to==='en' &&
          /^(?:未经|未获|没有)/.test(left.quote) && /\bwithout\b/i.test(right.quote)) {
        result.push({...shared,code:'negation-mismatch',suggestion:'',
          reason:'原文在未满足许可条件时禁止操作，英文可能改成了无须许可即可执行。请复核。',
          reasonEn:'Check whether a prohibition tied to missing permission has been reversed.'});
      } else if (left.condition && !right.qualified && ['en', 'zh'].includes(to)) {
        result.push({ ...shared, code: 'missing-condition', suggestion: '',
          reason: '原文对这项操作附加了条件，译文没找到对应提示。请核对执行前提。',
          reasonEn: 'An explicit condition may be missing from the translated instruction. Check its prerequisites.' });
      } else if (!left.qualified && !right.qualified && left.negative !== right.negative) {
        result.push({ ...shared, code: 'negation-mismatch', suggestion: proposedProhibition(left, right, to),
          reason: left.negative ? '原文禁止该操作，译文可能变成执行指令。' : '译文可能把原文的操作指令改成了禁止执行。',
          reasonEn: left.negative ? 'The source prohibits this action. The translation appears to request it.' : 'The translation may prohibit an action requested by the source.' });
      }
    }
  }

  const latin = /[\p{Script=Latin}\p{N}_]/u;
  function findTerm(rows, term) {
    const query = term.toLowerCase();
    for (const row of rows) for (const part of row.parts) {
      const text = part.toLowerCase();
      let pos = 0;
      while ((pos = text.indexOf(query, pos)) !== -1) {
        const end = pos + query.length;
        const left = latin.test(query[0]) && latin.test(text[pos - 1] || '');
        const right = latin.test(query[query.length - 1]) && latin.test(text[end] || '');
        const quote = part.slice(pos, end);
        if (!left && !right && quote.toLowerCase() === query) return { row, quote };
        pos = end;
      }
    }
  }

  function terms(glossary) {
    const pairs = new Map();
    for (const g of glossary || []) {
      if (typeof g?.source !== 'string' || typeof g.target !== 'string') continue;
      const a = g.source.trim(), b = g.target.trim();
      if (!a || !b || /[\r\n\0]/.test(a + b)) continue;
      const key = a.toLowerCase();
      if (!pairs.has(key)) pairs.set(key, { source: a, target: b });
      else if (pairs.get(key)?.target !== b) pairs.set(key, null);
    }
    return [...pairs.values()].filter(Boolean);
  }

  // Compare coverage across a section before locating a suspect row. Reordering
  // two sentences alone should not trigger a term warning. Count rows, not hits.
  function compareTerms(a, b, glossary, result) {
    if (!a.length || !b.length) return;
    for (const { source, target } of glossary) {
      const occurrences = [];
      for (let i = 0; i < a.length; i++) {
        const hit = findTerm([a[i]], source);
        if (hit) occurrences.push({ ...hit, index: i });
      }
      if (!occurrences.length) continue;
      const translated = new Set();
      for (let i = 0; i < b.length; i++) if (findTerm([b[i]], target)) translated.add(i);
      if (translated.size >= occurrences.length || (a.length !== b.length && translated.size)) continue;
      const hit = occurrences.find(h => !translated.has(h.index));
      const aligned = a.length === b.length ? b[hit.index] : null;
      const copy = findTerm(aligned ? [aligned] : b, source);
      const row = copy?.row || aligned || b.find(r => r.heading === hit.row.heading) || b[0];
      const quote = copy?.quote || row.parts[0].slice(0, 200);
      const safe = copy && row.plain && hit.row.plain && !/[`<>\[\]*{}#|\\$]|:\/\//.test(target) &&
        row.parts[0].split(quote).length === 2 && hit.row.parts[0].split(hit.quote).length === 2;
      result.push({ code: 'glossary-mismatch', sourceLine: hit.row.line, sourceQuote: hit.quote,
        targetLine: row.line, targetQuote: quote, suggestion: safe ? target : '',
        reason: '未找到术语表为「' + source + '」指定的译法「' + target + '」。请核对上下文。',
        reasonEn: 'Expected “' + target + '” for “' + source + '”. Check the translation in context.' });
    }
  }

  // Treat soft-wrapped lines as one paragraph and keep separators. Do not
  // compare line counts in generated markup, tables, imports or list items.
  function paragraphs(rows,lang) {
    const out=[];
    for(const row of rows) {
      if(row.heading || !row.raw || /^(?:[<>{}|!#@:+~-]|\*(?:\s|$)|\d+[.)]\s|\d+、|(?:export|import)\b)|\||<!--/.test(row.raw)) continue;
      // Ignore admonition delimiters and JSX attributes. An emphasized
      // opening word is still prose, e.g. **Warning** or *Important*.
      if (/^(?:\/{3,}(?:\s|$)|[\w-]+\s*=\s*["'{])/.test(row.raw)) continue;
      // Bare example commands are sometimes inline rather than fenced.
      // Do not let such a label stand in for a paragraph of instructions.
      if (/^(?:例如|比如|示例|安装命令|命令|for example|example|e\.g\.|(?:installation )?command)\s*[,，:：]?\s*`[^`]+ [^`]+`[.。]?$/i.test(row.raw)) continue;
      const body=row.parts.join(' ');
      if(!/\p{L}/u.test(body)) continue;
      const prev=out.at(-1);
      if(prev && row.line===prev.last+1) {
        prev.last=row.line;prev.text+=' '+body;prev.raw+=' '+row.raw;
      } else out.push({row,last:row.line,text:body,raw:row.raw});
    }
    return out.filter(p=>lang==='zh'?/\p{Script=Han}{2}/u.test(p.text):/[a-z]{2,}/i.test(p.text));
  }
  const sentences=p=>(p.text.match(/[。！？]|[.!?](?=\s|$)/g)||[]).length;
  function keys(block) {
    const keys=[];
    for(const m of block.raw.matchAll(/`([^`\n]+)`|\]\(([^()\s]{2,160})\)/g)){
      const key=m[1]?.trim()??m[2].split(/[?#]/)[0].replace(/^(?:\.\/)+/, '')
        .replace(/^(https?:\/\/)(?:cn|zh|en)\./i,'$1').replace(/\.html$/,'').replace(/\/(?:en|zh(?:-cn)?)\//gi,'/');
      if(key && key.length>=2 && key.length<=160) keys.push(key);
    }
    return keys;
  }
  // An intact table can be the only remaining content in a section. Match its
  // field sequence first, without treating a table cell as a translated paragraph.
  function table(rows) {
    const lines = rows.filter(r => r.raw.startsWith('|'));
    if (lines.length < 3 || !/^\|\s*:?-{2,}:?\s*\|/.test(lines[1].raw)) return;
    const fields = [];
    for (const row of lines.slice(2)) {
      const name = row.raw.match(/^\|\s*`?([a-zA-Z_$][\w$.-]*)`?\s*\|/)?.[1];
      if (name) fields.push(name);
    }
    if (!fields.length || new Set(fields).size !== fields.length) return;
    return { header: lines[0], fields: fields.length, signature: JSON.stringify([lines.length, fields]) };
  }

  function tableGap(left, right, block, moved) {
    const a = table(left), b = table(right);
    if (!a || !b || a.signature !== b.signature || !keys(block).some(k => !moved.has(k))) return;
    // Require matching non-prose material around the table too. A list or a
    // paragraph in another script may contain the text in a different format.
    function surrounding(rows, omit) {
      const types = [];
      for (const r of rows) {
        if (r.heading || (omit && r.line >= omit.row.line && r.line <= omit.last)) continue;
        if (r.raw.startsWith('|')) types.push('table');
        else if (/^(?:[-*+]|\d+[.)])\s/.test(r.raw)) types.push('item');
        else if (/^(?:[:]{3,}|\/{3,})(?:\s*(?:note|info|tip|warning)(?:\s+[^.。!?！？:：]{1,12})?)?$/i.test(r.raw)) continue;
        else return null;
      }
      return types.join(',');
    }
    const material = surrounding(right);
    if (!material || material !== surrounding(left, block)) return;
    return b.header;
  }

  // A bare command name and method may be written as a single qualified call
  // below the next heading in the translation.
  function collectCalls(text, names) {
    for (const m of text.matchAll(/`([a-zA-Z_$][\w$]*)\.([a-zA-Z_$][\w$]*)\([^`\n]*\)`/g)) {
      names.add(m[1] + '.' + m[2]);
    }
  }

  function combined(keys, calls) {
    if (!calls.size || keys.length > 24) return false;
    return keys.some(method => method.endsWith('()') &&
      keys.some(name => calls.has(name + '.' + method.slice(0, -2))));
  }

  // A change of link destination or inline formatting can merit a marker
  // review but is weak evidence of a lost paragraph. Look for retained
  // labels and equivalent inline forms, never synthesize an edit.
  const localized = new Map([
    ['string','字符串'], ['str','字符串'], ['int','整数'], ['integer','整数'],
    ['boolean','布尔'], ['bool','布尔'], ['array','数组'], ['list','列表'],
    ['dict','字典'], ['object','对象'], ['function','函数'],
    ['response','响应'], ['request','请求'], ['parameter','参数'], ['method','方法']
  ]);
  function restated(src, targets, from) {
    if (src.raw.length > 4000) return false;
    const labels = Array.from(src.raw.matchAll(/\[([^\[\]\n]{4,90})\]\(/g), m => m[1]);
    const literals = Array.from(src.raw.matchAll(/`([^`\n]{2,160})`/g), m => m[1]);
    if (!labels.length && !literals.length) return false;
    // Renamed methods with the same object and arguments may indicate
    // an outdated API example. Let marker rules review the changed call.
    if (literals.length === 1 && !labels.length && /^(?:like\b|for example\b|例如|比如)/i.test(src.text)) {
      const call = /^([a-zA-Z_$][\w$]*)\.[\w$]+(\([^()]{3,}\))$/.exec(literals[0]);
      if (call && targets.some(t => /^(?:like\b|for example\b|例如|比如)/i.test(t.text) &&
        keys(t).some(k => k.startsWith(call[1] + '.') && k.endsWith(call[2])))) return true;
    }
    return targets.some(t => {
      if (labels.length && !labels.every(label => t.text.includes(label) ||
        (/^v\d+(?:\.\d+)+$/i.test(label) && t.text.match(/\d+(?:\.\d+)+/g)?.includes(label.slice(1))))) return false;
      return literals.every(k => {
        if (t.raw.includes('`' + k + '`') || t.raw.includes('`= ' + k + '`')) return true;
        const bare = /^=\s*([^=]\S*)$/.exec(k)?.[1] || /^(["'])([^"']+)\1$/.exec(k)?.[2];
        if (bare && t.raw.includes('`' + bare + '`')) return true;
        const term = from === 'en' && localized.get(k);
        return term && t.text.includes(term);
      });
    });
  }

  // A longer neighboring translation may already cover both source sentences.
  function step(text) {
    if (/^(?:first(?:ly)?\b|首先|第一步)/i.test(text)) return 'first';
    if (/^(?:then\b|next\b|接下来|然后|下一步|其次)/i.test(text)) return 'next';
    if (/^(?:finally\b|最后)/i.test(text)) return 'last';
    return '';
  }

  function possibleMerges(a, b, regions) {
    const merged = new Set();
    for (const [j, set] of regions) {
      const available = sentences(b[j]);
      if (available < 2) continue;
      const steps = new Set(b[j].text.split(/(?<=[。！？])|(?<=[.!?])\s+/).map(s => step(s.trim())).filter(Boolean));
      for (const other of set) {
        const own = sentences(a[other]);
        if (!own) continue;
        for (const i of [other - 1, other + 1]) {
          const extra = a[i] && sentences(a[i]);
          if (extra && (available >= own + extra || steps.has(step(a[i].text)))) merged.add(i);
        }
      }
    }
    return merged;
  }

  // For short, plain instructions, a unique shared action can locate an
  // omission more accurately than assuming the last paragraph was dropped.
  // Keep these cues separate from the stricter vocabulary for editable text.
  const aliases = { save: '存好 存储', close: '关掉', send: '发出 发给',
    'delete remove erase clear': '清理 删掉', open: '开门' };
  const operations = verbs.map(([en, zh]) => [en, zh]).concat([
    ['verify check validate', '核对 检查 校验 验证 确认'],
    ['back_up', '备份'], ['restore recover', '还原 恢复'],
    ['rename', '重命名 改名'], ['print', '打印'], ['sign', '签名 签署'],
    ['disconnect', '断开'], ['connect', '连接 接入'],
    ['start launch', '启动'], ['stop halt', '停止 终止'],
    ['read', '阅读 读取'], ['write', '写入 填写'],
    ['archive', '归档 存档'], ['unpack extract', '解压 提取']
  ]).map(([en, zh]) => {
    return [en.split(' '), (zh + ' ' + (aliases[en] || '')).trim().split(' ')];
  });

  function operationMatches(blocks, lang) {
    const positions = new Map();
    if (blocks.some(p => p.text.length > 500)) return positions;
    blocks.forEach((p, i) => {
      const words = lang === 'en'
        ? new Set(p.text.toLowerCase().replace(/\bback up\b/g, 'back_up').match(/[a-z_]+/g)) : null;
      operations.forEach(([en, zh], id) => {
        const present = words ? en.some(w => words.has(w))
          : zh.some(w => p.text.includes(w));
        if (present) positions.set(id, positions.has(id) ? null : i);
      });
    });
    return positions;
  }

  function proseCoverage(a, b, from, to) {
    const x = operationMatches(a, from), y = operationMatches(b, to);
    const aligned = new Map(), covered = new Set();
    for (const [id, i] of x) {
      const j = y.get(id);
      if (i == null || j == null) continue;
      if (aligned.has(i) && aligned.get(i) !== j) return null;
      aligned.set(i, j);
      covered.add(j);
    }
    // When one translation contains all the actions, the sentences may
    // have been compressed. No one source line is demonstrably absent.
    if (aligned.size === a.length) return { merged: true };
    if (b.length + 1 !== a.length || covered.size !== b.length || aligned.size !== b.length) return null;
    const gap = a.findIndex((_, i) => !aligned.has(i));
    if (![...aligned].every(([i, j]) => i < gap ? j === i : j === i - 1)) return null;
    return { gap };
  }

  // A single gap needs an ordered explanation for every remaining paragraph.
  // Mere topical overlap is insufficient: competing rows and merged clauses
  // must not make an unrelated final paragraph look missing.
  const note = p => /^(?:译者注|译注|翻译注|translator['’]?s? note)\s*[:：]/i.test(p.text);
  function conceptGap(a, b) {
    if (!context?.concepts || !context.compare || a.length !== b.length + 1 ||
        a.length < 3 || a.length > 20 || [...a, ...b].some(p => p.text.length > 800)) return;
    const source = a.map(p => context.concepts(p.text, true));
    const target = b.map(p => context.concepts(p.text, true));
    let gap = -1, strong = 0;
    for (let j = 0; j < b.length; j++) {
      const scores = source.map((s, i) => ({ i, ...context.compare(s, target[j]) }));
      scores.sort((x, y) => y.score - x.score);
      const [best, next] = scores, i = best.i;
      // A tie is not evidence that the section's final paragraph was lost.
      if (next.matches >= 1 && best.score - next.score < 0.14) return -1;
      if (best.score < 0.5 || best.matches < 1 || best.conflict || best.score - next.score < 0.14 ||
          i < j || i > j + 1 || (gap !== -1 && i !== j + 1)) return;
      if (i === j + 1 && gap === -1) gap = j;
      if (best.matches >= 1.9) strong++;
      if (!sentences(a[i]) || sentences(a[i]) !== sentences(b[j])) return;
    }
    if (strong < Math.ceil(b.length / 2)) return;
    if (gap === -1) gap = b.length;
    if (!sentences(a[gap])) return;
    const missing = source[gap];
    for (const j of [gap - 1, gap]) if (b[j]) {
      const fragments = b[j].text.split(/[,，;；、]|\s+(?:and|then)\s+|(?:并且|然后|同时|以及)/i);
      if (fragments.length > 12) return;
      for (const fragment of fragments) {
        const m = context.compare(missing, context.concepts(fragment, true));
        if (m.matches >= 1 && m.coverage >= 0.6 && m.score >= 0.5) return -1;
      }
    }
    return gap;
  }

  // A heading inserted elsewhere must not shift every comparison by one.
  // For uneven outlines, require two independent shared markers and a unique
  // section in each direction, or an identical ordered table schema.
  function extraPairs(a, b, from, to) {
    function index(groups, lang) {
      const result = new Map();
      for (const g of groups.slice(1)) {
        const fields = table(g.rows);
        const entries = new Set(paragraphs(g.rows, lang).flatMap(keys).filter(k => k.length >= 4).map(k => 'body:' + k));
        for (const block of g.examples || []) entries.add('example:' + block);
        if (g.rows[0]?.heading) {
          const head = g.rows[0];
          for (const token of keys(head)) if (token.length >= 4) entries.add('heading:' + token);
          for (const word of head.raw.match(/\b[A-Z][a-z]{2,}[A-Z]\w*\b/g) || []) entries.add('name:' + word);
        }
        if (fields?.fields >= 2) entries.add('table:' + fields.signature);
        for (const key of entries) result.set(key, result.has(key) ? null : g);
      }
      return result;
    }
    const left = index(a, from), right = index(b, to);
    const schemas = new Map(), reserved = new Set();
    for (const [key, x] of left) {
      if (!key.startsWith('table:') || !x) continue;
      const y = right.get(key);
      if (!y || x.level !== y.level || (x.id && y.id && x.id !== y.id)) continue;
      // A unique ordered schema is stronger than an incidental reference to
      // one of its field names in a different section.
      schemas.set(x, y);
      reserved.add(y);
    }
    const forward = new Map(), reverse = new Map();
    function add(map, x, y) { map.set(x, map.has(x) && map.get(x) !== y ? null : y); }
    const counts = new Map();
    for (const [key, x] of left) {
      const y = right.get(key);
      if (!x || !y) continue;
      add(forward, x, y);
      add(reverse, y, x);
      counts.set(x, (counts.get(x) || 0) + (key.startsWith('table:') ? 2 : 1));
    }
    function alignedTitle(x, y) {
      const a = x.rows[0], b = y.rows[0];
      if (!a?.heading || !b?.heading || !context?.concepts) return false;
      const hit = context.compare(context.concepts(a.raw, true), context.concepts(b.raw, true));
      const words = new Set(b.raw.toLowerCase().match(/[a-z][\w.-]+(?:\/\w+)?/g));
      const preserved = (a.raw.toLowerCase().match(/[a-z][\w.-]+(?:\/\w+)?/g) || []).some(k => k.length >= 4 && words.has(k));
      return !hit.conflict && ((hit.score >= 0.8 && hit.matches >= 1) || (preserved && hit.matches >= 1));
    }
    const pairs = new Map();
    for (const [x, y] of forward) {
      if (y && !reserved.has(y) && Math.abs(x.level - y.level) <= 1 && reverse.get(y) === x &&
          (counts.get(x) >= 2 || alignedTitle(x, y)) &&
          (!x.id || !y.id || x.id === y.id)) pairs.set(x, y);
    }
    for (const [x, y] of schemas) pairs.set(x, y);
    // A name can recur throughout the page, e.g. the plugin being described.
    // A unique shared heading topic plus a preserved long identifier can
    // recover a pair when no page-unique body marker remains.
    if (context?.concepts) {
      function topics(groups) {
        const map = new Map();
        for (const g of groups) {
          if (!g.rows[0]?.heading) continue;
          const words = [...context.concepts(g.rows[0].raw, true).ids].sort();
          if (!words.length) continue;
          const k = JSON.stringify([g.level, words]);
          map.set(k, map.has(k) ? null : g);
        }
        return map;
      }
      const source = topics(a), target = topics(b), used = new Set(pairs.values());
      for (const [topic, x] of source) {
        const y = target.get(topic);
        if (!x || !y || pairs.has(x) || used.has(y) || forward.has(x) || reverse.has(y) ||
            (x.id && y.id && x.id !== y.id)) continue;
        const keep = new Set(paragraphs(y.rows, to).flatMap(keys));
        if (paragraphs(x.rows, from).flatMap(keys).some(k => k.length >= 8 && keep.has(k))) pairs.set(x, y);
      }
    }
    return pairs;
  }

  function compareParagraphs(left,right,from,to,result,moved,qualified,nearby=null) {
    if(!['en','zh'].includes(from)||!['en','zh'].includes(to)||from===to) return;
    const a=paragraphs(left,from), b=paragraphs(right,to);
    if (!a.length || a.length > 400 || b.length > 400) return;
    if (!nearby && a.length >= 3 && a.length <= 20 && !a.some(note) &&
        a.every(p => p.row.plain) && b.every(p => p.row.plain)) {
      const body = b.filter(p => !note(p));
      const gap = conceptGap(a, body);
      if (gap === -1) return;
      if (gap != null && !proseCoverage(a, body, from, to)?.merged) {
        const src = a[gap].row, ref = body[Math.min(gap, body.length - 1)].row;
        result.push({ code:'missing-paragraph', sourceLine:src.line, targetLine:ref.line,
          sourceQuote:src.parts[0].slice(0,150), targetQuote:ref.parts[0].slice(0,150), suggestion:'',
          reason:'其余段落的动作或对象能依次对应，这一段可能遗漏。请核对相邻译文是否合译。',
          reasonEn:'The other paragraphs match in order by their actions or subjects. Check the nearby translation for a merge or omission.' });
        return;
      }
    }
    if (!b.length) {
      // A heading-like table introduction and a substantive footnote may
      // have been merged in translation. Check the footnote when both vanish.
      const fields = a.length === 2 && table(left);
      const intro = fields && /[:：]$/.test(a[0].raw) && a[0].last < fields.header.line &&
        a[1].row.line > fields.header.line && sentences(a[1]);
      const candidate = intro ? a[1] : a[0];
      const body = intro ? left.filter(r => r.line < a[0].row.line || r.line > a[0].last) : left;
      const ref = (a.length === 1 || intro) && tableGap(body, right, candidate, moved);
      if (ref) result.push({
        code:'missing-paragraph', sourceLine:candidate.row.line, targetLine:ref.line,
        sourceQuote:candidate.row.parts[0].slice(0,150), targetQuote:ref.parts[0].slice(0,150), suggestion:'',
        reason:'表格字段顺序一致，译文章节中未找到配套的说明段。请核对说明是否已并入表格。',
        reasonEn:'Matching table fields remain, but a paragraph appears absent. Check for text merged into table cells.'
      });
      return;
    }
    // Catch explicit prerequisites even when the main clause is descriptive.
    if(!nearby && from==='en' && a.length===1 && b.length===1 && a[0].row.plain && b[0].row.plain &&
      a[0].row.line===a[0].last && b[0].row.line===b[0].last &&
      a[0].text.length<260 && /^(?:if|unless|provided that)\s+(?:[a-z][a-z'-]*\s+){2,}[^,]{1,68},\s+.{8,}/i.test(a[0].text) &&
      !qualifiers.zh.test(b[0].text) &&
      !/的(?:情况下|时候|用户|项目|设备)|启用|开启|情况下|未|当|有权|设置为|对于|可用|例如|比如|按照|通过|得以|需要|成功/.test(b[0].text) &&
      !result.some(r=>r.sourceLine===a[0].row.line)) {
      result.push({code:'missing-condition',sourceLine:a[0].row.line,targetLine:b[0].row.line,
        sourceQuote:a[0].text,targetQuote:b[0].text,suggestion:'',
        reason:'英文句首给出了适用条件，译文未找到对应表述。请核对条件是否省略或改写。',
        reasonEn:'Check whether the opening condition has been omitted or paraphrased.'});
    }
    if(a.length<=b.length || a.length<2) return;
    // Do not infer missing prose from mere reflow. An attribution, URL or
    // localized label is not a stable translation anchor.
    const sourceKeys=a.map(keys), targetKeys=b.map(keys);
    const unique=lists=>{
      const result=new Map();
      lists.forEach((list,i)=>{ for(const key of new Set(list)) result.set(key,result.has(key)?null:i); });
      return result;
    };
    const x=unique(sourceKeys), y=unique(targetKeys);
    const targetText=b.map(p=>p.raw).join(' ');
    const plainText = b.map(p => p.text).join(' ');
    const words = new Set(plainText.toLowerCase().match(/[a-z_$][a-z0-9_$]*/g));
    const paired=new Set(),regions=new Map();
    for(const [key,index] of x) if(index!=null && y.get(key)!=null) {
      paired.add(index);
      const line=y.get(key);
      if(!regions.has(line))regions.set(line,new Set());
      regions.get(line).add(index);
    }
    // An unpaired paragraph with a lost unique technical marker is stronger
    // evidence than a paragraph count alone. A merge retains its marker.
    const candidates=[];
    const merged = possibleMerges(a, b, regions);
    // Two independent, consecutive translation anchors can bracket one
    // missing paragraph. Require all other shared evidence to agree on order.
    let gap = -1;
    if (a.length === b.length + 1 && regions.size >= 2) {
      for (let j = 1; j < b.length; j++) {
        if (!regions.get(j - 1)?.has(j - 1) || !regions.get(j)?.has(j + 1)) continue;
        if ([...regions].every(([pos, group]) =>
          group.size === 1 && group.has(pos < j ? pos : pos + 1))) {
          gap = j;
          break;
        }
      }
    }
    const linkCount=blocks=>blocks.reduce((n,p)=>n+(p.raw.match(/\]\(/g)||[]).length,0);
    const lostLink=linkCount(a)>linkCount(b);
    for(let i=0;i<a.length;i++){
      if(paired.has(i)||sourceKeys[i].some(k=>moved.has(k) && !/^<[\w.]+ ?\/>$/.test(k))||/\\\x60/.test(a[i].raw))continue;
      // A retained lone label, an introductory sentence of the same shape
      // or a long compound translation may represent a merged paragraph.
      const counterpart=b[Math.min(i,b.length-1)];
      if(i<b.length && sentences(counterpart)>=sentences(a[i]) &&
          ((/^First(?:ly)?[,:]/i.test(a[i].text) && /^(?:首先|第一)/.test(counterpart.text)) ||
           (/^Next[,:]/i.test(a[i].text) && /^(?:接下来|下一步|其次)/.test(counterpart.text)) ||
           (/^Finally[,:]/i.test(a[i].text) && /^最后/.test(counterpart.text)))) continue;
      if(a[i].raw.includes('](') && !lostLink && !a[i].raw.includes('`'))continue;
      if (combined(sourceKeys[i], qualified) || merged.has(i) || restated(a[i], b, from)) continue;
      // When the outlines differ a passage may have moved into a neighboring section.
      if (nearby && sourceKeys[i].some(k => x.get(k) === i && (nearby.has(k) ||
          (k.endsWith('()') && targetText.includes(k.slice(0, -2)))))) continue;
      // A short label introducing the same example may use a translated type name.
      if (counterpart.row.example && a[i].row.example === counterpart.row.example &&
          a[i].text.length < 80 && counterpart.text.length < 80) continue;
      if(sourceKeys[i].some(k=>x.get(k)===i && !y.has(k) && !plainText.includes(k) &&
          !words.has(k.toLowerCase()))) candidates.push(i);
    }
    const units=blocks=>blocks.reduce((sum,p)=>sum+sentences(p),0);
    // One translated paragraph can cover two source paragraphs. Reject a
    // gap that is fully explained by shared anchors or preserved sentences.
    const joins=[...regions.values()].reduce((sum,set)=>sum+set.size-1,0);
    if(joins>=a.length-b.length) return;
    // A sentence split elsewhere should not outweigh a coherent shift in
    // the surrounding anchors. Require one plausible gap and a missing key.
    const independent = candidates.length === 1 && a.length === b.length + 1 &&
      (candidates[0] === gap || (regions.size >= 2 && [...regions].every(([j, set]) =>
        set.size === 1 && set.has(j < candidates[0] ? j : j + 1))));
    if (!independent && units(a)<=units(b) && b.some(p=>sentences(p)>1)) return;
    const conjunction = /(?:\b(?:and|also|then|so|while|before|after|which|because|with|followed by)\b|并|同时|以及|然后|再|还要|从而|以便|或者|用于|；|;)/i;
    const bounded = !candidates.length && gap > 0 && a[gap].row.plain &&
      sentences(a[gap]) > 0 && units(a) > units(b) && !merged.has(gap) &&
      a[gap - 1].last + 2 === a[gap].row.line && a[gap].last + 2 === a[gap + 1].row.line &&
      b[gap - 1].last + 2 === b[gap].row.line &&
      !conjunction.test(b[gap - 1].text) && !conjunction.test(b[gap].text) &&
      sentences(a[gap - 1]) === sentences(b[gap - 1]) && sentences(a[gap + 1]) === sentences(b[gap]);
    if (bounded) candidates.push(gap);
    const allowCount=units(a)>units(b) && a.every(p=>p.row.plain && sentences(p)) &&
      b.every(p=>p.row.plain && sentences(p)) && a.length<=8 &&
      !b.some(p=>conjunction.test(p.text));
    if(!candidates.length && (!allowCount || nearby)) return;
    const guessed=!candidates.length;
    if (guessed) {
      const coverage = proseCoverage(a, b, from, to);
      if (coverage?.merged || (a.some(p => p.text.length < 6) &&
          (coverage?.gap == null || from !== 'zh' || a.some(p => p.text.length < 4)))) return;
      candidates.push(coverage?.gap ?? a.length - 1);
    }
    // Prefer an absent command or a paragraph with multiple missing tokens
    // over a lone name that could have been localized.
    if (candidates.length > a.length - b.length) {
      const rank = i => new Set(sourceKeys[i].filter(k => x.get(k) === i && !y.has(k) && /[a-z]/i.test(k))).size +
        Number(sourceKeys[i].some(k => /\(.*\)/.test(k)));
      candidates.sort((l, r) => rank(r) - rank(l));
    }
    for(const i of candidates.slice(0,Math.min(4,a.length-b.length))) {
      const src=a[i].row;
      const nearest=b[Math.min(i,b.length-1)].row;
      result.push({code:'missing-paragraph',sourceLine:src.line,targetLine:nearest.line,
        sourceQuote:src.parts[0].slice(0,150),targetQuote:nearest.parts[0].slice(0,150),suggestion:'',
        reason:bounded?'原文前后两段在译文中紧邻，句子数量也减少了。请核对中间段落是否已合译或遗漏。':
          guessed?'原文章节有 '+a.length+' 段，译文有 '+b.length+' 段，完整句也减少。请核对是否合译，行号仅供参考。':
          '译文段落变少，且本段的独有技术标记未找到。请对照附近段落，检查是否合译或遗漏。',
        reasonEn:bounded?'The two surrounding paragraphs are adjacent in translation. Check for a merge or omission.':
          guessed?'The section has fewer paragraphs and sentences. Check for merges or omissions. Lines are approximate.':
          'There are fewer paragraphs and a unique technical marker is missing. Inspect the surrounding translation.'});
    }
  }

  // Flag only reciprocal swaps. Both sections need stable, unique IDs and
  // parallel one-line descriptions that differ in exactly one opposing cue.
  const contrasts = [
    [/\b(north|south)(?:ern)?\b/gi, /([北南])(?=[侧門门边端面方部区向岸])/g, 'north', '北'],
    [/\b(east|west)(?:ern)?\b/gi, /([东西])(?=[侧門门边端面方部区向岸])/g, 'east', '东'],
    [/\b(left|right)\b/gi, /([左右])(?=[侧门边端面方部区向键])/g, 'left', '左'],
    [/\b(upper|lower)\b/gi, /([上下])(?=[侧边端部层方限])/g, 'upper', '上'],
    [/\b(increase|decrease)\b/gi, /(增加|减少)/g, 'increase', '增加'],
    [/\b(enable|disable)\b/gi, /(启用|禁用)/g, 'enable', '启用'],
    [/\b(upload|download)\b/gi, /(上传|下载)/g, 'upload', '上传'],
    [/\b(import|export)\b/gi, /(导入|导出)/g, 'import', '导入']
  ];

  function contrast(group, lang) {
    const rows = group.rows.filter(r => !r.heading);
    if (rows.length !== 1 || !rows[0].plain || rows[0].raw !== rows[0].parts[0]) return;
    const row = rows[0], text = row.raw;
    if (text.length > 180 || !/[.!?。！？]$/.test(text) ||
        /[,，;；]|[。！？].|[.!?]\s|\b(?:not|never|without|no|neither)\b|n't|不|禁止|无须|不得|切勿|不要/i.test(text)) return;
    let entry;
    for (const [axis, pair] of contrasts.entries()) {
      const offset = lang === 'en' ? 0 : 1;
      const matches = [...text.matchAll(pair[offset])];
      if (!matches.length) continue;
      if (entry || matches.length !== 1) return;
      const m = matches[0];
      const frame = text.slice(0, m.index) + '\0' + text.slice(m.index + m[0].length);
      if ((frame.match(/\p{L}/gu) || []).length < (lang === 'en' ? 4 : 2)) return;
      entry = { row, frame, axis, positive: m[1].toLowerCase() === pair[2 + offset] };
    }
    return entry;
  }

  function compareSwaps(left, right, from, to, results) {
    const matches = new Map();
    for (const [id, src] of left) {
      const dst = right.get(id);
      if (!src || !dst || src.level !== dst.level) continue;
      const a = contrast(src, from), b = contrast(dst, to);
      if (!a || !b || a.axis !== b.axis) continue;
      const key = JSON.stringify([a.axis, a.frame, b.frame, src.level]);
      if (!matches.has(key)) matches.set(key, []);
      matches.get(key).push({ a, b });
    }
    for (const group of matches.values()) {
      if (group.length !== 2 || group[0].a.positive === group[1].a.positive ||
          group.some(({ a, b }) => a.positive === b.positive)) continue;
      for (const { a, b } of group) {
        const other = group.find(item => item.a !== a);
        results.push({ code: 'swapped-content', sourceLine: a.row.line, targetLine: b.row.line,
          sourceQuote: a.row.raw, targetQuote: b.row.raw, suggestion: '',
          reason: '两个有锚点的章节中，相反的方向或操作可能互换。请同时核对译文第 ' + other.b.row.line + ' 行。',
          reasonEn: 'Opposing directions or actions may have been swapped between anchored sections. Also check target line ' + other.b.row.line + '.' });
      }
    }
  }

  function review(source, target, options = {}) {
    const from = language(options.sourceLang || 'en');
    const to = language(options.targetLang || (from === 'en' ? 'zh' : 'en'));
    const entries = terms(options.glossary);
    const bilingual=(from==='zh'&&to==='en')||(to==='zh'&&from==='en');
    const qualified = bilingual ? new Set() : null;
    const a = sections(source), b = sections(target, qualified);
    const left = anchors(a), right = anchors(b);
    // A marker preserved on the same number of rows elsewhere in the
    // translation weakens evidence for a whole-paragraph omission.
    function pageKeys(sections) {
      const counts=new Map();
      for(const section of sections)for(const row of section.rows) {
        if(row.heading || !row.raw || row.raw.length>4000)continue;
        for(const key of new Set(keys(row)))counts.set(key,1+(counts.get(key)||0));
      }
      return counts;
    }
    const moved=new Set();
    if(bilingual){
      const originals=pageKeys(a),translations=pageKeys(b);
      for(const [key,count] of originals) if(count===translations.get(key) && (count===1 || key.length>=6)) moved.add(key);
    }
    const extra = bilingual && (a.length !== b.length || a.some((g, i) => g.level !== b[i].level))
      ? extraPairs(a, b, from, to) : null;
    const indexes = extra && new Map(b.map((section, i) => [section, i]));
    const results = [];
    if (bilingual && left.size > 1 && right.size > 1) compareSwaps(left, right, from, to, results);
    for (let i = 0; i < a.length; i++) {
      const src = a[i];
      const sameID = left.get(src.id) && right.get(src.id);
      if (!sameID && extra?.has(src) && (a.length !== b.length || b[i]?.level !== src.level)) {
        const aligned = extra.get(src);
        const j = indexes.get(aligned);
        const nearby = new Set([b[j - 1], b[j + 1]].flatMap(g => g ? g.rows.flatMap(keys) : []));
        if (!left.has(aligned.id)) compareParagraphs(src.rows, aligned.rows, from, to, results, moved, qualified, nearby);
        continue;
      }
      const dst = sameID || b[i];
      if (!dst || (!sameID && i && (a.length !== b.length || src.level !== dst.level ||
        (src.id && dst.id && src.id !== dst.id) || (left.get(dst.id) && right.get(dst.id))))) continue;
      compareInstructions(src.rows, dst.rows, from, to, results);
      compareParagraphs(src.rows, dst.rows, from, to, results, moved, qualified);
      compareTerms(src.rows, dst.rows, entries, results);
    }
    return results.sort((x, y) => x.sourceLine - y.sourceLine || x.targetLine - y.targetLine);
  }

  return { review };
});
