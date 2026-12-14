import { Link } from 'react-router-dom';
import type { KpStatus, OverallProgress, WrongbookData } from '../../shared/types.ts';
import { PracticeTrendChart } from '../components/charts.tsx';
import { Icon } from '../components/icons.tsx';
import { ErrorState, PageHeader, Progress, Skeleton } from '../components/ui.tsx';
import { useApi, useDocumentTitle } from '../lib/useApi.ts';
import { useDailyState, useDbMeta, useVocabularyRecords } from '../lib/useStudyDb.ts';
import { percent } from '../lib/format.ts';

interface KpStatusRow {
  kpId: string;
  title: string;
  chapterId: string;
  status: KpStatus;
  mastery: number;
}

export function ProgressPage() {
  useDocumentTitle('学习统计');
  const { data, loading, error, reload } = useApi<OverallProgress>('/api/progress');
  const wrongApi = useApi<WrongbookData>('/api/wrongbook?status=all');
  const kpsApi = useApi<KpStatusRow[]>('/api/progress/kps');
  const meta = useDbMeta();
  const daily = useDailyState();
  const vocabulary = useVocabularyRecords();

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-20 w-1/2" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (error || !data) return <ErrorState message={error ?? '学习统计加载失败'} onRetry={reload} />;

  const { stats } = data;
  const weakByErrors = [...(wrongApi.data?.weakPoints ?? [])].sort((a, b) => b.wrongCount - a.wrongCount).slice(0, 5);
  const kps = kpsApi.data ?? [];
  const needWork = kps.filter((kp) => kp.status === 'review' || (kp.status === 'learning' && kp.mastery < 70)).sort((a, b) => a.mastery - b.mastery).slice(0, 5);
  const mastered = kps.filter((kp) => kp.status === 'mastered').sort((a, b) => b.mastery - a.mastery).slice(0, 8);
  const wordsMastered = Array.from(vocabulary.values()).filter((item) => item.masteryStatus === 'mastered').length;
  const studyDays = meta?.counts.studySessions ?? 0;
  const dailyDone = Boolean(daily && daily.vocabularyGoal > 0 && daily.questionGoal > 0
    && daily.vocabularyDone >= daily.vocabularyGoal && daily.questionDone >= daily.questionGoal);
  const wrongCleared = stats.dueWrong === 0 && stats.activeWrong === 0 && (meta?.counts.wrongQuestions ?? 0) > 0;
  const achievements = [
    { label: '连续学习 3 天', ok: stats.streakDays >= 3, hint: `当前 ${stats.streakDays} 天`, icon: 'flame' as const },
    { label: '完成 100 道题', ok: stats.totalAttempts >= 100, hint: `当前 ${stats.totalAttempts} 道`, icon: 'list' as const },
    { label: '掌握 50 个单词', ok: wordsMastered >= 50, hint: `当前 ${wordsMastered} 个`, icon: 'book' as const },
    { label: '完成每日计划', ok: dailyDone, hint: dailyDone ? '今天已完成' : '继续完成今日目标', icon: 'target' as const },
    { label: '清空待复习错题', ok: wrongCleared, hint: wrongCleared ? '已清空' : `还有 ${stats.dueWrong} 道待复习`, icon: 'check' as const },
  ];

  return (
    <div className="page-enter">
      <PageHeader
        eyebrow="学习统计"
        title="看清自己正在变好"
        desc="只保留主要趋势和需要关注的知识点，避免堆叠大量图表。所有数据都来自真实答题与学习记录。"
        actions={<Link to="/course" className="btn btn-secondary">课程目录</Link>}
      />

      <section className="card grid grid-cols-2 overflow-hidden sm:grid-cols-4">
        <div className="overview-stat">
          <div className="overview-stat-label">累计刷题</div>
          <div className="overview-stat-value">{stats.totalAttempts}</div>
          <div className="overview-stat-hint">道练习</div>
        </div>
        <div className="overview-stat">
          <div className="overview-stat-label">累计学习天数</div>
          <div className="overview-stat-value">{studyDays}</div>
          <div className="overview-stat-hint">有学习记录的天数</div>
        </div>
        <div className="overview-stat">
          <div className="overview-stat-label">总正确率</div>
          <div className="overview-stat-value">{percent(stats.accuracy)}</div>
          <div className="overview-stat-hint">今天 {stats.todayCorrect}/{stats.todayAttempts}</div>
        </div>
        <div className="overview-stat">
          <div className="overview-stat-label">已掌握知识点</div>
          <div className="overview-stat-value">{stats.masteredKps}</div>
          <div className="overview-stat-hint">单词已掌握 {wordsMastered} 个</div>
        </div>
      </section>

      <section className="card mt-4 p-5 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="eyebrow">近 14 天</div>
            <h2 className="section-title mt-1">刷题量与正确率</h2>
          </div>
          <span className="text-[12.5px] text-ink-3">柱：每天刷题量 · 线：正确率</span>
        </div>
        <div className="mt-4">
          <PracticeTrendChart data={data.trend.map((item) => ({ day: item.day, attempts: item.attempts, accuracy: item.accuracy }))} />
        </div>
      </section>

      <section className="card mt-4 overflow-hidden">
        <div className="grid md:grid-cols-3 md:divide-x md:divide-line">
          <div className="p-5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="eyebrow">高频错误</div>
                <h2 className="section-title mt-1">最需要回看的知识点</h2>
              </div>
              <Link to="/wrong" className="text-[12.5px] text-ink-2 hover:text-primary">错题本</Link>
            </div>
            {weakByErrors.length ? (
              <div className="mt-3 space-y-1">
                {weakByErrors.map((item) => (
                  <Link key={item.kpId} to={`/lesson/${item.kpId}`} className="flex items-center gap-3 rounded-xl px-1.5 py-2.5 transition-colors hover:bg-surface-2">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-rose" />
                    <span className="min-w-0 flex-1 truncate text-[14px] text-ink">{item.title}</span>
                    <span className="shrink-0 text-[12px] tabular-nums text-rose">{item.wrongCount} 错</span>
                  </Link>
                ))}
              </div>
            ) : <p className="mt-3 text-[13px] text-ink-3">还没有错题记录，继续保持。</p>}
          </div>

          <div className="border-t border-line p-5 md:border-t-0">
            <div className="eyebrow">待加强</div>
            <h2 className="section-title mt-1">还需要再练一练</h2>
            {needWork.length ? (
              <div className="mt-3 space-y-3">
                {needWork.map((kp) => (
                  <Link key={kp.kpId} to={`/lesson/${kp.kpId}`} className="block rounded-xl px-1.5 py-1.5 transition-colors hover:bg-surface-2">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="min-w-0 truncate text-[14px] text-ink">{kp.title}</span>
                      <span className="shrink-0 text-[12px] tabular-nums text-ink-2">{kp.mastery}%</span>
                    </div>
                    <Progress value={kp.mastery} tone={kp.status === 'review' ? 'amber' : 'accent'} className="mt-1.5" />
                  </Link>
                ))}
              </div>
            ) : <p className="mt-3 text-[13px] text-ink-3">没有需要补弱的知识点。</p>}
          </div>

          <div className="border-t border-line p-5 md:border-t-0">
            <div className="eyebrow">已掌握</div>
            <h2 className="section-title mt-1">已经跨过的知识点</h2>
            {mastered.length ? (
              <div className="mt-3 space-y-1">
                {mastered.map((kp) => (
                  <div key={kp.kpId} className="flex items-center gap-2 rounded-lg px-1.5 py-2 text-[13.5px] text-ink-2">
                    <Icon name="check" size={14} className="shrink-0 text-green" />
                    <span className="min-w-0 flex-1 truncate">{kp.title}</span>
                    <span className="shrink-0 text-[12px] tabular-nums text-ink-3">{kp.mastery}%</span>
                  </div>
                ))}
              </div>
            ) : <p className="mt-3 text-[13px] text-ink-3">还没有标记为已掌握的知识点。</p>}
          </div>
        </div>
      </section>

      <section className="card-achievement mt-4 p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="eyebrow">学习成就</div>
            <h2 className="section-title mt-1">把坚持变成看得见的徽章</h2>
          </div>
          <span className="chip tone-primary">{achievements.filter((item) => item.ok).length} / {achievements.length} 已解锁</span>
        </div>
        <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          {achievements.map((item) => (
            <div key={item.label} className={`rounded-2xl border p-3.5 ${item.ok ? 'border-primary/20 bg-surface' : 'border-line bg-surface/50'}`}>
              <span className={`flex h-8 w-8 items-center justify-center rounded-xl ${item.ok ? 'bg-primary-soft text-primary' : 'bg-surface-2 text-ink-3'}`}>
                <Icon name={item.icon} size={16} />
              </span>
              <div className="mt-2.5 text-[13.5px] font-semibold text-ink">{item.label}</div>
              <div className="mt-0.5 text-[12px] text-ink-3">{item.hint}</div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
