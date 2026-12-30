#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const { translate } = require('../src/translate.js');
const limit = 1024 * 1024;
const help = {
  usage: 'node bin/delta.js before.md after.md target.md [--from en --to zh] [--ids d1,d2]',
  preview: 'Default is a local change report and cost estimate. The report contains document excerpts.',
  languages: ['en', 'zh', 'ja', 'fr', 'es', 'de'],
  paid: 'Add --live --max-usd AMOUNT and set OPENAI_API_KEY to send selected new source paragraphs to OpenAI.',
  details: 'docs/delta.md'
};
const fail = error => ({ error, requests: 0, suggestions: [] });

function read(file) {
  if (!/\.(?:md|mdx|markdown)$/i.test(file) || !fs.lstatSync(file).isFile()) throw new Error();
  const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.size > limit) throw new Error();
    const bytes = Buffer.alloc(stat.size + 1);
    let size = 0;
    while (size < bytes.length) {
      const n = fs.readSync(fd, bytes, size, bytes.length - size, null);
      if (!n) break;
      size += n;
    }
    if (size !== stat.size) throw new Error();
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes.subarray(0, size));
  } finally { fs.closeSync(fd); }
}

async function run(args, dependencies) {
  if (args.length === 1 && args[0] === '--help') return help;
  const files = [], flags = new Map();
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (!arg.startsWith('-')) { files.push(arg); continue; }
    if (flags.has(arg)) return fail('Duplicate flag. See --help.');
    if (arg === '--live') flags.set(arg, true);
    else if (['--from', '--to', '--ids', '--max-usd'].includes(arg) && args[i + 1] && !args[i + 1].startsWith('-')) {
      flags.set(arg, args[++i]);
    } else return fail('Invalid option. See --help.');
  }
  if (files.length !== 3) return fail('Expected old source, new source and current translation. See --help.');
  let before, after, target;
  try { [before, after, target] = files.map(read); }
  catch { return fail('Use three regular UTF-8 Markdown files up to 1 MiB each. No symlinks.'); }
  return translate({
    before, after, target, sourceLang: flags.get('--from')?.toLowerCase(), targetLang: flags.get('--to')?.toLowerCase(),
    live: flags.has('--live'), ids: flags.get('--ids')?.split(','), maxUsd: flags.get('--max-usd')
  }, dependencies);
}

if (require.main === module) {
  run(process.argv.slice(2), { env: process.env, transport: globalThis.fetch }).then(result => {
    process.stdout.write(JSON.stringify(result, null, 2) + '\n');
    if (result.error) process.exitCode = 2;
  }).catch(() => {
    process.stdout.write(JSON.stringify({ error: 'Unexpected failure. Check billing if live.', suggestions: [] }) + '\n');
    process.exitCode = 2;
  });
}
module.exports = { run, read };
