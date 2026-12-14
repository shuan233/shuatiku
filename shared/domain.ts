import type {
  ChapterStatus, Difficulty, ErrorType, KpStatus, StageId,
} from './types.ts';

/* ------------------------------------------------------------------ */
/* 展示用元数据（前后端共用，保证文案一致）                              */
/* ------------------------------------------------------------------ */

export const KP_STATUS_META: Record<KpStatus, { label: string; tone: string; hint: string }> = {
  not_started: { label: '未学习', tone: 'muted', hint: '还没有开始这个知识点' },
  learning: { label: '学习中', tone: 'sky', hint: '已经接触，还需要更多练习' },
  initial: { label: '初步掌握', tone: 'teal', hint: '规则基本会用，再练几次可进入已掌握' },
  mastered: { label: '已掌握', tone: 'green', hint: '多次答题稳定正确' },
  review: { label: '需要复习', tone: 'amber', hint: '近期出错较多，建议回看讲解并重做练习' },
};

export const CHAPTER_STATUS_META: Record<ChapterStatus, { label: string; tone: string }> = {
  not_started: { label: '未开始', tone: 'muted' },
  learning: { label: '学习中', tone: 'sky' },
  completed: { label: '已完成', tone: 'teal' },
  mastered: { label: '已掌握', tone: 'green' },
  review: { label: '需要复习', tone: 'amber' },
};

export const ERROR_TYPE_META: Record<ErrorType, { label: string; short: string; hint: string }> = {
  rule_confusion: { label: '语法规则不理解', short: '规则不清', hint: '对这条语法规则本身没有建立起判断标准' },
  tense: { label: '时态混淆', short: '时态混淆', hint: '时间标志词或动作发生时间判断错误' },
  agreement: { label: '主谓一致错误', short: '主谓一致', hint: '主语单复数与谓语形式没有对应' },
  verb_form: { label: '动词变形错误', short: '动词变形', hint: '时态、语态或非谓语形式写错' },
  be_verb: { label: 'be 动词与普通动词混淆', short: 'be/实义动词', hint: '把 be 动词与实义动词的用法混在一起' },
  article: { label: '冠词使用错误', short: '冠词', hint: 'a / an / the / 零冠词的选择依据不清' },
  part_of_speech: { label: '词性判断错误', short: '词性', hint: '没有先判断该位置需要什么词性' },
  sentence_structure: { label: '句子结构错误', short: '句子结构', hint: '句子成分、从句或语序判断出错' },
  vocabulary: { label: '词汇不理解', short: '词汇', hint: '词义、搭配或近义词辨析不清楚' },
  careless: { label: '粗心或误选', short: '粗心', hint: '知识点会，但看错题或点错选项' },
  other: { label: '其他', short: '其他', hint: '暂未归入以上类型' },
};

export const DIFFICULTY_META: Record<Difficulty, { label: string; short: string }> = {
  easy: { label: '基础', short: '基础' },
  medium: { label: '进阶', short: '进阶' },
  hard: { label: '挑战', short: '挑战' },
};

export const STAGE_META: Record<StageId, { title: string; subtitle: string }> = {
  1: { title: '基础语法', subtitle: '补回初中与高中缺失的语法骨架' },
  2: { title: '核心语法', subtitle: '专升本单选题真正拉开差距的部分' },
  3: { title: '考试专项', subtitle: '把语法能力迁移到题型上' },
};

export const PRACTICE_MODE_LABEL: Record<string, string> = {
  lesson_quick: '快速检查',
  lesson_practice: '专项练习',
  chapter: '章节练习',
  random: '随机练习',
  daily: '每日练习',
  weak: '未掌握知识点练习',
  wrong: '错题练习',
  test: '章节测试',
  mock: '模拟考试',
};

/* ------------------------------------------------------------------ */
/* 时间与日期                                                          */
/* ------------------------------------------------------------------ */

const TZ = 'Asia/Shanghai';

/** 以 Asia/Shanghai 为准的 YYYY-MM-DD，避免跨时区导致「今日」错位。 */
export function dayKey(date: Date | string | number = new Date()): string {
  const d = typeof date === 'string' || typeof date === 'number' ? new Date(date) : date;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function dayOffset(day: string, offset: number): string {
  const d = new Date(`${day}T12:00:00+08:00`);
  d.setUTCDate(d.getUTCDate() + offset);
  return dayKey(d);
}

export function daysBetween(a: string, b: string): number {
  const da = new Date(`${a}T00:00:00+08:00`).getTime();
  const db = new Date(`${b}T00:00:00+08:00`).getTime();
  return Math.round((db - da) / 86400000);
}

export function lastNDays(n: number, end: string = dayKey()): string[] {
  return Array.from({ length: n }, (_, i) => dayOffset(end, -(n - 1 - i)));
}

export function formatDateTime(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: TZ, month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(d);
}

/* ------------------------------------------------------------------ */
/* 掌握度算法：所有页面共用的唯一实现                                    */
/* ------------------------------------------------------------------ */

export interface KpEvidence {
  attempts: number;
  correct: number;
  distinctQuestions: number;
  distinctCorrect: number;
  /** 最近 10 次答题的正确次数 */
  recentCorrect: number;
  recentTotal: number;
  /** 当前连续答对次数（最近一次答错后重新计数） */
  correctStreak: number;
  /** 当前连续答错次数 */
  wrongStreak: number;
  /** 有答题记录的天数 */
  days: number;
  visited: boolean;
  /** 该知识点下「连续答错 ≥2 次」的错题数量 */
  weakWrongCount: number;
}

export const MASTERY_RULES = {
  minAttemptsForMastery: 6,
  minDistinctCorrectForMastery: 4,
  minAccuracyForMastery: 0.8,
  minRecentAccuracyForMastery: 0.8,
  minAttemptsForInitial: 3,
  minAccuracyForInitial: 0.7,
  minDistinctCorrectForInitial: 2,
  weakAccuracyThreshold: 0.65,
  weakRecentAccuracyThreshold: 0.6,
} as const;

export function kpAccuracy(ev: Pick<KpEvidence, 'attempts' | 'correct'>): number | null {
  return ev.attempts > 0 ? ev.correct / ev.attempts : null;
}

export function computeKpState(ev: KpEvidence): {
  status: KpStatus;
  mastery: number;
  weak: boolean;
  accuracy: number | null;
} {
  const accuracy = kpAccuracy(ev);
  const recentAccuracy = ev.recentTotal > 0 ? ev.recentCorrect / ev.recentTotal : null;

  if (ev.attempts === 0 && !ev.visited) {
    return { status: 'not_started', mastery: 0, weak: false, accuracy: null };
  }

  // 薄弱判定：优先于「已掌握」，确保补弱提醒不会被旧成绩掩盖
  const weak =
    ev.wrongStreak >= 2 ||
    ev.weakWrongCount > 0 ||
    (ev.attempts >= 5 && accuracy !== null && accuracy < MASTERY_RULES.weakAccuracyThreshold) ||
    (ev.recentTotal >= 5 && recentAccuracy !== null && recentAccuracy < MASTERY_RULES.weakRecentAccuracyThreshold);

  if (ev.attempts === 0) {
    return { status: 'learning', mastery: 0, weak, accuracy: null };
  }

  const mastered =
    ev.attempts >= MASTERY_RULES.minAttemptsForMastery &&
    ev.distinctCorrect >= MASTERY_RULES.minDistinctCorrectForMastery &&
    accuracy !== null && accuracy >= MASTERY_RULES.minAccuracyForMastery &&
    recentAccuracy !== null && recentAccuracy >= MASTERY_RULES.minRecentAccuracyForMastery &&
    ev.wrongStreak === 0 &&
    ev.weakWrongCount === 0 &&
    ev.correctStreak >= 2;

  const initial =
    ev.attempts >= MASTERY_RULES.minAttemptsForInitial &&
    ev.distinctCorrect >= MASTERY_RULES.minDistinctCorrectForInitial &&
    accuracy !== null && accuracy >= MASTERY_RULES.minAccuracyForInitial;

  const status: KpStatus = weak ? 'review' : mastered ? 'mastered' : initial ? 'initial' : 'learning';

  // 掌握度分数：正确率为主，次数、题目覆盖、学习天数提供置信度
  const base =
    0.45 * (accuracy ?? 0) * 100 +
    0.25 * Math.min(ev.attempts / 8, 1) * 100 +
    0.18 * Math.min(ev.distinctCorrect / 5, 1) * 100 +
    0.12 * Math.min(ev.days / 2, 1) * 100;
  const confidence = Math.min(1, 0.3 + 0.12 * ev.attempts);
  let mastery = base * confidence;
  if (ev.wrongStreak >= 2) mastery -= 12;
  if (ev.wrongStreak >= 3) mastery -= 8;
  if (ev.weakWrongCount > 0) mastery -= 6;
  if (mastered) mastery = Math.max(mastery, 78);
  if (initial) mastery = Math.max(mastery, 46);
  // 掌握度数值必须与状态标签一致：不能让「初步掌握」显示 93%
  if (status === 'review') mastery = Math.min(mastery, 70);
  else if (status === 'initial') mastery = Math.min(mastery, 77);
  else if (status === 'learning') mastery = Math.min(mastery, 45);
  mastery = Math.max(0, Math.min(100, Math.round(mastery)));

  return { status, mastery, weak, accuracy };
}

const KP_PROGRESS_WEIGHT: Record<KpStatus, number> = {
  not_started: 0,
  learning: 0.25,
  initial: 0.6,
  mastered: 1,
  review: 0.35,
};

export function computeChapterStatus(input: {
  kpCount: number;
  studiedCount: number;
  masteredCount: number;
  initialCount: number;
  reviewCount: number;
}): ChapterStatus {
  if (input.kpCount === 0) return 'not_started';
  if (input.reviewCount > 0) return 'review';
  if (input.masteredCount === input.kpCount) return 'mastered';
  if (input.initialCount + input.masteredCount === input.kpCount) return 'completed';
  if (input.studiedCount > 0) return 'learning';
  return 'not_started';
}

export function chapterProgressPercent(input: {
  kps: { status: KpStatus }[];
}): number {
  if (!input.kps.length) return 0;
  const sum = input.kps.reduce((acc, kp) => acc + KP_PROGRESS_WEIGHT[kp.status], 0);
  return Math.round((sum / input.kps.length) * 100);
}

/* ------------------------------------------------------------------ */
/* 间隔复习（错题）                                                    */
/* ------------------------------------------------------------------ */

export const REVIEW_INTERVALS = [1, 3, 7, 14, 30] as const;
export const MAX_REVIEW_BOX = REVIEW_INTERVALS.length;
export const WEAKNESS_TRIGGER = 3;

/** 连续答对第 n 次后，多少天后再复习。 */
export function intervalForBox(box: number): number {
  const idx = Math.max(0, Math.min(REVIEW_INTERVALS.length - 1, box - 1));
  return REVIEW_INTERVALS[idx];
}

/** 给下一次复习时间：来自成功次数 successCount（成功 1 次 → 1 天，2 次 → 3 天……） */
export function nextReviewTime(successCount: number, from: Date = new Date()): string {
  const idx = Math.max(0, Math.min(REVIEW_INTERVALS.length - 1, successCount - 1));
  const d = new Date(from.getTime() + REVIEW_INTERVALS[idx] * 86400000);
  return d.toISOString();
}

export function pct(v: number | null, digits = 0): string {
  if (v === null || Number.isNaN(v)) return '—';
  return `${(v * 100).toFixed(digits)}%`;
}
