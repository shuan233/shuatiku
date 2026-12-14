#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const ROOT = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '..');
const file = path.join(ROOT, 'content', 'vocabulary.json');
const errors = [];

let data;
try {
  data = JSON.parse(fs.readFileSync(file, 'utf8'));
} catch (e) {
  console.error('vocabulary.json 无法读取或不是合法 JSON：', e.message);
  process.exit(1);
}

const words = Array.isArray(data.words) ? data.words : [];
if (!words.length) errors.push('words 不能为空');
const ids = new Set();
const seen = new Set();

words.forEach((item, i) => {
  const where = `words[${i}] ${item?.word ?? '?'}`;
  if (!item || typeof item !== 'object') { errors.push(`${where}: 不是对象`); return; }
  if (typeof item.id !== 'string' || !/^w\d{3,}$/.test(item.id)) errors.push(`${where}: id 应为 w001 形式`);
  if (ids.has(item.id)) errors.push(`${where}: id 重复`);
  ids.add(item.id);
  if (typeof item.word !== 'string' || !/^[a-zA-Z][a-zA-Z '-]*$/.test(item.word)) errors.push(`${where}: word 不合法`);
  if (seen.has(String(item.word).toLowerCase())) errors.push(`${where}: 单词重复`);
  seen.add(String(item.word).toLowerCase());
  if (typeof item.phonetic !== 'string' || !/^\/.+\/$/.test(item.phonetic)) errors.push(`${where}: phonetic 应为 /.../ 形式`);
  if (!item.partOfSpeech || typeof item.partOfSpeech !== 'string') errors.push(`${where}: 缺少 partOfSpeech`);
  if (!item.meaning || typeof item.meaning !== 'string') errors.push(`${where}: 缺少 meaning`);
  if (!item.example || typeof item.example !== 'string') errors.push(`${where}: 缺少 example`);
  if (!item.exampleCn || typeof item.exampleCn !== 'string') errors.push(`${where}: 缺少 exampleCn`);
  if (typeof item.example === 'string' && !item.example.toLowerCase().includes(String(item.word).toLowerCase())) {
    errors.push(`${where}: 例句中未出现该单词（或其词形）`);
  }
  if (!item.level) errors.push(`${where}: 缺少 level`);
});

console.log(`\n=== 单词校验报告 ===`);
console.log(`单词总数：${words.length}`);
if (errors.length) {
  console.log(`错误 ${errors.length} 条`);
  for (const e of errors.slice(0, 60)) console.log(`[ERR] ${e}`);
  process.exit(1);
}
console.log('校验通过，单词数据完整。');
