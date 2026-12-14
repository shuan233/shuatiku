#!/usr/bin/env node
/**
 * 题库与课程内容校验器
 * 用法：node scripts/validate-content.mjs [--strict]
 *   --strict  题量未达目标也视为错误（发布前使用）
 */
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const ROOT = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '..');
const CONTENT = path.join(ROOT, 'content');
const CHAPTERS_DIR = path.join(CONTENT, 'chapters');
const STRICT = process.argv.includes('--strict');

const ERROR_TYPES = new Set([
  'rule_confusion', 'tense', 'agreement', 'verb_form', 'be_verb',
  'article', 'part_of_speech', 'sentence_structure', 'vocabulary', 'careless', 'other',
]);
const DIFFICULTIES = new Set(['easy', 'medium', 'hard']);
// 只匹配真正的占位符；「策略 / 省略 / 忽略」等正常词不应被误伤
const PLACEHOLDER = /(同上|参见教材|见课本|此处省略|自行补充|TBD|TODO|待补充|不知道)/;
const PLACEHOLDER_ONLY = /^(略|无|待定|略。|略！)?$/;
const TARGET_PER_KP = (chapterId) => (Number(chapterId.slice(1)) >= 23 ? 6 : 7);

const errors = [];
const warnings = [];
const err = (file, where, msg) => errors.push({ file, where, msg });
const warn = (file, where, msg) => warnings.push({ file, where, msg });

function readJson(file, label) {
  let raw;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch {
    err(label, 'file', '文件无法读取');
    return null;
  }
  try {
    return JSON.parse(raw);
  } catch (e) {
    err(label, 'json', `JSON 解析失败：${e.message}`);
    return null;
  }
}

const plan = readJson(path.join(CONTENT, 'plan.json'), 'plan.json');
if (!plan) {
  console.error('plan.json 无法读取，终止。');
  process.exit(1);
}
const planChapters = new Map(plan.chapters.map((c) => [c.id, c]));

const files = fs.existsSync(CHAPTERS_DIR)
  ? fs.readdirSync(CHAPTERS_DIR).filter((f) => f.endsWith('.json') && !f.startsWith('_'))
  : [];
const loaded = new Map();
const seenIds = new Map();
const seenStems = new Map();
const stats = { chapters: 0, kps: 0, questions: 0, byChapter: {}, byDifficulty: { easy: 0, medium: 0, hard: 0 }, byPattern: {}, byErrorType: {} };

function strList(v) {
  return Array.isArray(v) && v.every((x) => typeof x === 'string' && x.trim().length > 0);
}
function normalizeStem(s) {
  return String(s).toLowerCase().replace(/[\s.,;:'"!?()\[\]]/g, '').replace(/_+/g, '');
}
function chineseLen(s) {
  return String(s).replace(/\s/g, '').length;
}

for (const file of files) {
  const label = `chapters/${file}`;
  const data = readJson(path.join(CHAPTERS_DIR, file), label);
  if (!data) continue;
  const expectedId = file.replace('.json', '');
  const ch = data.chapter;
  if (!ch || typeof ch !== 'object') { err(label, 'chapter', '缺少 chapter 对象'); continue; }
  if (ch.id !== expectedId) err(label, 'chapter.id', `应为 ${expectedId}，实际 ${ch.id}`);
  const planCh = planChapters.get(expectedId);
  if (!planCh) { err(label, 'chapter.id', `plan.json 中不存在章节 ${expectedId}`); continue; }
  if (ch.title !== planCh.title) err(label, 'chapter.title', `标题与 plan.json 不一致：期望「${planCh.title}」，实际「${ch.title}」`);
  if (!ch.subtitle || chineseLen(ch.subtitle) < 6) err(label, 'chapter.subtitle', 'subtitle 过短（至少 6 字）');
  if (!ch.summary || chineseLen(ch.summary) < 50) err(label, 'chapter.summary', 'summary 至少 50 字');
  if (!ch.examNote || chineseLen(ch.examNote) < 20) err(label, 'chapter.examNote', 'examNote 至少 20 字');

  const kps = Array.isArray(ch.knowledgePoints) ? ch.knowledgePoints : [];
  if (!kps.length) err(label, 'knowledgePoints', '至少需要 1 个知识点');
  if (kps.length !== planCh.kps.length) err(label, 'knowledgePoints', `知识点数量应为 ${planCh.kps.length}，实际 ${kps.length}`);

  const kpIds = new Set();
  kps.forEach((kp, i) => {
    const where = `kp[${i}] ${kp?.id ?? '?'}`;
    const planKp = planCh.kps[i];
    if (!kp || typeof kp !== 'object') { err(label, where, '知识点不是对象'); return; }
    if (!planKp) { err(label, where, 'plan.json 中没有对应知识点'); return; }
    if (kp.id !== planKp.id) err(label, where, `知识点 id 应为 ${planKp.id}，实际 ${kp.id}`);
    if (kp.title !== planKp.title) err(label, where, `知识点标题与 plan.json 不一致`);
    if (kpIds.has(kp.id)) err(label, where, `知识点 id 重复：${kp.id}`);
    kpIds.add(kp.id);
    if (!kp.oneLiner || chineseLen(kp.oneLiner) < 10) err(label, where, 'oneLiner 过短');
    const c = kp.content;
    if (!c || typeof c !== 'object') { err(label, where, '缺少 content'); return; }
    if (!strList(c.core) || c.core.length < 3 || c.core.length > 6) err(label, where, 'core 需要 3-6 条非空字符串');
    if (!Array.isArray(c.structure) || c.structure.length < 1 || c.structure.length > 4) err(label, where, 'structure 需要 1-4 条');
    else c.structure.forEach((s, j) => {
      if (!s || typeof s.pattern !== 'string' || !s.pattern.trim() || typeof s.note !== 'string' || !s.note.trim()) err(label, where, `structure[${j}] 需要 pattern 与 note`);
    });
    if (!strList(c.usage) || c.usage.length < 2 || c.usage.length > 4) err(label, where, 'usage 需要 2-4 条非空字符串');
    if (!strList(c.changes) || c.changes.length > 5) err(label, where, 'changes 需要 0-5 条非空字符串');
    if (!strList(c.pitfalls) || c.pitfalls.length < 2 || c.pitfalls.length > 5) err(label, where, 'pitfalls 需要 2-5 条非空字符串');
    if (!Array.isArray(c.examples) || c.examples.length < 2 || c.examples.length > 5) err(label, where, 'examples 需要 2-5 条');
    else c.examples.forEach((e, j) => {
      if (!e || typeof e.en !== 'string' || e.en.trim().split(/\s+/).length < 4) err(label, where, `examples[${j}] 英文例句过短`);
      if (!e.cn || chineseLen(e.cn) < 2) err(label, where, `examples[${j}] 缺少中文翻译`);
      if (typeof e.en === 'string' && /_|______/.test(e.en)) err(label, where, `examples[${j}] 例句不应有空格线`);
    });
    if (!Array.isArray(c.contrast) || c.contrast.length > 3) err(label, where, 'contrast 需要 0-3 条');
    else c.contrast.forEach((x, j) => {
      if (!x || !x.a || !x.b || !x.diff) err(label, where, `contrast[${j}] 需要 a/b/diff`);
    });
    const focus = planKp.focus || '';
    if (focus && typeof kp.content.core?.[0] === 'string' && kp.content.core[0].length < 6) err(label, where, 'core 内容过短');
  });

  const qs = Array.isArray(data.questions) ? data.questions : [];
  if (!qs.length) err(label, 'questions', '至少需要 1 道题');
  const perKp = new Map();
  const perKpOrder = new Map();
  qs.forEach((q, i) => {
    const where = `question[${i}] ${q?.id ?? '?'}`;
    if (!q || typeof q !== 'object') { err(label, where, '题目不是对象'); return; }
    if (typeof q.id !== 'string' || !/^q\d{6}$/.test(q.id)) err(label, where, '题目 id 必须形如 q010101');
    if (q.id && seenIds.has(q.id)) err(label, where, `全库题目 id 重复（另一处在 ${seenIds.get(q.id)}）`);
    else if (q.id) seenIds.set(q.id, label);
    if (q.chapterId !== expectedId) err(label, where, `chapterId 应为 ${expectedId}`);
    if (!kpIds.has(q.kpId)) err(label, where, `kpId 不属于本章：${q.kpId}`);
    if (q.type !== 'single') err(label, where, '第一版只允许 type = single');
    if (typeof q.stem !== 'string' || q.stem.trim().length < 8) err(label, where, '题干过短');
    if (typeof q.stem === 'string' && (PLACEHOLDER.test(q.stem) || PLACEHOLDER_ONLY.test(q.stem.trim()))) err(label, where, '题干含占位内容');
    if (typeof q.stem === 'string' && !/(_{3,}|哪|下面|下列|选出|\?)/.test(q.stem)) warn(label, where, '题干没有空格线，确认是否为选择题句式');
    if (!Array.isArray(q.options) || q.options.length !== 4) err(label, where, '必须恰好 4 个选项');
    else {
      const keys = q.options.map((o) => o?.key).join('');
      if (keys !== 'ABCD') err(label, where, `选项 key 必须依次为 A,B,C,D，实际 ${keys}`);
      const texts = q.options.map((o) => String(o?.text ?? '').trim());
      if (texts.some((t) => !t)) err(label, where, '存在空选项');
      if (new Set(texts).size !== 4) err(label, where, '选项内容重复，答案不唯一');
      if (texts.some((t) => /以上(都|均)?/.test(t))) err(label, where, '禁止使用「以上都对/都不对」选项');
    }
    if (!['A', 'B', 'C', 'D'].includes(q.answer)) err(label, where, `answer 非法：${q.answer}`);
    if (typeof q.explanation !== 'string' || chineseLen(q.explanation) < 40) err(label, where, `解析过短（${chineseLen(q.explanation || '')} 字，至少 40）`);
    if (typeof q.explanation === 'string') {
      if (PLACEHOLDER.test(q.explanation)) err(label, where, '解析含占位内容');
      const m = q.explanation.match(/正确答案(?:是|为|应为)\s*([A-D])/);
      if (m && m[1] !== q.answer) err(label, where, `解析声称正确答案为 ${m[1]}，与 answer=${q.answer} 矛盾`);
    }
    if (!DIFFICULTIES.has(q.difficulty)) err(label, where, `difficulty 非法：${q.difficulty}`);
    if (!Array.isArray(q.errorTypes) || !q.errorTypes.length || q.errorTypes.some((t) => !ERROR_TYPES.has(t))) {
      err(label, where, `errorTypes 非法：${JSON.stringify(q.errorTypes)}`);
    }
    if (!q.source || typeof q.source !== 'string') err(label, where, '缺少 source');
    else if (/真题|统考|历年/.test(q.source)) err(label, where, '不得声称是真题原文，来源请写「自编·xxx」');
    if (!q.pattern || typeof q.pattern !== 'string') err(label, where, '缺少 pattern');
    if (typeof q.stem === 'string') {
      const n = normalizeStem(q.stem);
      if (seenStems.has(n)) warn(label, where, `题干与 ${seenStems.get(n)} 重复`);
      else seenStems.set(n, `${label} ${q.id}`);
    }
    if (q.kpId) {
      perKp.set(q.kpId, (perKp.get(q.kpId) || 0) + 1);
      if (!perKpOrder.has(q.kpId)) perKpOrder.set(q.kpId, []);
      perKpOrder.get(q.kpId).push(q.difficulty);
    }
    stats.questions += 1;
    if (stats.byDifficulty[q.difficulty] !== undefined) stats.byDifficulty[q.difficulty] += 1;
    if (q.pattern) stats.byPattern[q.pattern] = (stats.byPattern[q.pattern] || 0) + 1;
    for (const t of q.errorTypes || []) stats.byErrorType[t] = (stats.byErrorType[t] || 0) + 1;
  });

  for (const kp of kps) {
    const count = perKp.get(kp.id) || 0;
    const target = TARGET_PER_KP(expectedId);
    if (count < 5) err(label, kp.id, `题量不足：${count} 道（至少 5 道，目标 ${target} 道）`);
    else if (count !== target) (STRICT ? err : warn)(label, kp.id, `题量为 ${count} 道，目标 ${target} 道`);
    const diff = perKpOrder.get(kp.id) || [];
    if (diff.length && !diff.includes('medium')) warn(label, kp.id, '缺少 medium 难度题');
    if (diff.length && new Set(diff).size === 1) warn(label, kp.id, '难度全部相同');
  }

  loaded.set(expectedId, data);
  stats.chapters += 1;
  stats.kps += kps.length;
  stats.byChapter[expectedId] = { title: ch.title, kps: kps.length, questions: qs.length };
}

const missing = [...planChapters.keys()].filter((id) => !loaded.has(id));
for (const id of missing) warn(id, 'file', `缺少章节文件 content/chapters/${id}.json`);

const byPattern = Object.entries(stats.byPattern).sort((a, b) => b[1] - a[1]);
console.log('\n=== 内容校验报告 ===');
console.log(`章节：${stats.chapters}/${planChapters.size}　知识点：${stats.kps}　题目：${stats.questions}`);
if (stats.questions) {
  const d = stats.byDifficulty;
  console.log(`难度分布：easy ${d.easy} / medium ${d.medium} / hard ${d.hard}`);
  console.log(`题型结构（pattern）：${byPattern.map(([k, v]) => `${k} ${v}`).join('，')}`);
  const et = Object.entries(stats.byErrorType).sort((a, b) => b[1] - a[1]);
  console.log(`错误类型覆盖：${et.length}/${ERROR_TYPES.size}　${et.map(([k, v]) => `${k} ${v}`).join('，')}`);
}
for (const [id, s] of Object.entries(stats.byChapter)) {
  console.log(`  ${id} ${s.title}：${s.kps} 知识点 / ${s.questions} 题`);
}
if (warnings.length) {
  console.log(`\n--- 警告 ${warnings.length} 条 ---`);
  for (const w of warnings.slice(0, 80)) console.log(`[WARN] ${w.file} ${w.where}: ${w.msg}`);
  if (warnings.length > 80) console.log(`…… 其余 ${warnings.length - 80} 条省略`);
}
if (errors.length) {
  console.log(`\n--- 错误 ${errors.length} 条 ---`);
  for (const e of errors.slice(0, 120)) console.log(`[ERR ] ${e.file} ${e.where}: ${e.msg}`);
  if (errors.length > 120) console.log(`…… 其余 ${errors.length - 120} 条省略`);
  console.log('\n校验未通过');
  process.exit(1);
}
console.log(`\n校验通过${missing.length ? `（仍有 ${missing.length} 章未提交）` : '，题库完整'}。`);
