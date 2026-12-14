import { ERROR_TYPE_META, dayKey, lastNDays } from '../../shared/domain.ts';
import type { ErrorType, ReviewSessionData, WrongItem, WrongbookData, WrongStatus } from '../../shared/types.ts';
import type { DB } from '../db.ts';
import type { Snapshot } from '../state.ts';
import { HttpError } from '../http.ts';
import { mapWrongItems } from './attempts.ts';

export interface WrongFilters {
  chapterId?: string;
  kpId?: string;
  errorType?: string;
  minWrong?: number;
  status?: string;
  due?: string;
  reviewed?: string;
  sort?: string;
  search?: string;
}

const STATUS_VALUES = new Set(['active', 'mastered', 'dismissed', 'all']);

export function buildWrongbook(db: DB, snap: Snapshot, filters: WrongFilters): WrongbookData {
  const nowIso = snap.now.toISOString();
  const where: string[] = [];
  const params: (string | number)[] = [];

  const status = STATUS_VALUES.has(filters.status ?? '') ? String(filters.status) : 'active';
  if (status !== 'all') { where.push('w.status = ?'); params.push(status); }
  if (filters.chapterId) { where.push('w.chapter_id = ?'); params.push(filters.chapterId); }
  if (filters.kpId) { where.push('w.kp_id = ?'); params.push(filters.kpId); }
  if (filters.errorType) { where.push('w.error_type = ?'); params.push(filters.errorType); }
  if (filters.minWrong) { where.push('w.wrong_count >= ?'); params.push(Number(filters.minWrong)); }
  if (filters.due === 'due') { where.push(`w.status = 'active' AND w.next_review_at <= ?`); params.push(nowIso); }
  if (filters.due === 'today') {
    where.push(`w.status = 'active' AND w.next_review_at <= ?`);
    params.push(new Date(`${snap.today}T23:59:59+08:00`).toISOString());
  }
  if (filters.due === 'overdue') {
    where.push(`w.status = 'active' AND w.next_review_at <= ?`);
    params.push(new Date(`${snap.today}T00:00:00+08:00`).toISOString());
  }
  if (filters.reviewed === 'never') where.push('w.review_count = 0');
  if (filters.reviewed === 'reviewed') where.push('w.review_count > 0');
  if (filters.search) {
    where.push(`(q.stem LIKE ? OR k.title LIKE ?)`);
    const like = `%${String(filters.search).slice(0, 60)}%`;
    params.push(like, like);
  }

  const orderBy = (() => {
    switch (filters.sort) {
      case 'lastWrong': return 'w.last_wrong_at DESC';
      case 'wrongCount': return 'w.wrong_count DESC, w.last_wrong_at DESC';
      case 'next': return 'w.next_review_at ASC';
      case 'newest': return 'w.first_wrong_at DESC';
      default: return `w.status = 'active' DESC, w.next_review_at ASC, w.last_wrong_at DESC`;
    }
  })();

  const sql = `SELECT w.id FROM wrong_items w
    JOIN questions q ON q.id = w.question_id
    LEFT JOIN knowledge_points k ON k.id = w.kp_id
    ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY ${orderBy}`;
  const idRows = db.prepare(sql).all(...params) as unknown as { id: number }[];
  const items = mapWrongItems(db, snap, idRows.map((r) => r.id));
  const order = new Map(idRows.map((r, i) => [r.id, i]));
  items.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));

  const all = mapWrongItems(db, snap);
  const stats = {
    total: all.length,
    active: all.filter((i) => i.status === 'active').length,
    due: all.filter((i) => i.due).length,
    mastered: all.filter((i) => i.status === 'mastered').length,
    dismissed: all.filter((i) => i.status === 'dismissed').length,
    todayNew: snap.days.get(snap.today)?.new_wrong ?? 0,
    todayReviewed: snap.days.get(snap.today)?.reviews ?? 0,
    reviewAccuracy: (() => {
      const row = db.prepare(`SELECT COUNT(*) AS n, SUM(correct) AS c FROM reviews`).get() as unknown as { n: number; c: number | null };
      return row && row.n > 0 ? (row.c ?? 0) / row.n : null;
    })(),
    totalWrongAttempts: all.reduce((s, i) => s + i.wrongCount, 0),
  };

  const chapterCounts = new Map<string, number>();
  const kpCounts = new Map<string, number>();
  const errorCounts = new Map<string, number>();
  for (const item of all) {
    if (item.status !== 'active') continue;
    chapterCounts.set(item.chapterId, (chapterCounts.get(item.chapterId) ?? 0) + 1);
    kpCounts.set(item.kpId, (kpCounts.get(item.kpId) ?? 0) + 1);
    errorCounts.set(item.errorType, (errorCounts.get(item.errorType) ?? 0) + 1);
  }
  const facets = {
    chapters: [...chapterCounts.entries()]
      .map(([id, count]) => ({ id, title: snap.chapterById.get(id)?.title ?? id, count }))
      .sort((a, b) => b.count - a.count),
    kps: [...kpCounts.entries()]
      .map(([id, count]) => {
        const kp = snap.kpById.get(id);
        return {
          id,
          title: kp?.title ?? id,
          chapterId: kp?.chapter_id ?? '',
          chapterTitle: snap.chapterById.get(kp?.chapter_id ?? '')?.title ?? '',
          count,
        };
      })
      .sort((a, b) => b.count - a.count),
    errorTypes: [...errorCounts.entries()]
      .map(([type, count]) => ({ type: type as ErrorType, label: ERROR_TYPE_META[type as ErrorType]?.label ?? '其他', count }))
      .sort((a, b) => b.count - a.count),
  };

  const days = lastNDays(14, snap.today);
  const reviewTrend = days.map((day) => {
    const row = snap.days.get(day);
    return {
      day,
      newWrong: row?.new_wrong ?? 0,
      reviewed: row?.reviews ?? 0,
      reviewCorrect: row?.review_correct ?? 0,
    };
  });

  const weakPoints = snap.kpProgress
    .filter((k) => k.status === 'review' || (k.wrongCount > 0 && k.mastery < 50))
    .sort((a, b) => b.wrongCount - a.wrongCount || a.mastery - b.mastery)
    .slice(0, 6)
    .map((k) => ({
      kpId: k.kpId,
      title: k.title,
      chapterId: k.chapterId,
      chapterTitle: snap.chapterById.get(k.chapterId)?.title ?? '',
      mastery: k.mastery,
      wrongCount: k.wrongCount,
      status: k.status,
    }));

  return { stats, items, total: items.length, facets, weakPoints, reviewTrend };
}

export function updateWrongItem(
  db: DB,
  id: number,
  patch: { note?: string; favorite?: boolean; status?: WrongStatus; confirm?: boolean },
  now: Date = new Date(),
): { item: WrongItem } {
  const row = db.prepare(`SELECT id, question_id, status FROM wrong_items WHERE id = ?`).get(id) as unknown as
    { id: number; question_id: string; status: string } | undefined;
  if (!row) throw new HttpError(404, '错题记录不存在');
  const nowIso = now.toISOString();

  if (typeof patch.note === 'string') {
    const note = patch.note.trim().slice(0, 500);
    db.prepare(`UPDATE wrong_items SET note = ? WHERE id = ?`).run(note, id);
  }
  if (typeof patch.favorite === 'boolean') {
    if (patch.favorite) {
      db.prepare(`INSERT INTO favorites(question_id, created_at) VALUES (?, ?)
                  ON CONFLICT(question_id) DO NOTHING`).run(row.question_id, nowIso);
    } else {
      db.prepare(`DELETE FROM favorites WHERE question_id = ?`).run(row.question_id);
    }
  }
  if (patch.status) {
    if (patch.status === 'mastered') {
      if (!patch.confirm) throw new HttpError(400, '标记已掌握需要确认：历史错误记录会保留，但不再进入复习计划');
      db.prepare(`UPDATE wrong_items SET status = 'mastered', mastered_at = ?, dismissed_at = NULL WHERE id = ?`)
        .run(nowIso, id);
    } else if (patch.status === 'dismissed') {
      if (!patch.confirm) throw new HttpError(400, '取消错题需要确认');
      db.prepare(`UPDATE wrong_items SET status = 'dismissed', dismissed_at = ?, mastered_at = NULL WHERE id = ?`)
        .run(nowIso, id);
    } else if (patch.status === 'active') {
      db.prepare(`UPDATE wrong_items SET status = 'active', mastered_at = NULL, dismissed_at = NULL,
          consecutive_wrong = 0, box = 0, next_review_at = ? WHERE id = ?`)
        .run(nowIso, id);
    } else {
      throw new HttpError(400, '无效的状态');
    }
  }

  const snapNow = { now } as Snapshot;
  const item = mapWrongItems(db, snapNow, [id])[0];
  if (!item) throw new HttpError(404, '错题记录不存在');
  return { item };
}

export function toggleFavorite(db: DB, questionId: string, now: Date = new Date()): { favorited: boolean } {
  const q = db.prepare(`SELECT id FROM questions WHERE id = ?`).get(questionId) as unknown as { id: string } | undefined;
  if (!q) throw new HttpError(404, '题目不存在');
  const existing = db.prepare(`SELECT question_id FROM favorites WHERE question_id = ?`)
    .get(questionId) as unknown as { question_id: string } | undefined;
  if (existing) {
    db.prepare(`DELETE FROM favorites WHERE question_id = ?`).run(questionId);
    return { favorited: false };
  }
  db.prepare(`INSERT INTO favorites(question_id, created_at) VALUES (?, ?)`).run(questionId, now.toISOString());
  return { favorited: true };
}

export function buildReviewSession(db: DB, snap: Snapshot, limit = 20): ReviewSessionData {
  const nowIso = snap.now.toISOString();
  const dueRows = db.prepare(`SELECT id FROM wrong_items WHERE status = 'active' AND next_review_at <= ?
    ORDER BY next_review_at ASC LIMIT ?`).all(nowIso, Math.min(50, limit)) as unknown as { id: number }[];
  const items = mapWrongItems(db, snap, dueRows.map((r) => r.id));
  const dueCountRow = db.prepare(`SELECT COUNT(*) AS n FROM wrong_items WHERE status = 'active' AND next_review_at <= ?`)
    .get(nowIso) as unknown as { n: number };
  const upcomingRows = db.prepare(`SELECT next_review_at FROM wrong_items WHERE status = 'active' AND next_review_at > ?
    ORDER BY next_review_at ASC`).all(nowIso) as unknown as { next_review_at: string }[];
  const upcomingMap = new Map<string, number>();
  for (const row of upcomingRows) {
    const day = dayKey(row.next_review_at);
    upcomingMap.set(day, (upcomingMap.get(day) ?? 0) + 1);
  }
  const upcoming = [...upcomingMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(0, 7)
    .map(([day, count]) => ({ day, count }));

  return {
    dueCount: Number(dueCountRow?.n ?? 0),
    items,
    intervals: [1, 3, 7, 14, 30],
    upcoming,
  };
}

export function wrongItemStatusLabel(status: WrongStatus): string {
  return { active: '待复习', mastered: '已掌握', dismissed: '已取消' }[status];
}
