#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const { LIMIT, review, errorReport } = require('../src/semantic.js');

const help = {
  usage: 'node bin/semantic.js source.md target.md [--from en] [--to zh] [--model gpt-5.4-mini]',
  languages: ['en', 'zh', 'ja', 'fr', 'es', 'de'],
  models: ['gpt-5.4-mini', 'gpt-5.4'],
  preview: 'Default is offline. No suggestions are generated during preview.',
  live: 'Add --live --max-usd AMOUNT and set OPENAI_API_KEY to send both full documents to OpenAI. Charges may apply.',
  details: 'docs/semantic.md'
};

function parse(argv) {
  const seen = new Set(), files = [], flags = {};
  for (let i = 0; i < argv.length; i++) {
    const value = argv[i];
    if (!value.startsWith('-')) {
      files.push(value);
      continue;
    }
    if (seen.has(value)) return null;
    seen.add(value);
    if (value === '--live') flags.live = true;
    else if (['--from', '--to', '--model', '--max-usd'].includes(value)) {
      if (!argv[i + 1] || argv[i + 1].startsWith('-')) return null;
      flags[value] = argv[++i];
    } else return null;
  }
  if (files.length !== 2 || files.some(file => !/\.(?:md|mdx|markdown)$/i.test(file))) return null;
  return {
    files, live: flags.live ?? false, maxUsd: flags['--max-usd'], model: flags['--model'],
    sourceLang: (flags['--from'] ?? 'en').toLowerCase(),
    targetLang: (flags['--to'] ?? 'zh').toLowerCase()
  };
}

function read(file) {
  if (!fs.lstatSync(file).isFile()) throw new Error('Invalid file');
  const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.size > LIMIT) throw new Error('Invalid file');
    const bytes = Buffer.alloc(LIMIT + 1);
    let size = 0;
    while (size <= LIMIT) {
      const n = fs.readSync(fd, bytes, size, bytes.length - size, null);
      if (!n) break;
      size += n;
    }
    if (size > LIMIT) throw new Error('Invalid file');
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes.subarray(0, size));
  } finally { fs.closeSync(fd); }
}

async function run(argv, dependencies = {}) {
  if (argv.length === 1 && argv[0] === '--help') return help;
  const opts = parse(argv);
  if (!opts) return errorReport('Invalid arguments. See node bin/semantic.js --help.');
  let source, target;
  try {
    source = read(opts.files[0]);
    target = read(opts.files[1]);
  } catch {
    return errorReport('Provide two readable regular UTF-8 Markdown files, each at most 64 KiB. No symlinks.');
  }
  return review({ ...opts, source, target }, dependencies);
}

if (require.main === module) {
  run(process.argv.slice(2), { env: process.env, transport: globalThis.fetch }).then(result => {
    process.stdout.write(JSON.stringify(result, null, 2) + '\n');
    if (result.error) process.exitCode = 2;
  }).catch(() => {
    process.stdout.write(JSON.stringify({ error: 'Unexpected failure. Check billing if live.', findings: [] }) + '\n');
    process.exitCode = 2;
  });
}

module.exports = { run };
