import {
  ERROR_TYPE_META, STAGE_META, daysBetween, lastNDays,
} from '../../shared/domain.ts';
import type {
  CatalogData, ChapterDetail, ChapterStatus, ChapterSummary, DashboardData, Difficulty, ErrorType,
  KpDetail, KpStatus, OverallProgress, StageId, StageSummary,
} from '../../shared/types.ts';
import type { AppSettings, DB } from '../db.ts';
import { toPublic } from '../questions.ts';
import type { Snapshot } from '../state.ts';
import { mapWrongItems } from './attempts.ts';
import { buildDailyPlan } from './plan.ts';

export function buildStageSummaries(snap: Snapshot): StageSummary[] {
  const out: StageSummary[] = [];
  for (const stageId of [1, 2, 3] as StageId[]) {
    const chapters = snap.chapterSummaries.filter((c) => c.stage === stageId);
    if (!chapters.length) continue;
    const kpCount = chapters.reduce((s, c) => s + c.kpCount, 0);
    const mastered = chapters.reduce((s, c) => s + c.masteredCount, 0);
    const studied = chapters.reduce((s, c) => s + c.studiedCount, 0);
    out.push({
      id: stageId,
      title: STAGE_META[stageId].title,
      subtitle: STAGE_META[stageId].subtitle,
      chapters,
      kpCount,
      masteredCount: mastered,
      studiedCount: studied,
      progress: chapters.length
        ? Math.round(chapters.reduce((s, c) => s + c.progress, 0) / chapters.length)
        : 0,
    });
  }
  return out;
}

export function buildCatalog(snap: Snapshot): CatalogData {
  const stages = buildStageSummaries(snap);
  const nextKp = snap.kpProgress
    .filter((k) => k.status === 'not_started')
    .sort((a, b) => {
      const ca = snap.chapterById.get(a.chapterId)?.seq ?? 99;
      const cb = snap.chapterById.get(b.chapterId)?.seq ?? 99;
      return ca - cb || a.seq - b.seq;
    })[0];
  return {
    stages,
    summary: {
      chapters: snap.chapterSummaries.length,
      kps: snap.kpProgress.length,
      studied: snap.stats.studiedKps,
      mastered: snap.stats.masteredKps,
      review: snap.kpProgress.filter((k) => k.status === 'review').length,
      progress: snap.stats.courseProgress,
      nextKpId: nextKp?.kpId ?? null,
    },
  };
}

export function buildChapterDetail(snap: Snapshot, chapterId: string): ChapterDetail | null {
  const chapter = snap.chapterByIdSummary.get(chapterId);
  if (!chapter) return null;
  return {
    ...chapter,
    knowledgePoints: snap.kpProgress
      .filter((k) => k.chapterId === chapterId)
      .sort((a, b) => a.seq - b.seq),
  };
}

function kpOrder(snap: Snapshot): { kpId: string; title: string; chapterId: string }[] {
  return snap.kps.slice().sort((a, b) => {
    const ca = snap.chapterById.get(a.chapter_id)?.seq ?? 99;
    const cb = snap.chapterById.get(b.chapter_id)?.seq ?? 99;
    return ca - cb || a.seq - b.seq;
  }).map((k) => ({
    kpId: k.id,
    title: k.title,
    chapterId: k.chapter_id,
  }));
}

export function buildKpDetail(db: DB, snap: Snapshot, kpId: string): KpDetail | null {
  const kpRow = snap.kpById.get(kpId);
  const progress = snap.kpProgressById.get(kpId);
  const chapter = kpRow ? snap.chapterByIdSummary.get(kpRow.chapter_id) : undefined;
  if (!kpRow || !progress || !chapter) return null;
  let content;
  try {
    content = JSON.parse(kpRow.content_json);
  } catch {
    content = { core: [], structure: [], usage: [], changes: [], pitfalls: [], examples: [], contrast: [] };
  }
  const quickRows = db.prepare(`SELECT * FROM questions WHERE kp_id = ? AND role = 'quick' ORDER BY seq`)
    .all(kpId) as unknown as Parameters<typeof toPublic>[0][];
  const practice = db.prepare(`SELECT COUNT(*) AS n FROM questions WHERE kp_id = ? AND role = 'practice'`)
    .get(kpId) as unknown as { n: number };
  const order = kpOrder(snap);
  const idx = order.findIndex((k) => k.kpId === kpId);
  const wrongIds = db.prepare(`SELECT id FROM wrong_items WHERE kp_id = ? AND status = 'active'
    ORDER BY next_review_at ASC LIMIT 4`).all(kpId) as unknown as { id: number }[];
  const nowIso = snap.now.toISOString();
  const relatedWrong = wrongIds.map((w) => {
    const item = mapWrongItems(db, snap, [w.id])[0];
    return item ? {
      id: item.id,
      stem: item.stem,
      wrongCount: item.wrongCount,
      nextReviewAt: item.nextReviewAt,
      due: item.nextReviewAt <= nowIso,
    } : null;
  }).filter((x): x is NonNullable<typeof x> => Boolean(x));

  return {
    kp: {
      id: kpRow.id,
      title: kpRow.title,
      oneLiner: kpRow.one_liner,
      chapterId: kpRow.chapter_id,
      chapterTitle: chapter.title,
      seq: kpRow.seq,
      content,
      quickCount: Number(kpRow.quick_count),
      practiceCount: Number(practice?.n ?? 0),
      status: progress.status,
      mastery: progress.mastery,
      accuracy: progress.accuracy,
      attempts: progress.attempts,
      correct: progress.correct,
      wrongCount: progress.wrongCount,
      visited: progress.visited,
      lastAttemptAt: progress.lastAttemptAt,
    },
    chapter,
    quickCheck: quickRows.map((r) => toPublic(r, snap.favorites)),
    stage: chapter.stage,
    neighbors: {
      prev: idx > 0 ? order[idx - 1] : null,
      next: idx >= 0 && idx < order.length - 1 ? order[idx + 1] : null,
    },
    relatedWrong,
    chapterKps: snap.kpProgress
      .filter((k) => k.chapterId === chapter.id)
      .sort((a, b) => a.seq - b.seq)
      .map((k) => ({ kpId: k.kpId, title: k.title, status: k.status, mastery: k.mastery, seq: k.seq })),
  };
}

export function buildDashboard(db: DB, snap: Snapshot, settings: AppSettings): DashboardData {
  const stages = buildStageSummaries(snap);
  const lastKpId = snap.lastAttemptKpId ?? snap.lastVisitedKpId;
  const lastKp = lastKpId ? snap.kpProgressById.get(lastKpId) : undefined;
  const currentChapter = lastKp
    ? snap.chapterByIdSummary.get(lastKp.chapterId)
    : snap.chapterSummaries.find((c) => c.status !== 'not_started') ?? snap.chapterSummaries[0];
  const currentStage = currentChapter
    ? stages.find((s) => s.id === currentChapter.stage) ?? stages[0] ?? null
    : stages[0] ?? null;

  const orderIds = snap.kpProgress
    .slice()
    .sort((a, b) => {
      const ca = snap.chapterById.get(a.chapterId)?.seq ?? 99;
      const cb = snap.chapterById.get(b.chapterId)?.seq ?? 99;
      return ca - cb || a.seq - b.seq;
    });
  const nextKp = orderIds.find((k) => k.status === 'not_started')
    ?? orderIds.find((k) => k.status === 'review')
    ?? orderIds.find((k) => k.status === 'learning');
  const nextLesson = nextKp
    ? {
      kpId: nextKp.kpId,
      title: nextKp.title,
      chapterId: nextKp.chapterId,
      chapterTitle: snap.chapterById.get(nextKp.chapterId)?.title ?? '',
      stage: snap.chapterById.get(nextKp.chapterId)?.stage ?? 1,
    }
    : null;
  const continueKp = lastKp && lastKp.status !== 'mastered' ? lastKp : nextKp;
  const continueLesson = continueKp
    ? {
      kpId: continueKp.kpId,
      title: continueKp.title,
      chapterId: continueKp.chapterId,
      chapterTitle: snap.chapterById.get(continueKp.chapterId)?.title ?? '',
    }
    : null;

  const recentWrongIds = db.prepare(`SELECT id FROM wrong_items WHERE status = 'active'
    ORDER BY last_wrong_at DESC LIMIT 4`).all() as unknown as { id: number }[];
  const recentWrong = mapWrongItems(db, snap, recentWrongIds.map((r) => r.id))
    .map((w) => ({
      id: w.id,
      stem: w.stem,
      kpId: w.kpId,
      kpTitle: w.kpTitle,
      chapterTitle: w.chapterTitle,
      wrongCount: w.wrongCount,
      lastWrongAt: w.lastWrongAt,
      nextReviewAt: w.nextReviewAt,
      due: w.due,
    }));

  const weakPoints = snap.kpProgress
    .filter((k) => k.status === 'review' || (k.attempts > 0 && k.mastery < 45))
    .sort((a, b) => a.mastery - b.mastery)
    .slice(0, 5)
    .map((k) => ({
      kpId: k.kpId,
      title: k.title,
      chapterId: k.chapterId,
      chapterTitle: snap.chapterById.get(k.chapterId)?.title ?? '',
      mastery: k.mastery,
      wrongCount: k.wrongCount,
      status: k.status,
    }));

  const plan = buildDailyPlan(db, snap, settings);
  return {
    date: snap.today,
    daysToExam: Math.max(0, daysBetween(snap.today, settings.examDate)),
    stats: snap.stats,
    currentStage,
    currentChapter: currentChapter ?? null,
    nextLesson,
    continueLesson,
    plan: {
      blocks: plan.blocks,
      tasks: plan.tasks,
      targetMinutes: plan.targetMinutes,
      plannedMinutes: plan.plannedMinutes,
    },
    trend: snap.trend,
    weakPoints,
    recentWrong,
  };
}

export function buildProgress(db: DB, snap: Snapshot): OverallProgress {
  const stageSummaries = buildStageSummaries(snap);
  const chapterStatusCount: Record<ChapterStatus, number> = {
    not_started: 0, learning: 0, completed: 0, mastered: 0, review: 0,
  };
  for (const c of snap.chapterSummaries) chapterStatusCount[c.status] += 1;
  const kpStatusCount: Record<KpStatus, number> = {
    not_started: 0, learning: 0, initial: 0, mastered: 0, review: 0,
  };
  for (const k of snap.kpProgress) kpStatusCount[k.status] += 1;

  const diffRows = db.prepare(`SELECT q.difficulty AS difficulty, COUNT(*) AS attempts,
      SUM(a.correct) AS correct
    FROM attempts a JOIN questions q ON q.id = a.question_id
    GROUP BY q.difficulty`).all() as unknown as { difficulty: Difficulty; attempts: number; correct: number }[];
  const difficulty = (['easy', 'medium', 'hard'] as Difficulty[]).map((d) => {
    const row = diffRows.find((r) => r.difficulty === d);
    return {
      difficulty: d,
      attempts: row?.attempts ?? 0,
      correct: row?.correct ?? 0,
      accuracy: row && row.attempts > 0 ? row.correct / row.attempts : null,
    };
  });

  const errorRows = db.prepare(`SELECT error_type AS type, COUNT(*) AS count,
      SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active
    FROM wrong_items GROUP BY error_type ORDER BY count DESC`).all() as unknown as
    { type: ErrorType; count: number; active: number }[];
  const errorTypes = errorRows.map((r) => ({
    type: r.type,
    count: r.count,
    active: r.active,
    label: ERROR_TYPE_META[r.type]?.label ?? '其他',
  }));

  const days = lastNDays(14, snap.today);
  const wrongTrend = days.map((day) => {
    const row = snap.days.get(day);
    return {
      day,
      newWrong: row?.new_wrong ?? 0,
      reviewed: row?.reviews ?? 0,
      reviewCorrect: row?.review_correct ?? 0,
    };
  });

  return {
    stats: snap.stats,
    byStage: stageSummaries.map((s) => ({
      id: s.id,
      title: s.title,
      subtitle: s.subtitle,
      chapters: s.chapters.length,
      chaptersDone: s.chapters.filter((c) => c.status === 'mastered' || c.status === 'completed').length,
      kps: s.kpCount,
      mastered: s.masteredCount,
      studied: s.studiedCount,
      accuracy: s.chapters.length
        ? (() => {
          const attempts = s.chapters.reduce((n, c) => n + c.attempts, 0);
          const correct = s.chapters.reduce((n, c) => n + (c.accuracy ? c.accuracy * c.attempts : 0), 0);
          return attempts > 0 ? correct / attempts : null;
        })()
        : null,
      progress: s.progress,
    })),
    chapterStatusCount,
    kpStatusCount,
    difficulty,
    errorTypes,
    trend: snap.trend,
    recent: days.map((day) => {
      const row = snap.days.get(day);
      const attempts = row?.attempts ?? 0;
      return {
        day,
        label: day.slice(5).replace('-', '/'),
        attempts,
        accuracy: attempts > 0 ? (row?.correct ?? 0) / attempts : null,
      };
    }),
    wrongTrend,
  };
}
