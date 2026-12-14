#!/usr/bin/env node
/** 为离线版静态资源生成 .gz 预压缩文件（隧道带宽有限时显著减少传输时间）。 */
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';
import zlib from 'node:zlib';

const ROOT = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'dist-offline');
const EXT = new Set(['.js', '.css', '.html', '.wasm', '.webmanifest', '.json', '.svg', '.txt']);
let original = 0;
let compressed = 0;
let count = 0;

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full);
      continue;
    }
    if (entry.name.endsWith('.gz')) continue;
    if (!EXT.has(path.extname(entry.name))) continue;
    const data = fs.readFileSync(full);
    if (data.length < 1024) continue;
    const gz = zlib.gzipSync(data, { level: 9 });
    fs.writeFileSync(`${full}.gz`, gz);
    original += data.length;
    compressed += gz.length;
    count += 1;
  }
}

if (!fs.existsSync(DIR)) {
  console.error('dist-offline 不存在，请先运行 npm run build:offline');
  process.exit(1);
}
walk(DIR);
console.log(`预压缩 ${count} 个文件：${(original / 1024).toFixed(0)} KB → ${(compressed / 1024).toFixed(0)} KB`);
