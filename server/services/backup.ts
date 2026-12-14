import fs from 'node:fs';
import path from 'node:path';
import { dayKey } from '../../shared/domain.ts';
import type { BackupInfo } from '../../shared/types.ts';
import type { DB } from '../db.ts';
import { getSettings, tx } from '../db.ts';
import { HttpError } from '../http.ts';

export const BACKUP_FORMAT = 'gd-english-backup';
export const BACKUP_VERSION = 1;

interface BackupFile {
  format: string;
  version: number;
  exportedAt: string;
  app: string;
  data: {
    attempts: Record<string, unknown>[];
    wrongItems: Record<string, unknown>[];
    reviews: Record<string, unknown>[];
    favorites: Record<string, unknown>[];
    dailyStats: Record<string, unknown>[];
    chapterTests: Record<string, unknown>[];
    kpVisits: Record<string, unknown>[];
  };
  settings: Record<string, unknown>;
}

type TableSpec = {
  key: keyof BackupFile['data'];
  table: string;
  columns: string[];
  /** 这些列是 0/1 布尔值；daily_stats.correct 等是计数，不能按布尔校验 */
  booleans?: string[];
};

const TABLES: TableSpec[] = [
  {
    key: 'attempts', table: 'attempts',
    columns: ['question_id', 'kp_id', 'chapter_id', 'selected', 'correct', 'mode', 'error_type', 'elapsed_ms', 'created_at', 'day'],
    booleans: ['correct'],
  },
  {
    key: 'wrongItems', table: 'wrong_items',
    columns: ['question_id', 'user_answer', 'correct_answer', 'chapter_id', 'kp_id', 'error_type', 'wrong_count',
      'review_count', 'consecutive_wrong', 'correct_streak', 'box', 'first_wrong_at', 'last_wrong_at', 'last_review_at',
      'last_review_result', 'next_review_at', 'status', 'note', 'mastered_at', 'dismissed_at'],
  },
  {
    key: 'reviews', table: 'reviews',
    columns: ['wrong_id', 'question_id', 'selected', 'correct', 'created_at', 'day'],
    booleans: ['correct'],
  },
  { key: 'favorites', table: 'favorites', columns: ['question_id', 'created_at'] },
  {
    key: 'dailyStats', table: 'daily_stats',
    columns: ['day', 'attempts', 'correct', 'study_seconds', 'new_wrong', 'reviews', 'review_correct', 'updated_at'],
  },
  {
    key: 'chapterTests', table: 'chapter_tests',
    columns: ['chapter_id', 'correct', 'total', 'duration_ms', 'taken_at', 'day'],
  },
  {
    key: 'kpVisits', table: 'kp_visits',
    columns: ['kp_id', 'visits', 'first_visited_at', 'last_visited_at'],
  },
];

export function buildBackup(db: DB, now: Date = new Date()): BackupFile {
  const settings = getSettings(db);
  const data = {} as BackupFile['data'];
  for (const spec of TABLES) {
    data[spec.key] = db.prepare(`SELECT ${spec.columns.join(', ')} FROM ${spec.table} ORDER BY rowid`)
      .all() as unknown as Record<string, unknown>[];
  }
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: now.toISOString(),
    app: '广东专升本英语智能学习系统',
    data,
    settings: {
      dailyMinutes: settings.dailyMinutes,
      examDate: settings.examDate,
      startDate: settings.startDate,
      dailyNewKps: settings.dailyNewKps,
      // API Key 永不写入备份，避免随文件泄露
    },
  };
}

export function writeBackupFile(db: DB, dir: string, now: Date = new Date()): { file: string; data: BackupFile } {
  fs.mkdirSync(dir, { recursive: true });
  const data = buildBackup(db, now);
  const stamp = new Date(now.getTime() + 8 * 3600000).toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
  const file = path.join(dir, `backup-${stamp}.json`);
  fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');
  return { file, data };
}

export function backupInfo(db: DB, dir: string): BackupInfo {
  fs.mkdirSync(dir, { recursive: true });
  const entries = fs.readdirSync(dir)
    .filter((f) => /^backup-\d{8}-\d{6}\.json$/.test(f))
    .map((f) => {
      const full = path.join(dir, f);
      const stat = fs.statSync(full);
      return { file: f, size: stat.size, createdAt: stat.mtime.toISOString() };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 20);
  const count = (table: string) => Number((db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as unknown as { n: number }).n);
  return {
    lastBackup: entries[0]?.createdAt ?? null,
    dbPath: dir.replace(/[\\/]backups$/, ''),
    backups: entries,
    counts: {
      attempts: count('attempts'),
      wrong: count('wrong_items'),
      reviews: count('reviews'),
      questions: count('questions'),
    },
  };
}

function validateRow(value: unknown, spec: TableSpec, index: number, errors: string[]): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    errors.push(`${spec.key}[${index}]：不是对象`);
    return null;
  }
  const row = value as Record<string, unknown>;
  for (const col of spec.columns) {
    if (!(col in row)) {
      errors.push(`${spec.key}[${index}]：缺少字段 ${col}`);
      return null;
    }
    const v = row[col];
    if (v !== null && typeof v !== 'string' && typeof v !== 'number') {
      errors.push(`${spec.key}[${index}].${col}：类型必须是字符串、数字或 null`);
      return null;
    }
  }
  for (const col of spec.booleans ?? []) {
    const value = row[col];
    if (value !== null && value !== 0 && value !== 1) {
      errors.push(`${spec.key}[${index}].${col}：只能是 0 或 1`);
      return null;
    }
  }
  if (spec.key === 'wrongItems' && !['active', 'mastered', 'dismissed'].includes(String(row.status))) {
    errors.push(`${spec.key}[${index}].status：必须是 active/mastered/dismissed`);
    return null;
  }
  return row;
}

export function validateBackup(input: unknown): { ok: true; data: BackupFile } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  if (!input || typeof input !== 'object') return { ok: false, errors: ['备份内容不是对象'] };
  const obj = input as Record<string, unknown>;
  if (obj.format !== BACKUP_FORMAT) errors.push(`format 必须为 ${BACKUP_FORMAT}`);
  if (typeof obj.version !== 'number' || obj.version < 1 || obj.version > BACKUP_VERSION) {
    errors.push(`version 不受支持（当前支持 ${BACKUP_VERSION}）`);
  }
  const data = obj.data;
  if (!data || typeof data !== 'object') errors.push('缺少 data 对象');
  if (errors.length) return { ok: false, errors };
  const payload = data as Record<string, unknown>;
  const normalized = {} as BackupFile['data'];
  for (const spec of TABLES) {
    const raw = payload[spec.key];
    if (raw === undefined) { normalized[spec.key] = []; continue; }
    if (!Array.isArray(raw)) { errors.push(`${spec.key} 必须是数组`); continue; }
    normalized[spec.key] = [];
    raw.forEach((row, i) => {
      const checked = validateRow(row, spec, i, errors);
      if (checked) normalized[spec.key].push(checked);
    });
  }
  if (errors.length) return { ok: false, errors: errors.slice(0, 12) };
  return {
    ok: true,
    data: {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
      app: typeof obj.app === 'string' ? obj.app : '',
      data: normalized,
      settings: (obj.settings && typeof obj.settings === 'object' ? obj.settings : {}) as Record<string, unknown>,
    },
  };
}

export function importBackup(db: DB, raw: unknown, now: Date = new Date()): {
  imported: Record<string, number>;
  skipped: number;
} {
  const result = validateBackup(raw);
  if (!result.ok) throw new HttpError(400, `备份文件校验失败：${result.errors.join('；')}`, 'invalid_backup');
  const { data, settings } = result.data;

  const knownQuestions = new Set(
    (db.prepare(`SELECT id FROM questions`).all() as unknown as { id: string }[]).map((r) => r.id),
  );
  const knownKps = new Set(
    (db.prepare(`SELECT id FROM knowledge_points`).all() as unknown as { id: string }[]).map((r) => r.id),
  );
  const knownChapters = new Set(
    (db.prepare(`SELECT id FROM chapters`).all() as unknown as { id: string }[]).map((r) => r.id),
  );

  let skipped = 0;
  const imported: Record<string, number> = {};

  tx(db, () => {
    for (const spec of TABLES) db.prepare(`DELETE FROM ${spec.table}`).run();
    for (const spec of TABLES) {
      const rows = data[spec.key];
      const stmt = db.prepare(
        `INSERT INTO ${spec.table} (${spec.columns.join(', ')}) VALUES (${spec.columns.map(() => '?').join(', ')})`,
      );
      let n = 0;
      for (const row of rows) {
        // 容错：引用了当前题库中不存在的题目/知识点时跳过，并统计数量
        if (spec.key === 'attempts' && !knownQuestions.has(String(row.question_id))) { skipped++; continue; }
        if (spec.key === 'wrongItems' && (!knownQuestions.has(String(row.question_id)) || !knownKps.has(String(row.kp_id)))) {
          skipped++; continue;
        }
        if (spec.key === 'favorites' && !knownQuestions.has(String(row.question_id))) { skipped++; continue; }
        if (spec.key === 'kpVisits' && !knownKps.has(String(row.kp_id))) { skipped++; continue; }
        if (spec.key === 'reviews' && !knownQuestions.has(String(row.question_id))) { skipped++; continue; }
        if ((spec.key === 'chapterTests') && !knownChapters.has(String(row.chapter_id))) { skipped++; continue; }
        try {
          stmt.run(...spec.columns.map((c) => (row[c] === undefined ? null : row[c] as string | number | null)));
          n += 1;
        } catch {
          skipped += 1;
        }
      }
      imported[spec.key] = n;
    }

    // 同步知识点访问记录表（visits 内 first/last 必须存在）
    if (settings && typeof settings === 'object') {
      const s = settings as Record<string, unknown>;
      const current = getSettings(db);
      const daily = s.dailyMinutes as Record<string, number> | undefined;
      const next = {
        ...current,
        dailyMinutes: daily && typeof daily === 'object'
          ? {
            grammar: clampMinutes(daily.grammar, current.dailyMinutes.grammar),
            practice: clampMinutes(daily.practice, current.dailyMinutes.practice),
            review: clampMinutes(daily.review, current.dailyMinutes.review),
            reading: clampMinutes(daily.reading, current.dailyMinutes.reading),
          }
          : current.dailyMinutes,
        examDate: typeof s.examDate === 'string' ? s.examDate : current.examDate,
        startDate: typeof s.startDate === 'string' ? s.startDate : current.startDate,
        dailyNewKps: typeof s.dailyNewKps === 'number' ? Math.max(1, Math.min(10, Math.round(s.dailyNewKps))) : current.dailyNewKps,
        updatedAt: now.toISOString(),
      };
      db.prepare(`INSERT INTO settings(key, value) VALUES ('app', ?)
                  ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(JSON.stringify(next));
    }
  });

  return { imported, skipped };
}

function clampMinutes(v: unknown, fallback: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(5, Math.min(180, Math.round(n)));
}

export function resetProgress(db: DB): void {
  tx(db, () => {
    for (const table of ['attempts', 'wrong_items', 'reviews', 'favorites', 'daily_stats', 'chapter_tests', 'kp_visits']) {
      db.prepare(`DELETE FROM ${table}`).run();
    }
  });
}

export function exportFileName(now: Date = new Date()): string {
  return `gd-english-backup-${dayKey(now)}.json`;
}
