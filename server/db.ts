import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { dayKey } from '../shared/domain.ts';
import type { ContentBundle, RawQuestion } from './content.ts';

export type DB = DatabaseSync;

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS chapters (
  id TEXT PRIMARY KEY,
  seq INTEGER NOT NULL,
  stage INTEGER NOT NULL,
  title TEXT NOT NULL,
  subtitle TEXT NOT NULL,
  summary TEXT NOT NULL,
  exam_note TEXT NOT NULL,
  est_minutes INTEGER NOT NULL DEFAULT 30,
  exam_weight INTEGER NOT NULL DEFAULT 3
);

CREATE TABLE IF NOT EXISTS knowledge_points (
  id TEXT PRIMARY KEY,
  chapter_id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  title TEXT NOT NULL,
  one_liner TEXT NOT NULL,
  content_json TEXT NOT NULL,
  quick_count INTEGER NOT NULL DEFAULT 0,
  practice_count INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_kp_chapter ON knowledge_points(chapter_id);

CREATE TABLE IF NOT EXISTS questions (
  id TEXT PRIMARY KEY,
  chapter_id TEXT NOT NULL,
  kp_id TEXT NOT NULL,
  type TEXT NOT NULL,
  stem TEXT NOT NULL,
  options_json TEXT NOT NULL,
  answer TEXT NOT NULL,
  explanation TEXT NOT NULL,
  difficulty TEXT NOT NULL,
  error_types_json TEXT NOT NULL,
  source TEXT NOT NULL,
  pattern TEXT NOT NULL,
  role TEXT NOT NULL,
  seq INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_q_kp ON questions(kp_id);
CREATE INDEX IF NOT EXISTS idx_q_chapter ON questions(chapter_id);

CREATE TABLE IF NOT EXISTS kp_visits (
  kp_id TEXT PRIMARY KEY,
  visits INTEGER NOT NULL DEFAULT 1,
  first_visited_at TEXT NOT NULL,
  last_visited_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  question_id TEXT NOT NULL,
  kp_id TEXT NOT NULL,
  chapter_id TEXT NOT NULL,
  selected TEXT,
  correct INTEGER NOT NULL,
  mode TEXT NOT NULL,
  error_type TEXT,
  elapsed_ms INTEGER,
  created_at TEXT NOT NULL,
  day TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_attempts_kp ON attempts(kp_id);
CREATE INDEX IF NOT EXISTS idx_attempts_day ON attempts(day);
CREATE INDEX IF NOT EXISTS idx_attempts_q ON attempts(question_id);

CREATE TABLE IF NOT EXISTS wrong_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  question_id TEXT NOT NULL UNIQUE,
  user_answer TEXT,
  correct_answer TEXT,
  chapter_id TEXT NOT NULL,
  kp_id TEXT NOT NULL,
  error_type TEXT NOT NULL,
  wrong_count INTEGER NOT NULL DEFAULT 1,
  review_count INTEGER NOT NULL DEFAULT 0,
  consecutive_wrong INTEGER NOT NULL DEFAULT 1,
  correct_streak INTEGER NOT NULL DEFAULT 0,
  box INTEGER NOT NULL DEFAULT 0,
  first_wrong_at TEXT NOT NULL,
  last_wrong_at TEXT NOT NULL,
  last_review_at TEXT,
  last_review_result TEXT,
  next_review_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  note TEXT NOT NULL DEFAULT '',
  favorited INTEGER NOT NULL DEFAULT 0,
  mastered_at TEXT,
  dismissed_at TEXT,
  remediated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_wrong_status ON wrong_items(status);
CREATE INDEX IF NOT EXISTS idx_wrong_kp ON wrong_items(kp_id);
CREATE INDEX IF NOT EXISTS idx_wrong_next ON wrong_items(next_review_at);

CREATE TABLE IF NOT EXISTS reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  wrong_id INTEGER NOT NULL,
  question_id TEXT NOT NULL,
  selected TEXT,
  correct INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  day TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_reviews_day ON reviews(day);

CREATE TABLE IF NOT EXISTS favorites (
  question_id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS daily_stats (
  day TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL DEFAULT 0,
  correct INTEGER NOT NULL DEFAULT 0,
  study_seconds INTEGER NOT NULL DEFAULT 0,
  new_wrong INTEGER NOT NULL DEFAULT 0,
  reviews INTEGER NOT NULL DEFAULT 0,
  review_correct INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS chapter_tests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chapter_id TEXT NOT NULL,
  correct INTEGER NOT NULL,
  total INTEGER NOT NULL,
  duration_ms INTEGER,
  taken_at TEXT NOT NULL,
  day TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tests_chapter ON chapter_tests(chapter_id);
`;

export interface AppSettings {
  dailyMinutes: { grammar: number; practice: number; review: number; reading: number };
  examDate: string;
  startDate: string;
  dailyNewKps: number;
  ai: { baseUrl: string; model: string; apiKey: string; enabled: boolean; temperature: number };
  updatedAt: string;
}

const DEFAULT_SETTINGS: AppSettings = {
  dailyMinutes: { grammar: 30, practice: 30, review: 20, reading: 20 },
  examDate: '2027-03-28',
  startDate: '2026-12-13',
  dailyNewKps: 4,
  ai: {
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    apiKey: '',
    enabled: false,
    temperature: 0.3,
  },
  updatedAt: new Date().toISOString(),
};

export function openDatabase(file: string): DB {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(SCHEMA);
  initSettings(db);
  return db;
}

export function initSettings(db: DB): void {
  const row = db.prepare(`SELECT value FROM settings WHERE key = 'app'`).get() as { value?: string } | undefined;
  if (!row?.value) {
    const settings = { ...DEFAULT_SETTINGS, startDate: dayKey(), updatedAt: new Date().toISOString() };
    db.prepare(`INSERT INTO settings(key, value) VALUES ('app', ?)`).run(JSON.stringify(settings));
  }
  const current = getSettings(db);
  const merged: AppSettings = {
    ...DEFAULT_SETTINGS,
    ...current,
    dailyMinutes: { ...DEFAULT_SETTINGS.dailyMinutes, ...(current.dailyMinutes ?? {}) },
    ai: { ...DEFAULT_SETTINGS.ai, ...(current.ai ?? {}) },
  };
  db.prepare(`INSERT INTO settings(key, value) VALUES ('app', ?)
              ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(JSON.stringify(merged));
}

export function getSettings(db: DB): AppSettings {
  const row = db.prepare(`SELECT value FROM settings WHERE key = 'app'`).get() as { value?: string } | undefined;
  if (!row?.value) return { ...DEFAULT_SETTINGS };
  try {
    const parsed = JSON.parse(row.value) as Partial<AppSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      dailyMinutes: { ...DEFAULT_SETTINGS.dailyMinutes, ...(parsed.dailyMinutes ?? {}) },
      ai: { ...DEFAULT_SETTINGS.ai, ...(parsed.ai ?? {}) },
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(db: DB, next: AppSettings): void {
  const value = { ...next, updatedAt: new Date().toISOString() };
  db.prepare(`INSERT INTO settings(key, value) VALUES ('app', ?)
              ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(JSON.stringify(value));
}

export function getMeta(db: DB, key: string): string | null {
  const row = db.prepare(`SELECT value FROM meta WHERE key = ?`).get(key) as { value?: string } | undefined;
  return row?.value ?? null;
}

export function setMeta(db: DB, key: string, value: string): void {
  db.prepare(`INSERT INTO meta(key, value) VALUES (?, ?)
              ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(key, value);
}

export function tx<T>(db: DB, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (e) {
    try { db.exec('ROLLBACK'); } catch { /* ignore */ }
    throw e;
  }
}

/** 把 content 同步进 SQLite。题目与知识点 id 稳定，因此用户历史不会被破坏。 */
export function seedContent(db: DB, bundle: ContentBundle): { reseeded: boolean } {
  const previous = getMeta(db, 'content_hash');
  if (previous === bundle.hash && getMeta(db, 'content_seeded') === '1') {
    return { reseeded: false };
  }
  const planById = new Map(bundle.plan.chapters.map((c) => [c.id, c]));
  const chapterIds = new Set<string>();
  const kpIds = new Set<string>();
  const questionIds = new Set<string>();

  tx(db, () => {
    for (const file of bundle.chapters) {
      const ch = file.chapter;
      const plan = planById.get(ch.id);
      chapterIds.add(ch.id);
      db.prepare(`INSERT INTO chapters(id, seq, stage, title, subtitle, summary, exam_note, est_minutes, exam_weight)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET seq=excluded.seq, stage=excluded.stage, title=excluded.title,
          subtitle=excluded.subtitle, summary=excluded.summary, exam_note=excluded.exam_note,
          est_minutes=excluded.est_minutes, exam_weight=excluded.exam_weight`)
        .run(ch.id, plan?.seq ?? 99, plan?.stage ?? 1, ch.title, ch.subtitle ?? '', ch.summary ?? '',
          ch.examNote ?? '', plan?.estMinutes ?? 30, plan?.examWeight ?? 3);

      const questionsByKp = new Map<string, RawQuestion[]>();
      for (const q of file.questions) {
        const list = questionsByKp.get(q.kpId) ?? [];
        list.push(q);
        questionsByKp.set(q.kpId, list);
      }

      ch.knowledgePoints.forEach((kp, idx) => {
        kpIds.add(kp.id);
        const qs = (questionsByKp.get(kp.id) ?? []).slice().sort((a, b) => a.id.localeCompare(b.id));
        const quick = Math.min(2, Math.max(1, qs.length - 5));
        const quickIds = new Set(qs.slice(0, quick).map((q) => q.id));
        db.prepare(`INSERT INTO knowledge_points(id, chapter_id, seq, title, one_liner, content_json, quick_count, practice_count)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET chapter_id=excluded.chapter_id, seq=excluded.seq, title=excluded.title,
            one_liner=excluded.one_liner, content_json=excluded.content_json,
            quick_count=excluded.quick_count, practice_count=excluded.practice_count`)
          .run(kp.id, ch.id, idx + 1, kp.title, kp.oneLiner ?? '', JSON.stringify(kp.content), quickIds.size,
            Math.max(0, qs.length - quickIds.size));

        qs.forEach((q, qi) => {
          questionIds.add(q.id);
          db.prepare(`INSERT INTO questions(id, chapter_id, kp_id, type, stem, options_json, answer, explanation,
              difficulty, error_types_json, source, pattern, role, seq)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET chapter_id=excluded.chapter_id, kp_id=excluded.kp_id,
              stem=excluded.stem, options_json=excluded.options_json, answer=excluded.answer,
              explanation=excluded.explanation, difficulty=excluded.difficulty,
              error_types_json=excluded.error_types_json, source=excluded.source,
              pattern=excluded.pattern, role=excluded.role, seq=excluded.seq`)
            .run(q.id, ch.id, q.kpId, q.type ?? 'single', q.stem, JSON.stringify(q.options), q.answer,
              q.explanation, q.difficulty, JSON.stringify(q.errorTypes), q.source, q.pattern,
              quickIds.has(q.id) ? 'quick' : 'practice', qi + 1);
        });
      });
    }

    // 清理已从内容中移除的条目（只删内容表，保留学习历史）
    const chRows = db.prepare(`SELECT id FROM chapters`).all() as { id: string }[];
    for (const r of chRows) if (!chapterIds.has(r.id)) db.prepare(`DELETE FROM chapters WHERE id = ?`).run(r.id);
    const kpRows = db.prepare(`SELECT id FROM knowledge_points`).all() as { id: string }[];
    for (const r of kpRows) if (!kpIds.has(r.id)) db.prepare(`DELETE FROM knowledge_points WHERE id = ?`).run(r.id);
    const qRows = db.prepare(`SELECT id FROM questions`).all() as { id: string }[];
    for (const r of qRows) if (!questionIds.has(r.id)) db.prepare(`DELETE FROM questions WHERE id = ?`).run(r.id);

    setMeta(db, 'content_hash', bundle.hash);
    setMeta(db, 'content_seeded', '1');
    setMeta(db, 'content_updated_at', new Date().toISOString());
  });

  return { reseeded: true };
}

export function touchDaily(db: DB, day: string, patch: Partial<{
  attempts: number; correct: number; studySeconds: number; newWrong: number; reviews: number; reviewCorrect: number;
}>): void {
  const existing = db.prepare(`SELECT * FROM daily_stats WHERE day = ?`).get(day) as Record<string, number> | undefined;
  if (!existing) {
    db.prepare(`INSERT INTO daily_stats(day, attempts, correct, study_seconds, new_wrong, reviews, review_correct, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(day, patch.attempts ?? 0, patch.correct ?? 0, patch.studySeconds ?? 0,
        patch.newWrong ?? 0, patch.reviews ?? 0, patch.reviewCorrect ?? 0, new Date().toISOString());
    return;
  }
  db.prepare(`UPDATE daily_stats SET attempts = attempts + ?, correct = correct + ?, study_seconds = study_seconds + ?,
      new_wrong = new_wrong + ?, reviews = reviews + ?, review_correct = review_correct + ?, updated_at = ?
      WHERE day = ?`)
    .run(patch.attempts ?? 0, patch.correct ?? 0, patch.studySeconds ?? 0, patch.newWrong ?? 0,
      patch.reviews ?? 0, patch.reviewCorrect ?? 0, new Date().toISOString(), day);
}
