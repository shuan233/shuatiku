import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { DailyPlanBlock, PlanData, SettingsPublic } from '../../shared/types.ts';
import { Icon, type IconName } from '../components/icons.tsx';
import {
  Chip, ErrorState, PageHeader, Progress, SectionHead, Skeleton, Stat,
} from '../components/ui.tsx';
import { apiPut } from '../lib/api.ts';
import { toast } from '../lib/toast.ts';
import { notifyStudyChanged, useApi, useDocumentTitle } from '../lib/useApi.ts';
import { formatDateLong, weekdayOf } from '../lib/format.ts';

const BLOCK_ICON: Record<DailyPlanBlock['id'], IconName> = {
  grammar: 'book',
  practice: 'pencil',
  review: 'alert',
  reading: 'compass',
};

const BLOCK_TONE: Record<DailyPlanBlock['id'], string> = {
  grammar: 'bg-accent-soft text-accent',
  practice: 'bg-violet-soft text-violet',
  review: 'bg-rose-soft text-rose',
  reading: 'bg-sky-soft text-sky',
};

export function PlanPage() {
  useDocumentTitle('每日计划');
  const planApi = useApi<PlanData>('/api/plan');
  const settingsApi = useApi<SettingsPublic>('/api/settings');
  const [minutes, setMinutes] = useState({ grammar: 30, practice: 30, review: 20, reading: 20 });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (settingsApi.data) setMinutes(settingsApi.data.dailyMinutes);
  }, [settingsApi.data]);

  if (planApi.loading && !planApi.data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-16 w-1/2" />
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (planApi.error || !planApi.data) {
    return <ErrorState message={planApi.error ?? '计划加载失败'} onRetry={planApi.reload} />;
  }

  const plan = planApi.data;
  const total = minutes.grammar + minutes.practice + minutes.review + minutes.reading;
  const firstLesson = plan.tasks.find((t) => t.kind === 'lesson');
  const actionableBlocks = plan.blocks.filter((b) => !b.optional);
  const completedBlocks = actionableBlocks.filter((b) => b.completed).length;

  async function saveMinutes(next = minutes): Promise<void> {
    setSaving(true);
    try {
      await apiPut('/api/settings', { dailyMinutes: next });
      setMinutes(next);
      toast('每日学习时间已更新，计划已重新生成', 'success');
      planApi.reload();
      settingsApi.reload();
      notifyStudyChanged();
    } catch (e) {
      toast(e instanceof Error ? e.message : '保存失败', 'error');
    } finally {
      setSaving(false);
    }
  }

  function applyPreset(value: number): void {
    const next = {
      grammar: Math.round(value * 0.3),
      practice: Math.round(value * 0.3),
      review: Math.round(value * 0.2),
      reading: value - Math.round(value * 0.3) * 2 - Math.round(value * 0.2),
    };
    setMinutes(next);
    saveMinutes(next);
  }

  return (
    <div className="page-enter">
      <PageHeader
        eyebrow={`${formatDateLong(plan.date)} · ${weekdayOf(plan.date)}`}
        title="今天学多久，由你决定"
        desc="默认安排 100 分钟：语法 30、专项 30、错题 20、综合 20。临时没完成不会变成补课债，第二天会自动重新排。"
        actions={(
          <>
            <Link to={firstLesson?.href ?? '/course'} className="btn btn-primary">
              <Icon name="play" size={14} /> 开始今日学习
            </Link>
            <Link to="/wrong/review" className="btn btn-secondary">
              <Icon name="alert" size={15} /> 错题复习
            </Link>
          </>
        )}
        meta={(
          <>
            <span className="flex items-center gap-1 text-amber"><Icon name="clock" size={11} /> 距考试 {plan.daysToExam} 天</span>
            <span>今日目标 {plan.targetMinutes} 分钟</span>
            <span>已完成 {completedBlocks}/{actionableBlocks.length} 项</span>
            {plan.dueCount > 0 ? <Chip tone="amber">到期错题 {plan.dueCount}</Chip> : null}
          </>
        )}
      />

      <section className="card mb-4 p-5">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Stat label="今日新知识点" value={plan.newKpTarget} suffix="个" icon="book" />
          <Stat label="到期错题" value={plan.dueCount} suffix="道" icon="alert" />
          <Stat label="薄弱知识点" value={plan.weakCount} suffix="个" icon="target" />
          <Stat label="计划总时长" value={plan.plannedMinutes} suffix="分钟" icon="clock" />
        </div>
      </section>

      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {plan.blocks.map((block) => (
          <Link key={block.id} to={block.href} className="card group p-4 transition-all hover:-translate-y-0.5 hover:border-line-strong">
            <div className="flex items-start justify-between">
              <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${block.completed ? 'bg-green-soft text-green' : BLOCK_TONE[block.id]}`}>
                <Icon name={BLOCK_ICON[block.id]} size={17} />
              </span>
              <span className="text-[11px] tabular-nums text-ink-3">{block.minutes} 分钟</span>
            </div>
            <div className="mt-3 flex items-center gap-2">
              <h3 className="text-[14px] font-semibold text-ink">{block.title}</h3>
              {block.completed ? <Chip tone="green">已完成</Chip> : null}
            </div>
            <p className="mt-1 line-clamp-2 text-[11.5px] leading-relaxed text-ink-3">{block.description}</p>
            <div className="mt-3 flex items-center justify-between text-[11px] text-ink-3">
              <span>{block.optional ? '今天无到期错题' : `${block.done}/${block.total} ${block.unit}`}</span>
              <span className="tabular-nums">{block.optional ? '—' : `${block.total > 0 ? Math.round((block.done / block.total) * 100) : 0}%`}</span>
            </div>
            <Progress
              value={block.total > 0 ? (block.done / block.total) * 100 : 0}
              tone={block.completed ? 'green' : 'accent'}
              className="mt-1.5"
            />
          </Link>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
        <div className="space-y-4">
          <section className="card p-5">
            <SectionHead eyebrow="今日任务" title="按顺序做，完成一项划一项" />
            <div className="mt-3 divide-line">
              {plan.tasks.map((task, i) => (
                <Link key={task.id} to={task.href} className="group flex items-center gap-3.5 py-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-line text-[11px] tabular-nums text-ink-3">
                    {i + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-medium text-ink group-hover:text-accent">{task.title}</div>
                    <div className="mt-0.5 truncate text-[11.5px] text-ink-3">{task.subtitle}</div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2 text-[11px] text-ink-3">
                    {task.minutes} 分
                    <Icon name="chevronRight" size={14} />
                  </div>
                </Link>
              ))}
            </div>
          </section>

          <section className="card p-5">
            <SectionHead eyebrow="学习时长" title="近 3 天与未来 3 天" />
            <div className="mt-5 flex items-end gap-2" style={{ height: 120 }}>
              {plan.schedule.map((day) => {
                const max = Math.max(1, ...plan.schedule.map((d) => d.minutes));
                const h = day.minutes > 0 ? Math.max(3, (day.minutes / max) * 100) : 2;
                return (
                  <div key={day.day} className="flex flex-1 flex-col items-center justify-end gap-1.5" style={{ height: 120 }}>
                    <span className="text-[9.5px] tabular-nums text-ink-3">{day.minutes > 0 ? Math.round(day.minutes) : ''}</span>
                    <div
                      className={`w-full rounded-t-[5px] ${
                        day.status === 'future' ? 'border border-dashed border-line-strong bg-transparent' : ''
                      }`}
                      style={{
                        height: `${h}%`,
                        background: day.status === 'future'
                          ? undefined
                          : day.status === 'today'
                            ? 'linear-gradient(180deg, var(--violet), var(--accent))'
                            : 'linear-gradient(180deg, color-mix(in srgb, var(--accent) 55%, transparent), color-mix(in srgb, var(--accent) 35%, transparent))',
                      }}
                    />
                    <span className={`text-[9.5px] ${day.status === 'today' ? 'font-semibold text-accent' : 'text-ink-3'}`}>{day.label}</span>
                  </div>
                );
              })}
            </div>
            <div className="mt-3 flex items-center gap-4 text-[10.5px] text-ink-3">
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-accent/45" />实际</span>
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-accent" />今天</span>
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm border border-dashed border-line-strong" />计划</span>
            </div>
          </section>
        </div>

        <div className="space-y-4">
          <section className="card p-5">
            <SectionHead eyebrow="时间设置" title="每天学多久" desc="修改后会立即重新生成今日计划。" />
            <div className="mt-4 space-y-3">
              {([
                ['grammar', '语法快速学习'],
                ['practice', '专项刷题'],
                ['review', '错题复习'],
                ['reading', '阅读或综合'],
              ] as const).map(([key, label]) => (
                <div key={key} className="flex items-center justify-between gap-3">
                  <label htmlFor={`minutes-${key}`} className="text-[12.5px] text-ink-2">{label}</label>
                  <div className="flex items-center gap-2">
                    <input
                      id={`minutes-${key}`}
                      type="number"
                      min={5}
                      max={180}
                      step={5}
                      className="field h-8 w-20 text-right text-[12.5px]"
                      value={minutes[key]}
                      onChange={(e) => setMinutes((prev) => ({ ...prev, [key]: Math.max(5, Math.min(180, Number(e.target.value) || 5)) }))}
                    />
                    <span className="text-[11px] text-ink-3">分钟</span>
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-4 flex items-center justify-between rounded-lg bg-surface-2 px-3 py-2 text-[12px]">
              <span className="text-ink-3">合计</span>
              <span className="tabular-nums text-ink">{total} 分钟</span>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => applyPreset(60)}>轻松 60 分</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => applyPreset(100)}>标准 100 分</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => applyPreset(140)}>冲刺 140 分</button>
            </div>
            <button type="button" className="btn btn-primary btn-sm mt-3 w-full" onClick={() => saveMinutes()} disabled={saving}>
              {saving ? '保存中…' : '保存时间设置'}
            </button>
          </section>

          <section className="card p-5">
            <SectionHead eyebrow="计划规则" title="避免补课焦虑" />
            <ul className="mt-3 space-y-2 text-[12px] leading-relaxed text-ink-2">
              <li className="flex gap-2"><Icon name="check" size={13} className="mt-0.5 shrink-0 text-green" />每天根据真实进度重新生成任务</li>
              <li className="flex gap-2"><Icon name="check" size={13} className="mt-0.5 shrink-0 text-green" />未完成的内容顺延，不累计成「补课清单」</li>
              <li className="flex gap-2"><Icon name="check" size={13} className="mt-0.5 shrink-0 text-green" />优先安排到期错题与需要复习的知识点</li>
              <li className="flex gap-2"><Icon name="check" size={13} className="mt-0.5 shrink-0 text-green" />每天最多 {plan.newKpTarget} 个新知识点，避免贪多</li>
              <li className="flex gap-2"><Icon name="check" size={13} className="mt-0.5 shrink-0 text-green" />扇贝 35 个新词 / 105 个复习词由你独立完成，不计入本页统计</li>
            </ul>
            <div className="mt-3 rounded-lg border border-dashed border-line px-3 py-2 text-[11px] text-ink-3">{plan.note}</div>
          </section>

          <section className="relative overflow-hidden rounded-[24px] bg-[linear-gradient(135deg,#24234a_0%,#4540a8_100%)] p-5 text-white shadow-[0_28px_60px_-36px_rgba(56,50,168,.85)]">
            <div className="pointer-events-none absolute -right-10 -top-12 h-32 w-32 rounded-full bg-[#65b9ff]/25 blur-3xl" />
            <div className="relative">
              <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-white/50">考试倒计时</div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="stat-num text-[38px] font-semibold text-white">{plan.daysToExam}</span>
                <span className="text-[12px] text-white/55">天</span>
              </div>
              <div className="mt-1 text-[11px] text-white/50">预计 2027 年 3 月底 · 可在设置中修改</div>
              <Link to="/settings" className="btn btn-glass btn-sm mt-3">
                调整考试日期 <Icon name="arrowRight" size={12} />
              </Link>
              <div className="mt-4 border-t border-white/10 pt-3 text-[10.5px] leading-relaxed text-white/45">
                按当前进度，平均每天需要推进 {plan.newKpTarget || 4} 个知识点左右；实际以掌握情况为准。
              </div>
            </div>
          </section>
        </div>
      </div>

    </div>
  );
}
