import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { ErrorType, ReviewResult, WrongItem, WrongbookData } from '../../shared/types.ts';
import { ERROR_TYPE_META } from '../../shared/domain.ts';
import { ErrorState, Chip, PageHeader, Skeleton, Progress, SectionHead, Ring, StatusBadge } from '../components/ui.tsx';
import { Icon } from '../components/icons.tsx';
import { QuestionView, StemText } from '../components/QuestionView.tsx';
import { ConfirmDialog, Modal, Empty } from '../components/ui.tsx';
import { apiPatch, apiPost, qs } from '../lib/api.ts';
import { toast } from '../lib/toast.ts';
import { useApi, useDocumentTitle } from '../lib/useApi.ts';
import { formatDayLabel, formatWhen, percent } from '../lib/format.ts';

const PAGE_SIZE = 12;

export function WrongBook() {
  useDocumentTitle('错题本');
  const [params, setParams] = useSearchParams();
  const status = params.get('status') ?? 'active';
  const chapterId = params.get('chapterId') ?? '';
  const kpId = params.get('kpId') ?? '';
  const errorType = params.get('errorType') ?? '';
  const minWrong = params.get('minWrong') ?? '';
  const due = params.get('due') ?? '';
  const sort = params.get('sort') ?? '';
  const search = params.get('search') ?? '';
  const [searchInput, setSearchInput] = useState(search);

  const apiPath = `/api/wrongbook${qs({
    status, chapterId, kpId, errorType, minWrong, due, sort, search,
  })}`;
  const { data, loading, error, reload } = useApi<WrongbookData>(apiPath);

  const [visible, setVisible] = useState(PAGE_SIZE);
  const [expanded, setExpanded] = useState<number[]>([]);
  const [noteItem, setNoteItem] = useState<WrongItem | null>(null);
  const [noteText, setNoteText] = useState('');
  const [confirm, setConfirm] = useState<{ item: WrongItem; action: 'mastered' | 'dismissed' } | null>(null);
  const [reanswerId, setReanswerId] = useState<number | null>(null);
  const [reanswerSelected, setReanswerSelected] = useState<Record<number, string>>({});
  const [reanswerResult, setReanswerResult] = useState<Record<number, ReviewResult>>({});
  const [busyId, setBusyId] = useState<number | null>(null);

  useEffect(() => { setVisible(PAGE_SIZE); }, [apiPath]);
  useEffect(() => { setSearchInput(search); }, [search]);

  const kpOptions = useMemo(() => {
    const all = data?.facets.kps ?? [];
    return chapterId ? all.filter((k) => k.chapterId === chapterId) : all;
  }, [data, chapterId]);

  function setFilter(key: string, value: string): void {
    const next = new URLSearchParams(params);
    const isDefault = !value || (key === 'status' && value === 'active');
    if (isDefault) next.delete(key);
    else next.set(key, value);
    if (key === 'chapterId') next.delete('kpId');
    setParams(next, { replace: true });
  }

  function resetFilters(): void {
    setParams(new URLSearchParams(), { replace: true });
  }

  async function toggleFavorite(item: WrongItem): Promise<void> {
    try {
      const res = await apiPost<{ favorited: boolean }>(`/api/questions/${item.questionId}/favorite`);
      toast(res.favorited ? '已收藏这道错题' : '已取消收藏', 'success');
      reload();
    } catch {
      toast('操作失败', 'error');
    }
  }

  async function saveNote(): Promise<void> {
    if (!noteItem) return;
    try {
      await apiPatch(`/api/wrongbook/${noteItem.id}`, { note: noteText });
      toast('备注已保存', 'success');
      setNoteItem(null);
      reload();
    } catch (e) {
      toast(e instanceof Error ? e.message : '保存失败', 'error');
    }
  }

  async function changeStatus(item: WrongItem, action: 'mastered' | 'dismissed'): Promise<void> {
    try {
      await apiPatch(`/api/wrongbook/${item.id}`, { status: action, confirm: true });
      toast(action === 'mastered' ? '已标记为掌握，历史错误记录仍保留' : '已从错题本移除', 'success');
      setConfirm(null);
      reload();
    } catch (e) {
      toast(e instanceof Error ? e.message : '操作失败', 'error');
    }
  }

  async function submitReanswer(item: WrongItem): Promise<void> {
    const selected = reanswerSelected[item.id];
    if (!selected || busyId) return;
    setBusyId(item.id);
    try {
      const res = await apiPost<ReviewResult>(`/api/wrongbook/${item.id}/review`, { selected });
      setReanswerResult((prev) => ({ ...prev, [item.id]: res }));
      if (res.correct) {
        toast(`复习答对 · 下次 ${Math.max(1, Math.round((new Date(res.item.nextReviewAt).getTime() - Date.now()) / 86400000))} 天后复习`, 'success');
      } else if (res.weaknessTriggered) {
        toast('连续答错 3 次：已为你生成补弱提醒', 'error');
      } else {
        toast('又答错了，复习间隔将重新从 1 天开始', 'error');
      }
      reload();
    } catch (e) {
      toast(e instanceof Error ? e.message : '提交失败', 'error');
    } finally {
      setBusyId(null);
    }
  }

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-16 w-2/3" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  if (error || !data) return <ErrorState message={error ?? '错题本加载失败'} onRetry={reload} />;

  const shownItems = data.items.slice(0, visible);
  const activeCounts = {
    active: data.stats.active,
    mastered: data.stats.mastered,
    dismissed: data.stats.dismissed,
    all: data.stats.total,
  } as const;

  return (
    <div className="page-enter">
      <PageHeader
        eyebrow="错题本 · 自动收录与间隔复习"
        title="把每一次答错变成一次真正的掌握"
        desc="答错的单选题会自动归入错题本，按 1 / 3 / 7 / 14 / 30 天间隔复习。连续答错 3 次会触发补弱提醒并联动课程目录。"
        actions={(
          <>
            <Link to="/wrong/review" className="btn btn-primary">
              <Icon name="play" size={14} /> 开始复习 {data.stats.due > 0 ? `(${data.stats.due})` : ''}
            </Link>
            <Link to="/practice?mode=weak" className="btn btn-secondary">未掌握专项练习</Link>
          </>
        )}
      />

      {/* 概览 */}
      <section className="card-soft mb-4 grid grid-cols-2 gap-4 p-5 sm:grid-cols-3 lg:grid-cols-5">
        {[
          { label: '错题总数', value: data.stats.total, hint: `累计答错 ${data.stats.totalWrongAttempts} 次`, icon: 'alert' as const, tone: 'bg-rose-soft text-rose' },
          { label: '今日新增', value: data.stats.todayNew, hint: '今天首次做错', icon: 'zap' as const, tone: 'bg-amber-soft text-amber' },
          { label: '今日待复习', value: data.stats.due, hint: '已到复习时间', icon: 'clock' as const, tone: 'bg-rose-soft text-rose' },
          { label: '已掌握', value: data.stats.mastered, hint: '手动确认掌握', icon: 'check' as const, tone: 'bg-green-soft text-green' },
          { label: '复习正确率', value: percent(data.stats.reviewAccuracy), hint: `今天复习 ${data.stats.todayReviewed} 道`, icon: 'target' as const, tone: 'bg-accent-soft text-accent' },
        ].map((s) => (
          <div key={s.label}>
            <div className="flex items-center gap-1.5 text-[11px] text-ink-3">
              <span className={`flex h-5 w-5 items-center justify-center rounded-md ${s.tone}`}><Icon name={s.icon} size={11} /></span>
              {s.label}
            </div>
            <div className="stat-num mt-1 text-[24px] font-semibold text-ink">{s.value}</div>
            <div className="mt-0.5 text-[10.5px] text-ink-3">{s.hint}</div>
          </div>
        ))}
      </section>

      <div className="mb-4 grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        {/* 高频薄弱 */}
        <section className="card-soft p-5">
          <SectionHead
            eyebrow="高频错误"
            title="最需要回看的知识点"
            action={<Link to="/progress" className="btn btn-ghost btn-sm">学习进度 <Icon name="arrowRight" size={13} /></Link>}
          />
          {data.weakPoints.length === 0 ? (
            <p className="mt-3 text-[12.5px] text-ink-3">目前还没有需要补弱的知识点。继续做练习就会自动积累。</p>
          ) : (
            <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
              {data.weakPoints.map((kp) => (
                <div key={kp.kpId} className="rounded-xl border border-line bg-surface/75 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-[12.5px] font-medium text-ink">{kp.title}</div>
                      <div className="mt-0.5 truncate text-[10.5px] text-ink-3">{kp.chapterTitle}</div>
                    </div>
                    <StatusBadge status={kp.status} />
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <Progress value={kp.mastery} tone={kp.status === 'review' ? 'amber' : 'accent'} />
                    <span className="w-14 shrink-0 text-right text-[10.5px] tabular-nums text-ink-3">{kp.mastery}% · {kp.wrongCount} 错</span>
                  </div>
                  <div className="mt-2 flex gap-1.5">
                    <Link to={`/lesson/${kp.kpId}`} className="btn btn-secondary btn-sm flex-1">去补习</Link>
                    <Link to={`/practice?mode=lesson_practice&kpId=${kp.kpId}`} className="btn btn-ghost btn-sm flex-1">专项练习</Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 复习趋势 */}
        <section className="card p-5">
          <SectionHead eyebrow="复习趋势" title="近 14 天错题变化" />
          <div className="mt-4 flex h-[104px] items-end gap-1">
            {data.reviewTrend.map((d) => {
              const max = Math.max(4, ...data.reviewTrend.map((x) => Math.max(x.newWrong, x.reviewed)));
              return (
                <div key={d.day} className="group flex h-full flex-1 items-end gap-[2px]" title={`${d.day} 新增 ${d.newWrong} · 复习 ${d.reviewed}`}>
                  <div className="flex-1 rounded-t-sm" style={{ height: `${Math.max(5, (d.newWrong / max) * 100)}%`, background: 'linear-gradient(180deg, var(--rose), #f16b8b)' }} />
                  <div className="flex-1 rounded-t-sm" style={{ height: `${Math.max(5, (d.reviewed / max) * 100)}%`, background: 'linear-gradient(180deg, var(--violet), var(--accent))' }} />
                </div>
              );
            })}
          </div>
          <div className="mt-3 flex items-center justify-between text-[10px] text-ink-3">
            <span>{formatDayLabel(data.reviewTrend[0]?.day ?? '')}</span>
            <span className="flex items-center gap-3">
              <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-rose/70" />新增</span>
            <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-accent/80" />复习</span>
            </span>
            <span>{formatDayLabel(data.reviewTrend.at(-1)?.day ?? '')}</span>
          </div>
          <div className="mt-3 flex items-center justify-between border-t border-line pt-2.5 text-[11px] text-ink-3">
            <span>近 14 天新增 {data.reviewTrend.reduce((s, d) => s + d.newWrong, 0)} 道</span>
            <span>完成复习 {data.reviewTrend.reduce((s, d) => s + d.reviewed, 0)} 道</span>
          </div>
        </section>
      </div>

      {/* 筛选 */}
      <section className="card mb-4 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="mr-1 flex flex-wrap gap-1">
            {([
              ['active', '待复习'],
              ['mastered', '已掌握'],
              ['dismissed', '已取消'],
              ['all', '全部'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter('status', key)}
                className={`rounded-lg px-2.5 py-1.5 text-[12px] font-medium transition-colors ${
                  status === key ? 'bg-accent-soft text-accent-strong shadow-sm' : 'text-ink-3 hover:bg-surface-2'
                }`}
              >
                {label} <span className="tabular-nums opacity-70">{activeCounts[key]}</span>
              </button>
            ))}
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <form
              className="relative"
              onSubmit={(e) => { e.preventDefault(); setFilter('search', searchInput.trim()); }}
            >
              <Icon name="search" size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-3" />
              <input
                className="field h-8 w-40 pl-7 text-[12px]"
                placeholder="搜索题干/知识点"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
              />
            </form>
            <select className="field h-8 w-auto py-0 text-[12px]" value={chapterId} onChange={(e) => setFilter('chapterId', e.target.value)} aria-label="按章节筛选">
              <option value="">全部章节</option>
              {data.facets.chapters.map((c) => <option key={c.id} value={c.id}>{c.title}（{c.count}）</option>)}
            </select>
            <select className="field h-8 w-auto max-w-[190px] py-0 text-[12px]" value={kpId} onChange={(e) => setFilter('kpId', e.target.value)} aria-label="按知识点筛选">
              <option value="">全部知识点</option>
              {kpOptions.map((k) => <option key={k.id} value={k.id}>{k.title}</option>)}
            </select>
            <select className="field h-8 w-auto py-0 text-[12px]" value={errorType} onChange={(e) => setFilter('errorType', e.target.value)} aria-label="按错误类型筛选">
              <option value="">全部错误类型</option>
              {data.facets.errorTypes.map((t) => (
                <option key={t.type} value={t.type}>{t.label}（{t.count}）</option>
              ))}
            </select>
            <select className="field h-8 w-auto py-0 text-[12px]" value={minWrong} onChange={(e) => setFilter('minWrong', e.target.value)} aria-label="按答错次数筛选">
              <option value="">答错次数不限</option>
              <option value="2">错 2 次以上</option>
              <option value="3">错 3 次以上</option>
            </select>
            <select className="field h-8 w-auto py-0 text-[12px]" value={due} onChange={(e) => setFilter('due', e.target.value)} aria-label="按复习时间筛选">
              <option value="">复习时间不限</option>
              <option value="due">已到期</option>
              <option value="today">今天到期</option>
            </select>
            <select className="field h-8 w-auto py-0 text-[12px]" value={sort} onChange={(e) => setFilter('sort', e.target.value)} aria-label="排序">
              <option value="">默认排序</option>
              <option value="wrongCount">按答错次数</option>
              <option value="lastWrong">按最近答错</option>
              <option value="next">按下次复习</option>
              <option value="newest">按首次答错</option>
            </select>
            <button type="button" className="btn btn-ghost btn-sm" onClick={resetFilters}>重置</button>
          </div>
        </div>
        <div className="mt-2 text-[11px] text-ink-3">
          共筛选出 <b className="text-ink-2">{data.total}</b> 条错题
          {status === 'active' && data.stats.due > 0 ? ` · 其中 ${data.stats.due} 条已到复习时间` : ''}
        </div>
      </section>

      {/* 列表 */}
      {data.items.length === 0 ? (
        <div className="card">
          <Empty
            icon="check"
            title={status === 'active' ? '当前筛选下没有待复习错题' : '没有符合条件的错题'}
            desc={status === 'active' ? '答错的题会自动出现在这里。也可以先去做一组每日练习。' : '换一个状态或重置筛选试试。'}
            action={(
              <div className="flex gap-2">
                <Link to="/practice?mode=daily" className="btn btn-primary btn-sm">每日练习</Link>
                <button type="button" className="btn btn-secondary btn-sm" onClick={resetFilters}>重置筛选</button>
              </div>
            )}
          />
        </div>
      ) : (
        <div className="space-y-3">
          {shownItems.map((item) => {
            const isExpanded = expanded.includes(item.id);
            const result = reanswerResult[item.id];
            const reanswering = reanswerId === item.id && !result;
            const selected = reanswerSelected[item.id] ?? null;
            const statusText = item.status === 'mastered' ? '已掌握' : item.status === 'dismissed' ? '已取消' : item.due ? '今天到期' : `下次 ${formatWhen(item.nextReviewAt)}`;
            return (
              <article key={item.id} className="card relative overflow-hidden p-4 md:p-5">
                {item.status === 'active' ? (
                  <span className={`absolute inset-y-4 left-0 w-[3px] rounded-r-full ${item.due ? 'bg-rose/65' : 'bg-accent/35'}`} />
                ) : null}
                <div className="flex flex-wrap items-center gap-2">
                  <Chip tone={item.due && item.status === 'active' ? 'amber' : 'muted'}>{statusText}</Chip>
                  <Chip tone="sky">{item.chapterTitle}</Chip>
                  <span className="max-w-[220px] truncate text-[11px] text-ink-3">{item.kpTitle}</span>
                  <Chip tone={ERROR_TYPE_META[item.errorType]?.label === '时态混淆' ? 'amber' : 'muted'}>
                    {ERROR_TYPE_META[item.errorType]?.label ?? '其他'}
                  </Chip>
                  {item.favorited ? <Chip tone="teal"><Icon name="star" size={10} /> 收藏</Chip> : null}
                  <div className="ml-auto flex items-center gap-3 text-[10.5px] tabular-nums text-ink-3">
                    <span className={item.wrongCount >= 3 ? 'text-rose' : ''}>错 {item.wrongCount} 次</span>
                    <span>复习 {item.reviewCount} 次</span>
                    <span className={`chip ${item.status === 'active' ? 'tone-muted' : item.status === 'mastered' ? 'tone-green' : 'tone-muted'}`}>
                      {item.status === 'mastered' ? '已掌握' : item.status === 'dismissed' ? '已取消' : '待复习'}
                    </span>
                  </div>
                </div>

                <div className="mt-3 text-[14px] font-medium leading-[1.8] text-ink">
                  <StemText stem={item.stem} />
                </div>

                <div className="mt-2 grid gap-1 sm:grid-cols-2">
                  {item.options.map((option) => {
                    const isAnswer = option.key === item.answer;
                    const isChosen = option.key === item.userAnswer;
                    return (
                      <div key={option.key} className={`flex gap-2 rounded-lg px-2 py-1 text-[12px] ${isAnswer ? 'bg-green-soft/60 text-green' : isChosen ? 'bg-rose-soft/60 text-rose' : 'text-ink-2'}`}>
                        <span className="font-semibold">{option.key}.</span>
                        <span className="min-w-0 flex-1">{option.text}</span>
                        {isAnswer ? <span className="shrink-0 text-[10px]">正确答案</span> : null}
                        {!isAnswer && isChosen ? <span className="shrink-0 text-[10px]">你的选择</span> : null}
                      </div>
                    );
                  })}
                </div>

                {item.note ? (
                  <div className="mt-2 flex items-start gap-2 rounded-lg bg-surface-2 px-3 py-2 text-[11.5px] text-ink-2">
                    <Icon name="note" size={12} className="mt-0.5 shrink-0 text-ink-3" />
                    <span>{item.note}</span>
                  </div>
                ) : null}

                {isExpanded ? (
                  <div className="mt-2 rounded-lg border border-line bg-surface-2 px-3 py-2.5 text-[12.5px] leading-relaxed text-ink-2">
                    <span className="font-medium text-ink">解析：</span>{item.explanation}
                  </div>
                ) : null}

                {reanswering ? (
                  <div className="mt-3 rounded-xl border border-accent/25 bg-accent-soft/25 p-3.5">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-[12px] font-medium text-ink">重新作答（复习）</span>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setReanswerId(null)}>收起</button>
                    </div>
                    <QuestionView
                      question={item}
                      selected={selected}
                      onSelect={(key) => setReanswerSelected((prev) => ({ ...prev, [item.id]: key }))}
                      hideMeta
                      compact
                    >
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={!selected || busyId === item.id}
                        onClick={() => submitReanswer(item)}
                      >
                        {busyId === item.id ? '批改中…' : '提交答案'}
                      </button>
                    </QuestionView>
                  </div>
                ) : null}

                {result ? (
                  <div className={`mt-3 rounded-xl border p-3.5 ${result.correct ? 'border-green/30 bg-green-soft/40' : 'border-rose/30 bg-rose-soft/40'}`}>
                    <div className="flex flex-wrap items-center gap-2">
                      <Icon name={result.correct ? 'check' : 'x'} size={14} className={result.correct ? 'text-green' : 'text-rose'} />
                      <span className={`text-[12.5px] font-semibold ${result.correct ? 'text-green' : 'text-rose'}`}>
                        {result.correct ? '这次答对了' : '这次又错了'}
                      </span>
                      <span className="text-[11.5px] text-ink-2">
                        正确答案 {result.answer} · 下次复习 {formatWhen(result.item.nextReviewAt)}
                      </span>
                      <button type="button" className="btn btn-ghost btn-sm ml-auto" onClick={() => {
                        setReanswerResult((prev) => { const next = { ...prev }; delete next[item.id]; return next; });
                        setReanswerId(null);
                      }}>
                        关闭
                      </button>
                    </div>
                    <div className="mt-1.5 text-[12px] leading-relaxed text-ink-2">{result.explanation}</div>
                    {result.weaknessTriggered ? (
                      <div className="mt-2 rounded-lg border border-amber/30 bg-amber-soft/60 p-2.5 text-[11.5px] text-ink-2">
                        <b className="text-amber">连续答错 3 次。</b>该知识点存在薄弱问题，已生成补弱任务，建议回看讲解并换不同题型的练习。
                        <div className="mt-1.5 flex gap-2">
                          <Link to={`/lesson/${item.kpId}`} className="btn btn-secondary btn-sm">去补习</Link>
                          <Link to={`/practice?mode=weak`} className="btn btn-secondary btn-sm">未掌握专项练习</Link>
                        </div>
                      </div>
                    ) : null}
                  </div>
                ) : null}

                <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-line pt-3">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => {
                      setReanswerId(item.id);
                      setReanswerSelected((prev) => ({ ...prev, [item.id]: '' }));
                      setReanswerResult((prev) => { const next = { ...prev }; delete next[item.id]; return next; });
                    }}
                  >
                    <Icon name="refresh" size={12} /> 重新作答
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setExpanded((prev) => prev.includes(item.id) ? prev.filter((x) => x !== item.id) : [...prev, item.id])}
                  >
                    {isExpanded ? '收起解析' : '完整解析'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => { setNoteItem(item); setNoteText(item.note); }}
                  >
                    <Icon name="note" size={12} /> {item.note ? '编辑备注' : '添加备注'}
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => toggleFavorite(item)}>
                    <Icon name="star" size={12} /> {item.favorited ? '取消收藏' : '收藏'}
                  </button>
                  <Link to={`/lesson/${item.kpId}`} className="btn btn-ghost btn-sm">去补习</Link>
                  <Link to={`/practice?mode=lesson_practice&kpId=${item.kpId}`} className="btn btn-ghost btn-sm">专项练习</Link>
                  <div className="ml-auto flex gap-1.5">
                    {item.status !== 'mastered' ? (
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setConfirm({ item, action: 'mastered' })}>
                        标记已掌握
                      </button>
                    ) : null}
                    {item.status === 'active' ? (
                      <button type="button" className="btn btn-ghost btn-sm text-ink-3" onClick={() => setConfirm({ item, action: 'dismissed' })}>
                        取消错题
                      </button>
                    ) : null}
                  </div>
                </div>

                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[10.5px] text-ink-3">
                  <span>首次答错 {formatWhen(item.firstWrongAt)}</span>
                  <span>最近答错 {formatWhen(item.lastWrongAt)}</span>
                  {item.lastReviewAt ? <span>上次复习 {formatWhen(item.lastReviewAt)}（{item.lastReviewResult === 'correct' ? '答对' : '答错'}）</span> : <span>还没有复习过</span>}
                  <span>连续答错 {item.consecutiveWrong} 次</span>
                  <span>复习阶段 {Math.min(item.box, 5)}/5</span>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {visible < data.items.length ? (
        <div className="mt-4 flex justify-center">
          <button type="button" className="btn btn-secondary" onClick={() => setVisible((v) => v + PAGE_SIZE)}>
            加载更多（剩余 {data.items.length - visible} 条）
          </button>
        </div>
      ) : null}

      <Modal
        open={Boolean(noteItem)}
        title="错题备注"
        onClose={() => setNoteItem(null)}
        footer={(
          <>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setNoteItem(null)}>取消</button>
            <button type="button" className="btn btn-primary btn-sm" onClick={saveNote}>保存备注</button>
          </>
        )}
      >
        <div className="space-y-2">
          <div className="line-clamp-2 rounded-lg bg-surface-2 px-3 py-2 text-[12px] text-ink-2">{noteItem?.stem}</div>
          <textarea
            className="field min-h-[96px] resize-y"
            placeholder="例如：我知道要用过去式，但没注意 since 2015 要接完成时。"
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            maxLength={500}
          />
          <div className="text-right text-[10.5px] text-ink-3">{noteText.length}/500</div>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirm)}
        title={confirm?.action === 'mastered' ? '确认标记为已掌握？' : '确认取消这道错题？'}
        message={confirm?.action === 'mastered'
          ? '这道题的历史错误记录会保留，但不再进入复习计划。如果以后又答错，会自动重新加入。'
          : '取消后不再出现在待复习列表，但历史记录仍会保留。'}
        confirmText={confirm?.action === 'mastered' ? '确认掌握' : '确认取消'}
        danger={confirm?.action === 'dismissed'}
        onConfirm={() => { if (confirm) changeStatus(confirm.item, confirm.action); }}
        onClose={() => setConfirm(null)}
      />

    </div>
  );
}
