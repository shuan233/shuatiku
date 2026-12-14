import {
  chapterProgressPercent, computeChapterStatus, computeKpState, dayKey,
} from '../shared/domain.ts';
import type { KpEvidence } from '../shared/domain.ts';
import type {
  ChapterStatus, ChapterSummary, KpProgress, KpStatus, TrendPoint, StudyStats,
} from '../shared/types.ts';
import type { DB } from './db.ts';

export interface ChapterRow {
  id: string;
  seq: number;
  stage: 1 | 2 | 3;
  title: string;
  subtitle: string;
  summary: string;
  exam_note: string;
  est_minutes: number;
  exam_weight: number;
}

export interface KpRow {
  id: string;
  chapter_id: string;
  seq: number;
  title: string;
  one_liner: string;
  content_json: string;
  quick_count: number;
  practice_count: number;
}

interface AttemptRow {
  id: number;
  question_id: string;
  kp_id: string;
  chapter_id: string;
  correct: number;
  day: string;
  created_at: string;
}

interface WrongRow {
  id: number;
  question_id: string;
  kp_id: string;
  chapter_id: string;
  consecutive_wrong: number;
  wrong_count: number;
  status: string;
  next_review_at: string;
  last_review_at: string | null;
}

interface DailyRow {
  day: string;
  attempts: number;
  correct: number;
  study_seconds: number;
  new_wrong: number;
  reviews: number;
  review_correct: number;
}

interface TestRow {
  chapter_id: string;
  correct: number;
  total: number;
  taken_at: string;
}

interface KpAggregate {
  attempts: number;
  correct: number;
  distinctQuestions: number;
  distinctCorrect: number;
  recentCorrect: number;
  recentTotal: number;
  correctStreak: number;
  wrongStreak: number;
  days: number;
  lastAttemptAt: string | null;
  firstAttemptAt: string | null;
}

export interface Snapshot {
  now: Date;
  today: string;
  chapters: ChapterRow[];
  kps: KpRow[];
  chapterById: Map<string, ChapterRow>;
  kpById: Map<string, KpRow>;
  visits: Map<string, { visits: number; first: string; last: string }>;
  kpAgg: Map<string, KpAggregate>;
  chapterAgg: Map<string, { attempts: number; correct: number }>;
  wrongByKp: Map<string, { active: number; weak: number; due: number; total: number; consecutive3: number }>;
  wrongByChapter: Map<string, { active: number; due: number }>;
  dueWrong: number;
  activeWrong: number;
  todayWrong: number;
  days: Map<string, DailyRow>;
  tests: Map<string, TestRow>;
  favorites: Set<string>;
  kpProgress: KpProgress[];
  kpProgressById: Map<string, KpProgress>;
  chapterSummaries: ChapterSummary[];
  chapterByIdSummary: Map<string, ChapterSummary>;
  stats: StudyStats;
  lastVisitedKpId: string | null;
  lastAttemptKpId: string | null;
  trend: TrendPoint[];
  streakDays: number;
}

const emptyAgg = (): KpAggregate => ({
  attempts: 0, correct: 0, distinctQuestions: 0, distinctCorrect: 0,
  recentCorrect: 0, recentTotal: 0, correctStreak: 0, wrongStreak: 0, days: 0,
  lastAttemptAt: null, firstAttemptAt: null,
});

export function buildSnapshot(db: DB, now: Date = new Date()): Snapshot {
  const today = dayKey(now);
  const chapters = db.prepare(`SELECT * FROM chapters ORDER BY seq`).all() as unknown as ChapterRow[];
  const kps = db.prepare(`SELECT * FROM knowledge_points ORDER BY chapter_id, seq`).all() as unknown as KpRow[];
  const visitsRows = db.prepare(`SELECT * FROM kp_visits`).all() as unknown as
    { kp_id: string; visits: number; first_visited_at: string; last_visited_at: string }[];
  const attemptRows = db.prepare(`SELECT id, question_id, kp_id, chapter_id, correct, day, created_at
    FROM attempts ORDER BY id ASC`).all() as unknown as AttemptRow[];
  const wrongRows = db.prepare(`SELECT id, question_id, kp_id, chapter_id, consecutive_wrong, wrong_count,
    status, next_review_at, last_review_at FROM wrong_items`).all() as unknown as WrongRow[];
  const dailyRows = db.prepare(`SELECT * FROM daily_stats`).all() as unknown as DailyRow[];
  const testRows = db.prepare(`SELECT chapter_id, correct, total, taken_at FROM chapter_tests ORDER BY id ASC`)
    .all() as unknown as TestRow[];
  const favRows = db.prepare(`SELECT question_id FROM favorites`).all() as unknown as { question_id: string }[];
  const questionCountRows = db.prepare(`SELECT chapter_id, COUNT(*) AS count FROM questions GROUP BY chapter_id`)
    .all() as unknown as { chapter_id: string; count: number }[];
  const questionCountByChapter = new Map(questionCountRows.map((row) => [row.chapter_id, row.count]));

  const chapterById = new Map(chapters.map((c) => [c.id, c]));
  const kpById = new Map(kps.map((k) => [k.id, k]));
  const visits = new Map<string, { visits: number; first: string; last: string }>();
  for (const v of visitsRows) visits.set(v.kp_id, { visits: v.visits, first: v.first_visited_at, last: v.last_visited_at });

  const kpAgg = new Map<string, KpAggregate>();
  const chapterAgg = new Map<string, { attempts: number; correct: number }>();
  const kpRecent = new Map<string, number[]>();
  const kpQuestions = new Map<string, Set<string>>();
  const kpCorrectQuestions = new Map<string, Set<string>>();
  const kpDays = new Map<string, Set<string>>();
  const kpDescending = new Map<string, number[]>();
  let lastAttemptKpId: string | null = null;

  for (const a of attemptRows) {
    const agg = kpAgg.get(a.kp_id) ?? emptyAgg();
    agg.attempts += 1;
    if (a.correct) agg.correct += 1;
    agg.lastAttemptAt = a.created_at;
    if (!agg.firstAttemptAt) agg.firstAttemptAt = a.created_at;
    kpAgg.set(a.kp_id, agg);
    if (!kpQuestions.has(a.kp_id)) kpQuestions.set(a.kp_id, new Set());
    kpQuestions.get(a.kp_id)!.add(a.question_id);
    if (a.correct) {
      if (!kpCorrectQuestions.has(a.kp_id)) kpCorrectQuestions.set(a.kp_id, new Set());
      kpCorrectQuestions.get(a.kp_id)!.add(a.question_id);
    }
    if (!kpDays.has(a.kp_id)) kpDays.set(a.kp_id, new Set());
    kpDays.get(a.kp_id)!.add(a.day);
    const recent = kpRecent.get(a.kp_id) ?? [];
    recent.push(a.correct ? 1 : 0);
    kpRecent.set(a.kp_id, recent);
    const desc = kpDescending.get(a.kp_id) ?? [];
    desc.push(a.correct ? 1 : 0);
    kpDescending.set(a.kp_id, desc);

    const ch = chapterAgg.get(a.chapter_id) ?? { attempts: 0, correct: 0 };
    ch.attempts += 1;
    if (a.correct) ch.correct += 1;
    chapterAgg.set(a.chapter_id, ch);
    lastAttemptKpId = a.kp_id;
  }
  for (const [kpId, agg] of kpAgg) {
    agg.distinctQuestions = kpQuestions.get(kpId)?.size ?? 0;
    agg.distinctCorrect = kpCorrectQuestions.get(kpId)?.size ?? 0;
    agg.days = kpDays.get(kpId)?.size ?? 0;
    const recent = (kpRecent.get(kpId) ?? []).slice(-10);
    agg.recentTotal = recent.length;
    agg.recentCorrect = recent.reduce((s, v) => s + v, 0);
    const desc = kpDescending.get(kpId) ?? [];
    let streak = 0;
    if (desc.length) {
      const last = desc[desc.length - 1];
      for (let i = desc.length - 1; i >= 0; i--) {
        if (desc[i] === last) streak += 1;
        else break;
      }
      if (last === 1) agg.correctStreak = streak;
      else agg.wrongStreak = streak;
    }
  }

  const nowIso = now.toISOString();
  const wrongByKp = new Map<string, { active: number; weak: number; due: number; total: number; consecutive3: number }>();
  const wrongByChapter = new Map<string, { active: number; due: number }>();
  let dueWrong = 0;
  let activeWrong = 0;
  for (const w of wrongRows) {
    const kp = wrongByKp.get(w.kp_id) ?? { active: 0, weak: 0, due: 0, total: 0, consecutive3: 0 };
    kp.total += 1;
    const ch = wrongByChapter.get(w.chapter_id) ?? { active: 0, due: 0 };
    if (w.status === 'active') {
      kp.active += 1;
      activeWrong += 1;
      ch.active += 1;
      const due = w.next_review_at <= nowIso;
      if (due) { kp.due += 1; ch.due += 1; dueWrong += 1; }
      if (w.consecutive_wrong >= 2) kp.weak += 1;
      if (w.consecutive_wrong >= 3) kp.consecutive3 += 1;
    }
    wrongByKp.set(w.kp_id, kp);
    wrongByChapter.set(w.chapter_id, ch);
  }

  const days = new Map<string, DailyRow>();
  for (const d of dailyRows) days.set(d.day, d);

  const tests = new Map<string, TestRow>();
  for (const t of testRows) tests.set(t.chapter_id, t); // 后写覆盖，取最近一次

  const kpProgress: KpProgress[] = [];
  const kpProgressById = new Map<string, KpProgress>();
  for (const kp of kps) {
    const agg = kpAgg.get(kp.id) ?? emptyAgg();
    const visit = visits.get(kp.id);
    const wrong = wrongByKp.get(kp.id);
    const ev: KpEvidence = {
      attempts: agg.attempts,
      correct: agg.correct,
      distinctQuestions: agg.distinctQuestions,
      distinctCorrect: agg.distinctCorrect,
      recentCorrect: agg.recentCorrect,
      recentTotal: agg.recentTotal,
      correctStreak: agg.correctStreak,
      wrongStreak: agg.wrongStreak,
      days: agg.days,
      visited: Boolean(visit?.visits),
      weakWrongCount: wrong?.weak ?? 0,
    };
    const state = computeKpState(ev);
    const item: KpProgress = {
      kpId: kp.id,
      chapterId: kp.chapter_id,
      title: kp.title,
      oneLiner: kp.one_liner,
      seq: kp.seq,
      status: state.status,
      mastery: state.mastery,
      attempts: agg.attempts,
      correct: agg.correct,
      accuracy: state.accuracy,
      distinctCorrect: agg.distinctCorrect,
      days: agg.days,
      wrongStreak: agg.wrongStreak,
      visited: Boolean(visit?.visits),
      lastAttemptAt: agg.lastAttemptAt,
      wrongCount: wrong?.active ?? 0,
      quickCount: kp.quick_count,
      practiceCount: kp.practice_count,
    };
    kpProgress.push(item);
    kpProgressById.set(kp.id, item);
  }

  const chapterSummaries: ChapterSummary[] = chapters.map((ch) => {
    const own = kpProgress.filter((k) => k.chapterId === ch.id);
    const studied = own.filter((k) => k.status !== 'not_started').length;
    const initial = own.filter((k) => k.status === 'initial' || k.status === 'mastered').length;
    const mastered = own.filter((k) => k.status === 'mastered').length;
    const review = own.filter((k) => k.status === 'review').length;
    const agg = chapterAgg.get(ch.id);
    const test = tests.get(ch.id);
    const wrong = wrongByChapter.get(ch.id);
    const status: ChapterStatus = computeChapterStatus({
      kpCount: own.length, studiedCount: studied, masteredCount: mastered, initialCount: initial, reviewCount: review,
    });
    return {
      id: ch.id, seq: ch.seq, stage: ch.stage, title: ch.title, subtitle: ch.subtitle,
      summary: ch.summary, examNote: ch.exam_note, estMinutes: ch.est_minutes, examWeight: ch.exam_weight,
      kpCount: own.length, questionCount: questionCountByChapter.get(ch.id) ?? 0,
      studiedCount: studied, initialCount: initial, masteredCount: mastered,
      reviewCount: review,
      accuracy: agg && agg.attempts > 0 ? agg.correct / agg.attempts : null,
      attempts: agg?.attempts ?? 0,
      testScore: test ? test.correct : null,
      testTotal: test ? test.total : null,
      testAt: test ? test.taken_at : null,
      status,
      dueWrong: wrong?.due ?? 0,
      activeWrong: wrong?.active ?? 0,
      progress: chapterProgressPercent({ kps: own }),
    };
  });
  const chapterByIdSummary = new Map(chapterSummaries.map((c) => [c.id, c]));

  const totalKps = kpProgress.length;
  const studiedKps = kpProgress.filter((k) => k.status !== 'not_started').length;
  const masteredKps = kpProgress.filter((k) => k.status === 'mastered').length;
  const completedChapters = chapterSummaries.filter((c) => c.status === 'mastered' || c.status === 'completed').length;
  const totalAttempts = attemptRows.length;
  const correctAttempts = attemptRows.reduce((s, a) => s + (a.correct ? 1 : 0), 0);
  const todayRow = days.get(today);
  const totalSeconds = dailyRows.reduce((s, d) => s + d.study_seconds, 0);

  let streakDays = 0;
  {
    let cursor = today;
    let offset = 0;
    // 今天尚未学习时，从昨天开始计算，避免上午打开首页就显示断签
    const todayActive = (todayRow?.attempts ?? 0) > 0 || (todayRow?.study_seconds ?? 0) >= 60;
    if (!todayActive) offset = 1;
    for (let i = 0; i < 3650; i++) {
      const d = new Date(`${today}T12:00:00+08:00`);
      d.setUTCDate(d.getUTCDate() - (offset + i));
      const key = dayKey(d);
      const row = days.get(key);
      const active = (row?.attempts ?? 0) > 0 || (row?.study_seconds ?? 0) >= 60;
      if (active) streakDays += 1;
      else break;
    }
  }

  const last14 = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(`${today}T12:00:00+08:00`);
    d.setUTCDate(d.getUTCDate() - (13 - i));
    return dayKey(d);
  });
  const trend: TrendPoint[] = last14.map((day) => {
    const row = days.get(day);
    const attempts = row?.attempts ?? 0;
    const correct = row?.correct ?? 0;
    return {
      day, attempts, correct,
      accuracy: attempts > 0 ? correct / attempts : null,
      minutes: Math.round(((row?.study_seconds ?? 0) / 60) * 10) / 10,
      newWrong: row?.new_wrong ?? 0,
      reviews: row?.reviews ?? 0,
    };
  });

  const todayReviews = todayRow?.reviews ?? 0;
  const reviewCompletion = todayReviews + dueWrong > 0
    ? Math.min(1, todayReviews / (todayReviews + dueWrong))
    : null;

  const stats: StudyStats = {
    totalStudyMinutes: Math.round(totalSeconds / 60),
    todayStudyMinutes: Math.round(((todayRow?.study_seconds ?? 0) / 60) * 10) / 10,
    streakDays,
    totalAttempts,
    accuracy: totalAttempts > 0 ? correctAttempts / totalAttempts : null,
    todayAttempts: todayRow?.attempts ?? 0,
    todayCorrect: todayRow?.correct ?? 0,
    todayWrong: (todayRow?.attempts ?? 0) - (todayRow?.correct ?? 0),
    totalKps,
    masteredKps,
    studiedKps,
    totalChapters: chapterSummaries.length,
    completedChapters,
    studiedChapters: chapterSummaries.filter((c) => c.status !== 'not_started').length,
    courseProgress: chapterSummaries.length
      ? Math.round(chapterSummaries.reduce((s, c) => s + c.progress, 0) / chapterSummaries.length)
      : 0,
    kpMasteryRate: totalKps > 0 ? masteredKps / totalKps : 0,
    dueWrong,
    activeWrong,
    todayNewWrong: todayRow?.new_wrong ?? 0,
    reviewCompletion,
  };

  const lastVisited = visitsRows.slice().sort((a, b) => b.last_visited_at.localeCompare(a.last_visited_at))[0];
  const favorites = new Set(favRows.map((f) => f.question_id));

  return {
    now, today, chapters, kps, chapterById, kpById, visits, kpAgg, chapterAgg,
    wrongByKp, wrongByChapter, dueWrong, activeWrong, todayWrong: stats.todayWrong,
    days, tests, favorites, kpProgress, kpProgressById, chapterSummaries, chapterByIdSummary,
    stats, lastVisitedKpId: lastVisited?.kp_id ?? null, lastAttemptKpId,
    trend, streakDays,
  };
}
