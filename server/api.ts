import os from 'node:os';
import path from 'node:path';
import { dayKey, PRACTICE_MODE_LABEL } from '../shared/domain.ts';
import type {
  BackupInfo, CatalogData, ChapterDetail, DashboardData, KpDetail, OverallProgress, PlanData,
  NetworkInfo, PracticeMode, PublicQuestion, ReviewSessionData, SettingsPublic, WrongbookData,
} from '../shared/types.ts';
import type { DB } from './db.ts';
import { getSettings, saveSettings, setMeta, touchDaily } from './db.ts';
import { HttpError, Router, sendFile } from './http.ts';
import { loadContent } from './content.ts';
import { selectQuestions, toPublic } from './questions.ts';
import { buildSnapshot } from './state.ts';
import { recordAttempt, submitReview } from './services/attempts.ts';
import { backupInfo, buildBackup, exportFileName, importBackup, resetProgress, writeBackupFile } from './services/backup.ts';
import { buildCatalog, buildChapterDetail, buildDashboard, buildKpDetail, buildProgress } from './services/read.ts';
import { buildDailyPlan } from './services/plan.ts';
import { buildReviewSession, buildWrongbook, toggleFavorite, updateWrongItem } from './services/wrongbook.ts';
import { aiCoach, explainQuestion, gradeSubjective, testAiConnection } from './services/ai.ts';
import { lanEndpoints } from './network.ts';

export interface ApiDeps {
  db: DB;
  root: string;
  dataDir: string;
  port: number;
  /** 离线版：文件相关能力降级，网络地址返回空 */
  offline?: boolean;
}

const MODES = new Set<PracticeMode>([
  'lesson_quick', 'lesson_practice', 'chapter', 'random', 'daily', 'weak', 'wrong', 'test', 'mock',
]);

function toMode(value: unknown): PracticeMode {
  const mode = String(value ?? 'random') as PracticeMode;
  if (!MODES.has(mode)) throw new HttpError(400, `未知的练习模式：${value}`);
  return mode;
}

function readFilters(url: URL) {
  return {
    chapterId: url.searchParams.get('chapterId') ?? undefined,
    kpId: url.searchParams.get('kpId') ?? undefined,
    errorType: url.searchParams.get('errorType') ?? undefined,
    minWrong: url.searchParams.get('minWrong') ? Number(url.searchParams.get('minWrong')) : undefined,
    status: url.searchParams.get('status') ?? undefined,
    due: url.searchParams.get('due') ?? undefined,
    reviewed: url.searchParams.get('reviewed') ?? undefined,
    sort: url.searchParams.get('sort') ?? undefined,
    search: url.searchParams.get('search') ?? undefined,
  };
}

function settingsPublic(db: DB, dataDir: string, offline = false): SettingsPublic {
  const s = getSettings(db);
  const info = backupInfo(db, path.join(dataDir, 'backups'));
  return {
    dailyMinutes: s.dailyMinutes,
    examDate: s.examDate,
    startDate: s.startDate,
    dailyNewKps: s.dailyNewKps,
    ai: {
      baseUrl: s.ai.baseUrl,
      model: s.ai.model,
      enabled: s.ai.enabled,
      hasKey: Boolean(s.ai.apiKey),
      temperature: s.ai.temperature,
    },
    data: {
      dbPath: offline ? '浏览器本地存储（IndexedDB）' : path.join(dataDir, 'study.db'),
      questions: info.counts.questions,
      kps: Number((db.prepare(`SELECT COUNT(*) AS n FROM knowledge_points`).get() as unknown as { n: number }).n),
      chapters: Number((db.prepare(`SELECT COUNT(*) AS n FROM chapters`).get() as unknown as { n: number }).n),
      lastBackup: info.lastBackup,
    },
  };
}

export function createApi(deps: ApiDeps): Router {
  const { db, dataDir } = deps;
  const router = new Router();
  const backupDir = path.join(dataDir, 'backups');

  router.add('GET', '/api/network', () => {
    if (deps.offline) {
      return {
        port: 0,
        hostname: 'phone',
        bindHost: 'offline',
        localUrl: '',
        primaryUrl: null,
        urls: [],
      } satisfies NetworkInfo;
    }
    const urls = lanEndpoints(deps.port);
    return {
      port: deps.port,
      hostname: os.hostname(),
      bindHost: typeof process !== 'undefined' ? process.env?.HOST ?? '0.0.0.0' : '0.0.0.0',
      localUrl: `http://127.0.0.1:${deps.port}`,
      primaryUrl: urls[0]?.url ?? null,
      urls,
    } satisfies NetworkInfo;
  });

  router.add('GET', '/api/health', () => {
    const counts = db.prepare(`SELECT
      (SELECT COUNT(*) FROM questions) AS questions,
      (SELECT COUNT(*) FROM knowledge_points) AS kps,
      (SELECT COUNT(*) FROM chapters) AS chapters,
      (SELECT COUNT(*) FROM attempts) AS attempts,
      (SELECT COUNT(*) FROM wrong_items) AS wrong`).get() as unknown as Record<string, number>;
    if (deps.offline) {
      return {
        ok: true,
        app: 'gd-english',
        version: '1.0.0-offline',
        mode: 'offline',
        time: new Date().toISOString(),
        counts,
        content: { hash: null, issues: [] },
      };
    }
    return {
      ok: true,
      app: 'gd-english',
      version: '1.0.0',
      time: new Date().toISOString(),
      counts,
      content: (() => {
        try {
          const bundle = loadContent(deps.root);
          return { hash: bundle.hash, issues: bundle.issues };
        } catch (e) {
          return { hash: null, issues: [(e as Error).message] };
        }
      })(),
    };
  });

  router.add('GET', '/api/dashboard', () => {
    const snap = buildSnapshot(db);
    return buildDashboard(db, snap, getSettings(db)) satisfies DashboardData;
  });

  router.add('GET', '/api/catalog', () => {
    const snap = buildSnapshot(db);
    return buildCatalog(snap) satisfies CatalogData;
  });

  router.add('GET', '/api/chapters/:id', ({ params }) => {
    const snap = buildSnapshot(db);
    const detail = buildChapterDetail(snap, params.id);
    if (!detail) throw new HttpError(404, '章节不存在');
    return detail satisfies ChapterDetail;
  });

  router.add('GET', '/api/kps/:id', ({ params }) => {
    const snap = buildSnapshot(db);
    const detail = buildKpDetail(db, snap, params.id);
    if (!detail) throw new HttpError(404, '知识点不存在');
    return detail satisfies KpDetail;
  });

  router.add('POST', '/api/kps/:id/visit', ({ params }) => {
    const row = db.prepare(`SELECT id, chapter_id FROM knowledge_points WHERE id = ?`).get(params.id) as unknown as
      { id: string; chapter_id: string } | undefined;
    if (!row) throw new HttpError(404, '知识点不存在');
    const nowIso = new Date().toISOString();
    const existing = db.prepare(`SELECT kp_id FROM kp_visits WHERE kp_id = ?`).get(params.id) as unknown as
      { kp_id: string } | undefined;
    if (existing) {
      db.prepare(`UPDATE kp_visits SET visits = visits + 1, last_visited_at = ? WHERE kp_id = ?`).run(nowIso, params.id);
    } else {
      db.prepare(`INSERT INTO kp_visits(kp_id, visits, first_visited_at, last_visited_at) VALUES (?, 1, ?, ?)`)
        .run(params.id, nowIso, nowIso);
    }
    const snap = buildSnapshot(db);
    const kp = snap.kpProgressById.get(params.id);
    return {
      ok: true,
      firstVisit: !existing,
      kp: kp ? { kpId: kp.kpId, status: kp.status, mastery: kp.mastery, visited: kp.visited } : null,
      stats: snap.stats,
    };
  });

  router.add('GET', '/api/questions', ({ url }) => {
    const mode = toMode(url.searchParams.get('mode'));
    const count = Number(url.searchParams.get('count') ?? (mode === 'test' ? 10 : mode === 'mock' ? 20 : 10));
    const exclude = (url.searchParams.get('exclude') ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    const snap = buildSnapshot(db);
    const chapterId = url.searchParams.get('chapterId') ?? undefined;
    const kpId = url.searchParams.get('kpId') ?? undefined;
    if ((mode === 'chapter' || mode === 'test') && !chapterId) throw new HttpError(400, '缺少 chapterId');
    if ((mode === 'lesson_quick' || mode === 'lesson_practice') && !kpId) throw new HttpError(400, '缺少 kpId');
    const rows = selectQuestions(db, snap, { mode, chapterId, kpId, count, excludeIds: exclude });
    const questions: PublicQuestion[] = rows.map((r) => toPublic(r, snap.favorites));
    return {
      mode,
      modeLabel: PRACTICE_MODE_LABEL[mode] ?? mode,
      chapterId: chapterId ?? null,
      kpId: kpId ?? null,
      questions,
      count: questions.length,
    };
  });

  router.add('POST', '/api/attempts', ({ body }) => {
    const payload = (body ?? {}) as Record<string, unknown>;
    const questionId = String(payload.questionId ?? '');
    if (!questionId) throw new HttpError(400, '缺少 questionId');
    const selected = String(payload.selected ?? '');
    const mode = toMode(payload.mode ?? 'random');
    return recordAttempt(db, {
      questionId,
      selected,
      mode,
      elapsedMs: Number(payload.elapsedMs ?? 0),
    });
  });

  router.add('POST', '/api/chapters/:id/test', ({ params, body }) => {
    const payload = (body ?? {}) as { answers?: { questionId?: string; selected?: string }[]; durationMs?: number };
    const answers = Array.isArray(payload.answers) ? payload.answers : [];
    if (!answers.length) throw new HttpError(400, '请至少作答一道题');
    if (answers.length > 60) throw new HttpError(400, '单次测试不能超过 60 题');
    const chapterExists = db.prepare(`SELECT id FROM chapters WHERE id = ?`).get(params.id) as unknown as
      { id: string } | undefined;
    if (!chapterExists) throw new HttpError(404, '章节不存在');
    const details = [];
    let correctCount = 0;
    for (const a of answers) {
      const qid = String(a.questionId ?? '');
      const row = db.prepare(`SELECT chapter_id FROM questions WHERE id = ?`).get(qid) as unknown as
        { chapter_id: string } | undefined;
      if (!row || row.chapter_id !== params.id) continue;
      const result = recordAttempt(db, {
        questionId: qid,
        selected: String(a.selected ?? ''),
        mode: 'test',
        elapsedMs: Math.round(Number(payload.durationMs ?? 0) / Math.max(answers.length, 1)),
      });
      if (result.correct) correctCount += 1;
      details.push({
        questionId: qid,
        stem: result.question.stem,
        options: result.question.options,
        selected: result.selected,
        answer: result.answer,
        correct: result.correct,
        explanation: result.explanation,
        kpId: result.question.kpId,
        kpTitle: result.kp.title,
      });
    }
    const total = details.length;
    const now = new Date();
    db.prepare(`INSERT INTO chapter_tests(chapter_id, correct, total, duration_ms, taken_at, day) VALUES (?, ?, ?, ?, ?, ?)`)
      .run(params.id, correctCount, total, Math.max(0, Math.round(Number(payload.durationMs ?? 0))),
        now.toISOString(), dayKey(now));
    const snap = buildSnapshot(db);
    const chapter = snap.chapterByIdSummary.get(params.id);
    return {
      chapterId: params.id,
      chapter,
      correct: correctCount,
      total,
      score: total > 0 ? Math.round((correctCount / total) * 100) : 0,
      details,
      stats: snap.stats,
    };
  });

  router.add('POST', '/api/questions/:id/favorite', ({ params }) => toggleFavorite(db, params.id));

  router.add('GET', '/api/wrongbook', ({ url }) => {
    const snap = buildSnapshot(db);
    return buildWrongbook(db, snap, readFilters(url)) satisfies WrongbookData;
  });

  router.add('PATCH', '/api/wrongbook/:id', ({ params, body }) => {
    const id = Number(params.id);
    if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, '无效的错题 id');
    const payload = (body ?? {}) as { note?: string; favorite?: boolean; status?: 'active' | 'mastered' | 'dismissed'; confirm?: boolean };
    return updateWrongItem(db, id, payload);
  });

  router.add('POST', '/api/wrongbook/:id/review', ({ params, body }) => {
    const id = Number(params.id);
    if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, '无效的错题 id');
    const payload = (body ?? {}) as { selected?: string };
    return submitReview(db, id, String(payload.selected ?? ''));
  });

  router.add('GET', '/api/review/session', ({ url }) => {
    const snap = buildSnapshot(db);
    const limit = Number(url.searchParams.get('limit') ?? 20);
    return buildReviewSession(db, snap, Number.isFinite(limit) ? limit : 20) satisfies ReviewSessionData;
  });

  router.add('GET', '/api/progress', () => {
    const snap = buildSnapshot(db);
    return buildProgress(db, snap) satisfies OverallProgress;
  });

  router.add('GET', '/api/progress/kps', () => {
    const snap = buildSnapshot(db);
    return snap.kpProgress.map((kp) => ({
      kpId: kp.kpId,
      title: kp.title,
      chapterId: kp.chapterId,
      status: kp.status,
      mastery: kp.mastery,
    }));
  });

  router.add('GET', '/api/plan', () => {
    const snap = buildSnapshot(db);
    return buildDailyPlan(db, snap, getSettings(db)) satisfies PlanData;
  });

  router.add('GET', '/api/settings', () => settingsPublic(db, dataDir, deps.offline));

  router.add('PUT', '/api/settings', ({ body }) => {
    const payload = (body ?? {}) as Record<string, unknown>;
    const current = getSettings(db);
    const next = { ...current };
    const clamp = (v: unknown, min: number, max: number, fallback: number) => {
      const n = Number(v);
      if (!Number.isFinite(n)) return fallback;
      return Math.max(min, Math.min(max, Math.round(n)));
    };
    if (payload.dailyMinutes && typeof payload.dailyMinutes === 'object') {
      const d = payload.dailyMinutes as Record<string, unknown>;
      next.dailyMinutes = {
        grammar: clamp(d.grammar, 5, 180, current.dailyMinutes.grammar),
        practice: clamp(d.practice, 5, 180, current.dailyMinutes.practice),
        review: clamp(d.review, 5, 180, current.dailyMinutes.review),
        reading: clamp(d.reading, 5, 180, current.dailyMinutes.reading),
      };
    }
    if (payload.examDate !== undefined) {
      const value = String(payload.examDate);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new HttpError(400, '考试日期格式应为 YYYY-MM-DD');
      next.examDate = value;
    }
    if (payload.dailyNewKps !== undefined) {
      next.dailyNewKps = clamp(payload.dailyNewKps, 1, 10, current.dailyNewKps);
    }
    if (payload.ai && typeof payload.ai === 'object') {
      const ai = payload.ai as Record<string, unknown>;
      const baseUrl = ai.baseUrl !== undefined ? String(ai.baseUrl).trim() : current.ai.baseUrl;
      if (baseUrl && !/^https?:\/\//i.test(baseUrl)) throw new HttpError(400, 'API Base URL 必须以 http:// 或 https:// 开头');
      const model = ai.model !== undefined ? String(ai.model).trim() : current.ai.model;
      if (ai.model !== undefined && !model) throw new HttpError(400, '模型名不能为空');
      const temperature = ai.temperature !== undefined
        ? Math.max(0, Math.min(2, Number(ai.temperature) || 0))
        : current.ai.temperature;
      next.ai = {
        baseUrl,
        model,
        temperature,
        enabled: ai.enabled !== undefined ? Boolean(ai.enabled) : current.ai.enabled,
        apiKey: ai.apiKey === undefined ? current.ai.apiKey : String(ai.apiKey).trim(),
      };
      if (next.ai.enabled && !next.ai.apiKey) {
        throw new HttpError(400, '开启 AI 功能需要先填写 API Key');
      }
    }
    saveSettings(db, next);
    return settingsPublic(db, dataDir, deps.offline);
  });

  router.add('POST', '/api/ai/explain', async ({ body }) => {
    const payload = (body ?? {}) as { questionId?: string; selected?: string };
    if (!payload.questionId) throw new HttpError(400, '缺少 questionId');
    return explainQuestion(db, String(payload.questionId), String(payload.selected ?? ''));
  });

  router.add('POST', '/api/ai/test', async () => testAiConnection(db));

  router.add('POST', '/api/ai/coach', async ({ body }) => {
    const payload = (body ?? {}) as { kpTitle?: string; message?: string };
    return aiCoach(db, payload);
  });

  router.add('POST', '/api/ai/grade', async ({ body }) => {
    const payload = (body ?? {}) as { kind?: string; prompt?: string; reference?: string; answer?: string };
    return gradeSubjective(db, payload);
  });

  router.add('POST', '/api/study/heartbeat', ({ body }) => {
    const payload = (body ?? {}) as { seconds?: number };
    const seconds = Math.max(0, Math.min(120, Math.round(Number(payload.seconds) || 0)));
    if (seconds <= 0) return { ok: true, todayStudyMinutes: 0 };
    const now = new Date();
    const today = dayKey(now);
    touchDaily(db, today, { studySeconds: seconds });
    setMeta(db, 'last_heartbeat_at', now.toISOString());
    const row = db.prepare(`SELECT study_seconds FROM daily_stats WHERE day = ?`).get(today) as unknown as
      { study_seconds: number } | undefined;
    return {
      ok: true,
      todayStudyMinutes: Math.round(((row?.study_seconds ?? 0) / 60) * 10) / 10,
      day: today,
    };
  });

  router.add('GET', '/api/backup/info', () => backupInfo(db, backupDir) satisfies BackupInfo);

  router.add('GET', '/api/backup/export', ({ res }) => {
    if (deps.offline) return buildBackup(db);
    const { file } = writeBackupFile(db, backupDir);
    sendFile(res, file, 'application/json; charset=utf-8', exportFileName());
    return undefined;
  });

  router.add('GET', '/api/backup/export-json', () => buildBackup(db));

  router.add('POST', '/api/backup/snapshot', () => {
    if (deps.offline) {
      const data = buildBackup(db);
      return {
        ok: true,
        file: 'offline-browser-storage',
        exportedAt: data.exportedAt,
        counts: Object.fromEntries(Object.entries(data.data).map(([key, rows]) => [key, rows.length])),
      };
    }
    const { file, data } = writeBackupFile(db, backupDir);
    return {
      ok: true,
      file: path.basename(file),
      exportedAt: data.exportedAt,
      counts: Object.fromEntries(Object.entries(data.data).map(([k, v]) => [k, v.length])),
    };
  });

  router.add('POST', '/api/backup/import', ({ body }) => {
    const payload = (body ?? {}) as Record<string, unknown>;
    const candidate = payload.backup ?? payload;
    const result = importBackup(db, candidate);
    const snap = buildSnapshot(db);
    return { ok: true, ...result, stats: snap.stats };
  });

  router.add('POST', '/api/progress/reset', ({ body }) => {
    const payload = (body ?? {}) as { confirm?: string };
    if (payload.confirm !== 'RESET') throw new HttpError(400, '清空学习记录需要输入 RESET 确认');
    writeBackupFile(db, backupDir);
    resetProgress(db);
    return { ok: true, stats: buildSnapshot(db).stats };
  });

  return router;
}
