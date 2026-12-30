'use strict';

const fs = require('node:fs');
const { check } = require('../src/sync.js');
const { formatReport, summary, failed } = require('./sync.js');

function run(env) {
  const root = fs.realpathSync(env.GITHUB_WORKSPACE || process.cwd());
  const strict = env.INPUT_STRICT || 'false';
  if (!['true', 'false'].includes(strict)) throw new Error('strict 应为 true 或 false');

  // No shell, network or credential access. Both modes use the same workspace
  // checks, including configuration, glossary, baseline and snapshot paths.
  const options = {};
  for (const key of ['source', 'target', 'config', 'from', 'to', 'snapshot', 'baseline', 'glossary']) {
    const value = env['INPUT_' + key.toUpperCase()];
    if (value) options[key] = value;
  }
  const report = check(root, options);
  process.stdout.write(formatReport(report, 'github', root) + '\n');
  if (env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(env.GITHUB_STEP_SUMMARY, summary(report, strict === 'true'));
  }
  return failed(report, strict === 'true') ? 1 : 0;
}

process.stdout.on('error', () => { process.exitCode = 2; });
try {
  process.exitCode = run(process.env);
} catch (error) {
  // Native I/O diagnostics can include private paths. Never echo JSON input.
  const message = error.code ? '工作区、输入路径或任务摘要无法访问' : error.message;
  console.error('DocPair Action  ' + message.replace(/[\x00-\x1f\x7f-\x9f\u2028\u2029]/g, ' ').replaceAll('##[', '# #['));
  process.exitCode = 2;
}
