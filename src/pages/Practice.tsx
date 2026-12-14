import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import type {
  AttemptResult, CatalogData, ChapterDetail, ChapterSummary, KpDetail, PracticeMode, PublicQuestion, StudyStats,
} from '../../shared/types.ts';
import { PRACTICE_MODE_LABEL } from '../../shared/domain.ts';
import { Icon } from '../components/icons.tsx';
import { QuestionView } from '../components/QuestionView.tsx';
import {
  Chip, ConfirmDialog, Empty, ErrorState, PageHeader, Progress, Ring, Skeleton,
} from '../components/ui.tsx';
import { apiPost, qs } from '../lib/api.ts';
import { toast } from '../lib/toast.ts';
import { notifyStudyChanged, useApi, useDocumentTitle } from '../lib/useApi.ts';
import { formatMinutes, percent } from '../lib/format.ts';
import { newId, recordAnswer, recordAnswers, saveAppSettings, syncWrongbookMirror } from '../lib/db.ts';
import { useAppSettings, useDailyState } from '../lib/useStudyDb.ts';

interface QuestionsResponse {
  mode: PracticeMode;
  modeLabel: string;
  chapterId: string | null;
  kpId: string | null;
  questions: PublicQuestion[];
  count: number;
}

interface TestDetail {
  questionId: string;
  stem: string;
  options: { key: string; text: string }[];
  selected: string;
  answer: string;
  correct: boolean;
  explanation: string;
  kpId: string;
  kpTitle: string;
}

interface TestSubmission {
  chapterId: string;
  chapter?: ChapterSummary;
  correct: number;
  total: number;
  score: number;
  details: TestDetail[];
  stats: StudyStats;
}

const MODE_DESC: Record<PracticeMode, string> = {
  chapter: '按章节抽取，优先薄弱知识点',
  random: '全题库随机，避免连续同结构',
  daily: '综合今日新学与弱项',
  weak: '只练「需要复习 / 初步掌握」的知识点',
  test: '10 题章节测试，交卷后统一批改',
  mock: '20 题模拟卷，覆盖基础与核心语法',
  wrong: '到错题本按间隔复习',
  lesson_quick: '知识点快速检查',
  lesson_practice: '知识点专项练习',
};

function SetupScreen() {
  const navigate = useNavigate();
  const { data } = useApi<CatalogData>('/api/catalog');
  const [chapterId, setChapterId] = useState('');
  const chapters = data?.stages.flatMap((s) => s.chapters) ?? [];

  const start = (mode: PracticeMode, count: number, extra: Record<string, string> = {}) => {
    navigate(`/practice${qs({ mode, count, ...extra })}`);
  };

  return (
    <div className="page-enter">
      <PageHeader
        eyebrow="刷题训练"
        title="按目标组题，而不是漫无目的地刷"
        desc="六种练习模式共用同一套题库与批改逻辑。每道题提交后立即显示答案与解析，答错自动进入错题本。"
        actions={(
          <Link to="/wrong/review" className="btn btn-secondary">
            <Icon name="alert" size={15} /> 错题复习
          </Link>
        )}
      />

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        <button type="button" onClick={() => start('daily', 20)} className="card-achievement card-interactive group p-5 text-left">
          <div className="flex items-start justify-between">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-white"><Icon name="zap" size={18} /></span>
            <Icon name="arrowRight" size={16} className="text-ink-3 transition-transform group-hover:translate-x-1" />
          </div>
          <h3 className="mt-3 text-[15px] font-semibold text-ink">每日练习</h3>
          <p className="mt-1 text-[12.5px] text-ink-3">{MODE_DESC.daily} · 20 题</p>
        </button>

        <button type="button" onClick={() => start('random', 15)} className="card card-interactive group p-5 text-left">
          <div className="flex items-start justify-between">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-soft text-sky"><Icon name="refresh" size={18} /></span>
            <Icon name="arrowRight" size={16} className="text-ink-3 transition-transform group-hover:translate-x-1" />
          </div>
          <h3 className="mt-3 text-[15px] font-semibold text-ink">随机练习</h3>
          <p className="mt-1 text-[12.5px] text-ink-3">{MODE_DESC.random} · 15 题</p>
        </button>

        <button type="button" onClick={() => start('weak', 15)} className="card card-interactive group p-5 text-left">
          <div className="flex items-start justify-between">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-soft text-amber"><Icon name="target" size={18} /></span>
            <Icon name="arrowRight" size={16} className="text-ink-3 transition-transform group-hover:translate-x-1" />
          </div>
          <h3 className="mt-3 text-[15px] font-semibold text-ink">未掌握知识点</h3>
          <p className="mt-1 text-[12.5px] text-ink-3">{MODE_DESC.weak} · 15 题</p>
        </button>

        <button type="button" onClick={() => start('mock', 20)} className="card card-interactive group p-5 text-left">
          <div className="flex items-start justify-between">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-soft text-rose"><Icon name="clock" size={18} /></span>
            <Icon name="arrowRight" size={16} className="text-ink-3 transition-transform group-hover:translate-x-1" />
          </div>
          <h3 className="mt-3 text-[15px] font-semibold text-ink">模拟考试</h3>
          <p className="mt-1 text-[12.5px] text-ink-3">{MODE_DESC.mock} · 20 题</p>
        </button>

        <div className="card-soft p-5 md:col-span-2 xl:col-span-2">
          <div className="flex items-start justify-between">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-accent"><Icon name="book" size={18} /></span>
            <Chip tone="primary">章节模式</Chip>
          </div>
          <h3 className="mt-3 text-[15px] font-semibold text-ink">章节练习 / 章节测试</h3>
          <p className="mt-1 text-[12.5px] text-ink-3">选择章节后开始 10 题练习，或直接 10 题测试检验本章水平。</p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <select className="field" value={chapterId} onChange={(e) => setChapterId(e.target.value)} aria-label="选择章节">
              <option value="">选择要练的章节…</option>
              {chapters.map((chapter) => (
                <option key={chapter.id} value={chapter.id}>
                  {String(chapter.seq).padStart(2, '0')} {chapter.title}（{chapter.progress}%）
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn btn-secondary shrink-0"
              disabled={!chapterId}
              onClick={() => { if (chapterId) start('chapter', 10, { chapterId }); }}
            >
              章节练习
            </button>
            <button
              type="button"
              className="btn btn-primary shrink-0"
              disabled={!chapterId}
              onClick={() => { if (chapterId) start('test', 10, { chapterId }); }}
            >
              章节测试
            </button>
          </div>
        </div>

        <Link to="/wrong/review" className="card group flex flex-col justify-between p-5 transition-all hover:-translate-y-0.5 hover:border-line-strong">
          <div className="flex items-start justify-between">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-rose-soft text-rose"><Icon name="alert" size={17} /></span>
            <Icon name="arrowRight" size={16} className="text-ink-3 transition-transform group-hover:translate-x-1" />
          </div>
          <div>
            <h3 className="mt-3 text-[15px] font-semibold text-ink">错题练习</h3>
            <p className="mt-1 text-[12.5px] text-ink-3">按 1 / 3 / 7 / 14 / 30 天间隔复习到期错题</p>
          </div>
        </Link>
      </div>
    </div>
  );
}

function ResultScreen({
  mode,
  results,
  testResult,
  elapsedSeconds,
  onRetry,
  contextTitle,
}: {
  mode: PracticeMode;
  results: AttemptResult[];
  testResult: TestSubmission | null;
  elapsedSeconds: number;
  onRetry: () => void;
  contextTitle: string;
}) {
  const total = testResult ? testResult.total : results.length;
  const correct = testResult ? testResult.correct : results.filter((r) => r.correct).length;
  const answered = testResult ? testResult.total : results.length;
  const wrongKps = new Map<string, { title: string; count: number }>();
  const detailList: TestDetail[] = testResult
    ? testResult.details
    : results.map((r) => ({
      questionId: r.question.id,
      stem: r.question.stem,
      options: r.question.options,
      selected: r.selected,
      answer: r.answer,
      correct: r.correct,
      explanation: r.explanation,
      kpId: r.question.kpId,
      kpTitle: r.kp.title,
    }));
  for (const d of detailList) {
    if (!d.correct) {
      const item = wrongKps.get(d.kpId) ?? { title: d.kpTitle, count: 0 };
      item.count += 1;
      wrongKps.set(d.kpId, item);
    }
  }
  const accuracy = answered > 0 ? correct / answered : null;
  const daily = useDailyState();
  const completedToday = Boolean(
    daily && daily.vocabularyGoal > 0 && daily.questionGoal > 0
    && daily.vocabularyDone >= daily.vocabularyGoal && daily.questionDone >= daily.questionGoal,
  );

  return (
    <div className="page-enter mx-auto max-w-3xl">
      <div className="card overflow-hidden">
        <div className="flex flex-col items-center gap-5 border-b border-line bg-primary-soft p-7 sm:flex-row sm:items-center">
          <Ring
            value={accuracy === null ? 0 : Math.round(accuracy * 100)}
            size={96}
            stroke={7}
            track="var(--line)"
            label={accuracy === null ? '—' : `${Math.round(accuracy * 100)}%`}
            sub="正确率"
          />
          <div className="flex-1 text-center sm:text-left">
            <div className="eyebrow">{testResult ? '章节测试完成' : '练习完成'}</div>
            <h2 className="mt-1 text-[23px] font-semibold tracking-[-0.02em] text-ink">{contextTitle}</h2>
            <div className="mt-2 flex flex-wrap justify-center gap-x-5 gap-y-1 text-[12.5px] text-ink-2 sm:justify-start">
              <span>答对 <b className="text-ink">{correct}</b> / {answered} 题</span>
              <span>用时 {formatMinutes(elapsedSeconds / 60)}</span>
              <span>{PRACTICE_MODE_LABEL[mode] ?? mode}</span>
            </div>
          </div>
        </div>

        {completedToday && daily ? (
          <div className="border-b border-line bg-green-soft px-6 py-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[14px] font-semibold text-ink">今天完成了</div>
                <div className="mt-1 text-[13px] text-ink-2">
                  {daily.vocabularyDone} 个单词 · {daily.questionDone} 道练习题 · 正确率 {percent(daily.accuracy)}
                </div>
              </div>
              <span className="text-[13px] font-medium text-green">明天继续保持</span>
            </div>
          </div>
        ) : null}

        {wrongKps.size > 0 ? (
          <div className="border-b border-line bg-amber-soft/40 px-6 py-4">
            <div className="flex items-center gap-2 text-[12.5px] font-medium text-amber">
              <Icon name="alert" size={14} /> 需要关注的薄弱点
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {[...wrongKps.entries()].map(([kpId, info]) => (
                <Link key={kpId} to={`/lesson/${kpId}`} className="chip tone-amber hover:opacity-80">
                  {info.title} × {info.count}
                </Link>
              ))}
            </div>
          </div>
        ) : null}

        <div className="max-h-[52vh] overflow-y-auto p-5">
          <div className="mb-3 flex items-center justify-between text-[12px] text-ink-3">
            <span>逐题回顾</span>
            <span>{detailList.length} 题</span>
          </div>
          <div className="space-y-3">
            {detailList.map((detail, i) => {
              const correctOption = detail.options.find((o) => o.key === detail.answer);
              const chosen = detail.options.find((o) => o.key === detail.selected);
              return (
                <div key={detail.questionId + i} className={`rounded-xl border p-3.5 ${detail.correct ? 'border-green/25 bg-green-soft/30' : 'border-rose/25 bg-rose-soft/25'}`}>
                  <div className="flex items-start gap-2.5">
                    <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-white ${detail.correct ? 'bg-green' : 'bg-rose'}`}>
                      <Icon name={detail.correct ? 'check' : 'x'} size={11} strokeWidth={3} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] leading-relaxed text-ink">{i + 1}. {detail.stem}</div>
                      <div className="mt-1.5 space-y-0.5 text-[11.5px]">
                        <div className="text-ink-2">正确答案：<b className="text-green">{detail.answer}. {correctOption?.text}</b></div>
                        {!detail.correct ? (
                          <div className="text-ink-2">你的选择：<b className="text-rose">{detail.selected}. {chosen?.text}</b></div>
                        ) : null}
                        <div className="mt-1 leading-relaxed text-ink-3">{detail.explanation}</div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className="btn btn-primary" onClick={onRetry}>
          <Icon name="refresh" size={14} /> 再来一组
        </button>
        <Link to="/wrong/review" className="btn btn-secondary">
          <Icon name="alert" size={14} /> 复习错题
        </Link>
        <Link to="/course" className="btn btn-secondary">回到课程</Link>
        <Link to="/" className="btn btn-ghost">返回首页</Link>
      </div>
    </div>
  );
}

export function Practice() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const mode = (searchParams.get('mode') ?? '') as PracticeMode | '';
  const chapterId = searchParams.get('chapterId') ?? '';
  const kpId = searchParams.get('kpId') ?? '';
  const countParam = Number(searchParams.get('count') ?? 0);
  const isTestLike = mode === 'test' || mode === 'mock';

  const questionsPath = mode
    ? `/api/questions${qs({
      mode,
      chapterId: chapterId || undefined,
      kpId: kpId || undefined,
      count: countParam || (mode === 'test' ? 10 : mode === 'mock' ? 20 : 10),
    })}`
    : null;
  const { data, loading, error, reload } = useApi<QuestionsResponse>(questionsPath, [], { refreshOnStudy: false });
  const { data: chapterData } = useApi<ChapterDetail>(chapterId ? `/api/chapters/${chapterId}` : null);
  const { data: kpData } = useApi<KpDetail>(kpId ? `/api/kps/${kpId}` : null);

  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<Record<string, string>>({});
  const [answers, setAnswers] = useState<Record<string, AttemptResult>>({});
  const [testAnswers, setTestAnswers] = useState<Record<string, string>>({});
  const [testResult, setTestResult] = useState<TestSubmission | null>(null);
  const [favorites, setFavorites] = useState<Record<string, boolean>>({});
  const [skipped, setSkipped] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const submittingRef = useRef(false);
  const [showResult, setShowResult] = useState(false);
  const [startedAt, setStartedAt] = useState(Date.now());
  const [now, setNow] = useState(Date.now());
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [questionTimer, setQuestionTimer] = useState(Date.now());
  const settings = useAppSettings();
  const [focus, setFocus] = useState(false);
  const [focusInitialized, setFocusInitialized] = useState(false);
  const [sessionId, setSessionId] = useState(() => newId('practice'));

  useDocumentTitle(mode ? PRACTICE_MODE_LABEL[mode] ?? '刷题' : '刷题训练');

  useEffect(() => {
    setIndex(0);
    setSelected({});
    setAnswers({});
    setTestAnswers({});
    setTestResult(null);
    setSkipped([]);
    setShowResult(false);
    setStartedAt(Date.now());
    setQuestionTimer(Date.now());
    setSessionId(newId('practice'));
  }, [questionsPath]);

  useEffect(() => {
    if (!settings || focusInitialized) return;
    setFocus(settings.focusMode);
    setFocusInitialized(true);
  }, [settings, focusInitialized]);

  useEffect(() => {
    document.body.classList.toggle('focus-mode', focus);
    return () => { document.body.classList.remove('focus-mode'); };
  }, [focus]);

  useEffect(() => {
    if (!questionsPath || showResult) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [questionsPath, showResult]);

  const questions = data?.questions ?? [];
  const current = questions[index];
  const currentAnswer = current ? answers[current.id] : undefined;
  const currentSelection = current
    ? (currentAnswer ? currentAnswer.selected : (isTestLike ? testAnswers[current.id] : selected[current.id]) ?? null)
    : null;
  const answeredCount = Object.keys(answers).length;
  const testAnsweredCount = Object.keys(testAnswers).length;
  const elapsedSeconds = Math.max(0, Math.round((now - startedAt) / 1000));

  const contextTitle = useMemo(() => {
    if (mode === 'test' || mode === 'chapter') return chapterData ? chapterData.title : '章节练习';
    if (mode === 'lesson_quick' || mode === 'lesson_practice') return kpData ? kpData.kp.title : '知识点练习';
    if (mode === 'mock') return '模拟考试 · 20 题';
    if (mode === 'daily') return '每日练习';
    if (mode === 'weak') return '未掌握知识点练习';
    if (mode === 'random') return '随机练习';
    return '练习';
  }, [mode, chapterData, kpData]);

  if (!mode) return <SetupScreen />;
  if (mode === 'wrong') {
    return (
      <div className="mx-auto max-w-xl">
        <Empty
          icon="alert"
          title="错题练习在错题本里"
          desc="错题复习需要按到期时间安排，请进入错题复习模式。"
          action={<Link to="/wrong/review" className="btn btn-primary">进入错题复习</Link>}
        />
      </div>
    );
  }

  if (loading && !data) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }
  if (error || !data) return <ErrorState message={error ?? '题目加载失败'} onRetry={reload} />;

  if (showResult) {
    return (
      <ResultScreen
        mode={mode}
        results={Object.values(answers)}
        testResult={testResult}
        elapsedSeconds={elapsedSeconds}
        contextTitle={contextTitle}
        onRetry={() => {
          setAnswers({});
          setTestAnswers({});
          setTestResult(null);
          setShowResult(false);
          setIndex(0);
          setSelected({});
          setSkipped([]);
          setStartedAt(Date.now());
          setQuestionTimer(Date.now());
          reload();
          window.scrollTo({ top: 0 });
        }}
      />
    );
  }

  if (questions.length === 0) {
    return (
      <div className="mx-auto max-w-2xl">
        <Empty
          icon="book"
          title="这组没有可用题目"
          desc="该知识点可能还没有录入题目，或当前筛选条件下没有题目。"
          action={<Link to="/course" className="btn btn-secondary">回到课程目录</Link>}
        />
      </div>
    );
  }

  async function submit(key: string): Promise<void> {
    if (!current || !key || busy || currentAnswer || submittingRef.current) return;
    if (isTestLike) return;
    submittingRef.current = true;
    setBusy(true);
    setSelected((prev) => ({ ...prev, [current.id]: key }));
    try {
      const result = await apiPost<AttemptResult>('/api/attempts', {
        questionId: current.id,
        selected: key,
        mode,
        elapsedMs: Date.now() - questionTimer,
      });
      setAnswers((prev) => ({ ...prev, [current.id]: result }));
      try {
        await recordAnswer({
          questionId: result.question.id,
          userAnswer: result.selected,
          correctAnswer: result.answer,
          isCorrect: result.correct,
          sessionId,
          mode,
          kpId: result.question.kpId,
          chapterId: result.question.chapterId,
          wrong: {
            itemId: result.wrong.itemId,
            wrongCount: result.wrong.wrongCount,
            nextReviewAt: result.wrong.nextReviewAt,
          },
        });
      } catch (dbError) {
        console.warn('答题记录写入 ShuaTiKuDB 失败', dbError);
      }
      notifyStudyChanged();
      if (!result.correct) toast('回答错误，已加入错题本', 'info');
    } catch (e) {
      toast(e instanceof Error ? e.message : '提交失败', 'error');
    } finally {
      setBusy(false);
      submittingRef.current = false;
    }
  }

  async function toggleFavorite(questionId: string): Promise<void> {
    try {
      const res = await apiPost<{ favorited: boolean }>(`/api/questions/${questionId}/favorite`);
      setFavorites((prev) => ({ ...prev, [questionId]: res.favorited }));
      toast(res.favorited ? '已收藏' : '已取消收藏', 'success');
    } catch {
      toast('收藏失败', 'error');
    }
  }

  function next(): void {
    if (index < questions.length - 1) {
      setIndex(index + 1);
      setQuestionTimer(Date.now());
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      setShowResult(true);
    }
  }

  function prev(): void {
    if (index > 0) {
      setIndex(index - 1);
      setQuestionTimer(Date.now());
    }
  }

  function skip(): void {
    if (!current) return;
    setSkipped((prev) => [...new Set([...prev, current.id])]);
    if (index < questions.length - 1) {
      setIndex(index + 1);
      setQuestionTimer(Date.now());
    } else {
      setShowResult(true);
    }
  }

  async function submitTest(force = false): Promise<void> {
    if (!force && testAnsweredCount < questions.length) {
      setConfirmSubmit(true);
      return;
    }
    setConfirmSubmit(false);
    if (submittingRef.current) return;
    submittingRef.current = true;
    setBusy(true);
    try {
      if (mode === 'test' && chapterId) {
        const res = await apiPost<TestSubmission>(`/api/chapters/${chapterId}/test`, {
          answers: questions.map((q) => ({ questionId: q.id, selected: testAnswers[q.id] ?? '' })).filter((a) => a.selected),
          durationMs: Date.now() - startedAt,
        });
        setTestResult(res);
        try {
          await recordAnswers(res.details.filter((detail) => detail.selected).map((detail) => ({
            questionId: detail.questionId,
            userAnswer: detail.selected,
            correctAnswer: detail.answer,
            isCorrect: detail.correct,
            sessionId,
            mode,
            kpId: detail.kpId,
            chapterId: chapterId || undefined,
            wrong: detail.correct ? undefined : { itemId: null, wrongCount: 0, nextReviewAt: null },
          })));
          await syncWrongbookMirror();
        } catch (dbError) {
          console.warn('测试答题记录写入 ShuaTiKuDB 失败', dbError);
        }
      } else {
        const collected: AttemptResult[] = [];
        for (const q of questions) {
          const picked = testAnswers[q.id];
          if (!picked) continue;
          const result = await apiPost<AttemptResult>('/api/attempts', {
            questionId: q.id,
            selected: picked,
            mode,
            elapsedMs: Math.round((Date.now() - startedAt) / questions.length),
          });
          collected.push(result);
        }
        setAnswers(Object.fromEntries(collected.map((r) => [r.question.id, r])));
        try {
          await recordAnswers(collected.map((result) => ({
            questionId: result.question.id,
            userAnswer: result.selected,
            correctAnswer: result.answer,
            isCorrect: result.correct,
            sessionId,
            mode,
            kpId: result.question.kpId,
            chapterId: result.question.chapterId,
            wrong: {
              itemId: result.wrong.itemId,
              wrongCount: result.wrong.wrongCount,
              nextReviewAt: result.wrong.nextReviewAt,
            },
          })));
          await syncWrongbookMirror();
        } catch (dbError) {
          console.warn('测试答题记录写入 ShuaTiKuDB 失败', dbError);
        }
      }
      notifyStudyChanged();
      setShowResult(true);
      window.scrollTo({ top: 0 });
    } catch (e) {
      toast(e instanceof Error ? e.message : '交卷失败', 'error');
    } finally {
      setBusy(false);
      submittingRef.current = false;
    }
  }

  const progressValue = isTestLike
    ? (testAnsweredCount / questions.length) * 100
    : (answeredCount / questions.length) * 100;

  return (
    <div className="practice-page practice-stage page-enter">
      <div className="practice-top mb-4">
        <div className="flex items-center gap-2">
          <Link to="/practice" className="btn btn-ghost btn-sm px-2" aria-label="退出练习">
            <Icon name="arrowLeft" size={15} />
          </Link>
          <div>
            <div className="text-[12px] text-ink-3">{PRACTICE_MODE_LABEL[mode] ?? '练习'}</div>
            <h1 className="text-[17px] font-semibold tracking-[-0.01em] text-ink">{contextTitle}</h1>
          </div>
        </div>
        <div className="flex items-center gap-2 text-[12.5px] tabular-nums text-ink-3">
          <span className="flex items-center gap-1"><Icon name="clock" size={12} /> {Math.floor(elapsedSeconds / 60)}:{String(elapsedSeconds % 60).padStart(2, '0')}</span>
          <span>{isTestLike ? testAnsweredCount : answeredCount} / {questions.length}</span>
          <button
            type="button"
            className={`btn btn-ghost btn-sm px-2 ${focus ? 'text-primary' : ''}`}
            onClick={() => {
              const nextFocus = !focus;
              setFocus(nextFocus);
              void saveAppSettings({ focusMode: nextFocus });
            }}
            title={focus ? '退出专注模式' : '专注模式'}
            aria-label={focus ? '退出专注模式' : '开启专注模式'}
          >
            <Icon name="eye" size={16} />
            <span className="hidden sm:inline">{focus ? '退出专注' : '专注'}</span>
          </button>
        </div>
      </div>

      <div className="mb-4">
        <Progress value={progressValue} tone={isTestLike ? 'sky' : 'accent'} />
      </div>

      {isTestLike ? (
        <div className="card-flat mb-4 flex flex-wrap gap-1.5 p-3">
          {questions.map((q, i) => (
            <button
              key={q.id}
              type="button"
              onClick={() => setIndex(i)}
              className={`h-8 w-8 rounded-lg border text-[12px] tabular-nums transition-colors ${
                i === index
                  ? 'border-accent bg-accent text-accent-ink shadow-[0_6px_16px_-10px_rgba(98,91,255,.8)]'
                  : testAnswers[q.id]
                    ? 'border-line-strong bg-surface-2 text-ink'
                    : 'border-line text-ink-3 hover:border-line-strong'
              }`}
            >
              {i + 1}
            </button>
          ))}
          <button type="button" className="btn btn-primary btn-sm ml-auto" onClick={() => submitTest()} disabled={busy}>
            {busy ? '批改中…' : '交卷'}
          </button>
        </div>
      ) : null}

      {current ? (
        <div className="pt-2">
          <QuestionView
            question={current}
            selected={currentSelection}
            onSelect={(key) => {
              if (currentAnswer || busy) return;
              if (isTestLike) setTestAnswers((prev) => ({ ...prev, [current.id]: key }));
              else void submit(key);
            }}
            result={currentAnswer ?? null}
            disabled={isTestLike ? busy : Boolean(currentAnswer) || busy}
            favorited={favorites[current.id] ?? current.favorited}
            onToggleFavorite={() => toggleFavorite(current.id)}
            index={index + 1}
            total={questions.length}
          >
            {!isTestLike ? (
              currentAnswer ? (
                <button type="button" className="btn btn-primary btn-sm" onClick={next}>
                  {index < questions.length - 1 ? '下一题' : '查看练习结果'} <Icon name="arrowRight" size={13} />
                </button>
              ) : (
                <span className="text-[13px] text-ink-3">{busy ? '正在判题…' : '选择答案后立即判题'}</span>
              )
            ) : (
              <span className="text-[13px] text-ink-3">
                {testAnswers[current.id] ? '已选择，可以继续修改，交卷后统一批改' : '请选择答案'}
              </span>
            )}
          </QuestionView>

          {currentAnswer?.kp.statusChanged ? (
            <div className="mt-3 flex items-center gap-2 rounded-lg border border-accent/25 bg-accent-soft/50 px-3 py-2 text-[11.5px] text-accent">
              <Icon name="sparkles" size={13} />
              知识点状态更新：{currentAnswer.kp.status === 'mastered' ? '「已掌握」' : currentAnswer.kp.status === 'initial' ? '「初步掌握」' : currentAnswer.kp.status === 'review' ? '「需要复习」' : '「学习中」'}
              · 当前掌握度 {currentAnswer.kp.mastery}%
            </div>
          ) : null}

          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
            <div className="flex gap-2">
              <button type="button" className="btn btn-secondary btn-sm" onClick={prev} disabled={index === 0}>
                <Icon name="chevronLeft" size={13} /> 上一题
              </button>
              {!isTestLike && !currentAnswer ? (
                <button type="button" className="btn btn-ghost btn-sm" onClick={skip}>跳过</button>
              ) : null}
              {isTestLike && !currentAnswer ? (
                <button type="button" className="btn btn-ghost btn-sm" onClick={next} disabled={index === questions.length - 1}>
                  下一题 <Icon name="chevronRight" size={13} />
                </button>
              ) : null}
            </div>
            <div className="flex items-center gap-3 text-[11px] text-ink-3">
              {skipped.length > 0 ? <span>已跳过 {skipped.length} 题</span> : null}
              <span>{mode === 'weak' ? '薄弱点优先' : mode === 'daily' ? '每日混合' : '避免连续同结构'}</span>
            </div>
          </div>
        </div>
      ) : null}

      {!isTestLike ? (
        <div className="mt-4 flex justify-center">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowResult(true)}>
            结束本组练习并查看结果
          </button>
        </div>
      ) : null}

      <ConfirmDialog
        open={confirmSubmit}
        title="还有题目未作答"
        message={`共 ${questions.length} 题，已作答 ${testAnsweredCount} 题。未作答的题目不会计入本次成绩，确定交卷吗？`}
        confirmText="仍然交卷"
        onConfirm={() => submitTest(true)}
        onClose={() => setConfirmSubmit(false)}
      />
    </div>
  );
}
