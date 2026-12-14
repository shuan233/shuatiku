import { Link } from 'react-router-dom';
import type { DashboardData } from '../../shared/types.ts';
import { Icon } from '../components/icons.tsx';
import { ErrorState, Progress, Skeleton } from '../components/ui.tsx';
import { useApi, useDocumentTitle } from '../lib/useApi.ts';
import { useAppSettings, useDailyState, useOnlineStatus } from '../lib/useStudyDb.ts';
import { formatDateLong, greeting, percent } from '../lib/format.ts';

export function Dashboard() {
  useDocumentTitle('学习首页');
  const { data, loading, error, reload } = useApi<DashboardData>('/api/dashboard');
  const daily = useDailyState();
  const settings = useAppSettings();
  const online = useOnlineStatus();

  if (loading && !data) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-44 w-full" />
        <Skeleton className="h-44 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }
  if (error || !data) return <ErrorState message={error ?? '数据加载失败'} onRetry={reload} />;

  const wordGoal = daily?.vocabularyGoal ?? settings?.dailyVocabularyGoal ?? 35;
  const questionGoal = daily?.questionGoal ?? settings?.dailyQuestionGoal ?? 20;
  const wordDone = daily?.vocabularyDone ?? 0;
  const questionDone = daily?.questionDone ?? 0;
  const wordsRemaining = Math.max(0, wordGoal - wordDone);
  const questionsRemaining = Math.max(0, questionGoal - questionDone);
  const completed = wordGoal > 0 && questionGoal > 0 && wordsRemaining === 0 && questionsRemaining === 0;

  const subtitle = completed
    ? '今天的单词和练习都完成了，保持节奏，明天继续保持。'
    : wordsRemaining > 0
      ? `今天还有 ${wordsRemaining} 个单词${questionsRemaining > 0 ? `和 ${questionsRemaining} 道练习` : ''}，先从单词开始。`
      : `单词目标已经完成，接下来还有 ${questionsRemaining} 道练习。`;

  const primaryTo = completed
    ? '/practice?mode=daily'
    : wordsRemaining > 0
      ? '/vocabulary?session=today'
      : '/practice?mode=daily';
  const primaryLabel = completed ? '继续巩固' : '开始今日学习';

  return (
    <div className="page-enter home-page">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-2">
        <div className="flex items-center gap-2 text-[13px] text-ink-2">
          <span className="flex items-center gap-1.5">
            <span className={`h-1.5 w-1.5 rounded-full ${online ? 'bg-green' : 'bg-amber'}`} />
            {online ? '已联网' : '已离线，可继续学习'}
          </span>
          <span className="text-line-strong">/</span>
          <span>{formatDateLong(data.date)}</span>
        </div>
        <Link to="/settings" className="btn btn-ghost btn-sm hidden px-2 md:inline-flex" aria-label="设置">
          <Icon name="settings" size={18} />
        </Link>
      </div>

      <section className="home-hero">
        <div className="text-[14px] font-medium text-primary">{greeting()}，同学</div>
        <h1 className="home-title mt-2">今天也向目标<br />前进一步</h1>
        <p className="home-sub">{subtitle}</p>

        <div className="mt-7 flex flex-wrap items-center gap-3">
          <Link to={primaryTo} className="btn btn-primary min-h-[50px] px-6 text-[15px]">
            <Icon name="play" size={15} /> {primaryLabel}
          </Link>
          <Link to="/practice" className="btn btn-secondary min-h-[50px] px-6 text-[15px]">
            <Icon name="pencil" size={15} /> 专项练习
          </Link>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px] text-ink-2">
          <Link to="/course" className="inline-flex items-center gap-1.5 transition-colors hover:text-primary">
            <Icon name="graduation" size={15} /> 课程目录
          </Link>
          <Link to="/wrong" className="inline-flex items-center gap-1.5 transition-colors hover:text-primary">
            <Icon name="alert" size={15} /> 错题本
          </Link>
          <span className="inline-flex items-center gap-1.5 text-ink-3">
            <Icon name="clock" size={15} /> 距考试 {data.daysToExam} 天
          </span>
        </div>
      </section>

      {completed ? (
        <section className="card-achievement mt-8 p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="eyebrow">今日完成</div>
              <h2 className="mt-1 text-[22px] font-semibold text-ink">今天完成了</h2>
              <p className="mt-1.5 text-[14px] text-ink-2">
                {wordDone} 个单词 · {questionDone} 道练习题 · 正确率 {percent(daily?.accuracy ?? null)}
              </p>
              <p className="mt-2 text-[13px] text-ink-2">连续学习 {data.stats.streakDays} 天</p>
            </div>
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary text-white">
              <Icon name="check" size={22} strokeWidth={2.4} />
            </span>
          </div>
          <div className="mt-4 text-[14px] font-medium text-primary">明天继续保持</div>
        </section>
      ) : null}

      <section className="card mt-8 p-5 sm:p-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <div className="eyebrow">今日目标</div>
            <h2 className="section-title mt-1">今天要完成的事</h2>
          </div>
          <Link to="/settings" className="btn btn-ghost btn-sm">调整目标</Link>
        </div>

        <div className="mt-2">
          <div className="goal-row">
            <div className="goal-label">单词学习</div>
            <div className="goal-count">{wordDone} / {wordGoal}</div>
            <div className="goal-remaining">
              <Progress value={wordGoal ? (wordDone / wordGoal) * 100 : 0} className="flex-1" />
              <span className="shrink-0">{wordsRemaining > 0 ? `还差 ${wordsRemaining} 个` : '已完成'}</span>
            </div>
          </div>
          <div className="goal-row">
            <div className="goal-label">刷题练习</div>
            <div className="goal-count">{questionDone} / {questionGoal}</div>
            <div className="goal-remaining">
              <Progress value={questionGoal ? (questionDone / questionGoal) * 100 : 0} tone="green" className="flex-1" />
              <span className="shrink-0">{questionsRemaining > 0 ? `还差 ${questionsRemaining} 道` : '已完成'}</span>
            </div>
          </div>
        </div>
      </section>

      <section className="mt-8">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="section-title">学习概况</h2>
          <Link to="/progress" className="text-[13px] text-ink-2 transition-colors hover:text-primary">查看统计</Link>
        </div>
        <div className="card overview-grid overflow-hidden">
          <Link to="/progress" className="overview-stat transition-colors hover:bg-surface-2">
            <div className="overview-stat-label">累计刷题</div>
            <div className="overview-stat-value">{data.stats.totalAttempts}</div>
            <div className="overview-stat-hint">道练习</div>
          </Link>
          <Link to="/progress" className="overview-stat transition-colors hover:bg-surface-2">
            <div className="overview-stat-label">当前正确率</div>
            <div className="overview-stat-value">{percent(data.stats.accuracy)}</div>
            <div className="overview-stat-hint">{data.stats.todayAttempts > 0 ? `今天 ${data.stats.todayCorrect}/${data.stats.todayAttempts}` : '继续积累'}</div>
          </Link>
          <Link to="/wrong" className="overview-stat transition-colors hover:bg-surface-2">
            <div className="overview-stat-label">待复习</div>
            <div className="overview-stat-value">{data.stats.dueWrong}</div>
            <div className="overview-stat-hint">道错题</div>
          </Link>
        </div>
      </section>

      <section className="mt-8 flex flex-col gap-3 rounded-2xl border border-line bg-surface-2 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="text-[14px] font-medium text-ink">英语基础较弱也没关系，先看懂一句，再做对一题。</div>
          <div className="mt-1 text-[12.5px] text-ink-2">单词、句子、语法和刷题都在离线包里，断网也能学。</div>
        </div>
        <Link to="/vocabulary" className="btn btn-secondary btn-sm shrink-0">去学单词</Link>
      </section>
    </div>
  );
}
