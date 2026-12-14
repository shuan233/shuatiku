#!/usr/bin/env node
/**
 * 视觉验收：启动独立数据实例，注入一段真实结构的学习历史，
 * 用本机 Chrome 打开每个页面截图，并真实点击一次刷题流程。
 * 产物：.tmp/shots/*.png
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '..');
const DATA_DIR = path.join(ROOT, '.tmp', 'ui-data');
const SHOTS = path.join(ROOT, '.tmp', 'shots');
const PORT = 8791;
const BASE = `http://127.0.0.1:${PORT}`;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

const now = new Date();
const pad = (n) => String(n).padStart(2, '0');
function dayOf(offset) {
  const d = new Date(now.getTime() - offset * 86400000);
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d);
  const get = (t) => parts.find((p) => p.type === t).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

const results = [];
function note(ok, text) { results.push(`${ok ? '✓' : '✗'} ${text}`); }

async function waitForServer(timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${BASE}/api/health`);
      if (res.ok) return true;
    } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 300));
  }
  return false;
}

function seedHistory() {
  const db = new DatabaseSync(path.join(DATA_DIR, 'study.db'));
  db.exec('PRAGMA journal_mode = WAL');
  const questionsByKp = new Map();
  for (const row of db.prepare('SELECT id, kp_id, chapter_id, answer, options_json, error_types_json FROM questions ORDER BY id').all()) {
    if (!questionsByKp.has(row.kp_id)) questionsByKp.set(row.kp_id, []);
    questionsByKp.get(row.kp_id).push(row);
  }
  const insertAttempt = db.prepare(`INSERT INTO attempts(question_id, kp_id, chapter_id, selected, correct, mode, error_type, elapsed_ms, created_at, day)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const insertWrong = db.prepare(`INSERT INTO wrong_items(question_id, user_answer, correct_answer, chapter_id, kp_id, error_type,
      wrong_count, review_count, consecutive_wrong, correct_streak, box, first_wrong_at, last_wrong_at, last_review_at,
      last_review_result, next_review_at, status, note, mastered_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const dayStats = new Map();
  const days = [];
  for (let offset = 13; offset >= 0; offset--) days.push(dayOf(offset));

  const wrongType = (q) => {
    try { return JSON.parse(q.error_types_json)[0] ?? 'other'; } catch { return 'other'; }
  };
  const wrongKey = (answer) => (answer === 'A' ? 'B' : 'A');

  // 一个知识点在一段时间内的学习轨迹
  function simulate(kpId, plan) {
    const qs = questionsByKp.get(kpId) ?? [];
    if (!qs.length) return;
    let qi = 0;
    for (const step of plan) {
      const day = dayOf(step.offset);
      const row = dayStats.get(day) ?? { attempts: 0, correct: 0, seconds: 0, newWrong: 0, reviews: 0, reviewCorrect: 0 };
      step.answers.forEach((isCorrect, i) => {
        const q = qs[(qi + i) % qs.length];
        const created = new Date(`${day}T${20 + Math.floor(i / 4)}:${pad((i * 7) % 60)}:00+08:00`).toISOString();
        insertAttempt.run(q.id, kpId, q.chapter_id, isCorrect ? q.answer : wrongKey(q.answer), isCorrect ? 1 : 0,
          step.mode ?? 'chapter', isCorrect ? null : wrongType(q), 8000 + i * 500, created, day);
        row.attempts += 1;
        if (isCorrect) row.correct += 1;
      });
      qi += step.answers.length;
      row.seconds += 420 + step.answers.length * 95;
      dayStats.set(day, row);
    }
  }

  simulate('k0101', [
    { offset: 12, answers: [1, 1, 0, 1, 1] },
    { offset: 10, answers: [1, 1, 0, 1, 1] },
    { offset: 8, answers: [1, 1, 1, 1] },
    { offset: 6, answers: [1, 1, 1, 1, 1] },
  ]);
  simulate('k0102', [
    { offset: 11, answers: [1, 1, 0, 1, 1] },
    { offset: 9, answers: [1, 1, 1, 1, 1, 1] },
  ]);
  simulate('k0201', [
    { offset: 8, answers: [1, 0, 1, 1, 0, 1, 1] },
    { offset: 7, answers: [1, 1, 1, 1, 1] },
  ]);
  simulate('k0202', [
    { offset: 6, answers: [1, 1, 0, 1, 1, 1] },
  ]);
  simulate('k0301', [
    { offset: 5, answers: [1, 1, 0, 1] },
    { offset: 4, answers: [0, 0, 1, 0] },
    { offset: 3, answers: [0, 1, 0, 0] },
    { offset: 2, answers: [0, 0, 0, 0] },
  ]);
  simulate('k0302', [
    { offset: 4, answers: [1, 1, 1, 0, 1] },
    { offset: 2, answers: [1, 1, 1, 1, 1] },
  ]);
  simulate('k0401', [
    { offset: 1, answers: [1, 1, 0, 1, 1, 1] },
  ]);
  simulate('k0902', [
    { offset: 0, answers: [0, 1, 0] },
  ]);
  simulate('k1701', [
    { offset: 3, answers: [1, 0, 1, 1, 1] },
    { offset: 1, answers: [1, 1, 1, 0, 1, 1] },
  ]);

  // 错题：3 道到期、2 道未到期、1 道已掌握
  const wrongSeed = [
    { kp: 'k0301', qIndex: 0, count: 4, consecutive: 3, nextOffsetHours: -3, note: '看到 by the end of last year 就要用过去完成时。' },
    { kp: 'k0301', qIndex: 1, count: 2, consecutive: 2, nextOffsetHours: -1, note: '' },
    { kp: 'k0902', qIndex: 0, count: 1, consecutive: 1, nextOffsetHours: -0.5, note: '' },
    { kp: 'k0402', qIndex: 2, count: 2, consecutive: 1, nextOffsetHours: 20, note: '' },
    { kp: 'k1701', qIndex: 1, count: 1, consecutive: 1, nextOffsetHours: 40, note: '' },
    { kp: 'k0101', qIndex: 2, count: 1, consecutive: 0, nextOffsetHours: 96, status: 'mastered', note: '这个词性判断已经不会再错了。' },
  ];
  for (const item of wrongSeed) {
    const qs = questionsByKp.get(item.kp) ?? [];
    const q = qs[item.qIndex % qs.length];
    if (!q) continue;
    const lastWrong = new Date(now.getTime() - (2 + item.qIndex) * 86400000).toISOString();
    const firstWrong = new Date(now.getTime() - 8 * 86400000).toISOString();
    const nextReview = new Date(now.getTime() + item.nextOffsetHours * 3600000).toISOString();
    insertWrong.run(q.id, wrongKey(q.answer), q.answer, q.chapter_id, item.kp, wrongType(q),
      item.count, Math.max(0, item.count - 1), item.consecutive, item.consecutive === 0 ? 3 : 0,
      item.consecutive === 0 ? 3 : 0, firstWrong, lastWrong, lastWrong, item.consecutive === 0 ? 'correct' : 'wrong',
      nextReview, item.status ?? 'active', item.note ?? '', item.status === 'mastered' ? lastWrong : null);
  }

  // 复习记录
  const insertReview = db.prepare(`INSERT INTO reviews(wrong_id, question_id, selected, correct, created_at, day) VALUES (?, ?, ?, ?, ?, ?)`);
  const w1 = db.prepare(`SELECT id, question_id, correct_answer FROM wrong_items LIMIT 1`).get();
  if (w1) {
    insertReview.run(w1.id, w1.question_id, w1.correct_answer, 1, new Date(now.getTime() - 86400000).toISOString(), dayOf(1));
    const row = dayStats.get(dayOf(1)) ?? { attempts: 0, correct: 0, seconds: 0, newWrong: 0, reviews: 0, reviewCorrect: 0 };
    row.reviews += 1;
    row.reviewCorrect += 1;
    row.seconds += 300;
    dayStats.set(dayOf(1), row);
  }

  // 每日统计
  const insertDaily = db.prepare(`INSERT INTO daily_stats(day, attempts, correct, study_seconds, new_wrong, reviews, review_correct, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(day) DO UPDATE SET attempts=excluded.attempts, correct=excluded.correct, study_seconds=excluded.study_seconds,
      new_wrong=excluded.new_wrong, reviews=excluded.reviews, review_correct=excluded.review_correct`);
  for (const [day, row] of dayStats) {
    insertDaily.run(day, row.attempts, row.correct, row.seconds, 1, row.reviews, row.reviewCorrect, new Date().toISOString());
  }
  // 今日学习时长补足，让首页看起来像学了一会儿
  const todayRow = dayStats.get(dayOf(0)) ?? { attempts: 0, correct: 0, seconds: 0, newWrong: 0, reviews: 0, reviewCorrect: 0 };
  insertDaily.run(dayOf(0), todayRow.attempts, todayRow.correct, Math.max(todayRow.seconds, 1500), 1, todayRow.reviews, todayRow.reviewCorrect, new Date().toISOString());

  // 章节测试
  const insertTest = db.prepare(`INSERT INTO chapter_tests(chapter_id, correct, total, duration_ms, taken_at, day) VALUES (?, ?, ?, ?, ?, ?)`);
  insertTest.run('c01', 8, 10, 480000, new Date(now.getTime() - 2 * 86400000).toISOString(), dayOf(2));
  insertTest.run('c02', 6, 10, 520000, new Date(now.getTime() - 5 * 86400000).toISOString(), dayOf(5));
  insertTest.run('c03', 3, 10, 600000, new Date(now.getTime() - 86400000).toISOString(), dayOf(1));

  // 观看记录
  const insertVisit = db.prepare(`INSERT INTO kp_visits(kp_id, visits, first_visited_at, last_visited_at) VALUES (?, ?, ?, ?)
    ON CONFLICT(kp_id) DO UPDATE SET visits = visits + 1, last_visited_at = excluded.last_visited_at`);
  for (const kp of ['k0101', 'k0102', 'k0201', 'k0202', 'k0301', 'k0302', 'k0401', 'k0902', 'k1701']) {
    insertVisit.run(kp, 2, new Date(now.getTime() - 10 * 86400000).toISOString(), new Date(now.getTime() - 86400000).toISOString());
  }

  // 收藏
  const favQ = db.prepare('SELECT id FROM questions LIMIT 2').all();
  const insertFav = db.prepare(`INSERT OR IGNORE INTO favorites(question_id, created_at) VALUES (?, ?)`);
  for (const q of favQ) insertFav.run(q.id, new Date().toISOString());

  db.close();
}

async function main() {
  fs.rmSync(SHOTS, { recursive: true, force: true });
  fs.mkdirSync(SHOTS, { recursive: true });
  fs.rmSync(DATA_DIR, { recursive: true, force: true });
  fs.mkdirSync(DATA_DIR, { recursive: true });

  const child = spawn(process.execPath, ['server/index.ts'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT), GD_DATA_DIR: DATA_DIR, TEMP: path.join(ROOT, '.tmp'), TMP: path.join(ROOT, '.tmp') },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  child.stdout.on('data', (d) => { log += d.toString(); });
  child.stderr.on('data', (d) => { log += d.toString(); });

  let browser;
  try {
    if (!await waitForServer()) throw new Error(`服务未启动：${log}`);
    seedHistory();
    note(true, '注入演示学习历史（仅用于视觉验收，不影响交付数据库）');

    browser = await chromium.launch({ executablePath: CHROME, headless: true });
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1, locale: 'zh-CN' });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(`${page.url()} :: ${e.stack ?? String(e)}`));
    page.on('console', (msg) => { if (msg.type() === 'error') errors.push(`${page.url()} console :: ${msg.text()}`); });

    const shot = async (name) => {
      await page.waitForTimeout(450);
      await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
    };

    const routes = [
      ['01-dashboard', '/'],
      ['02-course', '/course'],
      ['03-chapter', '/course/c01'],
      ['04-lesson', '/lesson/k0101'],
      ['05-practice-setup', '/practice'],
      ['06-wrongbook', '/wrong'],
      ['07-review', '/wrong/review'],
      ['08-progress', '/progress'],
      ['09-plan', '/plan'],
      ['10-settings', '/settings'],
      ['11-practice-session', '/practice?mode=chapter&chapterId=c01&count=10'],
    ];
    for (const [name, route] of routes) {
      const response = await page.goto(`${BASE}${route}`, { waitUntil: 'networkidle' });
      note(response?.ok() === true, `页面 ${route} 返回 ${response?.status()}`);
      await shot(name);
    }

    // 真实交互：选项 → 提交 → 显示解析
    await page.goto(`${BASE}/practice?mode=chapter&chapterId=c01&count=10`, { waitUntil: 'networkidle' });
    await page.locator('.option').first().click();
    await page.getByRole('button', { name: /提交答案/ }).click();
    await page.waitForTimeout(700);
    const hasExplanation = await page.getByText(/解析：/).first().isVisible().catch(() => false);
    const hasAnswerLabel = await page.getByText(/正确答案/).first().isVisible().catch(() => false);
    note(hasExplanation && hasAnswerLabel, '真实点击选项并提交后展示正确答案与解析');
    await shot('12-practice-result');

    // 错题本交互：展开完整解析
    await page.goto(`${BASE}/wrong`, { waitUntil: 'networkidle' });
    const explainBtn = page.getByRole('button', { name: '完整解析' }).first();
    if (await explainBtn.count()) {
      await explainBtn.click();
      await page.waitForTimeout(300);
      note(true, '错题本展开完整解析');
    }
    await shot('13-wrongbook-expanded');

    // 深色模式
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
    await page.evaluate(() => {
      document.documentElement.classList.add('dark');
      localStorage.setItem('gd-english-theme', 'dark');
    });
    await page.waitForTimeout(400);
    await shot('14-dashboard-dark');
    await page.evaluate(() => {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('gd-english-theme', 'light');
    });
    // 桌面首屏：固定侧栏在整页截图里会落在页面中部，单独截一张视口图用于验收。
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(SHOTS, '00-dashboard-desktop-top.png') });

    // 移动端
    const mobile = await browser.newContext({
      viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'zh-CN',
    });
    const mpage = await mobile.newPage();
    await mpage.goto(`${BASE}/`, { waitUntil: 'networkidle' });
    await mpage.waitForTimeout(400);
    await mpage.screenshot({ path: path.join(SHOTS, '15b-mobile-dashboard-top.png') });
    for (const [name, route] of [
      ['15-mobile-dashboard', '/'],
      ['16-mobile-course', '/course'],
      ['17-mobile-wrongbook', '/wrong'],
      ['18-mobile-practice', '/practice?mode=chapter&chapterId=c01&count=10'],
      ['19-mobile-review', '/wrong/review'],
      ['20-mobile-plan', '/plan'],
    ]) {
      await mpage.goto(`${BASE}${route}`, { waitUntil: 'networkidle' });
      await mpage.waitForTimeout(400);
      await mpage.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
    }
    // 移动端横向溢出检查
    const overflow = await mpage.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
    note(overflow.scroll <= overflow.client + 1, `移动端无横向溢出（${overflow.scroll}/${overflow.client}）`);
    if (overflow.scroll > overflow.client + 1) {
      const wide = await mpage.evaluate(() => {
        const out = [];
        for (const el of document.querySelectorAll('*')) {
          const r = el.getBoundingClientRect();
          if (r.right > window.innerWidth + 1 && r.width > 40) {
            out.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 80)} right=${Math.round(r.right)} width=${Math.round(r.width)}`);
          }
        }
        return out.slice(0, 12);
      });
      console.log('横向溢出元素：\n' + wide.join('\n'));
    }
    await mobile.close();

    note(errors.length === 0, errors.length ? `浏览器错误：${errors.slice(0, 3).join(' | ')}` : '无浏览器 JS 错误');
    await context.close();
  } catch (e) {
    note(false, `视觉验收异常：${e instanceof Error ? e.message : String(e)}`);
    console.error(log.slice(-2000));
  } finally {
    if (browser) await browser.close().catch(() => {});
    child.kill();
  }
  console.log('\n=== 视觉与交互验收 ===');
  console.log(results.join('\n'));
  console.log(`\n截图目录：${SHOTS}`);
  const failed = results.filter((r) => r.startsWith('✗')).length;
  process.exit(failed ? 1 : 0);
}

main();
