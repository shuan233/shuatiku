import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { Difficulty, ErrorType, LessonContent, Option } from '../shared/types.ts';

export interface RawKp {
  id: string;
  title: string;
  oneLiner: string;
  content: LessonContent;
}

export interface RawChapter {
  id: string;
  title: string;
  subtitle: string;
  summary: string;
  examNote: string;
  knowledgePoints: RawKp[];
}

export interface RawQuestion {
  id: string;
  chapterId: string;
  kpId: string;
  type: 'single';
  stem: string;
  options: Option[];
  answer: 'A' | 'B' | 'C' | 'D';
  explanation: string;
  difficulty: Difficulty;
  errorTypes: ErrorType[];
  source: string;
  pattern: string;
}

export interface ChapterFile {
  chapter: RawChapter;
  questions: RawQuestion[];
}

export interface PlanChapter {
  id: string;
  seq: number;
  stage: 1 | 2 | 3;
  title: string;
  estMinutes: number;
  examWeight: number;
  focus: string;
  kps: { id: string; title: string; focus: string }[];
}

export interface Plan {
  version: string;
  exam: { name: string; examDate: string; startDate: string };
  stages: { id: 1 | 2 | 3; title: string; subtitle: string; chapterIds: string[] }[];
  chapters: PlanChapter[];
}

export interface ContentBundle {
  plan: Plan;
  chapters: ChapterFile[];
  hash: string;
  questions: number;
  kps: number;
  issues: string[];
}

export function loadContent(root: string): ContentBundle {
  const contentDir = path.join(root, 'content');
  const planRaw = fs.readFileSync(path.join(contentDir, 'plan.json'), 'utf8');
  const plan = JSON.parse(planRaw) as Plan;
  const chaptersDir = path.join(contentDir, 'chapters');
  const files = fs.existsSync(chaptersDir)
    ? fs.readdirSync(chaptersDir).filter((f) => f.endsWith('.json') && !f.startsWith('_')).sort()
    : [];

  const hasher = crypto.createHash('sha1');
  hasher.update(planRaw);
  const chapters: ChapterFile[] = [];
  const issues: string[] = [];
  for (const f of files) {
    const full = path.join(chaptersDir, f);
    const raw = fs.readFileSync(full, 'utf8');
    hasher.update(raw);
    try {
      const parsed = JSON.parse(raw) as ChapterFile;
      if (!parsed.chapter?.id || !Array.isArray(parsed.chapter.knowledgePoints)) {
        issues.push(`${f}: 缺少 chapter/knowledgePoints`);
        continue;
      }
      chapters.push(parsed);
    } catch (e) {
      issues.push(`${f}: JSON 解析失败 ${(e as Error).message}`);
    }
  }

  const planOrder = new Map(plan.chapters.map((c, i) => [c.id, i]));
  chapters.sort((a, b) => (planOrder.get(a.chapter.id) ?? 99) - (planOrder.get(b.chapter.id) ?? 99));

  return {
    plan,
    chapters,
    hash: hasher.digest('hex').slice(0, 16),
    questions: chapters.reduce((n, c) => n + c.questions.length, 0),
    kps: chapters.reduce((n, c) => n + c.chapter.knowledgePoints.length, 0),
    issues,
  };
}
