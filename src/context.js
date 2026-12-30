// Local retrieval for marker-free additions. Match whole English words and
// longest Chinese phrases. The vocabulary contains no corpus paths or IDs.
(function(root, factory) {
  if (typeof module === 'object' && module.exports) module.exports=factory();
  else root.DocPairContext=factory();
})(globalThis,function(){
  'use strict';
  const lexicon=`
enable activate turn_on open 启用 开启 激活 打开 开放
disable deactivate turn_off close 禁用 关闭 停用 关掉 关上
start launch boot run 启动 运行 执行 开始
stop halt terminate 停止 终止 结束
restart reboot reload 重启 重新启动 重载 重新加载
install setup 安装
uninstall 卸载
configure configuration config setting preference 配置 设置 设定
deploy deployment rollout 部署 上线
publish publication release 发布 发行
backup back_up 备份 备存
restore recover recovery 还原 恢复
rollback revert undo 回退 回滚 撤销
export 导出
import 导入
verify validate check verification validation inspect confirm 确认 核验 验证 校验 检查 核对 确保
integrity complete 完整性 完整
protect protection 保护
archive bundle 压缩包 归档 档案
approve approval accept 接受 采纳 批准 审批
reject refuse 拒绝 驳回
remove delete deletion erase 删除 移除 清除
add append insert introduce 新增 加入 添加 插入
create generate generation build make 生成 创建 新建 构建
edit change update modify revision 修订 修改 更新 编辑 变更
upgrade 升级
downgrade 降级
migrate migration 迁移
send transmit 发送 传送
receive reception 接收 收到
connect connection 接入 连接 联接
disconnect 断开
retry retries 重试 再试
wait 等待
return response respond reply 返回 响应 回复
request 请求
timeout 超时
require mandatory need necessary 必须 要求 需要 必需 必填
optional optionally 可选
restrict restriction limit limitation constraint quota 限制 受限 约束 限额 配额
permission privilege authority access 权限 访问 授权
allow permit grant 允许 准许 授予
deny forbid prohibit 禁止 拒绝访问
user 用户 使用者
administrator admin 管理员
owner 所有者 拥有者
account 账号 帐号 账户 帐户
authentication authenticate 身份验证 认证 鉴权
login log_in sign_in 登录 登陆
logout sign_out 登出 注销
session 会话
credential credentials 凭证 凭据
password passphrase 密码 口令
secret 秘密 私密
key 密钥 键名
token 令牌
certificate 证书
signature sign 签名
security secure safety 安全
private 私有 私人 私钥
public 公开 公共 公钥
production 正式环境 生产环境 生产
development develop 开发
environment 环境
test testing 测试
debug debugging 调试
audit auditing 审计 稽核
log logging logs logger 日志 记录日志
monitor monitoring 监控 监视
alert notification notify 通知 提醒 报警
trace tracing 跟踪 跟踪信息 追踪 链路追踪
error failure fail exception wrong 异常 失败 错误 出错
success succeed successful 成功
warning warn 警告 警示
message 消息 信息
status state 状态
code 代码 状态码
output 输出
input 输入
result 结果
cache caching 缓存
clear flush reset 清空 刷新 重置
save store keep persist retain 保存 保留 存储 存放 持久化
read load 读取 读入 加载 载入
write 写入
download 下载
upload 上传
copy 复制 拷贝
paste 粘贴
search find locate 查找 搜索 定位
select choose 选择 选中
click press 点击 单击 按下
display render show visible 显示 展示 渲染 可见
hide hidden 隐藏
match matching 匹配
compare comparison 比较 对比
default 默认 缺省
custom customize 自定义 定制
support 支持
replace 替换 取代
redirect 重定向 跳转
route routing router 路由 路由器
navigation navigate 导航
guard 守卫
address 地址
path 路径
link href 链接
file 文件
folder directory 目录 文件夹
format 格式
content 内容
data 数据
database 数据库
table 表格 数据表
column 列名 表列
row 行号 数据行
field 字段
record entry 条目 记录项
document documentation docs 文档
translate translation 译文 翻译
language locale 语言 本地化
guide tutorial 指南 教程
example sample 示例 例子 范例
section chapter 章节 小节
title heading 标题
paragraph 段落
list 列表
order sequence 顺序 次序
detail 详情 细节 详细
description describe 描述 说明
reference 参考 引用 参阅
version 版本
project 项目 工程
repository repo 仓库
branch 分支
commit submit 提交
patch 补丁
dependency dependencies 依赖项 依赖
package 软件包 包裹
manager manage 管理 管理器
plugin extension 插件 扩展
module 模块
library 库文件 函数库
framework 框架
component 组件
application app 应用程序 应用
process 进程 处理
program 程序
client 客户端
server 服务器 服务端
service 服务
cluster 集群
node 节点
proxy gateway 代理 网关
network 网络
domain 域名
host 主机
port 端口
browser 浏览器
page 页面 网页
button 按钮
form 表单
menu 菜单
interface api 接口
endpoint 端点
command 命令 指令
terminal console 控制台 终端
script 脚本
function 函数 功能
method 方法 方式
parameter argument option 参数 选项
attribute property prop 属性
variable 变量
object 对象
instance 实例
type 类型
string 字符串
value 数值 取值
event 事件
handler 处理器
task job 任务
queue 队列
memory 内存
disk 磁盘
resource 资源
speed performance 性能 速度
time duration interval 时间 周期 间隔 时长
automatic automatically 自动
manual manually 手动 人工
local locally 本地
remote remotely 远程
online 在线
offline 离线
current 当前
previous earlier 之前的 旧版 原有 上一个
new latest 最新 新版
only 仅限 仅当 只能 仅有
`;
  // Broader tutorial vocabulary is used only for joint read-only ranking.
  const tutorial=`
declare declaration annotate annotation 声明 标注 注解
define definition 定义 指定
assign assignment 赋值 分配
class 类别 类中 类的 类型为
instanceof 实例化
inherit inheritance 继承
model 模型
schema 模式 架构
validate_error 校验错误
integer 整数 整型
float decimal 浮点 小数
boolean 布尔
collection 集合
dictionary dict 字典
tuple 元组
array 数组
mapping map 映射
nested 嵌套
set_of 一组
item element 元素 各项 项目中
property_name 字段名 属性名
name named 名称 名字 命名
identity 标识 身份
identifier 标识符
syntax 语法
expression 表达式
variable_name 变量名
constant 常量
global globally 全局
scope 作用域 范围
context 上下文 环境中
standard 标准
standard_library 标准库
builtin built_in 内置
strict 严格
convert conversion transform 转换 转为 转成
parse analysis analyze 解析 分析
serialize serialization 序列化
encode 编码
decode 解码
binary 二进制
text 文本 文字
regular_expression 正则表达式
pattern 正则 模式下
length 长度
maximum max 最大 上限
minimum min 最小 下限
size 大小 尺寸
empty blank 空白 为空
required_field 必填项
call invoke 调用
pass provide supply 传递 提供 传入 传给 传参
include contain 包含 包括 涵盖
exclude 排除 排除掉
ignore skip 跳过 忽略
use used using usage 使用 用于 采用 用来 使用的
reuse 重用 复用
apply applied 应用到 应用于 生效
work working 工作 运作 起作用
implement implementation 实现
depend 依赖于 取决于
inject injection 注入
resolve resolution 解决 解析为
override overwrite 覆盖 重写
extend extension_of 扩展为 继承自
operation 操作
handle processing 处置
execute execution 执行过程
perform 执行此 执行该
initialize initialization 初始化
compile compilation 编译
runtime 运行时
source 源码 来源 源文件
tool 工具
editor 编辑器
hint 提示
completion autocomplete 补全 自动完成
highlight 高亮
debugger 调试器
environment_variable 环境变量
virtual 虚拟
container 容器
image 镜像 图像
worker 工作进程
thread 线程
simultaneous parallel concurrent concurrency 并发 并行 同时
synchronous sync 同步
asynchronous async 异步
await 等待完成
background 后台 背景
blocking block 阻塞 阻止
delay latency 延迟
second 秒钟
minute 分钟
hour 小时
endpoint_address 访问地址
protocol 协议
scheme 方案
cookie 浏览器凭据
query 查询
header 请求头 响应头 标头 头部
body 请求体 响应体 正文
payload 载荷 负载
middleware 中间件
proxy_server 代理服务器
socket 套接字
web 网站 网络上
frontend 前端
backend 后端
origin 源站 原始地址
cross_origin 跨域
interaction interactive 交互 交互式
external 外部 外界
internal 内部
customization 自定义设置
protected 受保护
unauthorized 未授权
role 角色
policy 策略
rule 规则
access_token 访问令牌
refresh_token 刷新令牌
authorize authorization 许可
auth 验证身份
encrypted encrypt 加密
hash 哈希 散列
random randomly 随机
expiration expire 过期 到期
valid 有效 合法
invalid 无效 非法
safe safely 安全地
unsafe 不安全
raise throw 抛出 引发
catch 捕获
exception_handler 异常处理
reason 原因 理由
failure_mode 故障
behavior behaviour 行为 表现
expected 预期 期望
unexpected 意外
normal normally 正常 通常
condition 条件
otherwise 否则
unless 除非
instead 而是 改用 代替
alternative 替代 另一种
same identical 相同 同样 一样
different difference 区别 不同 差异
similar similarly 类似 相似
another 另一个
other 其他 其它
multiple several many 多个 多种 许多
single 单个 仅一个
both 两个 两种 两者
each every 每个 每次 每种
everything 所有内容 一切
available 可用
possible 可以 可能
necessary_to 需要做
additional extra 更多 额外 其他的
specific 特定 具体
special 特殊 特别
simple simply 简单 只需 只要
easier easy 容易 轻松
complex complicated 复杂
important 重要
notice note 注意 说明一下
recommend recommended 推荐 建议
benefit advantage 好处 优势
learn 学习 了解 学到
understand 理解 明白
explain 解释 说明了
demonstrate 演示
imagine suppose 假设 假如
want wish 想要 希望 想让
know 知道 了解了
mean 意味 表示
see_also 另见
way 方法是
step 步骤
part 部分
problem issue 问题
solution 解决方案
scenario case 场景 情况
example_of 例如 比如
feature capability 特性 能力
framework_version 框架版本
maintain maintenance 维护
compatible compatibility 兼容 兼容性
deprecated obsolete 弃用 已废弃
stable 稳定
direct directly 直接
independent independently 独立
separate separately 分开 分别
automate 自动化
fast quickly 快速 更快
slow slowly 缓慢 较慢
small smaller 小型 更小
large larger 大型 更大
efficient efficiency 效率 高效
start_up 启动时
initialize_once 首次初始化
monitoring_system 监控系统
filter 过滤 筛选
sort 排序
index 索引
lookup 检索
recording 记录
history 历史
restore_point 还原点
session_store 会话存储
transaction 事务
commit_transaction 提交事务
temporary temporarily 临时 暂时
persistent 永久 持久
periodically regularly 定期
schedule scheduled 定时 计划
lock 锁定
release_resource 释放
cleanup clean 清理
cancel 取消
pause 暂停
resume 继续 恢复运行
switch 切换
reload_page 刷新页面
style 样式
layout 布局
theme 主题
screen 屏幕
window 窗口
view 视图 查看
title_bar 标题栏
label 标签
field_value 字段值
template 模板
site 站点
sidebar 侧边栏
icon 图标
footer 页脚
search_engine 搜索引擎
plugin_system 插件系统
`;
  const tutorialLatin=new Map(), tutorialZh=new Map();
  const latin=new Map(), chinese=new Map(), display=new Map();
  for(const line of lexicon.trim().split('\n')){
    const words=line.split(' '), id=words[0];
    for(const word of words) {
      if(/[\u4e00-\u9fff]/.test(word)) {
        chinese.set(word,id);
        if(!display.has(id)) display.set(id,word);
      } else latin.set(word,id);
    }
  }
  for(const line of tutorial.trim().split('\n')){
    const terms=line.split(' '), id=terms[0];
    for(const word of terms){
      if(/[\u4e00-\u9fff]/.test(word)) {
        tutorialZh.set(word,id);
        if(!display.has(id)) display.set(id,word);
      } else tutorialLatin.set(word,id);
    }
  }
  const extraHan=new RegExp([...tutorialZh.keys()].sort((a,b)=>b.length-a.length).join('|'),'gu');
  const han=new RegExp([...chinese.keys()].sort((a,b)=>b.length-a.length).join('|'),'gu');
  const opposites=new Map();
  for(const [a,b] of [
    ['enable','disable'],['start','stop'],['install','uninstall'],['upload','download'],
    ['approve','reject'],['allow','deny'],['add','remove'],['create','remove'],
    ['upgrade','downgrade'],['read','write'],['connect','disconnect'],['login','logout'],
    ['export','import'],['hide','display'],['private','public'],['success','error'],
    ['local','remote'],['online','offline'],['automatic','manual'],['optional','require']
  ]) {
    if(!opposites.has(a)) opposites.set(a,new Set());
    if(!opposites.has(b)) opposites.set(b,new Set());
    opposites.get(a).add(b);opposites.get(b).add(a);
  }
  const common=new Set('example current previous new default only reference document section description result type value data require support code list message use work each single many multiple both another other possible additional special same different similar way part simple know notice learn understand want small large important direct'.split(' '));
  const action=new Set('start stop enable disable restart install deploy publish restore backup verify remove add create edit upgrade migrate save read write clear send receive download upload return protect configure import export permission login connect click select copy search display'.split(' '));
  function term(word) {
    if(latin.has(word)) return latin.get(word);
    const root=word.replace(/(?:ing|ed|es|s)$/,'');
    return latin.get(root) || latin.get(root+'e') || (word.endsWith('ies') && latin.get(word.slice(0,-3)+'y')) ||
      (word.endsWith('s') && latin.get(word.slice(0,-1)));
  }
  function concepts(text,extended=false) {
    const raw=text.toLowerCase().replace(/`[^`\n]*`|https?:\/\/\S+|\]\([^)\n]+\)/g,' ');
    const words=raw.match(/[a-z]+/g)||[], ids=new Set();
    for(let i=0;i<words.length;i++){
      const phrase=latin.get(words[i]+'_'+words[i+1]);
      const hit=phrase || term(words[i]);
      if(hit) ids.add(hit);
      if(phrase) i++;
    }
    for(const word of raw.match(han)||[]) ids.add(chinese.get(word));
    if(extended) {
      for(let i=0;i<words.length;i++) {
        const w=words[i],base=w.replace(/(?:ing|ed|es|s)$/,'');
        const id=tutorialLatin.get(w+'_'+words[i+1]) || tutorialLatin.get(w) ||
          tutorialLatin.get(base) || tutorialLatin.get(base+'e') ||
          (w.endsWith('ies') && tutorialLatin.get(w.slice(0,-3)+'y')) ||
          (w.endsWith('s') && tutorialLatin.get(w.slice(0,-1)));
        if(id) ids.add(id);
      }
      for(const word of raw.match(extraHan)||[]) ids.add(tutorialZh.get(word));
    }
    const negative=/\b(?:no|never|not|cannot|without|avoid|forbid(?:den)?|prohibited)\b|n['’]t\b|(?:不要|不能|不应|不得|请勿|不可|禁止|严禁|不必|不宜|不准|切勿|勿|不(?=启用|关闭|禁用|停用|启动|重启|删除|移除|清空|安装|更新|发送|保存|上传|下载|打开|运行)|避免|无需|不允许|不支持|不需要|无法)/u.test(raw);
    return {ids,negative};
  }
  const weight=k=>common.has(k)?0.45:1;
  function compare(a,b) {
    let source=0,target=0,matches=0,clash=false;
    const shared=[];
    for(const key of b.ids) target+=weight(key);
    for(const key of a.ids){
      source+=weight(key);
      if(b.ids.has(key)) {matches+=weight(key);shared.push(key);}
      else if([...opposites.get(key)||[]].some(other=>b.ids.has(other))) clash=true;
    }
    const coverage=matches/(source||1);
    return {shared,coverage,matches,clash,score:2*matches/((source+target)||1),
      conflict:clash || a.negative!==b.negative};
  }
  function label(key) { return key+' / '+display.get(key); }
  function proof(source,target,keys,via='concepts') {
    return Object.freeze({sourceLine:source.line,targetLine:target.line,via,
      terms:Object.freeze(keys.slice(0,5).map(label))});
  }
  const valid=row=>row && row.shape==='line' && row.text.length<=1600 && !/^\s*(?:[>#@!]|:{2,}|import\b|export\b)/.test(row.text);

// Cache only this plan's representations. Keep work bounded even if an
  // entire book is pasted into one editor.
  function create(current) {
    const cache=new WeakMap(), snippets=new WeakMap();
    let budget=40000;
    function encode(row) {
      if(!cache.has(row)) cache.set(row,concepts(row.text));
      return cache.get(row);
    }
    function clauses(row) {
      if(!snippets.has(row)) {
        const fragments=row.text.split(/[。；！？!?;]|\.\s+/).filter(s=>s.trim());
        const clauses=row.text.split(/[。；！？!?;：，,]|\.\s+|\s+(?=\p{Script=Han})/u).filter(s=>s.trim());
        if(clauses.length>fragments.length) fragments.push(...clauses);
        snippets.set(row,fragments.length>1?fragments.slice(0,12).map(concepts):[encode(row)]);
      }
      return snippets.get(row);
    }
// Rank the two neighboring translations together. When one neighbor
    // is short or repeats a topic, the other must disambiguate its position.
    // A count match alone, even inside an anchored section, is insufficient.
    const profiles=new WeakMap();
    function profile(row) {
      if(!profiles.has(row)) {
        const p=concepts(row.text,true);
        p.size=(row.text.match(/[a-zA-Z]+|[\u4e00-\u9fff]/g)||[])
          .reduce((n,w)=>n+(/[a-z]/i.test(w)?1:0.65),0);
        p.sentences=(row.text.match(/[!?。！？]+|\.+(?=\s|$)/gu)||[]).length;
        profiles.set(row,p);
      }
      return profiles.get(row);
    }
    function adjacent(neighbors,t,added) {
      const rows=t.blocks;
      if(!neighbors.every(n=>valid(n) && !n.keys.length) || rows.length<2) return null;
      const [a,b]=neighbors.map(profile), extra=profile(added);
      const scores=[];
      const candidates=rows.filter(valid).map(profile);
      const bestScore=p=>Math.max(0,...candidates.map(q=>compare(p,q).score));
      const bestA=bestScore(a), bestB=bestScore(b);
      // Do not trade a much better non-adjacent counterpart for a gap.
      // A translation may already sit between the two matched neighbors.
      for(const q of candidates) {
        const h=compare(extra,q);
        if(h.matches>=1.9 && h.score>=0.6 && h.coverage>=0.6 &&
           h.shared.some(k=>!common.has(k) && !a.ids.has(k) && !b.ids.has(k))) return null;
      }
      function match(p,q,other){
        const h=compare(p,q);
        if(h.conflict || !h.shared.length || h.score<0.4) return null;
        const distinct=h.shared.filter(k=>!other.ids.has(k) && !common.has(k));
        if(!distinct.length || q.sentences>p.sentences || p.size<1) return null;
        const ratio=(q.size+1)/(p.size+1);
        if(ratio<0.34 || ratio>2.05) return null;
        const novelty=compare(extra,q);
        if(novelty.shared.some(k=>action.has(k) && !p.ids.has(k)) ||
           (novelty.matches>=1.8 && novelty.score>h.score-0.08 &&
             novelty.shared.some(k=>!p.ids.has(k) && !common.has(k)))) return null;
        return {h,quality:h.score+Math.min(0.2,0.06*distinct.length)-0.10*Math.abs(Math.log(ratio))};
      }
      for(let i=1;i<rows.length;i++){
        const l=rows[i-1],r=rows[i];
        if(!valid(l) || !valid(r) || l.keys.length || r.keys.length) continue;
        const x=profile(l),y=profile(r);
        const left=match(a,x,b), right=match(b,y,a);
        if(!left || !right || left.h.score<bestA || right.h.score<bestB) continue;
        const sum=left.h.matches+right.h.matches;
        if(sum<2.8 || left.h.score+right.h.score<1.15) continue;
        if(left.h.score<=compare(a,y).score || right.h.score<=compare(b,x).score) continue;
        scores.push({score:left.quality+right.quality, pair:[
          {row:l,proof:proof(neighbors[0],l,left.h.shared)},
          {row:r,proof:proof(neighbors[1],r,right.h.shared)}
        ]});
      }
      scores.sort((a,b)=>b.score-a.score);
      if(scores.length && (!scores[1] || scores[0].score-scores[1].score>=0.22)) return scores[0].pair;
      return null;
    }
    function priorMatch(source, section, marker, prior) {
      if(!valid(source)) return null;
      if(marker) return {row:marker,proof:proof(source,marker,[],'marker')};
      const a=encode(source);
      if(!a.ids.size || source.keys.length) return null;
      let first=null,second=0,weak=null;
      const counts=new Map();
      for(const target of section.blocks){
        if(!valid(target) || --budget<0) continue;
        const hit=compare(a,encode(target));
        for(const key of hit.shared) counts.set(key,(counts.get(key)||0)+1);
        // A single distinctive term is allowed to corroborate the OTHER
        // neighbor, never to stand on its own or give permission to write.
        if(!hit.conflict && hit.matches===1 && hit.coverage>=0.5 && hit.score>=0.5 &&
           !action.has(hit.shared[0]) && !common.has(hit.shared[0])) {
          weak={row:target,weak:true,proof:proof(source,target,hit.shared),key:hit.shared[0]};
        }
        if(hit.clash && hit.matches>=1 && hit.coverage>=0.5 && hit.score>=0.48) {
          second=Math.max(second,hit.score);
          if(!first) first={score:hit.score,conflict:true};
          continue;
        }
        if(hit.matches<1.9 || hit.coverage<0.60 || hit.score<0.60) continue;
        if(!first || hit.score>first.score){
          second=first?.score||0;
          first={row:target,score:hit.score,conflict:hit.conflict,proof:proof(source,target,hit.shared)};
        }else second=Math.max(second,hit.score);
      }
      if(first && (first.conflict || first.score-second<0.16)) return {ambiguous:true};
      if(!first && weak && counts.get(weak.key)===1 &&
         !prior.blocks.some(b=>b!==source && valid(b) && encode(b).ids.has(weak.key))) return weak;
      return first;
    }
    // Existing content may be its own paragraph or a clause absorbed by
    // either neighbor. A subject alone never counts as a translation.
    function findExisting(added,topic,candidates,neighbors) {
      const hits=[];
      for(const row of candidates){
        if(!valid(row)) continue;
        let best=null,rank=0;
        for(const part of clauses(row)) {
          const h=compare(topic,part);
          const opposite=h.clash && h.matches>=1 && h.coverage>=0.5 && h.score>=0.48;
          if(!opposite && (h.matches<1.9 || h.coverage<0.66 || h.score<0.49)) continue;
          if(!opposite && !h.shared.some(k=>action.has(k)) && h.matches<2.9) continue;
          // Refuse to count the old shared topic as evidence for a new sentence.
          if(neighbors.some(n=>valid(n) && h.shared.every(k=>encode(n).ids.has(k)))) continue;
          const s=h.coverage+h.score;
          if(!best || (h.conflict && !best.conflict) || (h.conflict===best.conflict && s>rank)) {
            rank=s;best=h;
          }
        }
        if(best) hits.push({row,hit:best});
      }
      if(!hits.length) return null;
      const start=hits[0].row.line, end=hits.at(-1).row.line;
      const conflict=hits.some(x=>x.hit.conflict);
      const evidence=Object.freeze(hits.slice(0,2).map(x=>proof(added,x.row,x.hit.shared)));
      if(conflict || hits.length>1) return {line:start,endLine:end,method:'range',confidence:'medium',conflict,evidence};
      return {line:start,method:'existing',confidence:'medium',evidence};
    }
    return function locate({prior,section,row,slot,t,markers,stable,sentences}) {
      if(!valid(row) || row.keys.length || /[\d`\[\]{}<>|]/.test(row.text) || budget<=0) return null;
      const topic=encode(row);
      if(row.text.length>900) return null;
      const a=prior.blocks;
      const neighbors=[a[slot-1],a[slot]];
      const [l,r]=markers;
      if(l && r && (l.group!==r.group || l.slot>=r.slot)) return {blocked:true};
      if(l || r) t=current[(l||r).group];
      if(!t || prior.level!==t.level || (prior.anchor && prior.anchor!==t.anchor) ||
         t.blocks.length>220 || a.length>220) return null;
      const c=t.blocks;
      if(!c.length || budget < c.length*3) return null;
      budget-=c.length;
      let paired=neighbors.map((source,i)=>priorMatch(source,t,markers[i],prior));
      if(!l && !r && (!paired.every(Boolean) || paired.every(h=>h?.weak))) {
        const joint=adjacent(neighbors,t,row);
        if(joint) paired=joint;
      }
      if(paired.some(hit=>hit?.ambiguous)) return {blocked:true};
      const [left,right]=paired, L=left?.row, R=right?.row;
      if(L && R && L.slot>=R.slot) return {blocked:true};
      const low=Math.max(0,(L?.slot ?? R?.slot ?? slot)-2);
      const high=Math.min(c.length,(R?.slot ?? L?.slot ?? slot)+3);
      const present=topic.ids.size>=2 && findExisting(row,topic,c.slice(low,high),neighbors);
      if(present) return present;
      if(!left && !right) return null;
      if(paired.some(h=>h?.weak) && (!L || !R || (left.weak && right.weak))) return null;
      if(!l && !r && neighbors.every(Boolean) && (!L || !R)) return {blocked:true};
      // An additional sentence in a matched translation can be the very
      // addition we seek, even when its vocabulary is not in the lexicon.
      for(const [i,hit] of paired.entries()) {
        if(hit && sentences(hit.row.text)>sentences(neighbors[i].text)) return {blocked:true};
      }
      const direct=paired.filter(Boolean);
      const proofs=Object.freeze(direct.map(hit=>hit.proof));
      const hasConcepts=proofs.some(p=>p.via==='concepts');
      // Repeated labels elsewhere can be harmless, but no local duplicate,
      // intervening text or moved neighbor authorizes a semantic guess.
      for(const [i,n] of neighbors.entries()) if(n){
        if(section.blocks.filter(b=>b.text===n.text).length!==1 || a.filter(b=>b.text===n.text).length!==1) return null;
        const expected=section.blocks[row.slot+(i===0?-1:1)];
        if(!expected || expected.text!==n.text) return null;
        const hit=paired[i]?.row;
        if(hit && c.filter(b=>b.text===hit.text).length!==1) return {blocked:true};
      }
      if(!stable && (prior.key!==section.key || prior.index!==section.index ||
         section.blocks.length!==a.length+1)) return null;
      if(L && R && L.slot+1!==R.slot) return {blocked:true};
      const candidate=R || L;
      if(!L || !R){
        // A lone landmark needs independent support from the section shape.
        // It cannot resolve an occupied gap or a translated paragraph merge.
        const isNote=b=>/^(?:译者注|翻译注|translator['’]?s? note)\s*[:：,，]/i.test(b.text);
        const layout=c.length===a.length ? c : c.filter(b=>!isNote(b));
        const nextToGap=c[candidate.slot+(R?-1:1)];
        if(layout.length!==a.length || candidate!==layout[R?slot:slot-1] ||
           (nextToGap && isNote(nextToGap)) || a.some((b,i)=>b.shape!==layout[i].shape)) return null;
      }
      // Structural recovery is allowed only when most of the new sentence
      // can be represented, and its concepts are absent from the gap.
      if(!hasConcepts){
        const specific=[...topic.ids].filter(k=>!common.has(k));
        if(specific.length<3 || !specific.some(k=>action.has(k))) return null;
        for(const hit of direct) {
          const overlap=compare(topic,encode(hit.row));
          if(overlap.matches>=1.9) return null;
        }
      }
      return {line:candidate.line,side:R?'before':'after',method:hasConcepts?'semantic':'context',
        confidence:'medium',evidence:proofs};
    };
  }
  // A single new action in the translation is insufficient to declare an
  // existing match, but enough to veto a draft based on structural evidence.
  function possibleOverlap(added,source,target) {
    if(!valid(added) || !valid(source) || !valid(target)) return false;
    const old=concepts(source.text), other=concepts(target.text);
    let shared=0;
    for(const key of concepts(added.text).ids) {
      if(old.ids.has(key) || common.has(key)) continue;
      if(other.ids.has(key) && (action.has(key) || ++shared>=2)) return true;
      for(const opposite of opposites.get(key)||[]) {
        if(other.ids.has(opposite) && !old.ids.has(opposite)) return true;
      }
    }
    return false;
  }
  return {create,concepts,compare,possibleOverlap};
});
