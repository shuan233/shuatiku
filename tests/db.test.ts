import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { loadContent } from '../server/content.ts';
import { getSettings, openDatabase, seedContent } from '../server/db.ts';
import { buildSnapshot } from '../server/state.ts';
import { selectQuestions } from '../server/questions.ts';
import { recordAttempt, submitReview, mapWrongItems } from '../server/services/attempts.ts';
import { buildReviewSession, buildWrongbook, toggleFavorite, updateWrongItem } from '../server/services/wrongbook.ts';
import { buildBackup, importBackup, resetProgress, validateBackup } from '../server/services/backup.ts';
import { buildDashboard, buildProgress } from '../server/services/read.ts';
import { buildDailyPlan } from '../server/services/plan.ts';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '.tmp');
fs.mkdirSync(TMP, { recursive: true });
const dbFile = path.join(TMP, `test-${Date.now()}-${Math.random().toString(36).slice(2)}.sqlite`);
const db2File = path.join(TMP, `test-copy-${Date.now()}.sqlite`);

const bundle = loadContent(ROOT);
const db = openDatabase(dbFile);
seedContent(db, bundle);

afterAll(() => {
  try { db.close(); } catch { /* ignore */ }
  for (const file of [dbFile, db2File]) {
    for (const suffix of ['', '-wal', '-shm']) {
      try { fs.rmSync(file + suffix, { force: true }); } catch { /* ignore */ }
    }
  }
});

describe('题库内容', () => {
  it('29 章 / 62 个知识点 / 426 道题，内容无解析问题', () => {
    expect(bundle.plan.chapters.length).toBe(29);
    expect(bundle.kps).toBe(62);
    expect(bundle.questions).toBe(426);
    expect(bundle.issues).toEqual([]);
  });

  it('每道题选项完整、答案属于选项、解析足够长、题干不重复', () => {
    const ids = new Set<string>();
    const stems = new Set<string>();
    for (const chapter of bundle.chapters) {
      for (const q of chapter.questions) {
        expect(ids.has(q.id), `重复题目 id ${q.id}`).toBe(false);
        ids.add(q.id);
        expect(q.options.map((o) => o.key).join('')).toBe('ABCD');
        expect(q.options.some((o) => o.key === q.answer)).toBe(true);
        expect(new Set(q.options.map((o) => o.text)).size).toBe(4);
        expect(q.explanation.length).toBeGreaterThanOrEqual(40);
        expect(Array.isArray(q.errorTypes) && q.errorTypes.length > 0).toBe(true);
        const normalized = q.stem.replace(/\s+/g, '');
        if (normalized.length > 15) {
          expect(stems.has(normalized), `重复题干 ${q.id}`).toBe(false);
          stems.add(normalized);
        }
      }
    }
  });

  it('每个知识点有 1-3 道快速检查、至少 5 道专项练习', () => {
    const snap = buildSnapshot(db);
    for (const kp of snap.kpProgress) {
      expect(kp.quickCount, kp.title).toBeGreaterThanOrEqual(1);
      expect(kp.quickCount, kp.title).toBeLessThanOrEqual(3);
      expect(kp.practiceCount, kp.title).toBeGreaterThanOrEqual(5);
    }
  });
});

describe('组题与批改', () => {
  it('章节练习返回不重复的 10 题', () => {
    const snap = buildSnapshot(db);
    const rows = selectQuestions(db, snap, { mode: 'chapter', chapterId: 'c01', count: 10 });
    expect(rows).toHaveLength(10);
    expect(new Set(rows.map((r) => r.id)).size).toBe(10);
  });

  it('相邻题目尽量不同知识点', () => {
    const snap = buildSnapshot(db);
    const rows = selectQuestions(db, snap, { mode: 'test', chapterId: 'c09', count: 10 });
    let adjacent = 0;
    for (let i = 1; i < rows.length; i++) if (rows[i].kp_id === rows[i - 1].kp_id) adjacent += 1;
    expect(adjacent).toBeLessThanOrEqual(2);
  });

  it('答错自动建立错题，重复答错只更新同一条', () => {
    const q = db.prepare(`SELECT id, answer, kp_id FROM questions WHERE kp_id = 'k0301' ORDER BY id LIMIT 1`).get() as {
      id: string; answer: string; kp_id: string;
    };
    const wrongKey = q.answer === 'A' ? 'B' : 'A';
    const first = recordAttempt(db, { questionId: q.id, selected: wrongKey, mode: 'lesson_quick' });
    expect(first.correct).toBe(false);
    expect(first.wrong.itemId).not.toBeNull();
    const second = recordAttempt(db, { questionId: q.id, selected: wrongKey, mode: 'chapter' });
    expect(second.wrong.itemId).toBe(first.wrong.itemId);
    const rows = db.prepare(`SELECT COUNT(*) AS n, MAX(wrong_count) AS c FROM wrong_items WHERE question_id = ?`).get(q.id) as {
      n: number; c: number;
    };
    expect(rows.n).toBe(1);
    expect(rows.c).toBe(2);
    const item = db.prepare(`SELECT next_review_at FROM wrong_items WHERE question_id = ?`).get(q.id) as { next_review_at: string };
    const diffDays = (new Date(item.next_review_at).getTime() - Date.now()) / 86400000;
    expect(diffDays).toBeGreaterThan(0.9);
    expect(diffDays).toBeLessThan(1.1);
  });

  it('答对足够多次后知识点变为已掌握', () => {
    const kpId = 'k0302';
    const rows = db.prepare(`SELECT id, answer FROM questions WHERE kp_id = ? ORDER BY role, seq`).all(kpId) as {
      id: string; answer: string;
    }[];
    expect(rows.length).toBeGreaterThanOrEqual(6);
    for (const q of rows) {
      const res = recordAttempt(db, { questionId: q.id, selected: q.answer, mode: 'lesson_practice' });
      expect(res.correct).toBe(true);
    }
    const kp = buildSnapshot(db).kpProgressById.get(kpId);
    expect(kp?.status).toBe('mastered');
    expect(kp?.mastery).toBeGreaterThanOrEqual(78);
  });

  it('连续答错三次触发补弱并记录复习次数', () => {
    const q = db.prepare(`SELECT id, answer FROM questions WHERE kp_id = 'k0401' ORDER BY id LIMIT 1`).get() as {
      id: string; answer: string;
    };
    const wrongKey = q.answer === 'A' ? 'B' : 'A';
    const created = recordAttempt(db, { questionId: q.id, selected: wrongKey, mode: 'chapter' });
    const itemId = created.wrong.itemId as number;
    let weakness = false;
    for (let i = 0; i < 3; i++) {
      const res = submitReview(db, itemId, wrongKey);
      if (res.weaknessTriggered) weakness = true;
    }
    expect(weakness).toBe(true);
    const row = db.prepare(`SELECT review_count, consecutive_wrong FROM wrong_items WHERE id = ?`).get(itemId) as {
      review_count: number; consecutive_wrong: number;
    };
    expect(row.review_count).toBe(3);
    expect(row.consecutive_wrong).toBe(4); // 首次答错 1 次 + 3 次复习答错
    const kp = buildSnapshot(db).kpProgressById.get('k0401');
    expect(kp?.status).toBe('review');
  });

  it('错题复习答对后间隔延长、答错则重置', () => {
    const item = db.prepare(`SELECT id, question_id, correct_answer FROM wrong_items LIMIT 1`).get() as {
      id: number; question_id: string; correct_answer: string;
    };
    const right = submitReview(db, item.id, item.correct_answer);
    expect(right.correct).toBe(true);
    expect(right.item.box).toBeGreaterThanOrEqual(1);
    const nextDiff = (new Date(right.item.nextReviewAt).getTime() - Date.now()) / 86400000;
    expect(nextDiff).toBeGreaterThan(0.9);
    const wrongKey = item.correct_answer === 'A' ? 'B' : 'A';
    const wrong = submitReview(db, item.id, wrongKey);
    expect(wrong.correct).toBe(false);
    expect(wrong.item.box).toBe(0);
    const resetDiff = (new Date(wrong.item.nextReviewAt).getTime() - Date.now()) / 86400000;
    expect(resetDiff).toBeGreaterThan(0.9);
    expect(resetDiff).toBeLessThan(1.1);
  });
});

describe('错题本查询与操作', () => {
  it('筛选条件生效，空结果不会退化为全部', () => {
    const snap = buildSnapshot(db);
    const all = buildWrongbook(db, snap, { status: 'active' });
    expect(all.items.length).toBeGreaterThan(0);
    const empty = buildWrongbook(db, snap, { chapterId: 'c29' });
    expect(empty.items).toHaveLength(0);
    const byType = buildWrongbook(db, snap, { errorType: all.items[0].errorType });
    expect(byType.items.length).toBeGreaterThan(0);
  });

  it('备注、收藏、掌握确认都真实落到数据库', () => {
    const snap = buildSnapshot(db);
    const item = buildWrongbook(db, snap, { status: 'active' }).items[0];
    const noted = updateWrongItem(db, item.id, { note: '把 since 后面接时间点' });
    expect(noted.item.note).toContain('since');
    const fav = toggleFavorite(db, item.questionId);
    expect(fav.favorited).toBe(true);
    expect(() => updateWrongItem(db, item.id, { status: 'mastered' })).toThrow();
    const mastered = updateWrongItem(db, item.id, { status: 'mastered', confirm: true });
    expect(mastered.item.status).toBe('mastered');
    const reopened = updateWrongItem(db, item.id, { status: 'active' });
    expect(reopened.item.status).toBe('active');
  });

  it('复习会话只返回到期错题', () => {
    const snap = buildSnapshot(db);
    const session = buildReviewSession(db, snap, 20);
    expect(session.items.length).toBe(session.dueCount);
    for (const item of session.items) expect(item.nextReviewAt <= new Date().toISOString()).toBe(true);
    expect(mapWrongItems(db, snap, []).length).toBe(0);
  });
});

describe('首页、进度与计划', () => {
  it('统计与计划基于真实记录', () => {
    const snap = buildSnapshot(db);
    const settings = getSettings(db);
    const dashboard = buildDashboard(db, snap, settings);
    const attempts = Number((db.prepare(`SELECT COUNT(*) AS n FROM attempts`).get() as { n: number }).n);
    expect(dashboard.stats.totalAttempts).toBe(attempts);
    expect(dashboard.plan.blocks).toHaveLength(4);
    expect(dashboard.trend).toHaveLength(14);
    expect(dashboard.stats.studiedKps).toBeGreaterThan(0);

    const progress = buildProgress(db, snap);
    expect(progress.byStage).toHaveLength(3);
    expect(progress.chapterStatusCount.not_started).toBeLessThan(29);

    const plan = buildDailyPlan(db, snap, settings);
    expect(plan.tasks.length).toBeGreaterThan(0);
    expect(plan.targetMinutes).toBe(100);
  });
});

describe('备份与恢复', () => {
  it('导出的备份能通过校验并完整恢复', () => {
    const backup = buildBackup(db);
    const validated = validateBackup(JSON.parse(JSON.stringify(backup)));
    expect(validated.ok).toBe(true);
    const before = {
      attempts: Number((db.prepare(`SELECT COUNT(*) AS n FROM attempts`).get() as { n: number }).n),
      wrong: Number((db.prepare(`SELECT COUNT(*) AS n FROM wrong_items`).get() as { n: number }).n),
      reviews: Number((db.prepare(`SELECT COUNT(*) AS n FROM reviews`).get() as { n: number }).n),
    };
    expect(before.attempts).toBeGreaterThan(0);

    const db2 = openDatabase(db2File);
    seedContent(db2, bundle);
    const result = importBackup(db2, JSON.parse(JSON.stringify(backup)));
    const after = {
      attempts: Number((db2.prepare(`SELECT COUNT(*) AS n FROM attempts`).get() as { n: number }).n),
      wrong: Number((db2.prepare(`SELECT COUNT(*) AS n FROM wrong_items`).get() as { n: number }).n),
      reviews: Number((db2.prepare(`SELECT COUNT(*) AS n FROM reviews`).get() as { n: number }).n),
    };
    expect(result.skipped).toBe(0);
    expect(after).toEqual(before);
    const stats = buildSnapshot(db2).stats;
    expect(stats.totalAttempts).toBe(before.attempts);
    db2.close();
  });

  it('非法备份被拒绝', () => {
    expect(validateBackup(null).ok).toBe(false);
    expect(validateBackup({ format: 'other', version: 1 }).ok).toBe(false);
    expect(validateBackup({ format: 'gd-english-backup', version: 99, data: {} }).ok).toBe(false);
    const broken = buildBackup(db);
    const bad = JSON.parse(JSON.stringify(broken)) as {
      data: { dailyStats: Record<string, unknown>[]; attempts: Record<string, unknown>[] };
    };
    if (bad.data.dailyStats.length) bad.data.dailyStats[0].correct = 99; // daily_stats.correct 是计数，允许 >1
    expect(validateBackup(bad).ok).toBe(true);
    bad.data.attempts[0].correct = 7;
    expect(validateBackup(bad).ok).toBe(false);
    const missing = JSON.parse(JSON.stringify(broken)) as { data: { attempts: Record<string, unknown>[] } };
    delete missing.data.attempts[0].created_at;
    const res = validateBackup(missing);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.errors.join(' ')).toContain('created_at');
  });

  it('清空学习记录只删除学习数据', () => {
    const questionsBefore = Number((db.prepare(`SELECT COUNT(*) AS n FROM questions`).get() as { n: number }).n);
    resetProgress(db);
    const snap = buildSnapshot(db);
    expect(snap.stats.totalAttempts).toBe(0);
    expect(snap.stats.activeWrong).toBe(0);
    const questionsAfter = Number((db.prepare(`SELECT COUNT(*) AS n FROM questions`).get() as { n: number }).n);
    expect(questionsAfter).toBe(questionsBefore);
  });
});
