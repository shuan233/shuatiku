import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { AttemptResult, KpDetail, SettingsPublic } from '../../shared/types.ts';
import { KP_STATUS_META, STAGE_META } from '../../shared/domain.ts';
import { Icon } from '../components/icons.tsx';
import { QuestionView } from '../components/QuestionView.tsx';
import {
  Chip, ErrorState, Modal, Progress, Ring, SectionHead, Skeleton, StatusBadge,
} from '../components/ui.tsx';
import { apiPost } from '../lib/api.ts';
import { toast } from '../lib/toast.ts';
import { notifyStudyChanged, useApi, useDocumentTitle } from '../lib/useApi.ts';
import { formatWhen, percent } from '../lib/format.ts';
import { IS_OFFLINE } from '../lib/env.ts';

type Tab = 'read' | 'quick' | 'practice';

function Section({ index, title, icon, children, tone = 'default' }: {
  index: string;
  title: string;
  icon: 'book' | 'layers' | 'compass' | 'refresh' | 'alert' | 'note' | 'zap';
  children: React.ReactNode;
  tone?: 'default' | 'amber';
}) {
  return (
    <section className="border-t border-line pt-6 first:border-t-0 first:pt-0">
      <div className="mb-3 flex items-center gap-2.5">
        <span className={`flex h-7 w-7 items-center justify-center rounded-lg ${tone === 'amber' ? 'bg-amber-soft text-amber' : 'bg-accent-soft text-accent'}`}>
          <Icon name={icon} size={14} />
        </span>
        <span className="eyebrow">{index}</span>
        <h2 className="text-[15.5px] font-semibold text-ink">{title}</h2>
      </div>
      {children}
    </section>
  );
}

export function Lesson() {
  const { kpId = '' } = useParams();
  const navigate = useNavigate();
  const { data, loading, error, reload } = useApi<KpDetail>(kpId ? `/api/kps/${encodeURIComponent(kpId)}` : null);
  const { data: settings } = useApi<SettingsPublic>('/api/settings');
  const [tab, setTab] = useState<Tab>('read');
  const [visited, setVisited] = useState(false);
  const [visitBusy, setVisitBusy] = useState(false);
  const [quickIndex, setQuickIndex] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, AttemptResult>>({});
  const [busy, setBusy] = useState(false);
  const [favorites, setFavorites] = useState<Record<string, boolean>>({});
  const [aiOpen, setAiOpen] = useState(false);
  const [aiQuestion, setAiQuestion] = useState('');
  const [aiAnswer, setAiQuestionAnswer] = useState('');
  const [aiBusy, setAiBusy] = useState(false);

  useDocumentTitle(data ? data.kp.title : '知识点学习');

  const isVisited = visited || Boolean(data?.kp.visited);
  const quick = data?.quickCheck ?? [];
  const current = quick[Math.min(quickIndex, Math.max(quick.length - 1, 0))];
  const answeredCount = Object.keys(answers).length;
  const allAnswered = quick.length > 0 && answeredCount >= quick.length;

  const chapterKps = useMemo(() => data?.chapterKps ?? [], [data]);

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-16 w-3/4" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }
  if (error || !data) return <ErrorState message={error ?? '知识点不存在'} onRetry={reload} />;

  const { kp, chapter } = data;

  async function markVisited(): Promise<void> {
    if (isVisited || visitBusy) return;
    setVisitBusy(true);
    try {
      await apiPost(`/api/kps/${kp.id}/visit`);
      setVisited(true);
      notifyStudyChanged();
    } catch {
      /* 访问记录失败不阻断学习 */
    } finally {
      setVisitBusy(false);
    }
  }

  function goQuick(): void {
    markVisited();
    setTab('quick');
  }

  async function submitQuick(): Promise<void> {
    if (!current || !selected || busy) return;
    setBusy(true);
    try {
      const result = await apiPost<AttemptResult>('/api/attempts', {
        questionId: current.id,
        selected,
        mode: 'lesson_quick',
        elapsedMs: 0,
      });
      setAnswers((prev) => ({ ...prev, [current.id]: result }));
      if (!isVisited) markVisited();
      notifyStudyChanged();
      if (!result.correct) toast('已加入错题本，稍后按间隔复习', 'info');
    } catch (e) {
      toast(e instanceof Error ? e.message : '提交失败', 'error');
    } finally {
      setBusy(false);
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

  async function askAi(): Promise<void> {
    if (!aiQuestion.trim()) return;
    setAiBusy(true);
    setAiQuestionAnswer('');
    try {
      const res = await apiPost<{ text: string }>('/api/ai/coach', {
        kpTitle: kp.title,
        message: aiQuestion.trim(),
      });
      setAiQuestionAnswer(res.text);
    } catch (e) {
      setAiQuestionAnswer(e instanceof Error ? e.message : 'AI 暂时不可用');
    } finally {
      setAiBusy(false);
    }
  }

  const tabs: { key: Tab; label: string; hint: string }[] = [
    { key: 'read', label: '知识讲解', hint: '中文规则 + 例句' },
    { key: 'quick', label: '快速检查', hint: `${quick.length} 道` },
    { key: 'practice', label: '专项练习', hint: `${kp.practiceCount} 道` },
  ];

  return (
    <div className="page-enter">
      <div className="mb-4 flex flex-wrap items-center gap-2 text-[12px] text-ink-3">
        <Link to="/course" className="hover:text-ink">课程目录</Link>
        <Icon name="chevronRight" size={11} />
        <Link to={`/course/${chapter.id}`} className="hover:text-ink">{chapter.title}</Link>
        <Icon name="chevronRight" size={11} />
        <span className="text-ink-2">第 {kp.seq} 个知识点</span>
      </div>

      <div className="mb-5 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Chip tone={data.stage === 1 ? 'sky' : data.stage === 2 ? 'teal' : 'amber'}>
              {STAGE_META[data.stage].title}
            </Chip>
            <StatusBadge status={kp.status} />
            {kp.wrongCount > 0 ? <Chip tone="rose">错题 {kp.wrongCount}</Chip> : null}
          </div>
          <h1 className="text-[26px] font-semibold leading-[1.18] tracking-[-0.03em] text-ink md:text-[31px]">
            {kp.title}
          </h1>
          <p className="mt-2 max-w-2xl text-[13.5px] text-ink-2">{kp.oneLiner}</p>
        </div>
        <div className="card-soft flex shrink-0 items-center gap-4 px-4 py-3">
          <Ring value={kp.mastery} size={58} stroke={5} gradient track="var(--surface-3)" label={`${kp.mastery}%`} />
          <div className="text-[11.5px] text-ink-3">
            <div className="font-medium text-ink">{KP_STATUS_META[kp.status].label}</div>
            <div className="mt-0.5">已答 {kp.attempts} 题 · 正确率 {percent(kp.accuracy)}</div>
            <div className="mt-1 max-w-[190px] leading-snug">{KP_STATUS_META[kp.status].hint}</div>
          </div>
        </div>
      </div>

      <div className="mb-5 flex flex-wrap gap-1.5 rounded-2xl border border-line bg-surface-2/70 p-1 backdrop-blur">
        {tabs.map((item, i) => (
          <button
            key={item.key}
            type="button"
            onClick={() => { if (item.key === 'quick') goQuick(); else setTab(item.key); }}
            className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2 text-[12.5px] transition-all ${
              tab === item.key ? 'bg-surface text-accent-strong shadow-[0_6px_18px_-14px_rgba(31,34,72,.7)]' : 'text-ink-3 hover:text-ink-2'
            }`}
          >
            <span className="font-serif text-[12px] tabular-nums text-ink-3">0{i + 1}</span>
            <span className="font-medium">{item.label}</span>
            <span className="hidden text-[10.5px] text-ink-3 sm:inline">{item.hint}</span>
          </button>
        ))}
      </div>

      <div className="grid gap-5 xl:grid-cols-[1fr_318px]">
        <div className="min-w-0">
          {tab === 'read' ? (
            <article className="card relative overflow-hidden p-5 md:p-7">
              <div className="absolute inset-x-8 top-0 h-[2px] rounded-full bg-[linear-gradient(90deg,#65b9ff,#8b5cf6,#625bff)] opacity-70" />
              <div className="space-y-7">
                <Section index="01 / 核心规则" title="先记住这几条" icon="book">
                  <ol className="space-y-2.5">
                    {kp.content.core.map((item, i) => (
                      <li key={i} className="flex gap-3 text-[13.5px] leading-[1.85] text-ink-2">
                        <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-accent-soft text-[10.5px] font-semibold text-accent">
                          {i + 1}
                        </span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ol>
                </Section>

                <Section index="02 / 句型结构" title="可以直接套用的结构" icon="layers">
                  <div className="space-y-2.5">
                    {kp.content.structure.map((item, i) => (
                      <div key={i} className="rounded-xl border border-accent/10 bg-accent-soft/35 p-3.5">
                        <div className="text-[14.5px] font-semibold tracking-[-0.01em] text-ink">{item.pattern}</div>
                        <div className="mt-1 text-[12.5px] leading-relaxed text-ink-2">{item.note}</div>
                      </div>
                    ))}
                  </div>
                </Section>

                <Section index="03 / 使用场景" title="什么时候用" icon="compass">
                  <ul className="space-y-2">
                    {kp.content.usage.map((item, i) => (
                      <li key={i} className="flex gap-2.5 text-[13.5px] leading-relaxed text-ink-2">
                        <Icon name="check" size={14} className="mt-1 shrink-0 text-green" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </Section>

                {kp.content.changes.length ? (
                  <Section index="04 / 变化规则" title="词形与时态怎么变" icon="refresh">
                    <ul className="space-y-2">
                      {kp.content.changes.map((item, i) => (
                        <li key={i} className="lesson-block text-[13.5px] leading-relaxed text-ink-2">{item}</li>
                      ))}
                    </ul>
                  </Section>
                ) : null}

                <Section index="05 / 易错点" title="最容易在这里丢分" icon="alert" tone="amber">
                  <div className="space-y-2">
                    {kp.content.pitfalls.map((item, i) => (
                      <div key={i} className="flex gap-2.5 rounded-xl border border-amber/25 bg-amber-soft/60 px-3.5 py-3 text-[13px] leading-relaxed text-ink-2">
                        <Icon name="alert" size={14} className="mt-0.5 shrink-0 text-amber" />
                        <span>{item}</span>
                      </div>
                    ))}
                  </div>
                </Section>

                <Section index="06 / 典型例句" title="把规则放进句子里" icon="note">
                  <div className="divide-line">
                    {kp.content.examples.map((item, i) => (
                      <div key={i} className="border-l-2 border-l-accent/25 py-3 pl-4 first:pt-0 last:pb-0">
                        <div className="text-[15px] font-medium leading-relaxed text-ink">{item.en}</div>
                        <div className="mt-1 text-[12.5px] text-ink-2">{item.cn}</div>
                        {item.note ? <div className="mt-1 text-[11.5px] text-ink-3">{item.note}</div> : null}
                      </div>
                    ))}
                  </div>
                </Section>

                {kp.content.contrast.length ? (
                  <Section index="07 / 辨析" title="和相近语法怎么区分" icon="zap">
                    <div className="space-y-2.5">
                      {kp.content.contrast.map((item, i) => (
                        <div key={i} className="rounded-xl border border-line p-3.5">
                          <div className="grid gap-2 sm:grid-cols-2">
                            <div className="text-[12.5px]"><span className="chip tone-sky mr-1.5">A</span>{item.a}</div>
                            <div className="text-[12.5px]"><span className="chip tone-teal mr-1.5">B</span>{item.b}</div>
                          </div>
                          <div className="mt-2 border-t border-line pt-2 text-[12.5px] text-ink-2">{item.diff}</div>
                        </div>
                      ))}
                    </div>
                  </Section>
                ) : null}
              </div>

              <div className="mt-7 flex flex-col gap-3 rounded-xl border border-line bg-surface-2 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="text-[13px] font-medium text-ink">看完了？先用 1-2 道题确认真的看懂</div>
                  <div className="mt-0.5 text-[11.5px] text-ink-3">答错也没关系：错题会自动进入错题本，并触发补弱。</div>
                </div>
                <button type="button" className="btn btn-primary shrink-0" onClick={goQuick} disabled={quick.length === 0}>
                  {quick.length ? '进入快速检查' : '本知识点暂无快速检查'}
                  <Icon name="arrowRight" size={14} />
                </button>
              </div>
            </article>
          ) : null}

          {tab === 'quick' ? (
            <div className="card p-5 md:p-6">
              <SectionHead
                eyebrow="快速检查"
                title={quick.length ? '立即检验理解' : '本知识点暂无快速检查'}
                desc={quick.length ? '先自己选，再看解析。答对不会直接标记「已掌握」，需要多次作答。' : '这一节是综合训练章节，建议直接进入专项练习。'}
                action={(
                  <div className="flex items-center gap-1.5">
                    {quick.map((q, i) => (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => { setQuickIndex(i); setSelected(null); }}
                        aria-label={`第 ${i + 1} 题`}
                        className={`h-2 w-2 rounded-full transition-colors ${
                          answers[q.id] ? (answers[q.id].correct ? 'bg-green' : 'bg-rose') : i === quickIndex ? 'bg-accent' : 'bg-line-strong'
                        }`}
                      />
                    ))}
                  </div>
                )}
              />
              {current ? (
                <div className="mt-5">
                  <QuestionView
                    question={current}
                    selected={answers[current.id] ? answers[current.id].selected : selected}
                    onSelect={setSelected}
                    result={answers[current.id] ?? null}
                    disabled={Boolean(answers[current.id])}
                    favorited={favorites[current.id] ?? current.favorited}
                    onToggleFavorite={() => toggleFavorite(current.id)}
                    index={quickIndex + 1}
                    total={quick.length}
                  >
                    {!answers[current.id] ? (
                      <button type="button" className="btn btn-primary btn-sm" onClick={submitQuick} disabled={!selected || busy}>
                        {busy ? '批改中…' : '提交答案'}
                      </button>
                    ) : (
                      <>
                        {quickIndex < quick.length - 1 ? (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => { setQuickIndex(quickIndex + 1); setSelected(null); }}
                          >
                            下一题 <Icon name="arrowRight" size={13} />
                          </button>
                        ) : (
                          <Link to={`/practice?mode=lesson_practice&kpId=${kp.id}`} className="btn btn-primary btn-sm">
                            进入专项练习 <Icon name="arrowRight" size={13} />
                          </Link>
                        )}
                        <Link to={`/course/${chapter.id}`} className="btn btn-ghost btn-sm">回到章节</Link>
                      </>
                    )}
                  </QuestionView>

                  {allAnswered ? (
                    <div className="mt-5 rounded-xl border border-green/30 bg-green-soft/50 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <div className="text-[13.5px] font-semibold text-ink">
                            快速检查完成：{Object.values(answers).filter((a) => a.correct).length}/{quick.length} 正确
                          </div>
                          <div className="mt-0.5 text-[12px] text-ink-2">
                            掌握度更新为 {Object.values(answers).at(-1)?.kp.mastery ?? kp.mastery}%。
                            {Object.values(answers).some((a) => !a.correct) ? '有错题，建议进入专项练习巩固。' : '再用 5 道专项练习确认。'}
                          </div>
                        </div>
                        <Link to={`/practice?mode=lesson_practice&kpId=${kp.id}`} className="btn btn-primary btn-sm">
                          做专项练习 <Icon name="arrowRight" size={13} />
                        </Link>
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="py-8 text-center text-[13px] text-ink-3">没有快速检查题，直接做专项练习。</div>
              )}
            </div>
          ) : null}

          {tab === 'practice' ? (
            <div className="card p-5 md:p-6">
              <SectionHead
                eyebrow="专项练习"
                title={`${kp.title} · ${kp.practiceCount} 道题`}
                desc="题目覆盖本知识点的不同句式，提交后立即批改。已经做过的题会被系统避开，除非题库用尽。"
              />
              <div className="mt-5 grid gap-3 sm:grid-cols-3">
                {[
                  { label: '可用题目', value: kp.practiceCount, unit: '道' },
                  { label: '已作答', value: kp.attempts, unit: '次' },
                  { label: '正确率', value: percent(kp.accuracy), unit: '' },
                ].map((item) => (
                  <div key={item.label} className="rounded-xl border border-line bg-surface-2 p-3.5">
                    <div className="text-[11px] text-ink-3">{item.label}</div>
                    <div className="stat-num mt-1 text-[22px] font-semibold text-ink">{item.value}</div>
                    <div className="text-[11px] text-ink-3">{item.unit}</div>
                  </div>
                ))}
              </div>

              {kp.status === 'review' ? (
                <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber/30 bg-amber-soft/60 p-4">
                  <Icon name="alert" size={16} className="mt-0.5 shrink-0 text-amber" />
                  <div className="text-[12.5px] leading-relaxed text-ink-2">
                    <div className="font-medium text-ink">这个知识点被标记为「需要复习」</div>
                    <div className="mt-0.5">近期连续答错或正确率偏低。建议先回看「易错点」，再换不同题型的练习，而不是重复原题。</div>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setTab('read'); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
                        回看讲解
                      </button>
                      <Link to="/practice?mode=weak" className="btn btn-secondary btn-sm">未掌握专项练习</Link>
                    </div>
                  </div>
                </div>
              ) : null}

              <div className="mt-5 rounded-xl border border-line p-4">
                <div className="text-[12.5px] font-medium text-ink">「已掌握」的判定标准</div>
                <ul className="mt-2 space-y-1.5 text-[12px] text-ink-2">
                  <li>· 至少 6 次作答、4 道不同题目答对</li>
                  <li>· 总正确率 ≥ 80%，最近 10 次正确率 ≥ 80%</li>
                  <li>· 最近两次都答对，且没有连续答错</li>
                  <li>· 错题复习答对会逐步拉长间隔，同时提高掌握度</li>
                </ul>
              </div>

              <div className="mt-5 flex flex-wrap gap-2">
                <Link to={`/practice?mode=lesson_practice&kpId=${kp.id}`} className="btn btn-primary">
                  <Icon name="pencil" size={15} /> 开始专项练习
                </Link>
                <Link to={`/practice?mode=random&count=10`} className="btn btn-secondary">混合练习</Link>
              </div>
            </div>
          ) : null}

          <div className="mt-4 flex items-center justify-between gap-3">
            {data.neighbors.prev ? (
              <Link to={`/lesson/${data.neighbors.prev.kpId}`} className="btn btn-secondary btn-sm">
                <Icon name="arrowLeft" size={13} /> 上一节
              </Link>
            ) : <span />}
            {data.neighbors.next ? (
              <Link to={`/lesson/${data.neighbors.next.kpId}`} className="btn btn-secondary btn-sm">
                下一节 <Icon name="arrowRight" size={13} />
              </Link>
            ) : null}
          </div>
        </div>

        <aside className="space-y-4 xl:sticky xl:top-6 xl:self-start">
          <div className="card-soft p-4">
            <div className="flex items-center justify-between">
              <span className="eyebrow">本知识点数据</span>
              <button type="button" className="btn btn-ghost btn-sm px-2" onClick={reload} title="刷新">
                <Icon name="refresh" size={13} />
              </button>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <div>
                <div className="text-[11px] text-ink-3">掌握度</div>
                <div className="stat-num mt-0.5 text-[19px] font-semibold text-ink">{kp.mastery}%</div>
                <Progress value={kp.mastery} className="mt-1.5" />
              </div>
              <div>
                <div className="text-[11px] text-ink-3">已作答</div>
                <div className="stat-num mt-0.5 text-[19px] font-semibold text-ink">{kp.attempts}</div>
                <div className="mt-1.5 text-[10.5px] text-ink-3">正确 {kp.correct} 次</div>
              </div>
            </div>
            <div className="mt-3 flex items-center justify-between border-t border-line pt-3 text-[11.5px] text-ink-3">
              <span>最近学习 {formatWhen(kp.lastAttemptAt)}</span>
              {kp.visited ? <Chip tone="sky">已进入学习</Chip> : <Chip>未开始</Chip>}
            </div>
          </div>

          <div className="card p-4">
            <div className="eyebrow mb-2.5">本章知识点</div>
            <div className="space-y-1">
              {chapterKps.map((item) => (
                <Link
                  key={item.kpId}
                  to={`/lesson/${item.kpId}`}
                  className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-[12px] transition-colors ${
                    item.kpId === kp.id ? 'bg-accent-soft text-accent' : 'text-ink-2 hover:bg-surface-2'
                  }`}
                >
                  <span className="w-4 shrink-0 tabular-nums text-[10.5px] text-ink-3">{item.seq}</span>
                  <span className="min-w-0 flex-1 truncate">{item.title}</span>
                  <span
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                      item.status === 'mastered' ? 'bg-green' : item.status === 'review' ? 'bg-amber' : item.status === 'initial' ? 'bg-accent' : item.status === 'learning' ? 'bg-sky' : 'bg-line-strong'
                    }`}
                  />
                </Link>
              ))}
            </div>
          </div>

          {data.relatedWrong.length ? (
            <div className="card-rose p-4">
              <div className="mb-2.5 flex items-center justify-between">
                <span className="eyebrow">相关错题</span>
                <Link to={`/wrong?kpId=${kp.id}`} className="text-[11px] text-ink-3 hover:text-ink">全部</Link>
              </div>
              <div className="space-y-2">
                {data.relatedWrong.map((item) => (
                  <Link key={item.id} to={`/wrong?kpId=${kp.id}`} className="block rounded-lg bg-surface-2 px-2.5 py-2 text-[11.5px] text-ink-2 hover:text-ink">
                    <span className="line-clamp-2">{item.stem}</span>
                    <span className={`mt-1 block text-[10.5px] ${item.due ? 'text-amber' : 'text-ink-3'}`}>
                      {item.due ? '今天到期' : `错 ${item.wrongCount} 次`}
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          ) : null}

          {!IS_OFFLINE ? (
          <div className="card p-4">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent-soft text-accent">
                <Icon name="sparkles" size={14} />
              </span>
              <div>
                <div className="text-[12.5px] font-medium text-ink">问 AI 老师</div>
                <div className="text-[10.5px] text-ink-3">
                  {settings?.ai.hasKey && settings.ai.enabled ? `已连接 ${settings.ai.model}` : '未配置 API Key'}
                </div>
              </div>
            </div>
            <p className="mt-2 text-[11.5px] leading-relaxed text-ink-3">
              用中文追问「为什么这里不能用 to do」之类的问题。需要先在设置里填写 OpenAI 兼容接口。
            </p>
            <button
              type="button"
              className="btn btn-secondary btn-sm mt-2.5 w-full"
              onClick={() => { setAiOpen(true); setAiQuestionAnswer(''); }}
            >
              <Icon name="sparkles" size={13} /> 提问
            </button>
          </div>
          ) : null}
        </aside>
      </div>

      {!IS_OFFLINE ? (
      <Modal open={aiOpen} title="问 AI 老师" onClose={() => setAiOpen(false)} width={560}
        footer={(
          <>
            <Link to="/settings" className="btn btn-ghost btn-sm">AI 设置</Link>
            <button type="button" className="btn btn-primary btn-sm" onClick={askAi} disabled={aiBusy || !aiQuestion.trim()}>
              {aiBusy ? '思考中…' : '提问'}
            </button>
          </>
        )}
      >
        <div className="space-y-3">
          <div className="rounded-lg bg-surface-2 px-3 py-2 text-[12px] text-ink-2">
            当前知识点：{kp.title}
          </div>
          <textarea
            className="field min-h-[92px] resize-y"
            placeholder="例如：为什么这里用 doing 而不是 to do？"
            value={aiQuestion}
            onChange={(e) => setAiQuestion(e.target.value)}
            maxLength={1000}
          />
          {aiAnswer ? (
            <div className="whitespace-pre-wrap rounded-xl border border-line bg-surface-2 p-3.5 text-[13px] leading-relaxed text-ink-2">
              {aiAnswer}
            </div>
          ) : null}
          {!settings?.ai.hasKey ? (
            <div className="text-[11.5px] text-ink-3">
              未配置时基础学习功能不受影响，可继续使用课程、刷题与错题复习。
            </div>
          ) : null}
        </div>
      </Modal>
      ) : null}
    </div>
  );
}
