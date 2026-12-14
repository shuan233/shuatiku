import { Link, useParams } from 'react-router-dom';
import type { ChapterDetail } from '../../shared/types.ts';
import { STAGE_META } from '../../shared/domain.ts';
import { Icon } from '../components/icons.tsx';
import { Chip, ErrorState, PageHeader, Progress, Ring, Skeleton, StatusBadge } from '../components/ui.tsx';
import { useApi, useDocumentTitle } from '../lib/useApi.ts';
import { percent } from '../lib/format.ts';

export function ChapterPage() {
  const { chapterId = '' } = useParams();
  const { data, loading, error, reload } = useApi<ChapterDetail>(
    chapterId ? `/api/chapters/${encodeURIComponent(chapterId)}` : null,
  );
  useDocumentTitle(data ? data.title : '章节详情');

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  if (error || !data) return <ErrorState message={error ?? '章节不存在'} onRetry={reload} />;

  const nextKp = data.knowledgePoints.find((kp) => kp.status !== 'mastered');

  return (
    <div className="page-enter">
      <Link to="/course" className="mb-5 inline-flex items-center gap-1.5 text-[12.5px] text-ink-3 hover:text-ink">
        <Icon name="chevronLeft" size={14} /> 返回课程目录
      </Link>

      <PageHeader
        eyebrow={(
          <>
            <span>阶段 {data.stage} · {STAGE_META[data.stage].title}</span>
            <span className="h-1 w-1 rounded-full bg-line-strong" />
            <span>第 {String(data.seq).padStart(2, '0')} 章</span>
          </>
        )}
        title={data.title}
        desc={data.summary}
        actions={(
          <>
            <Link to={`/practice?mode=chapter&chapterId=${data.id}`} className="btn btn-secondary">
              <Icon name="pencil" size={15} /> 章节练习
            </Link>
            <Link to={`/practice?mode=test&chapterId=${data.id}`} className="btn btn-primary">
              <Icon name="list" size={15} /> 章节测试（10 题）
            </Link>
          </>
        )}
        meta={(
          <>
            <StatusBadge status={data.status} kind="chapter" />
            <span>{data.kpCount} 个知识点</span>
            <span>预计 {data.estMinutes} 分钟</span>
            <span>考试权重 {'★'.repeat(data.examWeight)}</span>
            {data.dueWrong > 0 ? <Chip tone="amber">到期错题 {data.dueWrong}</Chip> : null}
          </>
        )}
      />

      <div className="mb-6 grid gap-4 md:grid-cols-[auto_1fr]">
        <div className="card-soft flex items-center gap-5 p-5 md:w-[260px]">
          <Ring value={data.progress} size={84} gradient track="var(--surface-3)" label={`${data.progress}%`} sub="章节进度" />
          <div className="space-y-1 text-[12px]">
            <div className="flex items-center gap-1.5 text-ink-2">
              <Icon name="book" size={12} className="text-ink-3" /> 已学 {data.studiedCount}/{data.kpCount}
            </div>
            <div className="flex items-center gap-1.5 text-ink-2">
              <Icon name="check" size={12} className="text-green" /> 已掌握 {data.masteredCount}
            </div>
            <div className="flex items-center gap-1.5 text-ink-2">
              <Icon name="target" size={12} className="text-sky" /> 正确率 {percent(data.accuracy)}
            </div>
            <div className="flex items-center gap-1.5 text-ink-2">
              <Icon name="alert" size={12} className="text-amber" /> 错题 {data.activeWrong}
            </div>
          </div>
        </div>

        <div className="card grid grid-cols-2 gap-4 p-5 sm:grid-cols-4">
          <div>
            <div className="text-[11px] text-ink-3">章节答题</div>
            <div className="stat-num mt-1 text-[22px] font-semibold text-ink">{data.attempts}</div>
            <div className="text-[11px] text-ink-3">道</div>
          </div>
          <div>
            <div className="text-[11px] text-ink-3">初步掌握以上</div>
            <div className="stat-num mt-1 text-[22px] font-semibold text-ink">{data.initialCount}</div>
            <div className="text-[11px] text-ink-3">个知识点</div>
          </div>
          <div>
            <div className="text-[11px] text-ink-3">最近测试</div>
            <div className="stat-num mt-1 text-[22px] font-semibold text-ink">
              {data.testScore !== null ? `${data.testScore}/${data.testTotal}` : '—'}
            </div>
            <div className="text-[11px] text-ink-3">{data.testAt ? '已记录成绩' : '还没有测试'}</div>
          </div>
          <div>
            <div className="text-[11px] text-ink-3">需要复习</div>
            <div className="stat-num mt-1 text-[22px] font-semibold text-ink">{data.reviewCount}</div>
            <div className="text-[11px] text-ink-3">个知识点</div>
          </div>
          <div className="col-span-2 rounded-xl border border-accent/15 bg-accent-soft/50 p-3 sm:col-span-4">
            <div className="flex items-start gap-2 text-[12px] leading-relaxed text-ink-2">
              <Icon name="info" size={14} className="mt-0.5 shrink-0 text-accent" />
              <span><span className="font-medium text-ink">考试提示：</span>{data.examNote}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="mb-3 flex items-end justify-between">
        <div>
          <div className="eyebrow">知识点</div>
          <h2 className="mt-1 text-[17px] font-semibold text-ink">按顺序学，也可以直接跳到薄弱点</h2>
        </div>
        {nextKp ? (
          <Link to={`/lesson/${nextKp.kpId}`} className="btn btn-secondary btn-sm">
            继续本节 <Icon name="arrowRight" size={13} />
          </Link>
        ) : null}
      </div>

      <div className="space-y-2.5">
        {data.knowledgePoints.map((kp) => (
          <Link
            key={kp.kpId}
            to={`/lesson/${kp.kpId}`}
            className="card card-interactive group flex flex-col gap-3 p-4 sm:flex-row sm:items-center"
          >
            <div className="flex min-w-0 flex-1 items-start gap-3.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-[14px] font-semibold tabular-nums text-accent-strong">
                {kp.seq}
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[14.5px] font-medium text-ink transition-colors group-hover:text-accent-strong">{kp.title}</span>
                  <StatusBadge status={kp.status} />
                </div>
                <p className="mt-0.5 line-clamp-1 text-[12px] text-ink-3">{kp.oneLiner}</p>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-ink-3">
                  <span>快速检查 {kp.quickCount} 题</span>
                  <span>专项练习 {kp.practiceCount} 题</span>
                  <span>已答 {kp.attempts} 题</span>
                  {kp.wrongCount > 0 ? <span className="text-amber">错题 {kp.wrongCount}</span> : null}
                </div>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-4 sm:w-44">
              <div className="flex-1">
                <div className="flex items-center justify-between text-[10.5px] text-ink-3">
                  <span>掌握度</span>
                  <span className="tabular-nums">{kp.mastery}%</span>
                </div>
                <Progress
                  value={kp.mastery}
                  tone={kp.status === 'review' ? 'amber' : kp.status === 'mastered' ? 'green' : 'accent'}
                  className="mt-1"
                />
              </div>
              <Icon name="chevronRight" size={16} className="text-ink-3 transition-transform group-hover:translate-x-0.5" />
            </div>
          </Link>
        ))}
      </div>

      <div className="card-soft mt-6 flex flex-col items-start justify-between gap-4 p-5 sm:flex-row sm:items-center">
        <div>
          <div className="text-[14px] font-semibold text-ink">学完这一章，用 10 道题检验真实水平</div>
          <p className="mt-1 text-[12.5px] text-ink-3">章节测试会覆盖本章多个知识点，答错的题同样自动进入错题本。</p>
        </div>
        <Link to={`/practice?mode=test&chapterId=${data.id}`} className="btn btn-primary shrink-0">
          开始章节测试 <Icon name="arrowRight" size={14} />
        </Link>
      </div>
    </div>
  );
}
