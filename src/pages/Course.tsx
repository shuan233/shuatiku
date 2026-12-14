import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { CatalogData, ChapterStatus, ChapterSummary } from '../../shared/types.ts';
import { CHAPTER_STATUS_META } from '../../shared/domain.ts';
import { Icon } from '../components/icons.tsx';
import { Chip, ErrorState, PageHeader, Progress, Ring, Segmented, Skeleton, StatusBadge } from '../components/ui.tsx';
import { useApi, useDocumentTitle } from '../lib/useApi.ts';
import { percent } from '../lib/format.ts';

type Filter = 'all' | 'active' | 'review' | 'done';

const STAGE_COLOR: Record<number, string> = {
  1: 'var(--accent)',
  2: 'var(--violet)',
  3: 'var(--aurora)',
};
const STAGE_TONE = { 1: 'primary', 2: 'violet', 3: 'sky' } as const;
const STAGE_WASH: Record<number, string> = {
  1: 'linear-gradient(135deg, color-mix(in srgb, var(--accent) 11%, transparent) 0%, transparent 52%)',
  2: 'linear-gradient(135deg, color-mix(in srgb, var(--violet) 12%, transparent) 0%, transparent 52%)',
  3: 'linear-gradient(135deg, color-mix(in srgb, var(--aurora) 13%, transparent) 0%, transparent 52%)',
};
const STAGE_BORDER: Record<number, string> = {
  1: 'color-mix(in srgb, var(--accent) 15%, var(--line))',
  2: 'color-mix(in srgb, var(--violet) 16%, var(--line))',
  3: 'color-mix(in srgb, var(--aurora) 17%, var(--line))',
};

function chapterAction(chapter: ChapterSummary): string {
  if (chapter.status === 'not_started') return '开始学习';
  if (chapter.status === 'review') return '需要复习';
  if (chapter.status === 'learning') return '继续学习';
  return '回顾章节';
}

function ChapterCard({ chapter }: { chapter: ChapterSummary }) {
  return (
    <Link
      to={`/course/${chapter.id}`}
      className="card card-interactive group flex flex-col p-4"
      style={{ backgroundImage: STAGE_WASH[chapter.stage], borderColor: STAGE_BORDER[chapter.stage] }}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-[11px] tabular-nums text-ink-3">
          <span className="h-3 w-1 rounded-full" style={{ background: STAGE_COLOR[chapter.stage] }} />
          <span className="text-[15px] font-semibold tabular-nums text-ink-2">{String(chapter.seq).padStart(2, '0')}</span>
          <span className="h-3 w-px bg-line-strong" />
          <span>{chapter.kpCount} 个知识点</span>
        </span>
        <StatusBadge status={chapter.status} kind="chapter" />
      </div>

      <h3 className="mt-2.5 text-[15.5px] font-semibold leading-snug text-ink transition-colors group-hover:text-accent-strong">{chapter.title}</h3>
      <p className="mt-1 line-clamp-2 text-[12px] leading-relaxed text-ink-3">{chapter.subtitle}</p>

      <div className="mt-auto pt-4">
        <div className="flex items-center justify-between text-[11px] text-ink-3">
          <span>已学 {chapter.studiedCount}/{chapter.kpCount} · 掌握 {chapter.masteredCount}</span>
          <span className="tabular-nums">{chapter.progress}%</span>
        </div>
        <Progress
          value={chapter.progress}
          tone={chapter.status === 'review' ? 'amber' : chapter.status === 'mastered' ? 'green' : 'accent'}
          className="mt-1.5"
        />
        <div className="mt-3 flex items-center justify-between text-[11px]">
          <span className="flex items-center gap-2.5 text-ink-3">
            <span className="flex items-center gap-1">
              <Icon name="target" size={11} /> {percent(chapter.accuracy)}
            </span>
            {chapter.testScore !== null ? (
              <span className="flex items-center gap-1">
                <Icon name="list" size={11} /> 测试 {chapter.testScore}/{chapter.testTotal}
              </span>
            ) : null}
            {chapter.dueWrong > 0 ? (
              <span className="flex items-center gap-1 text-amber">
                <Icon name="alert" size={11} /> 错题 {chapter.dueWrong}
              </span>
            ) : null}
          </span>
          <span className="flex items-center gap-1 font-medium text-accent-strong opacity-0 transition-opacity group-hover:opacity-100">
            {chapterAction(chapter)} <Icon name="arrowRight" size={12} />
          </span>
        </div>
      </div>
    </Link>
  );
}

export function Course() {
  useDocumentTitle('课程目录');
  const { data, loading, error, reload } = useApi<CatalogData>('/api/catalog');
  const [filter, setFilter] = useState<Filter>('all');

  const visibleStages = useMemo(() => {
    if (!data) return [];
    const match = (c: ChapterSummary) => {
      if (filter === 'all') return true;
      if (filter === 'active') return c.status === 'learning' || c.status === 'not_started';
      if (filter === 'review') return c.status === 'review';
      return c.status === 'mastered' || c.status === 'completed';
    };
    return data.stages
      .map((stage) => ({ ...stage, chapters: stage.chapters.filter(match) }))
      .filter((stage) => stage.chapters.length > 0);
  }, [data, filter]);

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-20 w-2/3" />
        <Skeleton className="h-24 w-full" />
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-48" />)}
        </div>
      </div>
    );
  }
  if (error || !data) return <ErrorState message={error ?? '课程加载失败'} onRetry={reload} />;

  const { summary } = data;
  const nextKp = summary.nextKpId;

  return (
    <div className="page-enter">
      <PageHeader
        eyebrow="课程目录 · 3 个阶段"
        title="把英语语法从零补到能做题"
        desc="29 个章节、按「先看懂规则 → 快速检查 → 专项练习」推进。已经掌握的知识点可以直接跳过，薄弱的知识点会自动回到目录最显眼的位置。"
        actions={(
          <>
            <Link to="/plan" className="btn btn-secondary">
              <Icon name="calendar" size={15} /> 每日计划
            </Link>
            <Link to={nextKp ? `/lesson/${nextKp}` : '/practice'} className="btn btn-primary">
              <Icon name="play" size={14} /> 继续学习
            </Link>
          </>
        )}
      />

      <section className="card-soft mb-6 overflow-hidden p-5 md:p-6">
        <div className="flex flex-col gap-5 md:flex-row md:items-center">
          <div className="flex items-center gap-4 md:w-[220px]">
            <Ring value={summary.progress} size={82} stroke={7} gradient track="var(--surface-3)" label={`${summary.progress}%`} sub="课程完成" />
            <div>
              <div className="text-[11px] text-ink-3">学习进度</div>
              <div className="mt-0.5 text-[13px] font-medium text-ink">{summary.studied} 个知识点已学</div>
              <div className="mt-0.5 text-[11px] text-ink-3">{summary.mastered} 个已掌握</div>
            </div>
          </div>
          <div className="grid flex-1 grid-cols-2 gap-4 border-t border-line pt-5 sm:grid-cols-4 md:border-l md:border-t-0 md:pl-6 md:pt-0">
          {[
            { label: '章节数', value: summary.chapters, suffix: '章' },
            { label: '知识点总数', value: summary.kps, suffix: '个' },
            { label: '已掌握', value: summary.mastered, suffix: '个' },
            { label: '需要复习', value: summary.review, suffix: '个' },
          ].map((item) => (
            <div key={item.label}>
              <div className="text-[11px] text-ink-3">{item.label}</div>
              <div className="mt-1 flex items-baseline gap-1">
                <span className="stat-num text-[25px] font-semibold text-ink">{item.value}</span>
                <span className="text-[11px] text-ink-3">{item.suffix}</span>
              </div>
            </div>
          ))}
          </div>
        </div>
      </section>

      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <Segmented
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: '全部章节' },
            { value: 'active', label: '未完成' },
            { value: 'review', label: '需要复习' },
            { value: 'done', label: '已完成' },
          ]}
        />
        <div className="flex items-center gap-3 text-[11.5px] text-ink-3">
          {(Object.keys(CHAPTER_STATUS_META) as ChapterStatus[]).map((status) => (
            <span key={status} className="flex items-center gap-1.5">
              <span className={`h-1.5 w-1.5 rounded-full ${status === 'review' ? 'bg-amber' : status === 'mastered' ? 'bg-green' : status === 'learning' ? 'bg-sky' : 'bg-ink-3'}`} />
              {CHAPTER_STATUS_META[status].label}
            </span>
          ))}
        </div>
      </div>

      <div className="space-y-8">
        {visibleStages.map((stage) => (
          <section key={stage.id}>
            <div className="mb-3 flex flex-wrap items-end justify-between gap-3 border-b border-line pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="eyebrow">阶段 {stage.id}</span>
                  <Chip tone={STAGE_TONE[stage.id as 1 | 2 | 3]}>
                    {stage.chapters.length} 章
                  </Chip>
                </div>
                <h2 className="mt-1 text-[20px] font-semibold tracking-[-0.02em] text-ink">{stage.title}</h2>
                <p className="mt-0.5 text-[12.5px] text-ink-3">{stage.subtitle}</p>
              </div>
              <div className="w-full sm:w-52">
                <div className="flex items-center justify-between text-[11px] text-ink-3">
                  <span>{stage.masteredCount}/{stage.kpCount} 已掌握</span>
                  <span className="tabular-nums">{stage.progress}%</span>
                </div>
                <Progress value={stage.progress} className="mt-1.5" />
              </div>
            </div>
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {stage.chapters.map((chapter) => <ChapterCard key={chapter.id} chapter={chapter} />)}
            </div>
          </section>
        ))}
      </div>

      {visibleStages.length === 0 ? (
        <div className="card empty-state">
          <Icon name="book" size={22} className="text-ink-3" />
          <div className="text-[15px] font-medium text-ink">这个筛选下没有章节</div>
          <div className="text-[13px] text-ink-3">换成「全部章节」看看完整课程目录。</div>
        </div>
      ) : null}
    </div>
  );
}
