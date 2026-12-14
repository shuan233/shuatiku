import { Link } from 'react-router-dom';
import type { CatalogData, ChapterStatus, KpStatus, OverallProgress } from '../../shared/types.ts';
import { CHAPTER_STATUS_META, DIFFICULTY_META, ERROR_TYPE_META, KP_STATUS_META } from '../../shared/domain.ts';
import { AccuracyChart, Donut, MinutesBars, ScoreBars } from '../components/charts.tsx';
import { Icon } from '../components/icons.tsx';
import { Chip, ErrorState, PageHeader, Progress, Ring, SectionHead, Skeleton, StatusBadge } from '../components/ui.tsx';
import { useApi, useDocumentTitle } from '../lib/useApi.ts';
import { formatDayLabel, formatMinutes, percent } from '../lib/format.ts';

const CHAPTER_COLORS: Record<ChapterStatus, string> = {
  not_started: 'var(--surface-3)',
  learning: 'var(--sky)',
  completed: 'var(--violet)',
  mastered: 'var(--green)',
  review: 'var(--amber)',
};

const KP_COLORS: Record<KpStatus, string> = {
  not_started: 'var(--surface-3)',
  learning: 'var(--sky)',
  initial: 'var(--violet)',
  mastered: 'var(--green)',
  review: 'var(--amber)',
};

export function ProgressPage() {
  useDocumentTitle('学习进度');
  const progress = useApi<OverallProgress>('/api/progress');
  const catalog = useApi<CatalogData>('/api/catalog');

  if (progress.loading && !progress.data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-16 w-1/2" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (progress.error || !progress.data) {
    return <ErrorState message={progress.error ?? '进度加载失败'} onRetry={progress.reload} />;
  }

  const data = progress.data;
  const stats = data.stats;
  const chapters = catalog.data?.stages.flatMap((s) => s.chapters) ?? [];
  const chapterTotal = Object.values(data.chapterStatusCount).reduce((a, b) => a + b, 0);
  const kpTotal = Object.values(data.kpStatusCount).reduce((a, b) => a + b, 0);
  const trendDays = data.trend.map((d) => ({ day: d.day, accuracy: d.accuracy, attempts: d.attempts, minutes: d.minutes }));

  return (
    <div className="page-enter">
      <PageHeader
        eyebrow="学习进度 · 全部由真实作答计算"
        title="看清自己正在变好，还是卡在哪里"
        desc="章节进度、知识点掌握度、正确率都来自答题记录，不会因为打开页面而增加。"
        actions={(
          <>
            <Link to="/plan" className="btn btn-secondary"><Icon name="calendar" size={15} /> 每日计划</Link>
            <Link to="/practice?mode=weak" className="btn btn-primary"><Icon name="target" size={15} /> 补弱练习</Link>
          </>
        )}
      />

      <section className="card mb-4 p-5 md:p-6">
        <div className="flex flex-col gap-6 md:flex-row md:items-center">
          <div className="flex items-center gap-5">
            <Ring value={stats.courseProgress} size={104} stroke={8} gradient track="var(--surface-3)" label={`${stats.courseProgress}%`} sub="课程完成" />
            <div>
              <div className="text-[12px] text-ink-3">已掌握知识点</div>
              <div className="mt-1 flex items-baseline gap-1.5">
                <span className="stat-num text-[30px] font-semibold text-ink">{stats.masteredKps}</span>
                <span className="text-[12px] text-ink-3">/ {stats.totalKps}</span>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <Chip tone="teal">已学 {stats.studiedKps}</Chip>
                <Chip tone="amber">复习中 {data.kpStatusCount.review}</Chip>
              </div>
            </div>
          </div>
          <div className="grid flex-1 grid-cols-2 gap-4 border-t border-line pt-5 sm:grid-cols-4 md:border-l md:border-t-0 md:pl-6 md:pt-0">
            {[
              { label: '累计答题', value: stats.totalAttempts, unit: '道' },
              { label: '总体正确率', value: percent(stats.accuracy), unit: '' },
              { label: '错题复习完成率', value: percent(stats.reviewCompletion), unit: '' },
              { label: '连续学习', value: stats.streakDays, unit: '天' },
            ].map((item) => (
              <div key={item.label}>
                <div className="text-[11px] text-ink-3">{item.label}</div>
                <div className="stat-num mt-1 text-[22px] font-semibold text-ink">{item.value}</div>
                <div className="text-[10.5px] text-ink-3">{item.unit}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <section className="card p-5">
          <SectionHead eyebrow="正确率" title="近 14 天变化" desc="每天所有答题的整体正确率" />
          <div className="mt-4"><AccuracyChart data={trendDays} height={168} /></div>
        </section>
        <section className="card p-5">
          <SectionHead
            eyebrow="学习时长"
            title="每天投入"
            action={<span className="text-[11.5px] text-ink-3">累计 {formatMinutes(stats.totalStudyMinutes)}</span>}
          />
          <div className="mt-5"><MinutesBars data={trendDays} height={126} /></div>
          <div className="mt-4 flex items-center justify-between border-t border-line pt-3 text-[11.5px] text-ink-3">
            <span>今日 {Math.round(stats.todayStudyMinutes)} 分钟</span>
            <span>近 7 天 {formatMinutes(trendDays.slice(-7).reduce((s, d) => s + d.minutes, 0))}</span>
          </div>
        </section>
      </div>

      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <section className="card p-5">
          <SectionHead eyebrow="章节分布" title="哪些章节已经过关" />
          <div className="mt-4 flex flex-col items-center gap-6 sm:flex-row">
            <Donut
              size={132}
              segments={(['mastered', 'completed', 'learning', 'review', 'not_started'] as ChapterStatus[]).map((status) => ({
                value: data.chapterStatusCount[status],
                color: CHAPTER_COLORS[status],
                label: CHAPTER_STATUS_META[status].label,
              }))}
              center={(
                <>
                  <span className="stat-num text-[21px] font-semibold text-ink">{chapterTotal}</span>
                  <span className="text-[10px] text-ink-3">章节</span>
                </>
              )}
            />
            <div className="flex-1 space-y-2">
              {(['mastered', 'completed', 'learning', 'review', 'not_started'] as ChapterStatus[]).map((status) => (
                <div key={status} className="flex items-center gap-2 text-[12px]">
                  <span className="h-2 w-2 rounded-full" style={{ background: CHAPTER_COLORS[status] }} />
                  <span className="flex-1 text-ink-2">{CHAPTER_STATUS_META[status].label}</span>
                  <span className="tabular-nums text-ink-3">{data.chapterStatusCount[status]} 章</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="card p-5">
          <SectionHead eyebrow="知识点分布" title={`${kpTotal} 个知识点的状态`} />
          <div className="mt-4 flex flex-col items-center gap-6 sm:flex-row">
            <Donut
              size={132}
              segments={(['mastered', 'initial', 'learning', 'review', 'not_started'] as KpStatus[]).map((status) => ({
                value: data.kpStatusCount[status],
                color: KP_COLORS[status],
                label: KP_STATUS_META[status].label,
              }))}
              center={(
                <>
                  <span className="stat-num text-[21px] font-semibold text-ink">{stats.masteredKps}</span>
                  <span className="text-[10px] text-ink-3">已掌握</span>
                </>
              )}
            />
            <div className="flex-1 space-y-2">
              {(['mastered', 'initial', 'learning', 'review', 'not_started'] as KpStatus[]).map((status) => (
                <div key={status} className="flex items-center gap-2 text-[12px]">
                  <span className="h-2 w-2 rounded-full" style={{ background: KP_COLORS[status] }} />
                  <span className="flex-1 text-ink-2">{KP_STATUS_META[status].label}</span>
                  <span className="tabular-nums text-ink-3">{data.kpStatusCount[status]} 个</span>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>

      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <section className="card p-5">
          <SectionHead eyebrow="难度" title="不同难度的正确率" desc="正确率突然下降说明该难度需要更多练习" />
          <div className="mt-4">
            <ScoreBars
              data={data.difficulty.map((d) => ({
                label: DIFFICULTY_META[d.difficulty].label,
                attempts: d.attempts,
                accuracy: d.accuracy,
              }))}
            />
          </div>
        </section>

        <section className="card p-5">
          <SectionHead eyebrow="错误归因" title="错题集中在哪些类型" action={<Link to="/wrong" className="btn btn-ghost btn-sm">错题本</Link>} />
          <div className="mt-4 space-y-2.5">
            {data.errorTypes.slice(0, 6).map((item) => (
              <div key={item.type} className="flex items-center gap-2.5">
                <span className="w-28 shrink-0 truncate text-[12px] text-ink-2">{ERROR_TYPE_META[item.type]?.short ?? item.type}</span>
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-3">
                  <div
                    className="h-full rounded-full bg-rose/70"
                    style={{ width: `${Math.round((item.count / Math.max(1, data.errorTypes[0]?.count ?? 1)) * 100)}%` }}
                  />
                </div>
                <span className="w-16 shrink-0 text-right text-[11px] tabular-nums text-ink-3">共 {item.count} · 待复习 {item.active}</span>
              </div>
            ))}
            {data.errorTypes.length === 0 ? <p className="text-[12.5px] text-ink-3">还没有错题记录。</p> : null}
          </div>
        </section>
      </div>

      <section className="card mb-4 p-5">
        <SectionHead eyebrow="阶段" title="三个阶段的推进情况" />
        <div className="mt-4 space-y-4">
          {data.byStage.map((stage) => (
            <div key={stage.id} className="rounded-xl border border-line p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Chip tone={stage.id === 1 ? 'sky' : stage.id === 2 ? 'teal' : 'amber'}>阶段 {stage.id}</Chip>
                  <span className="text-[14px] font-semibold text-ink">{stage.title}</span>
                  <span className="text-[11.5px] text-ink-3">{stage.subtitle}</span>
                </div>
                <span className="text-[12px] tabular-nums text-ink-2">{stage.progress}%</span>
              </div>
              <Progress value={stage.progress} className="mt-2.5" />
              <div className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-[11.5px] text-ink-3">
                <span>章节 {stage.chaptersDone}/{stage.chapters} 完成</span>
                <span>知识点 {stage.studied}/{stage.kps} 已学</span>
                <span>已掌握 {stage.mastered}</span>
                <span>正确率 {percent(stage.accuracy)}</span>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="card p-5">
        <SectionHead eyebrow="章节明细" title="每一章的数字" action={<Link to="/course" className="btn btn-ghost btn-sm">课程目录</Link>} />
        <div className="mt-3 overflow-x-auto">
          <table className="table-clean min-w-[760px]">
            <thead>
              <tr>
                <th className="w-10">#</th>
                <th>章节</th>
                <th>知识点</th>
                <th>正确率</th>
                <th>章节测试</th>
                <th>错题</th>
                <th>状态</th>
                <th>进度</th>
              </tr>
            </thead>
            <tbody>
              {chapters.map((chapter) => (
                <tr key={chapter.id} className="hover:bg-surface-2/60">
                  <td className="tabular-nums text-[11.5px] text-ink-3">{String(chapter.seq).padStart(2, '0')}</td>
                  <td>
                    <Link to={`/course/${chapter.id}`} className="text-[12.5px] font-medium text-ink hover:text-accent">{chapter.title}</Link>
                  </td>
                  <td className="text-[12px] text-ink-2">{chapter.masteredCount}/{chapter.kpCount} 掌握</td>
                  <td className="text-[12px] tabular-nums text-ink-2">{percent(chapter.accuracy)}</td>
                  <td className="text-[12px] tabular-nums text-ink-2">
                    {chapter.testScore !== null ? `${chapter.testScore}/${chapter.testTotal}` : '—'}
                  </td>
                  <td className={`text-[12px] tabular-nums ${chapter.dueWrong > 0 ? 'text-amber' : 'text-ink-3'}`}>
                    {chapter.activeWrong > 0 ? `${chapter.activeWrong}（到期 ${chapter.dueWrong}）` : '—'}
                  </td>
                  <td><StatusBadge status={chapter.status} kind="chapter" /></td>
                  <td>
                    <div className="flex items-center gap-2">
                      <Progress value={chapter.progress} className="w-16" />
                      <span className="w-8 text-right text-[10.5px] tabular-nums text-ink-3">{chapter.progress}%</span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1 rounded-xl bg-surface-2 px-3.5 py-2.5 text-[11px] text-ink-3">
          <span>课程完成 = 各章节进度平均值</span>
          <span>章节进度 = 知识点状态加权（未学 0 / 学习 0.25 / 初掌握 0.6 / 已掌握 1 / 需复习 0.35）</span>
          <span>最近记录 {formatDayLabel(data.recent.at(-1)?.day ?? '')}</span>
        </div>
      </section>
    </div>
  );
}
