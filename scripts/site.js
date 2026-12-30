#!/usr/bin/env node
'use strict';

// Build the public demo from an explicit list. Never walk the checkout, execute
// application code, or read paths taken directly from HTML attributes.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const root = path.resolve(__dirname, '..');

const scripts = [
  'web/ui.js', 'src/context.js', 'src/meaning.js', 'src/verify-edits.js', 'src/workspace.js',
  'src/check.js', 'src/batch.js', 'web/samples.js', 'web/desk.js', 'src/embeddings.js', 'src/placement.js', 'src/history.js', 'src/delta.js',
  'src/patch.js', 'src/revision.js', 'web/changes.js', 'web/app.js'
];
const stylesheet = '<link rel="stylesheet" href="web/style.css">';
// Only the reviewed demo fixtures belong in a public build. Local edits to
// examples can otherwise pull private text into the generated samples file.
const sampleDigest = '0742c7f6b4e855ab3620743f3faac999687360652e6ca9a86d00dd286fefba97';

function read(base, name) {
  const file = path.join(base, name);
  const info = fs.lstatSync(file);
  if (!info.isFile() || info.nlink !== 1 || info.size > 2 * 1024 * 1024) {
    throw new Error('Expected a regular, unlinked demo asset: ' + name);
  }
  const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
  let data;
  try {
    data = new TextDecoder('utf-8', { fatal: true }).decode(fs.readFileSync(fd)).replaceAll('\r\n', '\n');
  } finally {
    fs.closeSync(fd);
  }
  if (name === 'web/samples.js' && createHash('sha256').update(data).digest('hex') !== sampleDigest) {
    throw new Error('Unreviewed demo data. Restore the public web/samples.js before building.');
  }
  if (/\x00|\b(?:sk-[\w-]{18,}|gh[pousr]_[\w-]{20,}|github_pat_[\w-]{20,})|-----BEGIN [A-Z ]*PRIVATE KEY-----|authorization\s*:\s*bearer\s+\S{8,}/i.test(data)) {
    throw new Error('Refusing possible credential or binary data in ' + name);
  }
  return data.trimEnd();
}

function build(base = root) {
  for (const folder of [base, path.join(base, 'src'), path.join(base, 'web')]) {
    if (!fs.lstatSync(folder).isDirectory()) throw new Error('Expected an ordinary source directory.');
  }
  const html = read(base, 'index.html');
  const tags = html.match(/<script\b[^>]*>[\s\S]*?<\/script>|<link\b[^>]*>/gi) || [];
  const approved = [stylesheet, ...scripts.map(file => '<script src="' + file + '"></script>')];
  const markup = approved.reduce((text, tag) => text.replace(tag, ''), html)
    .replaceAll(/href="#[-a-z0-9]+"/gi, '');
  if (tags.length !== approved.length || tags.some((tag, i) => tag !== approved[i]) ||
      /<(?:script|iframe|object|embed|base)\b|\b(?:src|srcset|href|action|on\w+)\s*=/i.test(markup) ||
      !html.startsWith('<!doctype html>') || !html.includes("connect-src 'none'")) {
    throw new Error('Unexpected demo references or content policy. Review index.html first.');
  }
  const css = read(base, 'web/style.css');
  const license = read(base, 'LICENSE');
  if (/@import\b|url\s*\(|<\/style/i.test(css) || license.includes('--')) {
    throw new Error('Unexpected stylesheet dependency or license markup.');
  }
  let page = html.replace('<!doctype html>', () => '<!doctype html>\n<!--\n' + license + '\n-->')
    .replace(stylesheet, () => '<style>\n' + css + '\n</style>');
  for (const [i, file] of scripts.entries()) {
    const source = read(base, file).replace(/<\/script/gi, '<\\/script');
    page = page.replace(approved[i + 1], () => '<script>\n' + source + '\n</script>');
  }
  return page + '\n';
}

function writeSite(directory) {
  if (!directory?.trim()) throw new Error('Usage: node scripts/site.js EMPTY_DIRECTORY');
  const dest = path.resolve(directory);
  const { root: volume } = path.parse(dest);
  const parts = dest.slice(volume.length).split(path.sep);
  let current = volume;
  for (const [i, part] of parts.entries()) {
    if (/^(?:\.git|\.github|\.ssh|\.aws|\.env(?:\..*)?|node_modules)$/i.test(part)) {
      throw new Error('Choose a separate demo output directory.');
    }
    current = path.join(current, part);
    const info = fs.lstatSync(current, { throwIfNoEntry: false });
    if (info && !info.isDirectory()) throw new Error('Expected a directory without symbolic links.');
    if (!info && i < parts.length - 1) throw new Error('Create the output parent directory first.');
  }
  const page = build();
  if (!fs.existsSync(dest)) fs.mkdirSync(dest);
  if (!fs.lstatSync(dest).isDirectory() || fs.readdirSync(dest).length) {
    throw new Error('Output must be an empty directory.');
  }
  const index = path.join(dest, 'index.html');
  fs.writeFileSync(index, page, { flag: 'wx' });
  return index;
}

if (require.main === module) {
  try {
    console.log(writeSite(process.argv.length === 3 ? process.argv[2] : undefined));
  } catch (error) {
    console.error('DocPair · ' + error.message);
    process.exitCode = 2;
  }
}

module.exports = { build, writeSite };
