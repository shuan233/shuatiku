import Dexie, { type Table } from 'dexie';
import { dayKey } from '../../shared/domain.ts';
import { apiGet, apiPost } from './api.ts';
import { getCorrectAnswer, VOCABULARY_COUNT } from './contentBank.ts';

/* ------------------------------------------------------------------ */
/* ShuaTiKuDB · IndexedDB 本地数据库                                    */
/* ------------------------------------------------------------------ */

export type VocabularyMastery = 'new' | 'learning' | 'mastered';
export type WrongMastery = 'active' | 'mastered' | 'dismissed';
export type ThemePreference = 'light' | 'dark' | 'system';
export type VocabularyMode = 'cognition' | 'memory';

export interface VocabularyRecord {
  wordId: string;
  masteryStatus: VocabularyMastery;
  reviewLevel: number;
  nextReviewAt: string | null;
  lastReviewedAt: string | null;
  lastReviewedDay: string;
  correctCount: number;
  wrongCount: number;
  isFavorite: boolean;
}

export interface WrongQuestionRecord {
  questionId: string;
  wrongCount: number;
  lastWrongAt: string;
  masteryStatus: WrongMastery;
  nextReviewAt: string | null;
  reviewLevel: number;
}

export interface AnswerHistoryRecord {
  recordId: string;
  questionId: string;
  userAnswer: string;
  correctAnswer: string;
  isCorrect: boolean;
  answeredAt: string;
  sessionId: string;
  day: string;
  mode?: string;
  kpId?: string;
  chapterId?: string;
}

export interface StudySessionRecord {
  sessionId: string;
  date: string;
  vocabularyCount: number;
  questionCount: number;
  correctCount: number;
  duration: number;
}

export interface UserSettingsRecord {
  id: 'app';
  theme: ThemePreference;
  dailyVocabularyGoal: number;
  dailyQuestionGoal: number;
  focusMode: boolean;
  soundEnabled: boolean;
  defaultVocabularyMode: VocabularyMode;
  examDate: string;
  migratedAt: string | null;
  updatedAt: string;
}

export interface DailyGoalRecord {
  date: string;
  vocabularyGoal: number;
  questionGoal: number;
  vocabularyDone: number;
  questionDone: number;
  correctCount: number;
  updatedAt: string;
}

export interface DailyState {
  date: string;
  vocabularyDone: number;
  questionDone: number;
  vocabularyGoal: number;
  questionGoal: number;
  correctCount: number;
  accuracy: number | null;
  wordsMastered: number;
  wordsFavorite: number;
  totalWordsLearned: number;
}

export const DEFAULT_APP_SETTINGS: UserSettingsRecord = {
  id: 'app',
  theme: 'system',
  dailyVocabularyGoal: 35,
  dailyQuestionGoal: 20,
  focusMode: false,
  soundEnabled: true,
  defaultVocabularyMode: 'cognition',
  examDate: '2027-03-28',
  migratedAt: null,
  updatedAt: new Date().toISOString(),
};

class ShuaTiKuDB extends Dexie {
  vocabulary!: Table<VocabularyRecord, string>;
  wrongQuestions!: Table<WrongQuestionRecord, string>;
  answerHistory!: Table<AnswerHistoryRecord, string>;
  studySessions!: Table<StudySessionRecord, string>;
  userSettings!: Table<UserSettingsRecord, string>;
  dailyGoals!: Table<DailyGoalRecord, string>;

  constructor() {
    super('ShuaTiKuDB');
    this.version(1).stores({
      vocabulary: 'wordId, masteryStatus, lastReviewedDay, nextReviewAt, isFavorite',
      wrongQuestions: 'questionId, masteryStatus, nextReviewAt, lastWrongAt',
      answerHistory: 'recordId, questionId, answeredAt, day, sessionId',
      studySessions: 'sessionId, date',
      userSettings: 'id',
      dailyGoals: 'date',
    });
  }
}

export const db = new ShuaTiKuDB();

export const DB_CHANGE_EVENT = 'shuatiku-db-changed';

function notifyDbChanged(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(DB_CHANGE_EVENT));
  window.dispatchEvent(new Event('gd-study-changed'));
}

export function newId(prefix = 'id'): string {
  const random = typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${random}`;
}

function storedTheme(): ThemePreference {
  try {
    const value = localStorage.getItem('gd-english-theme');
    if (value === 'dark' || value === 'light') return value;
  } catch { /* ignore */ }
  return 'system';
}

/* ------------------------------------------------------------------ */
/* 设置                                                                 */
/* ------------------------------------------------------------------ */

export async function ensureAppSettings(): Promise<UserSettingsRecord> {
  const existing = await db.userSettings.get('app');
  if (existing) {
    const merged = { ...DEFAULT_APP_SETTINGS, ...existing, id: 'app' as const };
    return merged;
  }
  const settings: UserSettingsRecord = { ...DEFAULT_APP_SETTINGS, theme: storedTheme() };
  await db.userSettings.put(settings);
  return settings;
}

export async function getAppSettings(): Promise<UserSettingsRecord> {
  return ensureAppSettings();
}

export async function saveAppSettings(patch: Partial<Omit<UserSettingsRecord, 'id'>>): Promise<UserSettingsRecord> {
  const current = await ensureAppSettings();
  const next: UserSettingsRecord = {
    ...current,
    ...patch,
    id: 'app',
    updatedAt: new Date().toISOString(),
  };
  await db.userSettings.put(next);
  if (patch.dailyVocabularyGoal !== undefined || patch.dailyQuestionGoal !== undefined) {
    await refreshDailyState();
  }
  notifyDbChanged();
  return next;
}

/* ------------------------------------------------------------------ */
/* 每日目标与学习记录                                                    */
/* ------------------------------------------------------------------ */

export async function refreshDailyState(date: string = dayKey()): Promise<DailyGoalRecord> {
  const settings = await ensureAppSettings();
  const [vocabularyDone, answers, session, allVocabulary] = await Promise.all([
    db.vocabulary.where('lastReviewedDay').equals(date).count(),
    db.answerHistory.where('day').equals(date).toArray(),
    db.studySessions.get(`day-${date}`),
    db.vocabulary.toArray(),
  ]);
  const correctCount = answers.filter((item) => item.isCorrect).length;
  const goal: DailyGoalRecord = {
    date,
    vocabularyGoal: settings.dailyVocabularyGoal,
    questionGoal: settings.dailyQuestionGoal,
    vocabularyDone,
    questionDone: answers.length,
    correctCount,
    updatedAt: new Date().toISOString(),
  };
  await db.dailyGoals.put(goal);
  if (vocabularyDone > 0 || answers.length > 0 || (session?.duration ?? 0) > 0) {
    await db.studySessions.put({
      sessionId: `day-${date}`,
      date,
      vocabularyCount: vocabularyDone,
      questionCount: answers.length,
      correctCount,
      duration: session?.duration ?? 0,
    });
  }
  return goal;
}

export async function getDailyState(date: string = dayKey()): Promise<DailyState> {
  const [goal, vocabulary, settings] = await Promise.all([
    refreshDailyState(date),
    db.vocabulary.toArray(),
    ensureAppSettings(),
  ]);
  return {
    date,
    vocabularyDone: goal.vocabularyDone,
    questionDone: goal.questionDone,
    vocabularyGoal: goal.vocabularyGoal || settings.dailyVocabularyGoal,
    questionGoal: goal.questionGoal || settings.dailyQuestionGoal,
    correctCount: goal.correctCount,
    accuracy: goal.questionDone > 0 ? goal.correctCount / goal.questionDone : null,
    wordsMastered: vocabulary.filter((item) => item.masteryStatus === 'mastered').length,
    wordsFavorite: vocabulary.filter((item) => item.isFavorite).length,
    totalWordsLearned: vocabulary.filter((item) => item.masteryStatus !== 'new').length,
  };
}

export async function addStudyDuration(seconds: number, date: string = dayKey()): Promise<void> {
  if (!Number.isFinite(seconds) || seconds <= 0) return;
  const key = `day-${date}`;
  const session = await db.studySessions.get(key);
  await db.studySessions.put({
    sessionId: key,
    date,
    vocabularyCount: session?.vocabularyCount ?? 0,
    questionCount: session?.questionCount ?? 0,
    correctCount: session?.correctCount ?? 0,
    duration: (session?.duration ?? 0) + Math.round(seconds),
  });
}

/* ------------------------------------------------------------------ */
/* 答题记录                                                             */
/* ------------------------------------------------------------------ */

export interface AnswerInput {
  recordId?: string;
  questionId: string;
  userAnswer: string;
  correctAnswer: string;
  isCorrect: boolean;
  answeredAt?: string;
  sessionId?: string;
  mode?: string;
  kpId?: string;
  chapterId?: string;
  wrong?: {
    itemId?: number | null;
    wrongCount?: number;
    nextReviewAt?: string | null;
  };
}

export async function recordAnswers(inputs: AnswerInput[]): Promise<void> {
  if (!inputs.length) return;
  const defaultTime = new Date().toISOString();
  const days = new Set<string>();

  await db.transaction('rw', db.answerHistory, db.wrongQuestions, async () => {
    for (const input of inputs) {
      const answeredAt = input.answeredAt ?? defaultTime;
      const day = dayKey(answeredAt);
      days.add(day);
      const sessionId = input.sessionId ?? `day-${day}`;
      await db.answerHistory.put({
        recordId: input.recordId ?? newId('answer'),
        questionId: input.questionId,
        userAnswer: input.userAnswer,
        correctAnswer: input.correctAnswer,
        isCorrect: input.isCorrect,
        answeredAt,
        sessionId,
        day,
        mode: input.mode,
        kpId: input.kpId,
        chapterId: input.chapterId,
      });

      if (input.wrong && (input.wrong.itemId != null || !input.isCorrect)) {
        const existing = await db.wrongQuestions.get(input.questionId);
        const nextCount = input.wrong.wrongCount || (existing?.wrongCount ?? 0) + (input.isCorrect ? 0 : 1);
        const next: WrongQuestionRecord = {
          questionId: input.questionId,
          wrongCount: nextCount,
          lastWrongAt: input.isCorrect ? existing?.lastWrongAt ?? answeredAt : answeredAt,
          masteryStatus: input.isCorrect ? existing?.masteryStatus ?? 'active' : 'active',
          nextReviewAt: input.wrong.nextReviewAt ?? existing?.nextReviewAt ?? null,
          reviewLevel: existing?.reviewLevel ?? 0,
        };
        await db.wrongQuestions.put(next);
      }
    }
  });

  for (const day of days) await refreshDailyState(day);
  notifyDbChanged();
}

export async function recordAnswer(input: AnswerInput): Promise<void> {
  await recordAnswers([input]);
}

/* ------------------------------------------------------------------ */
/* 错题镜像与同步                                                        */
/* ------------------------------------------------------------------ */

export async function syncWrongbookMirror(): Promise<void> {
  try {
    const data = await apiGet<{ items: { questionId: string; wrongCount: number; lastWrongAt: string; status: WrongMastery; nextReviewAt: string; box: number }[] }>('/api/wrongbook?status=all');
    const items = data.items ?? [];
    await db.transaction('rw', db.wrongQuestions, async () => {
      const keep = new Set(items.map((item) => item.questionId));
      const existing = await db.wrongQuestions.toArray();
      for (const row of existing) if (!keep.has(row.questionId)) await db.wrongQuestions.delete(row.questionId);
      await db.wrongQuestions.bulkPut(items.map((item) => ({
        questionId: item.questionId,
        wrongCount: item.wrongCount,
        lastWrongAt: item.lastWrongAt,
        masteryStatus: item.status,
        nextReviewAt: item.nextReviewAt ?? null,
        reviewLevel: item.box ?? 0,
      })));
    });
  } catch (error) {
    console.warn('错题镜像同步失败', error);
  }
}

/* ------------------------------------------------------------------ */
/* 单词学习                                                             */
/* ------------------------------------------------------------------ */

export async function getVocabularyRecords(): Promise<Map<string, VocabularyRecord>> {
  const records = await db.vocabulary.toArray();
  return new Map(records.map((item) => [item.wordId, item]));
}

export async function markWordStudied(wordId: string, options: { mastered?: boolean } = {}): Promise<VocabularyRecord> {
  const now = new Date().toISOString();
  const day = dayKey(now);
  const existing = await db.vocabulary.get(wordId);
  const record: VocabularyRecord = {
    wordId,
    masteryStatus: options.mastered ? 'mastered' : existing?.masteryStatus === 'mastered' ? 'mastered' : 'learning',
    reviewLevel: existing?.reviewLevel ?? 0,
    nextReviewAt: existing?.nextReviewAt ?? null,
    lastReviewedAt: now,
    lastReviewedDay: day,
    correctCount: existing?.correctCount ?? 0,
    wrongCount: existing?.wrongCount ?? 0,
    isFavorite: existing?.isFavorite ?? false,
  };
  await db.vocabulary.put(record);
  await refreshDailyState(day);
  notifyDbChanged();
  return record;
}

export async function setWordFavorite(wordId: string, favorite: boolean): Promise<void> {
  const existing = await db.vocabulary.get(wordId);
  await db.vocabulary.put({
    wordId,
    masteryStatus: existing?.masteryStatus ?? 'learning',
    reviewLevel: existing?.reviewLevel ?? 0,
    nextReviewAt: existing?.nextReviewAt ?? null,
    lastReviewedAt: existing?.lastReviewedAt ?? null,
    lastReviewedDay: existing?.lastReviewedDay ?? '',
    correctCount: existing?.correctCount ?? 0,
    wrongCount: existing?.wrongCount ?? 0,
    isFavorite: favorite,
  });
  notifyDbChanged();
}

export async function markWordMastered(wordId: string): Promise<VocabularyRecord> {
  return markWordStudied(wordId, { mastered: true });
}

/* ------------------------------------------------------------------ */
/* 旧 SQLite 数据迁移（保留原数据，不清空）                              */
/* ------------------------------------------------------------------ */

interface LegacyBackup {
  format?: string;
  version?: number;
  exportedAt?: string;
  app?: string;
  data?: {
    attempts?: Record<string, unknown>[];
    wrongItems?: Record<string, unknown>[];
    reviews?: Record<string, unknown>[];
    dailyStats?: Record<string, unknown>[];
    [key: string]: unknown;
  };
  settings?: Record<string, unknown>;
}

function asRows(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value as Record<string, unknown>[] : [];
}

function str(value: unknown, fallback = ''): string {
  return value === null || value === undefined ? fallback : String(value);
}

function num(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function legacyCorrectAnswer(questionId: string, wrongMap: Map<string, string>, selected: string, correct: boolean): string {
  if (correct) return selected;
  return wrongMap.get(questionId) ?? getCorrectAnswer(questionId) ?? '';
}

export async function migrateLegacyBackup(backup: LegacyBackup): Promise<void> {
  const data = backup.data ?? {};
  const wrongRows = asRows(data.wrongItems);
  const wrongMap = new Map<string, string>();
  for (const row of wrongRows) {
    const qid = str(row.question_id);
    const answer = str(row.correct_answer);
    if (qid && answer) wrongMap.set(qid, answer);
  }
  const answerRows = asRows(data.attempts);
  const reviewRows = asRows(data.reviews);
  const dailyRows = asRows(data.dailyStats);
  const settings = await ensureAppSettings();

  const history: AnswerHistoryRecord[] = [];
  answerRows.forEach((row, index) => {
    const questionId = str(row.question_id);
    if (!questionId) return;
    const selected = str(row.selected);
    const correct = num(row.correct) === 1;
    const answeredAt = str(row.created_at, new Date().toISOString());
    const day = str(row.day, dayKey(answeredAt));
    history.push({
      recordId: `sqlite-attempt-${index}-${questionId}-${answeredAt}`,
      questionId,
      userAnswer: selected,
      correctAnswer: legacyCorrectAnswer(questionId, wrongMap, selected, correct),
      isCorrect: correct,
      answeredAt,
      sessionId: `sqlite-${day}`,
      day,
      mode: str(row.mode),
      kpId: str(row.kp_id),
      chapterId: str(row.chapter_id),
    });
  });
  reviewRows.forEach((row, index) => {
    const questionId = str(row.question_id);
    if (!questionId) return;
    const selected = str(row.selected);
    const correct = num(row.correct) === 1;
    const answeredAt = str(row.created_at, new Date().toISOString());
    const day = str(row.day, dayKey(answeredAt));
    history.push({
      recordId: `sqlite-review-${index}-${questionId}-${answeredAt}`,
      questionId,
      userAnswer: selected,
      correctAnswer: legacyCorrectAnswer(questionId, wrongMap, selected, correct),
      isCorrect: correct,
      answeredAt,
      sessionId: `sqlite-${day}`,
      day,
      mode: 'review',
    });
  });

  const wrong: WrongQuestionRecord[] = wrongRows.map((row) => ({
    questionId: str(row.question_id),
    wrongCount: num(row.wrong_count, 1),
    lastWrongAt: str(row.last_wrong_at, new Date().toISOString()),
    masteryStatus: ['active', 'mastered', 'dismissed'].includes(str(row.status)) ? str(row.status) as WrongMastery : 'active',
    nextReviewAt: str(row.next_review_at) || null,
    reviewLevel: num(row.box, 0),
  })).filter((row) => row.questionId);

  const sessions: StudySessionRecord[] = [];
  const goals: DailyGoalRecord[] = [];
  for (const row of dailyRows) {
    const date = str(row.day);
    if (!date) continue;
    const questionCount = num(row.attempts);
    const correctCount = num(row.correct);
    sessions.push({
      sessionId: `sqlite-day-${date}`,
      date,
      vocabularyCount: 0,
      questionCount,
      correctCount,
      duration: num(row.study_seconds),
    });
    goals.push({
      date,
      vocabularyGoal: settings.dailyVocabularyGoal,
      questionGoal: settings.dailyQuestionGoal,
      vocabularyDone: 0,
      questionDone: questionCount,
      correctCount,
      updatedAt: str(row.updated_at, new Date().toISOString()),
    });
  }

  await db.transaction('rw', db.answerHistory, db.wrongQuestions, db.studySessions, db.dailyGoals, async () => {
    if (history.length) await db.answerHistory.bulkPut(history);
    if (wrong.length) await db.wrongQuestions.bulkPut(wrong);
    if (sessions.length) await db.studySessions.bulkPut(sessions);
    if (goals.length) await db.dailyGoals.bulkPut(goals);
  });
}

export async function initializeShuaTiKu(): Promise<void> {
  let settings = await ensureAppSettings();
  if (!settings.migratedAt) {
    try {
      const backup = await apiGet<LegacyBackup>('/api/backup/export-json');
      await migrateLegacyBackup(backup);
      settings = { ...settings, migratedAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
      await db.userSettings.put(settings);
      await syncWrongbookMirror();
    } catch (error) {
      console.warn('旧 SQLite 学习数据迁移失败，将在下次启动时重试', error);
    }
  }
  await refreshDailyState();
}

/* ------------------------------------------------------------------ */
/* 数据导出 / 导入 / 清空                                                */
/* ------------------------------------------------------------------ */

export interface AppBackup {
  format: 'shuatiku-backup';
  version: 2;
  app: '广东专升本英语 · 刷题库';
  exportedAt: string;
  data: {
    vocabulary: VocabularyRecord[];
    wrongQuestions: WrongQuestionRecord[];
    answerHistory: AnswerHistoryRecord[];
    studySessions: StudySessionRecord[];
    userSettings: UserSettingsRecord[];
    dailyGoals: DailyGoalRecord[];
    sqlite: LegacyBackup | null;
  };
}

export async function buildAppBackup(): Promise<AppBackup> {
  const [vocabulary, wrongQuestions, answerHistory, studySessions, userSettings, dailyGoals] = await Promise.all([
    db.vocabulary.toArray(),
    db.wrongQuestions.toArray(),
    db.answerHistory.toArray(),
    db.studySessions.toArray(),
    db.userSettings.toArray(),
    db.dailyGoals.toArray(),
  ]);
  let sqlite: LegacyBackup | null = null;
  try {
    sqlite = await apiGet<LegacyBackup>('/api/backup/export-json');
  } catch { /* 允许没有 SQLite 数据 */ }
  return {
    format: 'shuatiku-backup',
    version: 2,
    app: '广东专升本英语 · 刷题库',
    exportedAt: new Date().toISOString(),
    data: { vocabulary, wrongQuestions, answerHistory, studySessions, userSettings, dailyGoals, sqlite },
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function validateAppBackup(raw: unknown): { ok: true; backup: AppBackup } | { ok: false; error: string } {
  if (!isObject(raw)) return { ok: false, error: '备份内容不是对象' };
  if (raw.format !== 'shuatiku-backup') return { ok: false, error: '不是 shuatiku-backup 格式' };
  if (raw.version !== 2) return { ok: false, error: '备份版本不受支持（当前支持 version=2）' };
  if (!isObject(raw.data)) return { ok: false, error: '缺少 data' };
  const data = raw.data;
  const required = ['vocabulary', 'wrongQuestions', 'answerHistory', 'studySessions', 'userSettings', 'dailyGoals'];
  for (const key of required) if (!Array.isArray(data[key])) return { ok: false, error: `${key} 必须是数组` };
  const vocabulary = data.vocabulary as unknown[];
  for (const [i, item] of vocabulary.entries()) {
    if (!isObject(item) || typeof item.wordId !== 'string') return { ok: false, error: `vocabulary[${i}] 缺少 wordId` };
  }
  for (const [i, item] of (data.answerHistory as unknown[]).entries()) {
    if (!isObject(item) || typeof item.recordId !== 'string' || typeof item.questionId !== 'string') {
      return { ok: false, error: `answerHistory[${i}] 缺少 recordId/questionId` };
    }
  }
  for (const [i, item] of (data.wrongQuestions as unknown[]).entries()) {
    if (!isObject(item) || typeof item.questionId !== 'string') return { ok: false, error: `wrongQuestions[${i}] 缺少 questionId` };
  }
  for (const [i, item] of (data.studySessions as unknown[]).entries()) {
    if (!isObject(item) || typeof item.sessionId !== 'string') return { ok: false, error: `studySessions[${i}] 缺少 sessionId` };
  }
  for (const [i, item] of (data.dailyGoals as unknown[]).entries()) {
    if (!isObject(item) || typeof item.date !== 'string') return { ok: false, error: `dailyGoals[${i}] 缺少 date` };
  }
  return { ok: true, backup: raw as unknown as AppBackup };
}

function mergeSqliteBackup(current: LegacyBackup, incoming: LegacyBackup): LegacyBackup {
  const c = current.data ?? {};
  const inc = incoming.data ?? {};
  const mergeBy = (
    a: Record<string, unknown>[],
    b: Record<string, unknown>[],
    key: (row: Record<string, unknown>) => string,
    prefer: (a: Record<string, unknown>, b: Record<string, unknown>) => Record<string, unknown> = (_a, bRow) => bRow,
  ) => {
    const map = new Map<string, Record<string, unknown>>();
    for (const row of a) map.set(key(row), row);
    for (const row of b) {
      const k = key(row);
      const old = map.get(k);
      map.set(k, old ? prefer(old, row) : row);
    }
    return [...map.values()];
  };
  const attempts = mergeBy(asRows(c.attempts), asRows(inc.attempts), (row) => `${str(row.question_id)}|${str(row.created_at)}|${str(row.selected)}`);
  const wrongItems = mergeBy(asRows(c.wrongItems), asRows(inc.wrongItems), (row) => str(row.question_id), (a, b) => str(a.last_wrong_at) > str(b.last_wrong_at) ? a : b);
  const reviews = mergeBy(asRows(c.reviews), asRows(inc.reviews), (row) => `${str(row.wrong_id)}|${str(row.question_id)}|${str(row.created_at)}`);
  const favorites = mergeBy(asRows(c.favorites), asRows(inc.favorites), (row) => str(row.question_id));
  const dailyStats = mergeBy(asRows(c.dailyStats), asRows(inc.dailyStats), (row) => str(row.day), (a, b) => str(a.updated_at) > str(b.updated_at) ? a : b);
  const chapterTests = mergeBy(asRows(c.chapterTests), asRows(inc.chapterTests), (row) => `${str(row.chapter_id)}|${str(row.taken_at)}`);
  const kpVisits = mergeBy(asRows(c.kpVisits), asRows(inc.kpVisits), (row) => str(row.kp_id), (a, b) => str(a.last_visited_at) > str(b.last_visited_at) ? a : b);
  return {
    ...incoming,
    data: {
      ...c,
      ...inc,
      attempts,
      wrongItems,
      reviews,
      favorites,
      dailyStats,
      chapterTests,
      kpVisits,
    },
    settings: { ...(current.settings ?? {}), ...(incoming.settings ?? {}) },
  };
}

export interface ImportResult {
  mode: 'merge' | 'overwrite';
  counts: Record<string, number>;
}

export async function importAppBackup(raw: unknown, mode: 'merge' | 'overwrite'): Promise<ImportResult> {
  const parsed = validateAppBackup(raw);
  if (!parsed.ok) throw new Error(parsed.error);
  const backup = parsed.backup;
  const data = backup.data;
  const currentSettings = await ensureAppSettings();
  const importedSettings = data.userSettings.find((item) => item.id === 'app') ?? null;

  // 先处理 SQLite 备份；校验失败时不改动 Dexie。
  if (data.sqlite) {
    const sqlite = data.sqlite;
    const candidate = mode === 'merge'
      ? mergeSqliteBackup(await apiGet<LegacyBackup>('/api/backup/export-json'), sqlite)
      : sqlite;
    await apiPost('/api/backup/import', { backup: candidate });
  }

  const tables = [db.vocabulary, db.wrongQuestions, db.answerHistory, db.studySessions, db.dailyGoals] as const;
  const nextSettings: UserSettingsRecord = {
    ...currentSettings,
    ...(importedSettings ?? {}),
    id: 'app',
    migratedAt: currentSettings.migratedAt ?? new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  await db.transaction('rw', db.vocabulary, db.wrongQuestions, db.answerHistory, db.studySessions, db.dailyGoals, async () => {
    if (mode === 'overwrite') {
      for (const table of tables) await table.clear();
    }
    if (data.vocabulary.length) await db.vocabulary.bulkPut(data.vocabulary);
    if (data.wrongQuestions.length) await db.wrongQuestions.bulkPut(data.wrongQuestions);
    if (data.answerHistory.length) await db.answerHistory.bulkPut(data.answerHistory);
    if (data.studySessions.length) await db.studySessions.bulkPut(data.studySessions);
    if (data.dailyGoals.length) await db.dailyGoals.bulkPut(data.dailyGoals);
  });
  await db.userSettings.put(nextSettings);
  await refreshDailyState();
  notifyDbChanged();
  return {
    mode,
    counts: {
      vocabulary: data.vocabulary.length,
      wrongQuestions: data.wrongQuestions.length,
      answerHistory: data.answerHistory.length,
      studySessions: data.studySessions.length,
      dailyGoals: data.dailyGoals.length,
    },
  };
}

export async function importLegacyBackup(raw: unknown, mode: 'merge' | 'overwrite'): Promise<ImportResult> {
  if (!isObject(raw) || raw.format !== 'gd-english-backup') throw new Error('不是 gd-english-backup 旧版备份');
  const legacy = raw as LegacyBackup;
  const current = mode === 'merge' ? await apiGet<LegacyBackup>('/api/backup/export-json') : null;
  const candidate = current ? mergeSqliteBackup(current, legacy) : legacy;
  // 先由旧版服务端逻辑校验并写入 SQLite；校验失败时不会改动 Dexie。
  await apiPost('/api/backup/import', { backup: candidate });
  if (mode === 'overwrite') {
    await db.transaction('rw', db.vocabulary, db.wrongQuestions, db.answerHistory, db.studySessions, db.dailyGoals, async () => {
      await db.vocabulary.clear();
      await db.wrongQuestions.clear();
      await db.answerHistory.clear();
      await db.studySessions.clear();
      await db.dailyGoals.clear();
    });
  }
  await migrateLegacyBackup(legacy);
  await refreshDailyState();
  notifyDbChanged();
  const data = legacy.data ?? {};
  return {
    mode,
    counts: {
      attempts: asRows(data.attempts).length,
      wrongItems: asRows(data.wrongItems).length,
      reviews: asRows(data.reviews).length,
      dailyStats: asRows(data.dailyStats).length,
    },
  };
}

export async function clearLearningData(): Promise<void> {
  await apiPost('/api/progress/reset', { confirm: 'RESET' });
  await db.transaction('rw', db.vocabulary, db.wrongQuestions, db.answerHistory, db.studySessions, db.dailyGoals, async () => {
    await db.vocabulary.clear();
    await db.wrongQuestions.clear();
    await db.answerHistory.clear();
    await db.studySessions.clear();
    await db.dailyGoals.clear();
  });
  await refreshDailyState();
  notifyDbChanged();
}

export async function getDbMeta(): Promise<{ version: number; counts: Record<string, number>; vocabularyCount: number }> {
  const [vocabulary, wrongQuestions, answerHistory, studySessions, dailyGoals] = await Promise.all([
    db.vocabulary.count(),
    db.wrongQuestions.count(),
    db.answerHistory.count(),
    db.studySessions.count(),
    db.dailyGoals.count(),
  ]);
  return {
    version: db.verno,
    counts: { vocabulary, wrongQuestions, answerHistory, studySessions, dailyGoals },
    vocabularyCount: VOCABULARY_COUNT,
  };
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage && typeof navigator.storage.persist === 'function') {
      return await navigator.storage.persist();
    }
  } catch { /* ignore */ }
  return false;
}

export async function getStorageEstimate(): Promise<{ usage: number | null; quota: number | null; persisted: boolean | null }> {
  try {
    if (!navigator.storage) return { usage: null, quota: null, persisted: null };
    const estimate = await navigator.storage.estimate();
    const persisted = typeof navigator.storage.persisted === 'function' ? await navigator.storage.persisted() : null;
    return { usage: estimate.usage ?? null, quota: estimate.quota ?? null, persisted };
  } catch {
    return { usage: null, quota: null, persisted: null };
  }
}

export function downloadJsonFile(data: unknown, filename: string): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}
