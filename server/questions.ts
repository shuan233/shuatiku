import type {
  Difficulty, ErrorType, GradedQuestion, Option, PracticeMode, PublicQuestion,
} from '../shared/types.ts';
import type { DB } from './db.ts';
import type { Snapshot } from './state.ts';

export interface QuestionRow {
  id: string;
  chapter_id: string;
  kp_id: string;
  type: 'single';
  stem: string;
  options_json: string;
  answer: 'A' | 'B' | 'C' | 'D';
  explanation: string;
  difficulty: Difficulty;
  error_types_json: string;
  source: string;
  pattern: string;
  role: 'quick' | 'practice';
  seq: number;
}

export function parseOptions(row: { options_json: string }): Option[] {
  try {
    const parsed = JSON.parse(row.options_json) as Option[];
    return parsed.filter((o) => o && typeof o.key === 'string' && typeof o.text === 'string');
  } catch {
    return [];
  }
}

export function parseErrorTypes(row: { error_types_json: string }): ErrorType[] {
  try {
    const parsed = JSON.parse(row.error_types_json) as ErrorType[];
    return Array.isArray(parsed) && parsed.length ? parsed : ['other'];
  } catch {
    return ['other'];
  }
}

export function toPublic(row: QuestionRow, favorites: Set<string>): PublicQuestion {
  return {
    id: row.id,
    chapterId: row.chapter_id,
    kpId: row.kp_id,
    type: 'single',
    stem: row.stem,
    options: parseOptions(row),
    difficulty: row.difficulty,
    pattern: row.pattern,
    source: row.source,
    favorited: favorites.has(row.id),
  };
}

export function toGraded(row: QuestionRow, favorites: Set<string>): GradedQuestion {
  return {
    ...toPublic(row, favorites),
    answer: row.answer,
    explanation: row.explanation,
    errorTypes: parseErrorTypes(row),
  };
}

export function getQuestionRow(db: DB, id: string): QuestionRow | null {
  const row = db.prepare(`SELECT * FROM questions WHERE id = ?`).get(id) as unknown as QuestionRow | undefined;
  return row ?? null;
}

export function getQuestionRows(db: DB, ids: string[]): QuestionRow[] {
  if (!ids.length) return [];
  const placeholders = ids.map(() => '?').join(',');
  const rows = db.prepare(`SELECT * FROM questions WHERE id IN (${placeholders})`).all(...ids) as unknown as QuestionRow[];
  const byId = new Map(rows.map((r) => [r.id, r]));
  return ids.map((id) => byId.get(id)).filter((r): r is QuestionRow => Boolean(r));
}

function shuffle<T>(arr: T[]): T[] {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** 贪心重排：避免相邻题目来自同一知识点；单知识点时避免连续同一句式。 */
export function interleave(rows: QuestionRow[]): QuestionRow[] {
  const remaining = rows.slice();
  const out: QuestionRow[] = [];
  let lastKp = '';
  let lastPattern = '';
  while (remaining.length) {
    let pickIdx = remaining.findIndex((r) => r.kp_id !== lastKp && r.pattern !== lastPattern);
    if (pickIdx === -1) pickIdx = remaining.findIndex((r) => r.kp_id !== lastKp);
    if (pickIdx === -1) pickIdx = remaining.findIndex((r) => r.pattern !== lastPattern);
    if (pickIdx === -1) pickIdx = 0;
    const [row] = remaining.splice(pickIdx, 1);
    out.push(row);
    lastKp = row.kp_id;
    lastPattern = row.pattern;
  }
  return out;
}

interface SelectOptions {
  mode: PracticeMode;
  chapterId?: string;
  kpId?: string;
  count?: number;
  excludeIds?: string[];
  freshDays?: number;
}

const RECENT_ATTEMPT_DAYS = 2;

/** 取最近 N 天做过的题，用于「优先出新题」而不是硬性排除。 */
function recentlyAttempted(db: DB, sinceDays: number): Set<string> {
  const since = new Date(Date.now() - sinceDays * 86400000).toISOString();
  const rows = db.prepare(`SELECT DISTINCT question_id FROM attempts WHERE created_at >= ?`)
    .all(since) as unknown as { question_id: string }[];
  return new Set(rows.map((r) => r.question_id));
}

function preferFresh(rows: QuestionRow[], recent: Set<string>): QuestionRow[] {
  const fresh = rows.filter((r) => !recent.has(r.id));
  const stale = rows.filter((r) => recent.has(r.id));
  return [...shuffle(fresh), ...shuffle(stale)];
}

function filterRows(snapshot: Snapshot, db: DB, opts: SelectOptions): QuestionRow[] {
  const { mode, chapterId, kpId } = opts;
  let sql = `SELECT * FROM questions WHERE 1=1`;
  const params: (string | number)[] = [];
  if (kpId) { sql += ` AND kp_id = ?`; params.push(kpId); }
  if (chapterId) { sql += ` AND chapter_id = ?`; params.push(chapterId); }
  sql += ` ORDER BY id`;
  let rows = db.prepare(sql).all(...params) as unknown as QuestionRow[];

  if (mode === 'lesson_quick') rows = rows.filter((r) => r.role === 'quick');
  if (mode === 'lesson_practice') rows = rows.filter((r) => r.role === 'practice');

  if (mode === 'weak') {
    const weakKps = new Set(
      snapshot.kpProgress
        .filter((k) => k.status === 'review' || (k.status === 'learning' && k.attempts > 0) || k.status === 'initial')
        .sort((a, b) => a.mastery - b.mastery)
        .slice(0, 8)
        .map((k) => k.kpId),
    );
    if (weakKps.size) rows = rows.filter((r) => weakKps.has(r.kp_id));
    // 连续答错 3 次以上的原题不再反复出现，改用同知识点的其他题
    const burned = new Set(
      (db.prepare(`SELECT question_id FROM wrong_items WHERE status = 'active' AND consecutive_wrong >= 3`)
        .all() as unknown as { question_id: string }[]).map((r) => r.question_id),
    );
    const withoutBurned = rows.filter((r) => !burned.has(r.id));
    if (withoutBurned.length >= 5) rows = withoutBurned;
  }

  if (mode === 'test' || mode === 'mock') {
    return rows;
  }
  return rows;
}

function stratified(rows: QuestionRow[], count: number): QuestionRow[] {
  const buckets: Record<Difficulty, QuestionRow[]> = {
    easy: rows.filter((r) => r.difficulty === 'easy'),
    medium: rows.filter((r) => r.difficulty === 'medium'),
    hard: rows.filter((r) => r.difficulty === 'hard'),
  };
  const ratio: Record<Difficulty, number> = { easy: 0.4, medium: 0.4, hard: 0.2 };
  const picked: QuestionRow[] = [];
  for (const key of ['easy', 'medium', 'hard'] as Difficulty[]) {
    const need = Math.round(count * ratio[key]);
    picked.push(...shuffle(buckets[key]).slice(0, need));
  }
  const pickedIds = new Set(picked.map((p) => p.id));
  const rest = shuffle(rows.filter((r) => !pickedIds.has(r.id)));
  while (picked.length < count && rest.length) picked.push(rest.pop()!);
  return picked.slice(0, count);
}

/**
 * 组题入口。保证：不重复、尽量不出近期做过的题、避免连续同知识点/同句式。
 */
export function selectQuestions(db: DB, snapshot: Snapshot, opts: SelectOptions): QuestionRow[] {
  const count = Math.max(1, Math.min(60, opts.count ?? 10));
  const exclude = new Set(opts.excludeIds ?? []);
  const recent = recentlyAttempted(db, opts.freshDays ?? RECENT_ATTEMPT_DAYS);
  let rows = filterRows(snapshot, db, opts).filter((r) => !exclude.has(r.id));

  if (opts.mode === 'test' || opts.mode === 'mock') {
    // 测试卷固定难度结构，且优先覆盖不同知识点
    const byKp = new Map<string, QuestionRow[]>();
    for (const r of rows) {
      const list = byKp.get(r.kp_id) ?? [];
      list.push(r);
      byKp.set(r.kp_id, list);
    }
    const kpOrder = shuffle([...byKp.keys()]);
    const spread: QuestionRow[] = [];
    let guard = 0;
    while (spread.length < rows.length && guard < 5000) {
      guard += 1;
      let added = false;
      for (const kp of kpOrder) {
        const list = byKp.get(kp) ?? [];
        if (list.length) {
          spread.push(list.shift()!);
          added = true;
          if (spread.length >= count * 2) break;
        }
      }
      if (!added) break;
    }
    const pool = spread.length >= count ? spread : rows;
    return interleave(stratified(pool, count)).slice(0, count);
  }

  const ordered = opts.mode === 'daily' ? preferFresh(rows, recent) : preferFresh(rows, recent);
  return interleave(ordered.slice(0, count));
}

/** 章节测试题：按章节取题，优先覆盖多个知识点与难度。 */
export function selectChapterTest(db: DB, snapshot: Snapshot, chapterId: string, count = 10): QuestionRow[] {
  return selectQuestions(db, snapshot, { mode: 'test', chapterId, count });
}
