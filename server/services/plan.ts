import {
  dayKey, dayOffset, daysBetween,
} from '../../shared/domain.ts';
import type { DailyPlanBlock, PlanData, PlanTask } from '../../shared/types.ts';
import type { AppSettings, DB } from '../db.ts';
import type { Snapshot } from '../state.ts';

function isToday(iso: string | null | undefined, today: string): boolean {
  return Boolean(iso) && dayKey(iso as string) === today;
}

/** 每天根据当前真实进度重新生成计划：没完成的任务自然顺延，不堆积补课。 */
export function buildDailyPlan(db: DB, snap: Snapshot, settings: AppSettings): PlanData {
  const today = snap.today;
  const due = snap.dueWrong;
  const weakKps = snap.kpProgress
    .filter((k) => k.status === 'review')
    .sort((a, b) => a.mastery - b.mastery);
  const unlearned = snap.kpProgress
    .filter((k) => k.status === 'not_started')
    .sort((a, b) => {
      const ca = snap.chapterById.get(a.chapterId)?.seq ?? 99;
      const cb = snap.chapterById.get(b.chapterId)?.seq ?? 99;
      return ca - cb || a.seq - b.seq;
    });
  const newTarget = Math.min(settings.dailyNewKps, unlearned.length);
  const newKps = unlearned.slice(0, newTarget);

  const visitsToday = db.prepare(`SELECT kp_id FROM kp_visits WHERE last_visited_at >= ?`)
    .all(`${today}T00:00:00+08:00`) as unknown as { kp_id: string }[];
  const attemptedTodayRows = db.prepare(`SELECT DISTINCT kp_id FROM attempts WHERE day = ?`)
    .all(today) as unknown as { kp_id: string }[];
  const studiedToday = new Set([
    ...visitsToday.map((v) => v.kp_id),
    ...attemptedTodayRows.map((v) => v.kp_id),
  ]).size;

  const todayRow = snap.days.get(today);
  const todayAttempts = todayRow?.attempts ?? 0;
  const todayReviews = todayRow?.reviews ?? 0;
  const practiceTarget = Math.max(10, Math.round(settings.dailyMinutes.practice * 0.7));
  const practiceDone = Math.max(0, todayAttempts - todayReviews);
  const reviewTotal = due + todayReviews;

  const testsToday = db.prepare(`SELECT COUNT(*) AS n FROM chapter_tests WHERE day = ?`)
    .get(today) as unknown as { n: number };
  const readingDone = Number(testsToday?.n ?? 0) > 0 ? 1 : 0;

  const blocks: DailyPlanBlock[] = [
    {
      id: 'grammar',
      title: '语法快速学习',
      minutes: settings.dailyMinutes.grammar,
      done: Math.min(studiedToday, Math.max(newTarget, studiedToday)),
      total: Math.max(newTarget, studiedToday > 0 ? studiedToday : 1),
      unit: '个知识点',
      href: newKps[0] ? `/lesson/${newKps[0].kpId}` : '/course',
      description: newTarget > 0
        ? `按课程顺序推进 ${newTarget} 个新知识点，先看讲解再做快速检查`
        : '新知识点已全部学过，今天回看需要复习的知识点',
      completed: newTarget > 0 ? studiedToday >= newTarget : studiedToday > 0,
      optional: false,
    },
    {
      id: 'practice',
      title: '专项刷题',
      minutes: settings.dailyMinutes.practice,
      done: Math.min(practiceDone, practiceTarget),
      total: practiceTarget,
      unit: '道题',
      href: '/practice?mode=daily',
      description: `每日练习 ${practiceTarget} 道，系统会避开近期做过的题`,
      completed: practiceDone >= practiceTarget,
      optional: false,
    },
    {
      id: 'review',
      title: '错题复习',
      minutes: settings.dailyMinutes.review,
      done: Math.min(todayReviews, Math.max(reviewTotal, 1)),
      total: Math.max(reviewTotal, 1),
      unit: '道错题',
      href: '/wrong/review',
      description: due > 0 ? `今天有 ${due} 道错题到期，按间隔复习重新作答` : '暂时没有到期错题',
      completed: due === 0 && todayReviews > 0,
      optional: due === 0 && todayReviews === 0,
    },
    {
      id: 'reading',
      title: '阅读或综合训练',
      minutes: settings.dailyMinutes.reading,
      done: readingDone,
      total: 1,
      unit: '次',
      href: '/practice?mode=random&count=10',
      description: readingDone ? '今天的综合训练已完成' : '完成一次 10 题综合训练或章节测试',
      completed: readingDone > 0,
      optional: false,
    },
  ];

  const tasks: PlanTask[] = [];
  newKps.forEach((kp, idx) => {
    const chapter = snap.chapterById.get(kp.chapterId);
    tasks.push({
      id: `lesson-${kp.kpId}`,
      kind: 'lesson',
      title: kp.title,
      subtitle: `${chapter?.title ?? ''} · 第 ${kp.seq} 个知识点`,
      href: `/lesson/${kp.kpId}`,
      minutes: Math.max(8, Math.round(settings.dailyMinutes.grammar / Math.max(newKps.length, 1))),
      count: idx + 1,
    });
  });
  if (due > 0) {
    tasks.push({
      id: 'review-due',
      kind: 'review',
      title: `复习 ${due} 道到期错题`,
      subtitle: '间隔复习：答对后间隔会从 1 天逐步拉长到 30 天',
      href: '/wrong/review',
      minutes: settings.dailyMinutes.review,
      count: due,
    });
  }
  if (weakKps.length) {
    tasks.push({
      id: 'weak-practice',
      kind: 'practice',
      title: `补弱：${weakKps.length} 个知识点需要复习`,
      subtitle: weakKps.slice(0, 3).map((k) => k.title).join('、'),
      href: '/practice?mode=weak',
      minutes: settings.dailyMinutes.practice,
      count: weakKps.length,
    });
  }
  const testCandidate = snap.chapterSummaries
    .filter((c) => c.kpCount > 0 && c.studiedCount / c.kpCount >= 0.6 && (!c.testAt || daysBetween(dayKey(c.testAt), today) >= 3))
    .sort((a, b) => b.studiedCount / b.kpCount - a.studiedCount / a.kpCount)[0];
  if (testCandidate) {
    tasks.push({
      id: `test-${testCandidate.id}`,
      kind: 'test',
      title: `章节测试：${testCandidate.title}`,
      subtitle: `${testCandidate.studiedCount}/${testCandidate.kpCount} 个知识点已学，10 题检验真实水平`,
      href: `/practice?mode=test&chapterId=${testCandidate.id}`,
      minutes: settings.dailyMinutes.reading,
      count: 10,
    });
  }
  if (!tasks.length) {
    tasks.push({
      id: 'free-practice',
      kind: 'practice',
      title: '自由练习',
      subtitle: '课程已全部学过，来做一轮综合练习保持手感',
      href: '/practice?mode=random&count=15',
      minutes: settings.dailyMinutes.practice,
      count: 15,
    });
  }

  const examDate = settings.examDate;
  const daysToExam = Math.max(0, daysBetween(today, examDate));
  const scheduleDays = [
    ...[3, 2, 1].map((offset) => dayOffset(today, -offset)),
    today,
    ...[1, 2, 3].map((offset) => dayOffset(today, offset)),
  ];
  const schedule = scheduleDays
    .map((day) => {
      const row = snap.days.get(day);
      const minutes = Math.round(((row?.study_seconds ?? 0) / 60) * 10) / 10;
      const target = Object.values(settings.dailyMinutes).reduce((a, b) => a + b, 0);
      return {
        day,
        label: day.slice(5).replace('-', '/'),
        minutes: day <= today ? minutes : target,
        status: day < today ? 'past' : day === today ? 'today' : 'future',
      } as const;
    });

  return {
    date: today,
    daysToExam,
    targetMinutes: Object.values(settings.dailyMinutes).reduce((a, b) => a + b, 0),
    plannedMinutes: blocks.reduce((s, b) => s + b.minutes, 0),
    newKpTarget: newTarget,
    dueCount: due,
    weakCount: weakKps.length,
    blocks,
    tasks,
    schedule,
    note: '计划每天按当前真实进度重新生成：没完成的内容不会累积成补课清单，只会顺延到下一次学习。',
  };
}
