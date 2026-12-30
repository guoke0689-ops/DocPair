// Localize fixed interface strings without touching Markdown provided by the user.
(() => {
  const phrases = {
    '仅本地处理':'Offline', '文档审查':'Review','增量翻译':'Updates','工作区':'Workspace','项目概览':'Overview',
    '术语表':'Glossary','模型审查':'Model review','语义示例':'Meaning demo',
    '使用说明':'Help',
    '文档翻译审查':'Review translations',
    '核对 Markdown 中的关键语义、术语与技术细节。':'Check meaning, terminology and technical details in Markdown.',
    '文本对比':'Text', '目录对比':'Folders',
    '章节示例':'Sections demo','技术示例':'Technical demo','清空':'Clear',
    '示例数据':'Sample', '撤销替换':'Undo', '开始检查':'Check', '检查结果':'Findings',
    '导出报告':'Export report', '上一页':'Previous','下一页':'Next',
    '文档输入':'Document input', '交换原文和译文及语言':'Swap files and language direction',
    '交换原文与译文':'Swap source and target', '关闭':'Close',
    '按级别筛选':'Filter by severity','检查方式':'Mode',
    '按文件名、标题或标记筛选':'Filter by file, heading or term',
    'DocPair · 文档翻译审查':'DocPair · Markdown translation review'
  };
  const lookup = new Map(Object.entries(phrases).flatMap(([zh,en])=>[[zh,[zh,en]],[en,[zh,en]]]));
  const translate = (text,en) => text.replace(/^(\s*)(.*?)(\s*)$/s,
    (_, before, key, after) => before + (lookup.get(key)?.[+en] ?? key) + after);
  globalThis.setDocPairLocale = en => {
    document.documentElement.lang = en ? 'en' : 'zh-CN';
    document.title = translate(document.title,en);
    const fixed = document.querySelectorAll('header, .deskNav, .intro, .actions, #swapBtn, #reportTitle, #saveBtn, #pager');
    for (const root of fixed) {
      const cursor = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      while (cursor.nextNode()) cursor.currentNode.data = translate(cursor.currentNode.data,en);
    }
    for (const attr of ['aria-label','title','placeholder']) {
      document.querySelectorAll('[' + attr + ']').forEach(node => {
        if (!node.closest('.panel, #records')) node.setAttribute(attr,translate(node.getAttribute(attr),en));
      });
    }
  };
})();
