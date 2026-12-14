import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { ReviewResult, ReviewSessionData, WrongItem } from '../../shared/types.ts';
import { REVIEW_INTERVALS } from '../../shared/domain.ts';
import { Icon } from '../components/icons.tsx';
import { QuestionView } from '../components/QuestionView.tsx';
import { Chip, Empty, ErrorState, PageHeader, Progress, Ring, SectionHead, Skeleton } from '../components/ui.tsx';
import { apiPost } from '../lib/api.ts';
import { newId, recordAnswer, syncWrongbookMirror } from '../lib/db.ts';
import { toast } from '../lib/toast.ts';
import { notifyStudyChanged, useApi, useDocumentTitle } from '../lib/useApi.ts';
import { formatDayLabel, formatNextReview, formatWhen, percent } from '../lib/format.ts';

function intervalLabel(nextReviewAt: string): string {
  const diffMs = new Date(nextReviewAt).getTime() - Date.now();
  const days = Math.max(1, Math.round(diffMs / 86400000));
  return `${days} 天后`;
}

export function Review() {
  useDocumentTitle('错题复习');
  const { data, loading, error, reload } = useApi<ReviewSessionData>('/api/review/session?limit=30');
  const [session, setSession] = useState<WrongItem[] | null>(null);
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<Record<number, string>>({});
  const [results, setResults] = useState<Record<number, ReviewResult>>({});
  const [busy, setBusy] = useState(false);
  const [finished, setFinished] = useState(false);
  const [sessionId] = useState(() => newId('review'));
  const submittingRef = useRef(false);

  useEffect(() => {
    if (data && session === null) setSession(data.items);
  }, [data, session]);

  const items = session ?? [];
  const current = items[index];
  const currentResult = current ? results[current.id] : undefined;
  const currentSelected = !current ? null : currentResult ? currentResult.selected : selected[current.id] ?? null;
  const reviewedCount = Object.keys(results).length;
  const correctCount = Object.values(results).filter((r) => r.correct).length;
  const remaining = items.length - reviewedCount;

  const nextUpcoming = useMemo(() => data?.upcoming?.slice(0, 5) ?? [], [data]);

  function restart(): void {
    setSession(null);
    setIndex(0);
    setResults({});
    setSelected({});
    setFinished(false);
    reload();
  }

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-16 w-1/2" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (error || !data) return <ErrorState message={error ?? '复习数据加载失败'} onRetry={reload} />;

  if (data.dueCount === 0 && !items.length) {
    return (
      <div className="page-enter">
        <PageHeader
          eyebrow="错题复习"
          title="今天没有到期错题"
          desc="间隔复习会把答对的错题推后 1、3、7、14、30 天，直到你确认掌握。"
          actions={<Link to="/wrong" className="btn btn-secondary">回到错题本</Link>}
        />
        <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
          <div className="card">
            <Empty
              icon="check"
              title="到期错题已经清空"
              desc="可以去做一组未掌握知识点专项练习，或复习下一天到期的错题。"
              action={(
                <div className="flex flex-wrap justify-center gap-2">
                  <Link to="/practice?mode=weak" className="btn btn-primary btn-sm">未掌握专项练习</Link>
                  <Link to="/practice?mode=daily" className="btn btn-secondary btn-sm">每日练习</Link>
                </div>
              )}
            />
          </div>
          <div className="card p-5">
            <SectionHead eyebrow="接下来" title="未来 7 天到期" />
            <div className="mt-3 space-y-2">
              {nextUpcoming.length === 0 ? (
                <p className="text-[12.5px] text-ink-3">暂无新的到期安排。</p>
              ) : nextUpcoming.map((u) => (
                <div key={u.day} className="flex items-center justify-between rounded-lg bg-surface-2 px-3 py-2 text-[12px]">
                  <span className="text-ink-2">{formatDayLabel(u.day)}</span>
                  <span className="tabular-nums text-ink-3">{u.count} 道</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (finished) {
    return (
      <div className="page-enter mx-auto max-w-2xl">
        <div className="card p-6 text-center">
          <div className="flex justify-center">
            <Ring value={reviewedCount > 0 ? (correctCount / reviewedCount) * 100 : 0} size={92} stroke={7} gradient label={percent(reviewedCount ? correctCount / reviewedCount : null)} sub="本次正确率" />
          </div>
          <h2 className="mt-4 font-serif text-[22px] font-semibold text-ink">本轮复习完成</h2>
          <p className="mt-1.5 text-[13px] text-ink-2">
            共复习 {reviewedCount} 道，答对 {correctCount} 道，答错 {reviewedCount - correctCount} 道。
            答错的题会在 1 天后重新出现。
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <button type="button" className="btn btn-primary" onClick={restart}>
              <Icon name="refresh" size={14} /> 再复习一轮
            </button>
            <Link to="/wrong" className="btn btn-secondary">查看错题本</Link>
            <Link to="/" className="btn btn-ghost">返回首页</Link>
          </div>
        </div>
      </div>
    );
  }

  if (!current) {
    return (
      <div className="mx-auto max-w-xl">
        <Empty
          icon="check"
          title="本轮没有可复习的错题"
          desc="到期错题可能已经在其他页面完成复习。"
          action={<button type="button" className="btn btn-secondary btn-sm" onClick={restart}>重新检查</button>}
        />
      </div>
    );
  }

  async function submit(key: string): Promise<void> {
    if (!current || !key || busy || currentResult || submittingRef.current) return;
    submittingRef.current = true;
    setSelected((prev) => ({ ...prev, [current.id]: key }));
    setBusy(true);
    try {
      const result = await apiPost<ReviewResult>(`/api/wrongbook/${current.id}/review`, { selected: key });
      setResults((prev) => ({ ...prev, [current.id]: result }));
      try {
        await recordAnswer({
          questionId: result.question.id,
          userAnswer: result.selected,
          correctAnswer: result.answer,
          isCorrect: result.correct,
          sessionId,
          mode: 'review',
          kpId: result.question.kpId,
          chapterId: result.question.chapterId,
          wrong: {
            itemId: result.item.id,
            wrongCount: result.item.wrongCount,
            nextReviewAt: result.item.nextReviewAt,
          },
        });
        await syncWrongbookMirror();
      } catch (dbError) {
        console.warn('复习记录写入 ShuaTiKuDB 失败', dbError);
      }
      notifyStudyChanged();
      if (result.weaknessTriggered) {
        toast('连续答错 3 次，该知识点已进入补弱任务', 'error');
      } else if (result.correct) {
        toast(`答对了，下次 ${intervalLabel(result.item.nextReviewAt)} 复习`, 'success');
      } else {
        toast('答错，复习间隔重新从 1 天开始', 'error');
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : '提交失败', 'error');
    } finally {
      setBusy(false);
      submittingRef.current = false;
    }
  }

  function next(): void {
    if (index < items.length - 1) {
      setIndex(index + 1);
    } else {
      setFinished(true);
    }
  }

  const progress = (reviewedCount / Math.max(items.length, 1)) * 100;
  const currentBox = currentResult ? currentResult.item.correctStreak : current.box;

  return (
    <div className="page-enter mx-auto max-w-4xl">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="eyebrow">错题复习</div>
          <h1 className="mt-1 text-[23px] font-semibold tracking-[-0.02em] text-ink">到期错题 · 共 {data.dueCount} 道</h1>
          <p className="mt-0.5 text-[12px] text-ink-3">本轮已取 {items.length} 道，剩余 {Math.max(0, remaining)} 道待复习</p>
        </div>
        <div className="flex items-center gap-2">
          <Link to="/wrong" className="btn btn-ghost btn-sm">错题本</Link>
          <button type="button" className="btn btn-secondary btn-sm" onClick={restart}>重新开始</button>
        </div>
      </div>

      <div className="mb-3 flex items-center gap-3">
        <Progress value={progress} className="flex-1" />
        <span className="w-16 text-right text-[11.5px] tabular-nums text-ink-3">{reviewedCount}/{items.length}</span>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_278px]">
        <div className="card relative overflow-hidden p-5 md:p-6">
          <div className="absolute inset-x-6 top-0 h-[2px] rounded-full bg-primary/20" />
          <div className="mb-3 flex flex-wrap items-center gap-2 text-[11px] text-ink-3">
            <Chip tone="amber">到期复习</Chip>
            <span>{current.chapterTitle}</span>
            <span>·</span>
            <span>{current.kpTitle}</span>
            <span className="ml-auto">错 {current.wrongCount} 次 · 复习 {current.reviewCount} 次</span>
          </div>

          <QuestionView
            question={current}
            selected={currentSelected}
            onSelect={(key) => {
              if (currentResult) return;
              void submit(key);
            }}
            result={currentResult ?? null}
            disabled={Boolean(currentResult) || busy}
            hideMeta
            index={index + 1}
            total={items.length}
          >
            {!currentResult ? (
              <span className="text-[13px] text-ink-3">{busy ? '正在判题…' : '选择答案后立即判题'}</span>
            ) : (
              <button type="button" className="btn btn-primary btn-sm" onClick={next}>
                {index < items.length - 1 ? '下一题' : '查看本轮结果'} <Icon name="arrowRight" size={13} />
              </button>
            )}
          </QuestionView>

          {currentResult ? (
            <div className={`mt-4 rounded-xl border p-3.5 ${currentResult.correct ? 'border-green/30 bg-green-soft/40' : 'border-rose/30 bg-rose-soft/40'}`}>
              <div className="flex flex-wrap items-center gap-2 text-[12px]">
                <Icon name={currentResult.correct ? 'check' : 'x'} size={14} className={currentResult.correct ? 'text-green' : 'text-rose'} />
                <span className="font-medium text-ink">
                  {currentResult.correct ? `连续答对 ${currentResult.item.correctStreak} 次` : `连续答错 ${currentResult.item.consecutiveWrong} 次`}
                </span>
                <span className="text-ink-2">
                  下次复习：{formatNextReview(currentResult.item.nextReviewAt)}（{formatWhen(currentResult.item.nextReviewAt)}）
                </span>
              </div>
              <div className="mt-2 flex items-center gap-1.5">
                {REVIEW_INTERVALS.map((days, i) => (
                  <div key={days} className="flex flex-1 flex-col items-center gap-1">
                    <div className={`h-1.5 w-full rounded-full ${currentBox >= i + 1 ? 'bg-accent' : 'bg-line'}`} />
                    <span className={`text-[9.5px] tabular-nums ${currentBox >= i + 1 ? 'text-accent' : 'text-ink-3'}`}>{days}天</span>
                  </div>
                ))}
              </div>

              {currentResult.weaknessTriggered ? (
                <div className="mt-3 rounded-lg border border-amber/30 bg-amber-soft/70 p-3">
                  <div className="flex items-start gap-2 text-[12px] text-ink-2">
                    <Icon name="alert" size={14} className="mt-0.5 shrink-0 text-amber" />
                    <div>
                      <b className="text-ink">这个知识点连续答错 3 次，已经存在明显薄弱。</b>
                      <div className="mt-0.5">已自动生成补弱任务，并优先推荐不同题型与不同句式的题目，不会只重复原题。</div>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <Link to={`/lesson/${current.kpId}`} className="btn btn-secondary btn-sm">回看知识点讲解</Link>
                        <Link to={`/practice?mode=weak`} className="btn btn-secondary btn-sm">换题型补弱练习</Link>
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="mt-4 flex items-center justify-between border-t border-line pt-3">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => { if (index < items.length - 1) setIndex(index + 1); else setFinished(true); }}
            >
              先跳过这题 <Icon name="chevronRight" size={13} />
            </button>
            <span className="text-[11px] text-ink-3">答对后间隔自动拉长，答错则回到 1 天</span>
          </div>
        </div>

        <aside className="space-y-4 xl:sticky xl:top-6 xl:self-start">
          <div className="card p-4">
            <div className="eyebrow">本轮进度</div>
            <div className="mt-3 flex items-center gap-4">
            <Ring value={progress} size={64} stroke={5} gradient track="var(--surface-3)" label={`${Math.round(progress)}%`} />
              <div className="text-[11.5px] text-ink-3">
                <div>已复习 {reviewedCount} / {items.length}</div>
                <div className="mt-1">答对 {correctCount} 道</div>
                <div className="mt-1">答错 {reviewedCount - correctCount} 道</div>
              </div>
            </div>
          </div>

          <div className="card p-4">
            <div className="eyebrow mb-2">间隔复习规则</div>
            <div className="space-y-1.5 text-[11.5px]">
              {REVIEW_INTERVALS.map((days, i) => (
                <div key={days} className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 ${currentBox === i + 1 ? 'bg-accent-soft text-accent' : 'text-ink-2'}`}>
                  <span>第 {i + 1} 次答对</span>
                  <span className="tabular-nums">{days} 天后复习</span>
                </div>
              ))}
            </div>
            <p className="mt-2 text-[10.5px] leading-relaxed text-ink-3">答错任意一次，间隔重新从 1 天开始；连续答错 3 次触发补弱提醒。</p>
          </div>

          <div className="card p-4">
            <div className="eyebrow mb-2">未来到期</div>
            {nextUpcoming.length === 0 ? (
              <p className="text-[11.5px] text-ink-3">暂无新的到期安排。</p>
            ) : (
              <div className="space-y-1">
                {nextUpcoming.map((u) => (
                  <div key={u.day} className="flex items-center justify-between text-[11.5px]">
                    <span className="text-ink-2">{formatDayLabel(u.day)}</span>
                    <span className="tabular-nums text-ink-3">{u.count} 道</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
