import { dayKey, nextReviewTime, WEAKNESS_TRIGGER } from '../../shared/domain.ts';
import type {
  AttemptResult, ErrorType, KpStateBrief, PracticeMode, ReviewResult, WrongItem,
} from '../../shared/types.ts';
import { touchDaily, tx } from '../db.ts';
import type { DB } from '../db.ts';
import {
  getQuestionRow, parseErrorTypes, parseOptions, toGraded,
} from '../questions.ts';
import { buildSnapshot } from '../state.ts';
import type { Snapshot } from '../state.ts';
import { HttpError } from '../http.ts';

const VALID_SELECTIONS = new Set(['A', 'B', 'C', 'D']);

export function normalizeSelection(input: unknown): string {
  const value = String(input ?? '').trim().toUpperCase();
  if (!VALID_SELECTIONS.has(value)) throw new HttpError(400, '请选择一个有效选项（A/B/C/D）');
  return value;
}

function kpBrief(snap: Snapshot, kpId: string, previousStatus?: string): KpStateBrief & {
  statusChanged: boolean; previousStatus: string | null;
} {
  const kp = snap.kpProgressById.get(kpId);
  const chapter = kp ? snap.chapterById.get(kp.chapterId) : undefined;
  if (!kp) {
    return {
      kpId, title: kpId, chapterId: '', status: 'not_started', mastery: 0, accuracy: null,
      attempts: 0, correct: 0, statusChanged: false, previousStatus: previousStatus ?? null,
    };
  }
  return {
    kpId: kp.kpId,
    title: kp.title,
    chapterId: kp.chapterId,
    chapterTitle: chapter?.title ?? '',
    status: kp.status,
    mastery: kp.mastery,
    accuracy: kp.accuracy,
    attempts: kp.attempts,
    correct: kp.correct,
    statusChanged: previousStatus ? previousStatus !== kp.status : false,
    previousStatus: previousStatus ?? null,
  };
}

function upsertWrongOnError(
  db: DB,
  args: {
    questionId: string; chapterId: string; kpId: string; selected: string; answer: string;
    errorType: ErrorType; now: Date;
  },
): { created: boolean; itemId: number; consecutiveWrong: number; nextReviewAt: string; wrongCount: number } {
  const nowIso = args.now.toISOString();
  const existing = db.prepare(`SELECT * FROM wrong_items WHERE question_id = ?`)
    .get(args.questionId) as unknown as {
      id: number; wrong_count: number; consecutive_wrong: number; status: string;
    } | undefined;
  const nextReviewAt = nextReviewTime(1, args.now);

  if (!existing) {
    const info = db.prepare(`INSERT INTO wrong_items(question_id, user_answer, correct_answer, chapter_id, kp_id,
        error_type, wrong_count, consecutive_wrong, box, first_wrong_at, last_wrong_at, next_review_at, status)
      VALUES (?, ?, ?, ?, ?, ?, 1, 1, 0, ?, ?, ?, 'active')`)
      .run(args.questionId, args.selected, args.answer, args.chapterId, args.kpId, args.errorType,
        nowIso, nowIso, nextReviewAt);
    return {
      created: true,
      itemId: Number(info.lastInsertRowid),
      consecutiveWrong: 1,
      nextReviewAt,
      wrongCount: 1,
    };
  }

  const consecutive = existing.consecutive_wrong + 1;
  db.prepare(`UPDATE wrong_items SET user_answer = ?, correct_answer = ?, error_type = ?,
      wrong_count = wrong_count + 1, consecutive_wrong = ?, correct_streak = 0, box = 0,
      last_wrong_at = ?, next_review_at = ?, status = 'active', mastered_at = NULL
    WHERE id = ?`)
    .run(args.selected, args.answer, args.errorType, consecutive, nowIso, nextReviewAt, existing.id);
  return {
    created: false,
    itemId: existing.id,
    consecutiveWrong: consecutive,
    nextReviewAt,
    wrongCount: existing.wrong_count + 1,
  };
}

/**
 * 提交一次单选作答：确定性批改 → 记录历史 → 更新错题本 → 重算掌握度。
 * 这是所有刷题入口（课程、章节、随机、每日、错题）共用的唯一通道。
 */
export function recordAttempt(
  db: DB,
  input: { questionId: string; selected: string; mode: PracticeMode; elapsedMs?: number },
  now: Date = new Date(),
): AttemptResult {
  const row = getQuestionRow(db, input.questionId);
  if (!row) throw new HttpError(404, '题目不存在或已下架');
  const selected = normalizeSelection(input.selected);
  const correct = selected === row.answer;
  const errorTypes = parseErrorTypes(row);
  const primaryError = errorTypes[0] ?? 'other';
  const elapsed = Math.max(0, Math.min(3600000, Math.round(Number(input.elapsedMs) || 0)));
  const createdAt = now.toISOString();
  const day = dayKey(now);
  const before = buildSnapshot(db, now);

  let wrongInfo = { created: false, itemId: null as number | null, consecutiveWrong: 0, nextReviewAt: null as string | null, wrongCount: 0 };
  let weaknessTriggered = false;

  tx(db, () => {
    db.prepare(`INSERT INTO attempts(question_id, kp_id, chapter_id, selected, correct, mode, error_type, elapsed_ms, created_at, day)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(row.id, row.kp_id, row.chapter_id, selected, correct ? 1 : 0, input.mode, correct ? null : primaryError,
        elapsed, createdAt, day);
    touchDaily(db, day, { attempts: 1, correct: correct ? 1 : 0 });

    if (!correct) {
      const info = upsertWrongOnError(db, {
        questionId: row.id,
        chapterId: row.chapter_id,
        kpId: row.kp_id,
        selected,
        answer: row.answer,
        errorType: primaryError,
        now,
      });
      wrongInfo = info;
      if (info.created) touchDaily(db, day, { newWrong: 1 });
      if (info.consecutiveWrong >= WEAKNESS_TRIGGER) weaknessTriggered = true;
    }
  });

  const after = buildSnapshot(db, now);
  const kp = kpBrief(after, row.kp_id, before.kpProgressById.get(row.kp_id)?.status);
  const favorites = after.favorites;

  return {
    correct,
    selected,
    answer: row.answer,
    explanation: row.explanation,
    question: toGraded(row, favorites),
    kp,
    wrong: {
      opened: !correct,
      itemId: wrongInfo.itemId,
      consecutiveWrong: wrongInfo.consecutiveWrong,
      wrongCount: wrongInfo.wrongCount,
      weaknessTriggered,
      nextReviewAt: wrongInfo.nextReviewAt,
    },
    stats: after.stats,
  };
}

/** 错题复习作答：更新复习次数、错误次数、掌握度、下一次复习时间。 */
export function submitReview(
  db: DB,
  wrongItemId: number,
  selectedInput: string,
  now: Date = new Date(),
): ReviewResult {
  const item = db.prepare(`SELECT * FROM wrong_items WHERE id = ?`).get(wrongItemId) as unknown as {
    id: number; question_id: string; chapter_id: string; kp_id: string; consecutive_wrong: number;
    wrong_count: number; review_count: number; correct_streak: number; box: number; status: string;
  } | undefined;
  if (!item) throw new HttpError(404, '错题记录不存在');
  const row = getQuestionRow(db, item.question_id);
  if (!row) throw new HttpError(404, '原题已不在题库中');
  const selected = normalizeSelection(selectedInput);
  const correct = selected === row.answer;
  const created = now.toISOString();
  const day = dayKey(now);
  const before = buildSnapshot(db, now);
  const errorTypes = parseErrorTypes(row);
  const primaryError = errorTypes[0] ?? 'other';

  let consecutiveWrong = item.consecutive_wrong;
  let nextReviewAt = now.toISOString();
  let correctStreak = item.correct_streak;
  let box = item.box;

  tx(db, () => {
    db.prepare(`INSERT INTO attempts(question_id, kp_id, chapter_id, selected, correct, mode, error_type, elapsed_ms, created_at, day)
      VALUES (?, ?, ?, ?, ?, 'wrong', ?, 0, ?, ?)`)
      .run(row.id, row.kp_id, row.chapter_id, selected, correct ? 1 : 0, correct ? null : primaryError, created, day);
    db.prepare(`INSERT INTO reviews(wrong_id, question_id, selected, correct, created_at, day) VALUES (?, ?, ?, ?, ?, ?)`)
      .run(item.id, row.id, selected, correct ? 1 : 0, created, day);
    touchDaily(db, day, { attempts: 1, correct: correct ? 1 : 0, reviews: 1, reviewCorrect: correct ? 1 : 0 });

    if (correct) {
      correctStreak = item.correct_streak + 1;
      box = Math.min(item.box + 1, 5);
      consecutiveWrong = 0;
      nextReviewAt = nextReviewTime(box, now);
      db.prepare(`UPDATE wrong_items SET review_count = review_count + 1, correct_streak = ?,
          consecutive_wrong = 0, box = ?, last_review_at = ?, last_review_result = 'correct',
          next_review_at = ?, user_answer = ?
        WHERE id = ?`)
        .run(correctStreak, box, created, nextReviewAt, selected, item.id);
    } else {
      consecutiveWrong = item.consecutive_wrong + 1;
      correctStreak = 0;
      box = 0;
      nextReviewAt = nextReviewTime(1, now);
      db.prepare(`UPDATE wrong_items SET review_count = review_count + 1, correct_streak = 0,
          consecutive_wrong = ?, box = 0, wrong_count = wrong_count + 1, last_wrong_at = ?,
          last_review_at = ?, last_review_result = 'wrong', next_review_at = ?, user_answer = ?
        WHERE id = ?`)
        .run(consecutiveWrong, created, created, nextReviewAt, selected, item.id);
    }
  });

  const after = buildSnapshot(db, now);
  const kp = kpBrief(after, row.kp_id, before.kpProgressById.get(row.kp_id)?.status);
  const weaknessTriggered = !correct && consecutiveWrong >= WEAKNESS_TRIGGER;

  return {
    correct,
    selected,
    answer: row.answer,
    explanation: row.explanation,
    question: toGraded(row, after.favorites),
    kp,
    item: {
      id: item.id,
      wrongCount: item.wrong_count + (correct ? 0 : 1),
      reviewCount: item.review_count + 1,
      consecutiveWrong,
      correctStreak,
      box,
      nextReviewAt,
      weaknessTriggered,
    },
    weaknessTriggered,
    stats: after.stats,
  };
}

/** 组错题对象（列表、复习会话共用）。 */
export function mapWrongItems(db: DB, snapshot: Snapshot, wrongIds?: number[]): WrongItem[] {
  let rows: unknown[];
  if (wrongIds) {
    if (!wrongIds.length) return [];
    const placeholders = wrongIds.map(() => '?').join(',');
    rows = db.prepare(`SELECT w.*, q.stem, q.options_json, q.answer, q.explanation, q.difficulty,
        q.error_types_json, q.pattern, k.title AS kp_title, c.title AS chapter_title,
        EXISTS(SELECT 1 FROM favorites f WHERE f.question_id = w.question_id) AS favorited
      FROM wrong_items w
      JOIN questions q ON q.id = w.question_id
      LEFT JOIN knowledge_points k ON k.id = w.kp_id
      LEFT JOIN chapters c ON c.id = w.chapter_id
      WHERE w.id IN (${placeholders})`).all(...wrongIds) as unknown[];
  } else {
    rows = db.prepare(`SELECT w.*, q.stem, q.options_json, q.answer, q.explanation, q.difficulty,
        q.error_types_json, q.pattern, k.title AS kp_title, c.title AS chapter_title,
        EXISTS(SELECT 1 FROM favorites f WHERE f.question_id = w.question_id) AS favorited
      FROM wrong_items w
      JOIN questions q ON q.id = w.question_id
      LEFT JOIN knowledge_points k ON k.id = w.kp_id
      LEFT JOIN chapters c ON c.id = w.chapter_id
      ORDER BY w.status = 'active' DESC, w.next_review_at ASC`).all() as unknown[];
  }
  const nowIso = snapshot.now.toISOString();
  return (rows as Record<string, unknown>[]).map((r) => {
    const options = parseOptions({ options_json: String(r.options_json ?? '[]') });
    const errorTypes = parseErrorTypes({ error_types_json: String(r.error_types_json ?? '[]') });
    return {
      id: Number(r.id),
      questionId: String(r.question_id),
      stem: String(r.stem ?? ''),
      options,
      answer: String(r.answer ?? ''),
      userAnswer: String(r.user_answer ?? ''),
      explanation: String(r.explanation ?? ''),
      chapterId: String(r.chapter_id ?? ''),
      chapterTitle: String(r.chapter_title ?? ''),
      kpId: String(r.kp_id ?? ''),
      kpTitle: String(r.kp_title ?? ''),
      errorType: String(r.error_type ?? 'other') as ErrorType,
      errorTypes,
      difficulty: String(r.difficulty ?? 'medium') as WrongItem['difficulty'],
      wrongCount: Number(r.wrong_count ?? 0),
      reviewCount: Number(r.review_count ?? 0),
      consecutiveWrong: Number(r.consecutive_wrong ?? 0),
      correctStreak: Number(r.correct_streak ?? 0),
      box: Number(r.box ?? 0),
      firstWrongAt: String(r.first_wrong_at ?? ''),
      lastWrongAt: String(r.last_wrong_at ?? ''),
      lastReviewAt: r.last_review_at ? String(r.last_review_at) : null,
      lastReviewResult: r.last_review_result ? (String(r.last_review_result) as 'correct' | 'wrong') : null,
      nextReviewAt: String(r.next_review_at ?? ''),
      status: String(r.status ?? 'active') as WrongItem['status'],
      note: String(r.note ?? ''),
      favorited: Boolean(Number(r.favorited ?? 0)),
      due: String(r.status) === 'active' && String(r.next_review_at) <= nowIso,
    };
  });
}
