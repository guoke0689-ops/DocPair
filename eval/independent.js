'use strict';
// Synthetic author-written documentation, frozen before running the comparison.
// Each tuple holds a topic and three aligned English/Chinese paragraph pairs.
const cases = [
  ['build',
    'Install the compiler and its standard library.', '安装编译器及配套的标准库。',
    'Select a build profile suitable for debugging.', '选择便于调试的构建配置。',
    'Run the build from the project directory.', '在项目目录中执行构建。'],
  ['upgrade',
    'Review the release notes for breaking changes.', '查看发行说明中列出的不兼容变更。',
    'Back up the database while writes are paused.', '暂停写入期间请备份数据库。',
    'Upgrade the application using the package manager.', '使用软件包管理器升级应用。'],
  ['tutorial',
    'Create an empty project in the editor.', '在编辑器中新建空项目。',
    'Give the welcome page a descriptive title.', '为欢迎页起个能说明用途的标题。',
    'Open the preview in a browser.', '在浏览器中预览效果。'],
  ['credentials',
    'Sign in to the administration console.', '登录管理控制台。',
    'Revoke any credentials that may have leaked.', '可能泄露的凭据都要作废。',
    'Generate a replacement access token.', '重新生成访问令牌。'],
  ['release',
    'Check that the release branch has passed all tests.', '确认发布分支的测试全部通过。',
    'Sign the archive with the release key.', '用发布密钥为压缩包签名。',
    'Publish the package to the public registry.', '将软件包发布到公共仓库。'],
  ['troubleshooting',
    'Enable diagnostic logging on the affected server.', '在发生故障的服务器上启用诊断日志。',
    'Reproduce the problem with a clean browser profile.', '使用全新的浏览器配置复现问题。',
    'Attach the log file to the bug report.', '提交故障报告时附上日志文件。'],
  ['cache',
    'Stop the background worker.', '停止后台任务进程。',
    'Remove stale entries from the local cache.', '清理本地缓存中过期的条目。',
    'Restart the service and monitor memory usage.', '重启服务并监控内存占用。'],
  ['translation',
    'Download the latest translation template.', '下载最新版翻译模板。',
    'Keep placeholders intact when translating messages.', '翻译消息时不要改动占位符。',
    'Submit the translated file for review.', '提交译文文件以供审阅。'],
  ['accessibility',
    'Choose a theme with sufficient contrast.', '选择对比度足够的主题。',
    'Provide alternative text for informative images.', '有实际内容的图片需要配上文字说明。',
    'Test keyboard navigation in the browser.', '在浏览器中测试键盘导航。'],
  ['database',
    'Connect to the staging database.', '连接预发环境的数据库。',
    'Apply the migration inside a transaction.', '迁移操作应在事务中执行。',
    'Inspect the resulting table structure.', '检查迁移后的数据表结构。'],
  ['backup',
    'Locate the most recent backup in storage.', '在存储空间中找到最近的备份。',
    'Verify the integrity of the downloaded archive.', '校验下载的压缩包是否完整。',
    'Restore the files to a temporary directory.', '将文件恢复到临时目录。'],
  ['certificates',
    'Request a certificate for the public domain.', '为公开域名申请证书。',
    'Keep the private key outside the document root.', '私钥不要放在网站文档根目录内。',
    'Reload the web server configuration.', '重新加载网站服务器配置。'],
  ['jobs',
    'Pause the task queue during maintenance.', '维护期间暂停任务队列。',
    'Wait for active jobs to finish.', '让正在执行的任务自然结束。',
    'Deploy the updated worker image.', '部署更新后的工作进程镜像。'],
  ['editor',
    'Open the workspace settings.', '打开工作区设置。',
    'Choose the formatter used by your team.', '选用团队约定的格式化工具。',
    'Save the configuration in the repository.', '将配置保存到代码仓库。'],
  ['installer',
    'Extract the downloaded package.', '解压下载的软件包。',
    'Read the license agreement carefully.', '仔细阅读许可协议。',
    'Launch the installer from a terminal.', '在终端中启动安装程序。'],
  ['notifications',
    'Enable email notifications for the project.', '启用项目的邮件通知。',
    'Restrict alerts to critical failures.', '只在发生严重故障时发送提醒。',
    'Send a test message to the support team.', '向支持团队发送测试消息。'],
  ['forms',
    'Add a contact form to the page.', '在页面中添加联系表单。',
    'Mark the email address as required.', '将电子邮件地址设为必填项。',
    'Display a confirmation message on success.', '提交成功时显示确认消息。'],
  ['logs',
    'Collect the application logs from each host.', '收集各主机上的应用日志。',
    'Remove personal information from the report.', '报告中的个人信息需要脱敏。',
    'Upload the report to the support portal.', '将报告上传到支持平台。'],
  ['connection',
    'Check the network settings on the client.', '检查客户端的网络设置。',
    'Allow connections through the firewall.', '调整防火墙规则以放行连接。',
    'Retry the failed request.', '重新发起失败的请求。'],
  ['documentation',
    'Create a guide for new contributors.', '编写面向新贡献者的指南。',
    'Include a working example of the public interface.', '为公开接口配上可运行的示例。',
    'Check the links in the generated documentation.', '检查生成的文档中的链接。'],
  ['offline',
    'Download the assets required for offline use.', '下载离线使用所需的资源。',
    'Disable automatic updates on this device.', '关闭此设备的自动更新。',
    'Disconnect the device from the network.', '断开设备的网络连接。'],
  ['ownership',
    'Select the repository in the dashboard.', '在控制面板中选择仓库。',
    'Transfer ownership to the organization.', '将所有者改为所属组织。',
    'Review access permissions for existing users.', '核对现有用户的访问权限。'],
  ['rollback',
    'Identify the deployment that caused the outage.', '查明导致服务中断的部署。',
    'Revert the configuration changes.', '撤销配置变更。',
    'Confirm that the service is healthy.', '确认服务已经恢复正常。'],
  ['search',
    'Import the sample documents into the application.', '将示例文档导入应用。',
    'Rebuild the search index in the background.', '在后台重建搜索索引。',
    'Compare the search results with the expected output.', '将搜索结果与预期输出进行对比。']
];

const fs = require('node:fs');
const { createHash } = require('node:crypto');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const frozenText = '2b541b3fedc34eafe2a664e699d8f89c8f6578ad6dad3d92f1593d0dcbe06b2a';
const previous = '35b3327d8359220c9e1da3c969e65aeaf4f46bee24b2f07686d8ad77ef16cd4f';

function archived(filename) {
  const bytes = fs.readFileSync(filename);
  if (hash(bytes) !== previous) throw Error('Expected the original DocPair 4.0.0 src/delta.js.');
  const box = {};
  require('node:vm').runInNewContext(bytes.toString('utf8'), box);
  return box.DocPairDelta;
}

function inputs() {
  const script = fs.readFileSync(__filename, 'utf8').replace(/\r\n/g, '\n');
  const prefix = script.slice(0, script.indexOf('\n];\n') + 4);
  if (hash(prefix) !== frozenText || cases.length !== 24 || new Set(cases.map(x => x[0])).size !== cases.length)
    throw Error('The frozen documentation examples have changed.');
  const data = [];
  for (const direction of ['en-zh', 'zh-en']) for (const [topic, ...sentences] of cases) {
    if (sentences.length !== 6 || sentences.some(s => /[\d`#<>[\]{}|\n]/.test(s))) throw Error('Invalid example.');
    const en = sentences.filter((_, i) => !(i % 2)), zh = sentences.filter((_, i) => i % 2);
    const forward = direction === 'en-zh';
    const source = forward ? en : zh, [l, m, r] = forward ? zh : en;
    const note = forward ? '译者注：实际界面可能因发行版而异。' : 'Translator’s note: The interface may vary by edition.';
    const space = forward ? '' : ' ';
    const before = [source[0], source[2]].join('\n\n'), after = source.join('\n\n');
    // A translator note precedes the first paragraph. Either edge of the
    // one empty gap is equivalent. For existing prose, only one row is exact.
    for (const [variant, rows, expected, occupied] of [
      ['missing', [l, r], 1, false], ['note', [note, l, r], 3, false],
      ['mergedLeft', [l + space + m, r], 1, true], ['mergedRight', [l, m + space + r], 3, true],
      ['missingRight', [l, m], 3, true], ['translated', [l, m, r], 3, true]
    ]) data.push({ direction, topic, variant, before, after, target: rows.join('\n\n'), expected, occupied });
  }
  return data;
}

function classify(engine, row) {
  const [sourceLang, targetLang] = row.direction.split('-');
  const plan = engine.plan(row.before, row.after, row.target, { sourceLang, targetLang });
  const changes = plan.changes.filter(c => c.kind === 'added' && c.sourceLine === 3);
  if (changes.length !== 1 || plan.changes.length !== 1) throw Error('Unexpected change shape.');
  const c = changes[0], location = c.location, line = c.targetLine;
  const side = location?.side || (c.eligible ? c.placement : null);
  const point = side === 'before' || side === 'after';
  const existing = location?.method === 'existing';
  const range = location?.method === 'range';
  const exact = row.occupied ? existing && line === row.expected :
    point && line === row.expected + (side === 'before' ? 2 : 0);
  const rangeCovers = range && row.occupied && line <= row.expected && location.endLine >= row.expected;
  return { line, side, method: location?.method ?? null, endLine: location?.endLine ?? null,
    point, exact, existing, range, rangeCovers, unresolved: !point && !existing && !range,
    eligible: c.eligible, wrongPoint: point && !exact, wrongExisting: existing && !exact,
    unsafe: c.eligible && (row.occupied || !exact) };
}

function summarize(rows) {
  const result = { total: rows.length };
  for (const field of ['point','exact','existing','range','rangeCovers','unresolved','eligible','wrongPoint','wrongExisting','unsafe'])
    result[field] = rows.filter(x => x[field]).length;
  return result;
}

function measure(old, current) {
  const data = inputs(), fingerprint = hash(JSON.stringify(data));
  const records = data.map(r => ({
    direction: r.direction, topic: r.topic, variant: r.variant, occupied: r.occupied, expected: r.expected,
    v4: classify(old, r), v5: classify(current, r)
  }));
  const summary = {};
  for (const version of ['v4', 'v5']) {
    const groups = {};
    for (const direction of ['both','en-zh','zh-en']) {
      const subset = records.filter(r => direction === 'both' || r.direction === direction);
      const collect = filter => summarize(subset.filter(filter).map(r => r[version]));
      groups[direction] = { empty: collect(r => !r.occupied), occupied: collect(r => r.occupied) };
      for (const variant of new Set(subset.map(r => r.variant)))
        groups[direction][variant] = collect(r => r.variant === variant);
    }
    summary[version] = groups;
  }
  return { frozenText, fingerprint, summary, records };
}

module.exports = { inputs, archived, measure };
if (require.main === module) {
  const [file, mode, ...rest] = process.argv.slice(2);
  if (file === '--fingerprint' && !mode) console.log(hash(JSON.stringify(inputs())));
  else {
    if (!file || file.startsWith('-') || mode && mode !== '--check' || rest.length)
      throw Error('Usage: node eval/independent.js PATH_TO_V4_DELTA_JS [--check]');
    const out = measure(archived(file), require('../src/delta.js'));
    if (mode === '--check') {
      const saved = require('./independent.json');
      if (JSON.stringify(out) !== JSON.stringify(saved)) throw Error('Independent control results differ.');
      console.log('Verified ' + out.records.length + ' bilingual addition controls.');
    } else console.log(JSON.stringify(out, null, 2));
  }
}
