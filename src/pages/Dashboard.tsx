import { Link } from 'react-router-dom';
import type { DashboardData, PlanTask } from '../../shared/types.ts';
import { STAGE_META } from '../../shared/domain.ts';
import { AccuracyChart, MinutesBars } from '../components/charts.tsx';
import { Icon, type IconName } from '../components/icons.tsx';
import {
  Chip, Empty, ErrorState, Progress, Ring, SectionHead, Skeleton, Stat,
} from '../components/ui.tsx';
import { useApi, useDocumentTitle } from '../lib/useApi.ts';
import { formatDateLong, formatDayLabel, formatMinutes, formatWhen, greeting, percent } from '../lib/format.ts';

const TASK_ICON: Record<PlanTask['kind'], IconName> = {
  lesson: 'book',
  practice: 'pencil',
  review: 'alert',
  test: 'list',
};

const TASK_TONE: Record<PlanTask['kind'], string> = {
  lesson: 'bg-accent-soft text-accent',
  practice: 'bg-violet-soft text-violet',
  review: 'bg-rose-soft text-rose',
  test: 'bg-sky-soft text-sky',
};

function TaskRow({ task }: { task: PlanTask }) {
  return (
    <Link
      to={task.href}
      className="group flex items-center gap-3.5 rounded-xl px-2.5 py-2.5 transition-colors hover:bg-accent-soft/40"
    >
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${TASK_TONE[task.kind]}`}>
        <Icon name={TASK_ICON[task.kind]} size={16} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13.5px] font-medium text-ink">{task.title}</span>
        <span className="mt-0.5 block truncate text-[11.5px] text-ink-3">{task.subtitle}</span>
      </span>
      <span className="flex shrink-0 items-center gap-2 text-[11.5px] tabular-nums text-ink-3">
        {task.minutes} 分
        <Icon name="chevronRight" size={14} className="text-ink-3 transition-transform group-hover:translate-x-0.5" />
      </span>
    </Link>
  );
}

export function Dashboard() {
  useDocumentTitle('学习首页');
  const { data, loading, error, reload } = useApi<DashboardData>('/api/dashboard');

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-[340px] w-full rounded-[30px]" />
        <Skeleton className="h-28 w-full" />
        <div className="grid gap-4 lg:grid-cols-3">
          <Skeleton className="h-64 lg:col-span-2" />
          <Skeleton className="h-64" />
        </div>
      </div>
    );
  }
  if (error || !data) return <ErrorState message={error ?? '数据加载失败'} onRetry={reload} />;

  const { stats, plan, nextLesson, continueLesson } = data;
  const actionableBlocks = plan.blocks.filter((b) => !b.optional);
  const completedBlocks = actionableBlocks.filter((b) => b.completed).length;
  const planPct = Math.round((completedBlocks / Math.max(actionableBlocks.length, 1)) * 100);
  const week = data.trend.slice(-7);
  const weekAttempts = week.reduce((s, d) => s + d.attempts, 0);
  const weekCorrect = week.reduce((s, d) => s + d.correct, 0);
  const weekAccuracy = weekAttempts > 0 ? weekCorrect / weekAttempts : null;
  const maxMinutes = Math.max(1, ...data.trend.map((d) => d.minutes));
  const stage = nextLesson ? STAGE_META[nextLesson.stage] : null;

  const milestones = [
    { label: '第一步', desc: '完成 1 道练习', current: stats.totalAttempts, target: 1, icon: 'zap' as IconName },
    { label: '连续 7 天', desc: '连续学习 7 天', current: stats.streakDays, target: 7, icon: 'flame' as IconName },
    { label: '掌握 10 个点', desc: '掌握 10 个知识点', current: stats.masteredKps, target: 10, icon: 'target' as IconName },
    { label: '累计 300 题', desc: '累计答完 300 道题', current: stats.totalAttempts, target: 300, icon: 'list' as IconName },
  ].map((m) => ({
    ...m,
    unlocked: m.current >= m.target,
    progress: Math.min(100, Math.round((m.current / m.target) * 100)),
  }));
  const unlockedMilestones = milestones.filter((m) => m.unlocked).length;

  return (
    <div className="page-enter">
      {/* Hero */}
      <section className="hero-card mb-5">
        <div className="grid gap-8 lg:grid-cols-[1.45fr_1fr] lg:items-center">
          <div className="min-w-0">
            <div className="hero-eyebrow">
              <span>{formatDateLong(data.date)}</span>
              <span className="h-1 w-1 rounded-full bg-white/35" />
              <span>{greeting()}</span>
              <span className="h-1 w-1 rounded-full bg-white/35" />
              <span className="text-[#cfe4ff]">距考试 {data.daysToExam} 天</span>
            </div>
            <h1 className="hero-title">
              {nextLesson ? nextLesson.title : '课程已全部学过，今天做综合复习'}
            </h1>
            <p className="hero-sub">
              {nextLesson && stage ? `${stage.title} · ${nextLesson.chapterTitle}` : '复习与综合训练'}
              <span className="mx-2.5 opacity-40">/</span>
              {nextLesson ? '先用中文看懂规则，再做快速检查' : '保持手感，巩固薄弱点'}
            </p>

            <div className="hero-actions">
              <Link to={nextLesson ? `/lesson/${nextLesson.kpId}` : '/course'} className="btn btn-ice">
                <Icon name="play" size={14} /> 继续学习
              </Link>
              <Link to="/practice?mode=daily" className="btn btn-glass">
                <Icon name="pencil" size={15} /> 开始刷题
              </Link>
              {stats.dueWrong > 0 ? (
                <Link to="/wrong/review" className="btn btn-glass">
                  <Icon name="alert" size={15} /> 复习错题 {stats.dueWrong}
                </Link>
              ) : null}
            </div>

            <div className="hero-meta">
              <span><Icon name="clock" size={12} /> 今日计划 {plan.plannedMinutes || plan.targetMinutes} 分钟</span>
              <span><Icon name="check" size={12} /> 已完成 {completedBlocks}/{actionableBlocks.length} 项</span>
              <span className="hidden sm:inline-flex"><Icon name="book" size={12} /> 已学章节 {stats.studiedChapters}/{stats.totalChapters}</span>
              <span className="hidden sm:inline-flex"><Icon name="target" size={12} /> 今日答题 {stats.todayAttempts} 道</span>
              {continueLesson && continueLesson.kpId !== nextLesson?.kpId ? (
                <Link to={`/lesson/${continueLesson.kpId}`} className="hidden text-[#cfe4ff] underline-offset-4 hover:underline sm:inline">
                  继续上次：{continueLesson.title}
                </Link>
              ) : null}
              <Link to="/progress" className="hidden text-[#cfe4ff] underline-offset-4 hover:underline sm:inline">
                查看学习进度 →
              </Link>
            </div>
          </div>

          <div className="hero-panel">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-white/55">今日任务</span>
              <span className="text-[10.5px] tabular-nums text-white/55">{completedBlocks}/{actionableBlocks.length} 完成</span>
            </div>
            <div className="mt-4 flex items-center gap-5">
              <Ring
                value={planPct}
                size={94}
                stroke={7}
                gradient
                track="rgba(255,255,255,.16)"
                label={`${planPct}%`}
                sub="完成度"
              />
              <div className="min-w-0 flex-1 space-y-1">
                {plan.blocks.map((block) => (
                  <Link key={block.id} to={block.href} className={`hero-block-row ${block.completed ? 'done' : block.optional ? 'idle' : ''}`}>
                    <span className="hero-check">
                      {block.optional ? <span className="text-[9px] leading-none">–</span> : <Icon name="check" size={9} strokeWidth={3} />}
                    </span>
                    <span className="truncate">{block.title}</span>
                    <span className="ml-auto tabular-nums text-white/40">
                      {block.optional ? '—' : `${block.done}/${block.total}`}
                    </span>
                  </Link>
                ))}
              </div>
            </div>
            <div className="hero-divider" />
            <div className="flex items-center justify-between text-[10.5px] text-white/45">
              <span>连续学习 {stats.streakDays} 天</span>
              <span>课程完成 {stats.courseProgress}%</span>
            </div>
          </div>
        </div>
      </section>

      {/* Key stats */}
      <section className="card mb-5 grid grid-cols-2 divide-line px-1 py-4 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: '累计刷题', value: stats.totalAttempts, suffix: '道', hint: '含课程与测试', icon: 'list' as IconName },
          { label: '总体正确率', value: percent(stats.accuracy), suffix: '', hint: `${stats.todayCorrect}/${stats.todayAttempts} 今日`, icon: 'target' as IconName },
          { label: '已掌握知识点', value: stats.masteredKps, suffix: `/ ${stats.totalKps}`, hint: `已学 ${stats.studiedKps} 个`, icon: 'zap' as IconName },
          { label: '连续学习', value: stats.streakDays, suffix: '天', hint: stats.streakDays > 0 ? '保持住节奏' : '今天开始', icon: 'flame' as IconName },
          { label: '待复习错题', value: stats.dueWrong, suffix: '道', hint: `错题共 ${stats.activeWrong} 道`, icon: 'alert' as IconName },
          { label: '今日学习', value: Math.round(stats.todayStudyMinutes), suffix: '分钟', hint: `累计 ${formatMinutes(stats.totalStudyMinutes)}`, icon: 'clock' as IconName },
        ].map((s) => (
          <div key={s.label} className="px-4 py-3">
            <Stat label={s.label} value={s.value} suffix={s.suffix} hint={s.hint} icon={s.icon} />
          </div>
        ))}
      </section>

      {/* Milestones */}
      <section className="card-achievement mb-5 p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="eyebrow">学习里程碑</div>
            <h2 className="mt-1 text-[18px] font-semibold text-ink">把每天的进步变得看得见</h2>
          </div>
          <span className="chip tone-primary">{unlockedMilestones}/{milestones.length} 已解锁</span>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          {milestones.map((m) => (
            <div
              key={m.label}
              className={`rounded-2xl border p-3.5 transition-colors ${
                m.unlocked
                  ? 'border-accent/20 bg-surface/75'
                  : 'border-line/80 bg-surface/45'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className={`flex h-8 w-8 items-center justify-center rounded-xl ${m.unlocked ? 'bg-[linear-gradient(135deg,#625bff,#8b5cf6)] text-white' : 'bg-surface-2 text-ink-3'}`}>
                  <Icon name={m.icon} size={15} />
                </span>
                {m.unlocked ? (
                  <Chip tone="green">已解锁</Chip>
                ) : (
                  <span className="text-[10.5px] tabular-nums text-ink-3">{m.current}/{m.target}</span>
                )}
              </div>
              <div className="mt-2.5 text-[12.5px] font-medium text-ink">{m.label}</div>
              <div className="mt-0.5 text-[10.5px] text-ink-3">{m.desc}</div>
              <Progress value={m.progress} tone={m.unlocked ? 'green' : 'accent'} className="mt-2.5" />
            </div>
          ))}
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-[1.55fr_1fr]">
        {/* Today's tasks */}
        <section className="card overflow-hidden p-5">
          <div className="absolute inset-x-6 top-0 h-[2px] rounded-full bg-[linear-gradient(90deg,#625bff,#8b5cf6,transparent)] opacity-70" />
          <SectionHead
            eyebrow="学习计划"
            title="今天要完成的事"
            action={<Link to="/plan" className="btn btn-ghost btn-sm">查看计划 <Icon name="arrowRight" size={13} /></Link>}
          />
          <div className="mt-3 space-y-1">
            {plan.tasks.slice(0, 5).map((task) => <TaskRow key={task.id} task={task} />)}
          </div>
          {plan.tasks.length === 0 ? <Empty title="今天没有安排任务" desc="可以去课程目录自由学习" /> : null}
          <div className="mt-3 flex items-center justify-between rounded-xl border border-dashed border-line px-3.5 py-2.5 text-[11.5px] text-ink-3">
            <span className="flex items-center gap-1.5">
              <Icon name="info" size={12} /> 计划按真实进度每天重新生成，不累积补课
            </span>
          </div>
        </section>

        {/* Trend */}
        <section className="card flex flex-col p-5">
          <SectionHead
            eyebrow="数据趋势"
            title="近 14 天正确率"
            action={<Link to="/progress" className="btn btn-ghost btn-sm">详情 <Icon name="arrowRight" size={13} /></Link>}
          />
          <div className="mt-4">
            <AccuracyChart data={data.trend} height={148} />
          </div>
          <div className="mt-auto grid grid-cols-2 gap-3 border-t border-line pt-4">
            <Stat label="近 7 天正确率" value={percent(weekAccuracy)} hint={`${weekAttempts} 道题`} />
            <Stat label="近 7 天学习" value={formatMinutes(data.trend.slice(-7).reduce((s, d) => s + d.minutes, 0))} hint="按页面停留计时" />
          </div>
        </section>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1.55fr_1fr]">
        {/* Recent wrong */}
        <section className="card-rose p-5">
          <SectionHead
            eyebrow="错题追踪"
            title="最近答错的题"
            action={<Link to="/wrong" className="btn btn-ghost btn-sm">全部错题 <Icon name="arrowRight" size={13} /></Link>}
          />
          {data.recentWrong.length === 0 ? (
            <Empty
              icon="check"
              title="最近没有错题"
              desc="继续保持。做错的单选题会自动进入错题本，并按间隔复习。"
              action={<Link to="/practice?mode=daily" className="btn btn-secondary btn-sm">做一组每日练习</Link>}
            />
          ) : (
            <div className="mt-2 divide-line">
              {data.recentWrong.map((item) => (
                <Link key={item.id} to="/wrong" className="block py-3 transition-colors hover:bg-rose-soft/40">
                  <div className="flex items-start gap-3">
                    <span className="mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-rose-soft text-[11px] font-semibold text-rose">
                      {item.wrongCount}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="line-clamp-2 text-[13.5px] leading-relaxed text-ink">{item.stem}</div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-3">
                        <span>{item.kpTitle}</span>
                        <span>{formatWhen(item.lastWrongAt)}</span>
                        {item.due ? <Chip tone="rose">今天到期</Chip> : <span>下次 {formatWhen(item.nextReviewAt)}</span>}
                      </div>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>

        {/* Stage + weak */}
        <div className="flex flex-col gap-4">
          <section className="card-soft p-5">
            <SectionHead
              eyebrow="课程进度"
              title={data.currentStage ? data.currentStage.title : '课程进度'}
              action={<Link to="/course" className="btn btn-ghost btn-sm">课程 <Icon name="arrowRight" size={13} /></Link>}
            />
            {data.currentStage ? (
              <>
                <div className="mt-3 flex items-center justify-between text-[11.5px] text-ink-3">
                  <span>{data.currentStage.chapters.length} 章 · {data.currentStage.kpCount} 个知识点</span>
                  <span className="tabular-nums text-accent-strong">{data.currentStage.progress}%</span>
                </div>
                <Progress value={data.currentStage.progress} className="mt-2" />
                <div className="mt-3 space-y-2.5">
                  {data.currentStage.chapters.slice(0, 4).map((chapter) => (
                    <Link key={chapter.id} to={`/course/${chapter.id}`} className="flex items-center gap-3 text-[12.5px] hover:text-accent-strong">
                      <span className="w-6 shrink-0 tabular-nums text-[11px] text-ink-3">{String(chapter.seq).padStart(2, '0')}</span>
                      <span className="min-w-0 flex-1 truncate text-ink-2">{chapter.title}</span>
                      <span className="w-9 shrink-0 text-right tabular-nums text-[11px] text-ink-3">{chapter.progress}%</span>
                    </Link>
                  ))}
                </div>
              </>
            ) : null}
          </section>

          <section className={`card p-5 ${data.weakPoints.length ? 'border-l-2 border-l-amber' : ''}`}>
            <SectionHead
              eyebrow="补弱提醒"
              title={data.weakPoints.length ? `${data.weakPoints.length} 个知识点需要回看` : '掌握情况稳定'}
            />
            {data.weakPoints.length === 0 ? (
              <p className="mt-2 text-[12.5px] text-ink-3">没有触发补弱的「需要复习」知识点。连续答错 3 次会自动提醒。</p>
            ) : (
              <div className="mt-2 space-y-1.5">
                {data.weakPoints.slice(0, 3).map((kp) => (
                  <Link key={kp.kpId} to={`/lesson/${kp.kpId}`} className="flex items-center gap-3 rounded-lg px-1.5 py-2 hover:bg-amber-soft/40">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12.5px] text-ink">{kp.title}</span>
                      <span className="text-[11px] text-ink-3">{kp.chapterTitle} · 错题 {kp.wrongCount} 道</span>
                    </span>
                    <span className="shrink-0 text-[11px] tabular-nums text-amber">{kp.mastery}%</span>
                  </Link>
                ))}
                <Link to="/practice?mode=weak" className="btn btn-secondary btn-sm mt-2 w-full">生成未掌握专项练习</Link>
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Study time */}
      <section className="card mt-4 p-5">
        <SectionHead
          eyebrow="学习时长"
          title="每天实际投入"
          desc="页面可见时自动计时，刷题、看讲解、复习都计入。"
          action={<span className="text-[12px] tabular-nums text-ink-3">峰值 {Math.round(maxMinutes)} 分钟</span>}
        />
        <div className="relative mt-4">
          <MinutesBars data={data.trend.map((d) => ({ day: d.day, minutes: d.minutes }))} height={92} />
          {data.trend.every((d) => d.minutes === 0) ? (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-[12px] text-ink-3">
              还没有学习时长记录，打开讲解或开始刷题就会自动计时
            </div>
          ) : null}
        </div>
        <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-[11.5px] text-ink-3">
          <span>{formatDayLabel(data.trend[0]?.day ?? data.date)} 起</span>
          <span>近 14 天共 {formatMinutes(data.trend.reduce((s, d) => s + d.minutes, 0))}</span>
          <span>今日 {Math.round(stats.todayStudyMinutes)} 分钟</span>
        </div>
      </section>
    </div>
  );
}
