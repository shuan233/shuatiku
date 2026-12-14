import { describe, expect, it } from 'vitest';
import {
  chapterProgressPercent, computeChapterStatus, computeKpState, dayKey, dayOffset,
  daysBetween, intervalForBox, kpAccuracy, lastNDays, nextReviewTime,
} from '../shared/domain.ts';

describe('知识点掌握度 computeKpState', () => {
  it('没有任何学习记录时是未学习', () => {
    const state = computeKpState({
      attempts: 0, correct: 0, distinctQuestions: 0, distinctCorrect: 0,
      recentCorrect: 0, recentTotal: 0, correctStreak: 0, wrongStreak: 0,
      days: 0, visited: false, weakWrongCount: 0,
    });
    expect(state.status).toBe('not_started');
    expect(state.mastery).toBe(0);
  });

  it('只看过讲解但没有答题时是学习中', () => {
    const state = computeKpState({
      attempts: 0, correct: 0, distinctQuestions: 0, distinctCorrect: 0,
      recentCorrect: 0, recentTotal: 0, correctStreak: 0, wrongStreak: 0,
      days: 0, visited: true, weakWrongCount: 0,
    });
    expect(state.status).toBe('learning');
    expect(state.mastery).toBe(0);
  });

  it('只答对一次不会被标记为已掌握', () => {
    const state = computeKpState({
      attempts: 1, correct: 1, distinctQuestions: 1, distinctCorrect: 1,
      recentCorrect: 1, recentTotal: 1, correctStreak: 1, wrongStreak: 0,
      days: 1, visited: true, weakWrongCount: 0,
    });
    expect(state.status).toBe('learning');
    expect(state.mastery).toBeLessThan(35);
  });

  it('答对 3 次、2 道不同题后进入初步掌握', () => {
    const state = computeKpState({
      attempts: 3, correct: 3, distinctQuestions: 2, distinctCorrect: 2,
      recentCorrect: 3, recentTotal: 3, correctStreak: 3, wrongStreak: 0,
      days: 1, visited: true, weakWrongCount: 0,
    });
    expect(state.status).toBe('initial');
    expect(state.mastery).toBeGreaterThanOrEqual(46);
  });

  it('多次、多题、跨天正确后进入已掌握', () => {
    const state = computeKpState({
      attempts: 7, correct: 7, distinctQuestions: 5, distinctCorrect: 5,
      recentCorrect: 7, recentTotal: 7, correctStreak: 5, wrongStreak: 0,
      days: 2, visited: true, weakWrongCount: 0,
    });
    expect(state.status).toBe('mastered');
    expect(state.mastery).toBeGreaterThanOrEqual(78);
  });

  it('连续答错两次会覆盖已掌握状态变为需要复习', () => {
    const state = computeKpState({
      attempts: 10, correct: 8, distinctQuestions: 6, distinctCorrect: 5,
      recentCorrect: 6, recentTotal: 10, correctStreak: 0, wrongStreak: 2,
      days: 3, visited: true, weakWrongCount: 1,
    });
    expect(state.status).toBe('review');
    expect(state.weak).toBe(true);
  });

  it('错题连续答错会让知识点进入需要复习', () => {
    const state = computeKpState({
      attempts: 8, correct: 8, distinctQuestions: 6, distinctCorrect: 6,
      recentCorrect: 8, recentTotal: 8, correctStreak: 4, wrongStreak: 0,
      days: 2, visited: true, weakWrongCount: 1,
    });
    expect(state.status).toBe('review');
  });

  it('正确率过低会被判定为薄弱', () => {
    const state = computeKpState({
      attempts: 10, correct: 5, distinctQuestions: 8, distinctCorrect: 4,
      recentCorrect: 4, recentTotal: 10, correctStreak: 0, wrongStreak: 1,
      days: 2, visited: true, weakWrongCount: 0,
    });
    expect(state.status).toBe('review');
    expect(kpAccuracy({ attempts: 10, correct: 5 })).toBe(0.5);
  });
});

describe('间隔复习 SRS', () => {
  it('使用 1 / 3 / 7 / 14 / 30 天间隔', () => {
    expect([1, 2, 3, 4, 5, 6].map((n) => intervalForBox(n))).toEqual([1, 3, 7, 14, 30, 30]);
  });

  it('第一次答对后安排 1 天后复习', () => {
    const now = new Date('2026-12-13T08:00:00.000Z');
    expect(nextReviewTime(1, now)).toBe('2026-12-14T08:00:00.000Z');
  });

  it('第四次答对后安排 14 天后复习', () => {
    const now = new Date('2026-12-13T08:00:00.000Z');
    expect(nextReviewTime(4, now)).toBe('2026-12-27T08:00:00.000Z');
  });

  it('超出阶段后停留在 30 天', () => {
    const now = new Date('2026-12-13T08:00:00.000Z');
    expect(nextReviewTime(9, now)).toBe('2027-01-12T08:00:00.000Z');
  });
});

describe('章节状态与进度', () => {
  it('没有任何学习记录是未开始', () => {
    expect(computeChapterStatus({
      kpCount: 3, studiedCount: 0, masteredCount: 0, initialCount: 0, reviewCount: 0,
    })).toBe('not_started');
  });

  it('只要有知识点需复习，章节优先显示需要复习', () => {
    expect(computeChapterStatus({
      kpCount: 3, studiedCount: 3, masteredCount: 2, initialCount: 1, reviewCount: 1,
    })).toBe('review');
  });

  it('全部知识点已掌握时章节已掌握', () => {
    expect(computeChapterStatus({
      kpCount: 2, studiedCount: 2, masteredCount: 2, initialCount: 2, reviewCount: 0,
    })).toBe('mastered');
  });

  it('全部初步掌握视为已完成', () => {
    expect(computeChapterStatus({
      kpCount: 2, studiedCount: 2, masteredCount: 0, initialCount: 2, reviewCount: 0,
    })).toBe('completed');
  });

  it('章节进度按知识点状态加权', () => {
    expect(chapterProgressPercent({ kps: [{ status: 'mastered' }, { status: 'not_started' }] })).toBe(50);
    expect(chapterProgressPercent({ kps: [{ status: 'initial' }, { status: 'initial' }] })).toBe(60);
    expect(chapterProgressPercent({ kps: [] })).toBe(0);
  });
});

describe('日期工具', () => {
  it('按 Asia/Shanghai 计算日期，不受 UTC 跨日影响', () => {
    expect(dayKey(new Date('2026-12-13T16:30:00.000Z'))).toBe('2026-12-14');
    expect(dayKey(new Date('2026-12-13T15:59:00.000Z'))).toBe('2026-12-13');
  });

  it('日期加减与天数差', () => {
    expect(dayOffset('2026-12-13', 1)).toBe('2026-12-14');
    expect(dayOffset('2026-12-01', -1)).toBe('2026-11-30');
    expect(daysBetween('2026-12-13', '2027-03-28')).toBe(105);
  });

  it('最近 N 天顺序正确', () => {
    const days = lastNDays(3, '2026-12-13');
    expect(days).toEqual(['2026-12-11', '2026-12-12', '2026-12-13']);
  });
});
