'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
function mount() {
  const saved=[], nodes=new Map();
  function el(tag,cls,textContent) {
    return {tag,cls,textContent,children:[],attributes:{},classList:{toggle(){}},
      append(...items){this.children.push(...items);},prepend(...items){this.children.unshift(...items);},
      replaceChildren(...items){this.children=items;},setAttribute(k,v){this.attributes[k]=v;},focus(){}};
  }
  const $=id=>{if(!nodes.has(id))nodes.set(id,el(id));return nodes.get(id);};
  const env={TextEncoder,confirm:()=>false};
  for(const [,f] of read('index.html').matchAll(/<script src="(.+?)"><\/script>/g)){
    if(f!=='web/app.js')vm.runInNewContext(read(f),env,{filename:f});
  }
  let english=false;
  const view=env.createDocPairDeltaView({$,el,icon:el,t:(a,b)=>english?b:a,download:(text,name)=>saved.push({text,name})});
  view.open();
  const walk=e=>[e,...e.children.flatMap(walk)];
  const find=label=>walk($('deltaArea')).find(e=>e.attributes['aria-label']===label) ||
    walk($('deltaArea')).find(e=>e.textContent===label);
  return {find,saved,switchLocale(){english=!english;view.refresh();}};
}
test('browser approvals, undo and exports include only the selected changes',()=>{
  const {find,saved,switchLocale}=mount();
  assert.equal(find('导出补丁').disabled,true);
  find('采纳此段').onclick();
  find('导出补丁').onclick();
  assert.equal(saved[0].name,'docpair.patch');
  assert.match(saved[0].text,/\+导出的链接会在 48/);
  assert.doesNotMatch(saved[0].text,/重新生成链接/);
  find('采纳此段').onclick();
  switchLocale();
  assert.ok(find('Patch preview · 2'));
  find('Markdown').onclick();
  assert.match(saved[1].text,/重新生成链接/);
  assert.match(saved[1].text,/归档会保存/);
  find('Approved · Undo').onclick();
  assert.ok(find('Patch preview · 1'));
});
test('revising a draft resets approval, input changes invalidate the patch and unsafe paths cannot export',()=>{
  const {find}=mount();
  find('采纳此段').onclick();
  const file=find('仓库内的译文路径');file.value='../escape.md';file.oninput();
  assert.ok(find('导出补丁').disabled);
  const draft=find('d1 建议译文');draft.value='链接会在 24 小时后失效。';draft.oninput();
  find('采纳此段').onclick();
  assert.ok(find('补丁预览 · 0'));
  find('清空').onclick();
  assert.equal(find('d1 建议译文').value,draft.value);
  const target=find('当前译文');target.value='手写译文';target.oninput();
  assert.equal(find('导出补丁'),undefined);
  find('比较版本').onclick();
  assert.ok(find('导出补丁').disabled);
});

test('shifted example distinguishes read-only evidence from drafting and jumps to the actual line',()=>{
  const {find,saved}=mount();
  find('错位示例').onclick();
  assert.ok(find('修改块已定位 2 / 2'));
  const target=find('当前译文');
  let active='';
  target.setSelectionRange=(start,end)=>{active=target.value.slice(start,end);};
  target.scrollIntoView=()=>{};
  find('已定位 · 只读 1').onclick();
  find('译文 L5').onclick();
  assert.match(active,/20 分钟/);
  assert.equal(find('采纳此段'),undefined);
  find('可拟稿 1').onclick();
  find('采纳此段').onclick();
  find('下载译文').onclick();
  assert.match(saved[0].text,/日志保留 35 天/);
  assert.match(saved[0].text,/20 分钟/);
  find('未定位 0').onclick();
  assert.ok(find('此分类下没有变更。'));
});

test('insertion demo separates gaps from review ranges and existing content without losing approval',()=>{
  const {find,saved}=mount();
  find('新增示例').onclick();
  const target=find('当前译文');
  let selected;
  target.setSelectionRange=(a,b)=>{selected=target.value.slice(a,b);};
  target.scrollIntoView=()=>{};
  find('插入点 1').onclick();
  find('译文 L7 前').onclick();
  assert.match(selected,/deploy/);
  find('采纳此段').onclick();
  find('复核范围 2').onclick();
  find('译文 L9–L11').onclick();
  assert.match(selected,/归档.*\n\n保留日志。/);
  assert.equal(find('采纳此段'),undefined);
  find('疑似已有 1').onclick();
  find('译文 L17').onclick();
  assert.match(selected,/dry-run/);
  find('下载译文').onclick();
  assert.equal(saved[0].text,target.value.replace('运行 `deploy`。','发布前请验证 `checksum`。\n\n运行 `deploy`。'));
});
test('semantic demo explains both neighbors and distinguishes a merged translation from an insertion',()=>{
  const {find,switchLocale}=mount();
  find('语义示例').onclick();
  const target=find('当前译文');
  let selected;
  target.setSelectionRange=(a,b)=>{selected=target.value.slice(a,b);};
  target.scrollIntoView=()=>{};
  assert.ok(find('定位依据') && find('旧原文 L5 → 译文 L7') && find('旧原文 L7 → 译文 L9'));
  assert.ok(find('database / 数据库') && find('restart / 重启'));
  find('译文 L9 前').onclick();
  assert.equal(selected,'重新启动服务器。');
  find('译文 L13').onclick();
  assert.match(selected,/保存配置文件/);
  assert.ok(find('新原文 L15 → 译文 L13'));
  assert.equal(find('采纳此段'),undefined);
  switchLocale();
  assert.ok(find('Placement evidence') && find('Target L9 before') && find('Possible existing translation'));
});
