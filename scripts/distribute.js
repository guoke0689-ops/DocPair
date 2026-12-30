#!/usr/bin/env node
'use strict';

// Build a small, deterministic VSIX using only Node built-ins. All paths are fixed.
const fs = require('node:fs');
const path = require('node:path');
const { deflateRawSync } = require('node:zlib');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file));
const manifest = JSON.parse(read('editors/vscode/package.json'));
const modules = ['check', 'meaning', 'context', 'workspace', 'verify-edits'];

function crc32(data) {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return ~crc >>> 0;
}

// ZIP32, UTF-8 names, DEFLATE, constant DOS timestamp 1980-01-01.
function zip(entries) {
  const files = [], directory = [];
  let offset = 0;
  for (const [name, data] of entries) {
    const filename = Buffer.from(name);
    const bytes = Buffer.from(data);
    const packed = deflateRawSync(bytes, { level: 9 });
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(0x800, 6);
    header.writeUInt16LE(8, 8);
    header.writeUInt16LE(33, 12);
    header.writeUInt32LE(crc32(bytes), 14);
    header.writeUInt32LE(packed.length, 18);
    header.writeUInt32LE(bytes.length, 22);
    header.writeUInt16LE(filename.length, 26);
    files.push(header, filename, packed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50);
    central.writeUInt16LE(20, 4);
    header.copy(central, 6, 4);
    central.writeUInt32LE(offset, 42);
    directory.push(central, filename);
    offset += header.length + filename.length + packed.length;
  }
  const index = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(index.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...files, index, end]);
}

const types = `<?xml version="1.0" encoding="utf-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="vsixmanifest" ContentType="text/xml"/>
  <Default Extension="json" ContentType="application/json"/>
  <Default Extension="md" ContentType="text/markdown"/>
  <Default Extension="js" ContentType="application/javascript"/>
  <Default Extension="txt" ContentType="text/plain"/>
</Types>
`;

function xml(value) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

function vsixManifest(m) {
  return `<?xml version="1.0" encoding="utf-8"?>
<PackageManifest xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011" Version="2.0.0">
  <Metadata>
    <Identity Language="en-US" Id="${xml(m.name)}" Version="${xml(m.version)}" Publisher="${xml(m.publisher)}"/>
    <DisplayName>${xml(m.displayName)}</DisplayName>
    <Description xml:space="preserve">${xml(m.description)}</Description>
    <Categories>${xml(m.categories.join(','))}</Categories>
    <Properties>
      <Property Id="Microsoft.VisualStudio.Code.Engine" Value="${xml(m.engines.vscode)}"/>
      <Property Id="Microsoft.VisualStudio.Code.ExtensionKind" Value="workspace"/>
    </Properties>
    <License>extension/LICENSE.txt</License>
  </Metadata>
  <Installation><InstallationTarget Id="Microsoft.VisualStudio.Code"/></Installation>
  <Dependencies/>
  <Assets>
    <Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true"/>
    <Asset Type="Microsoft.VisualStudio.Services.Content.Details" Path="extension/README.md" Addressable="true"/>
    <Asset Type="Microsoft.VisualStudio.Services.Content.License" Path="extension/LICENSE.txt" Addressable="true"/>
  </Assets>
</PackageManifest>
`;
}

function build() {
  // Preserve relative module paths without rewriting the checked-in JS files.
  const packaged = { ...manifest, main: './editors/vscode/extension.js' };
  return zip([
    ['[Content_Types].xml', types],
    ['extension.vsixmanifest', vsixManifest(packaged)],
    ['extension/package.json', JSON.stringify(packaged, null, 2) + '\n'],
    ['extension/README.md', read('editors/vscode/README.md')],
    ['extension/LICENSE.txt', read('LICENSE')],
    ['extension/editors/vscode/extension.js', read('editors/vscode/extension.js')],
    ...modules.map(name => ['extension/src/' + name + '.js', read('src/' + name + '.js')])
  ]);
}

if (require.main === module) {
  const dest = process.argv[2] || 'DocPair-' + manifest.version + '.vsix';
  if (process.argv.length > 3 || !/\.vsix$/i.test(dest)) {
    console.error('Usage: node scripts/distribute.js [file.vsix]');
    process.exitCode = 2;
  } else {
    fs.writeFileSync(dest, build());
    console.log(path.resolve(dest));
  }
}

module.exports = { build };
