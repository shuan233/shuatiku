/** 全局共享类型：服务端与前端都从这里取类型，避免字段漂移。 */

export type StageId = 1 | 2 | 3;
export type Difficulty = 'easy' | 'medium' | 'hard';
export type KpStatus = 'not_started' | 'learning' | 'initial' | 'mastered' | 'review';
export type ChapterStatus = 'not_started' | 'learning' | 'completed' | 'mastered' | 'review';
export type WrongStatus = 'active' | 'mastered' | 'dismissed';
export type PracticeMode =
  | 'lesson_quick'
  | 'lesson_practice'
  | 'chapter'
  | 'random'
  | 'daily'
  | 'weak'
  | 'wrong'
  | 'test'
  | 'mock';

export type ErrorType =
  | 'rule_confusion'
  | 'tense'
  | 'agreement'
  | 'verb_form'
  | 'be_verb'
  | 'article'
  | 'part_of_speech'
  | 'sentence_structure'
  | 'vocabulary'
  | 'careless'
  | 'other';

export interface LessonContent {
  core: string[];
  structure: { pattern: string; note: string }[];
  usage: string[];
  changes: string[];
  pitfalls: string[];
  examples: { en: string; cn: string; note?: string }[];
  contrast: { a: string; b: string; diff: string }[];
}

export interface Option {
  key: 'A' | 'B' | 'C' | 'D';
  text: string;
}

export interface PublicQuestion {
  id: string;
  chapterId: string;
  kpId: string;
  type: 'single';
  stem: string;
  options: Option[];
  difficulty: Difficulty;
  pattern: string;
  source: string;
  favorited: boolean;
}

export interface GradedQuestion extends PublicQuestion {
  answer: 'A' | 'B' | 'C' | 'D';
  explanation: string;
  errorTypes: ErrorType[];
}

export interface KpProgress {
  kpId: string;
  chapterId: string;
  title: string;
  oneLiner: string;
  seq: number;
  status: KpStatus;
  mastery: number;
  attempts: number;
  correct: number;
  accuracy: number | null;
  distinctCorrect: number;
  days: number;
  wrongStreak: number;
  visited: boolean;
  lastAttemptAt: string | null;
  wrongCount: number;
  quickCount: number;
  practiceCount: number;
}

export interface ChapterSummary {
  id: string;
  seq: number;
  stage: StageId;
  title: string;
  subtitle: string;
  summary: string;
  examNote: string;
  estMinutes: number;
  examWeight: number;
  kpCount: number;
  questionCount: number;
  studiedCount: number;
  initialCount: number;
  masteredCount: number;
  reviewCount: number;
  accuracy: number | null;
  attempts: number;
  testScore: number | null;
  testTotal: number | null;
  testAt: string | null;
  status: ChapterStatus;
  dueWrong: number;
  activeWrong: number;
  progress: number;
}

export interface ChapterDetail extends ChapterSummary {
  knowledgePoints: KpProgress[];
}

export interface StageSummary {
  id: StageId;
  title: string;
  subtitle: string;
  chapters: ChapterSummary[];
  kpCount: number;
  masteredCount: number;
  studiedCount: number;
  progress: number;
}

export interface WrongItem {
  id: number;
  questionId: string;
  stem: string;
  options: Option[];
  answer: string;
  userAnswer: string;
  explanation: string;
  chapterId: string;
  chapterTitle: string;
  kpId: string;
  kpTitle: string;
  errorType: ErrorType;
  errorTypes: ErrorType[];
  difficulty: Difficulty;
  wrongCount: number;
  reviewCount: number;
  consecutiveWrong: number;
  correctStreak: number;
  box: number;
  firstWrongAt: string;
  lastWrongAt: string;
  lastReviewAt: string | null;
  lastReviewResult: 'correct' | 'wrong' | null;
  nextReviewAt: string;
  status: WrongStatus;
  note: string;
  favorited: boolean;
  due: boolean;
}

export interface DailyPlanBlock {
  id: 'grammar' | 'practice' | 'review' | 'reading';
  title: string;
  minutes: number;
  done: number;
  total: number;
  unit: string;
  href: string;
  description: string;
  completed: boolean;
  /** 今天没有这项任务（例如没有到期错题）时不参与完成率计算 */
  optional: boolean;
}

export interface PlanTask {
  id: string;
  kind: 'lesson' | 'practice' | 'review' | 'test';
  title: string;
  subtitle: string;
  href: string;
  minutes: number;
  count: number;
}

export interface TrendPoint {
  day: string;
  attempts: number;
  correct: number;
  accuracy: number | null;
  minutes: number;
  newWrong: number;
  reviews: number;
}

export interface WeakPoint {
  kpId: string;
  title: string;
  chapterId: string;
  chapterTitle: string;
  mastery: number;
  wrongCount: number;
  status: KpStatus;
}

export interface DashboardData {
  date: string;
  daysToExam: number;
  stats: StudyStats;
  currentStage: StageSummary | null;
  currentChapter: ChapterSummary | null;
  nextLesson: { kpId: string; title: string; chapterId: string; chapterTitle: string; stage: StageId } | null;
  continueLesson: { kpId: string; title: string; chapterId: string; chapterTitle: string } | null;
  plan: { blocks: DailyPlanBlock[]; tasks: PlanTask[]; targetMinutes: number; plannedMinutes: number };
  trend: TrendPoint[];
  weakPoints: WeakPoint[];
  recentWrong: Pick<WrongItem, 'id' | 'stem' | 'kpId' | 'kpTitle' | 'chapterTitle' | 'wrongCount' | 'lastWrongAt' | 'nextReviewAt' | 'due'>[];
}

export interface OverallProgress {
  stats: DashboardData['stats'];
  byStage: {
    id: StageId;
    title: string;
    subtitle: string;
    chapters: number;
    chaptersDone: number;
    kps: number;
    mastered: number;
    studied: number;
    accuracy: number | null;
    progress: number;
  }[];
  chapterStatusCount: Record<ChapterStatus, number>;
  kpStatusCount: Record<KpStatus, number>;
  difficulty: { difficulty: Difficulty; attempts: number; correct: number; accuracy: number | null }[];
  errorTypes: { type: ErrorType; count: number; active: number }[];
  trend: TrendPoint[];
  recent: { day: string; label: string; attempts: number; accuracy: number | null }[];
  wrongTrend: { day: string; newWrong: number; reviewed: number; reviewCorrect: number }[];
}

export interface SettingsPublic {
  dailyMinutes: { grammar: number; practice: number; review: number; reading: number };
  examDate: string;
  startDate: string;
  dailyNewKps: number;
  ai: { baseUrl: string; model: string; enabled: boolean; hasKey: boolean; temperature: number };
  data: { dbPath: string; questions: number; kps: number; chapters: number; lastBackup: string | null };
}

export interface StudyStats {
  totalStudyMinutes: number;
  todayStudyMinutes: number;
  streakDays: number;
  totalAttempts: number;
  accuracy: number | null;
  todayAttempts: number;
  todayCorrect: number;
  todayWrong: number;
  totalKps: number;
  masteredKps: number;
  studiedKps: number;
  totalChapters: number;
  completedChapters: number;
  studiedChapters: number;
  courseProgress: number;
  kpMasteryRate: number;
  dueWrong: number;
  activeWrong: number;
  todayNewWrong: number;
  reviewCompletion: number | null;
}

export interface KpStateBrief {
  kpId: string;
  title: string;
  chapterId: string;
  chapterTitle?: string;
  status: KpStatus;
  mastery: number;
  accuracy: number | null;
  attempts: number;
  correct: number;
  statusChanged: boolean;
  previousStatus: string | null;
}

export interface AttemptResult {
  correct: boolean;
  selected: string;
  answer: 'A' | 'B' | 'C' | 'D';
  explanation: string;
  question: GradedQuestion;
  kp: KpStateBrief;
  wrong: {
    opened: boolean;
    itemId: number | null;
    consecutiveWrong: number;
    wrongCount: number;
    weaknessTriggered: boolean;
    nextReviewAt: string | null;
  };
  stats: StudyStats;
}

export interface ReviewResult {
  correct: boolean;
  selected: string;
  answer: 'A' | 'B' | 'C' | 'D';
  explanation: string;
  question: GradedQuestion;
  kp: KpStateBrief;
  item: {
    id: number;
    wrongCount: number;
    reviewCount: number;
    consecutiveWrong: number;
    correctStreak: number;
    box: number;
    nextReviewAt: string;
    weaknessTriggered: boolean;
  };
  weaknessTriggered: boolean;
  stats: StudyStats;
}

export interface KpDetail {
  kp: {
    id: string;
    title: string;
    oneLiner: string;
    chapterId: string;
    chapterTitle: string;
    seq: number;
    content: LessonContent;
    quickCount: number;
    practiceCount: number;
    status: KpStatus;
    mastery: number;
    accuracy: number | null;
    attempts: number;
    correct: number;
    wrongCount: number;
    visited: boolean;
    lastAttemptAt: string | null;
  };
  chapter: ChapterSummary;
  quickCheck: PublicQuestion[];
  stage: StageId;
  neighbors: {
    prev: { kpId: string; title: string; chapterId: string } | null;
    next: { kpId: string; title: string; chapterId: string } | null;
  };
  relatedWrong: { id: number; stem: string; wrongCount: number; nextReviewAt: string; due: boolean }[];
  chapterKps: { kpId: string; title: string; status: KpStatus; mastery: number; seq: number }[];
}

export interface CatalogData {
  stages: StageSummary[];
  summary: {
    chapters: number;
    kps: number;
    studied: number;
    mastered: number;
    review: number;
    progress: number;
    nextKpId: string | null;
  };
}

export interface WrongbookData {
  stats: {
    total: number;
    active: number;
    due: number;
    mastered: number;
    dismissed: number;
    todayNew: number;
    todayReviewed: number;
    reviewAccuracy: number | null;
    totalWrongAttempts: number;
  };
  items: WrongItem[];
  total: number;
  facets: {
    chapters: { id: string; title: string; count: number }[];
    kps: { id: string; title: string; chapterId: string; chapterTitle: string; count: number }[];
    errorTypes: { type: ErrorType; label: string; count: number }[];
  };
  weakPoints: WeakPoint[];
  reviewTrend: { day: string; newWrong: number; reviewed: number; reviewCorrect: number }[];
}

export interface ReviewSessionData {
  dueCount: number;
  items: WrongItem[];
  intervals: number[];
  upcoming: { day: string; count: number }[];
}

export interface PlanData {
  date: string;
  daysToExam: number;
  targetMinutes: number;
  plannedMinutes: number;
  newKpTarget: number;
  dueCount: number;
  weakCount: number;
  blocks: DailyPlanBlock[];
  tasks: PlanTask[];
  schedule: { day: string; label: string; minutes: number; status: 'past' | 'today' | 'future' }[];
  note: string;
}

export interface BackupInfo {
  lastBackup: string | null;
  dbPath: string;
  backups: { file: string; size: number; createdAt: string }[];
  counts: { attempts: number; wrong: number; reviews: number; questions: number };
}

export interface AiExplainResult {
  ok: true;
  model: string;
  text: string;
}

export interface NetworkEndpoint {
  iface: string;
  address: string;
  url: string;
}

export interface NetworkInfo {
  port: number;
  hostname: string;
  bindHost: string;
  localUrl: string;
  primaryUrl: string | null;
  urls: NetworkEndpoint[];
}
