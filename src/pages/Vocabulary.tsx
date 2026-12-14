import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { dayKey } from '../../shared/domain.ts';
import { Icon } from '../components/icons.tsx';
import { Progress } from '../components/ui.tsx';
import {
  getVocabularyRecords,
  markWordMastered,
  markWordStudied,
  saveAppSettings,
  setWordFavorite,
  type VocabularyMode,
  type VocabularyRecord,
} from '../lib/db.ts';
import { VOCABULARY } from '../lib/contentBank.ts';
import { useSpeech } from '../lib/speech.ts';
import { useDocumentTitle, useStudyEvent } from '../lib/useApi.ts';
import { useAppSettings, useDailyState } from '../lib/useStudyDb.ts';
import { toast } from '../lib/toast.ts';

export function Vocabulary() {
  useDocumentTitle('单词学习');
  const navigate = useNavigate();
  const today = dayKey();
  const settings = useAppSettings();
  const daily = useDailyState();
  const { available: speechReady, speak } = useSpeech();

  const [records, setRecords] = useState<Map<string, VocabularyRecord>>(new Map());
  const [recordsReady, setRecordsReady] = useState(false);
  const [index, setIndex] = useState(0);
  const [initialized, setInitialized] = useState(false);
  const [mode, setMode] = useState<VocabularyMode>('cognition');
  const [modeTouched, setModeTouched] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [showComplete, setShowComplete] = useState(false);
  const [busy, setBusy] = useState(false);
  const checkedInitialComplete = useRef(false);

  async function reloadRecords(): Promise<void> {
    const next = await getVocabularyRecords();
    setRecords(next);
    setRecordsReady(true);
  }

  useEffect(() => { void reloadRecords(); }, []);
  useStudyEvent(() => { void reloadRecords(); });

  useEffect(() => {
    if (!settings || modeTouched) return;
    setMode(settings.defaultVocabularyMode);
  }, [settings, modeTouched]);

  useEffect(() => {
    if (!recordsReady || initialized) return;
    const first = VOCABULARY.findIndex((word) => {
      const record = records.get(word.id);
      return record?.lastReviewedDay !== today && record?.masteryStatus !== 'mastered';
    });
    setIndex(first >= 0 ? first : 0);
    setInitialized(true);
  }, [recordsReady, records, initialized, today]);

  const word = VOCABULARY[index];
  const record = word ? records.get(word.id) : undefined;
  const goal = daily?.vocabularyGoal ?? settings?.dailyVocabularyGoal ?? 35;
  const done = daily?.vocabularyDone ?? 0;
  const mastered = record?.masteryStatus === 'mastered';
  const favorite = record?.isFavorite ?? false;
  const studiedToday = record?.lastReviewedDay === today;
  const showMeaning = mode === 'cognition' || revealed;
  const soundEnabled = settings?.soundEnabled ?? true;
  const speechOn = speechReady && soundEnabled;

  const isLast = index >= VOCABULARY.length - 1;
  const goalReached = goal > 0 && done >= goal;

  useEffect(() => {
    if (!initialized || !daily || checkedInitialComplete.current) return;
    checkedInitialComplete.current = true;
    if (goal > 0 && done >= goal) setShowComplete(true);
  }, [initialized, daily, goal, done]);

  useEffect(() => {
    if (!word) return;
    setRevealed(false);
  }, [index, word?.id]);

  function speakText(text: string, label: string): void {
    if (!soundEnabled) {
      toast('发音已在设置中关闭', 'info');
      return;
    }
    if (!speechReady) {
      toast('当前浏览器不支持语音朗读', 'info');
      return;
    }
    if (!speak(text)) toast(`${label}朗读失败`, 'info');
  }

  async function toggleMode(next: VocabularyMode): Promise<void> {
    setMode(next);
    setModeTouched(true);
    setRevealed(false);
    try { await saveAppSettings({ defaultVocabularyMode: next }); } catch { /* ignore */ }
  }

  async function toggleFavorite(): Promise<void> {
    if (!word) return;
    try {
      await setWordFavorite(word.id, !favorite);
      toast(!favorite ? '已收藏这个单词' : '已取消收藏', 'success');
    } catch {
      toast('收藏失败', 'error');
    }
  }

  function checkGoalAfterMark(wasToday: boolean): boolean {
    if (wasToday) return false;
    if (goal > 0 && done + 1 >= goal) {
      setShowComplete(true);
      return true;
    }
    return false;
  }

  async function markMastered(): Promise<void> {
    if (!word || busy) return;
    setBusy(true);
    try {
      const wasToday = studiedToday;
      await markWordMastered(word.id);
      await reloadRecords();
      checkGoalAfterMark(wasToday);
      toast('已标记为掌握', 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : '标记失败', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function nextWord(): Promise<void> {
    if (!word || busy) return;
    if (isLast) {
      toast('已经到最后一个单词，可以回到首页换一组或去刷题', 'info');
      return;
    }
    setBusy(true);
    try {
      const wasToday = studiedToday;
      await markWordStudied(word.id);
      await reloadRecords();
      const reached = checkGoalAfterMark(wasToday);
      if (reached) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        setIndex(index + 1);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } catch (error) {
      toast(error instanceof Error ? error.message : '保存学习记录失败', 'error');
    } finally {
      setBusy(false);
    }
  }

  function previousWord(): void {
    if (index === 0) return;
    setIndex(index - 1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function continueAfterComplete(): void {
    setShowComplete(false);
    if (!isLast) {
      setIndex(index + 1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  if (!recordsReady || !word) {
    return (
      <div className="word-page page-enter">
        <div className="skeleton h-8 w-28" />
        <div className="skeleton mx-auto mt-16 h-16 w-64" />
      </div>
    );
  }

  return (
    <div className="word-page page-enter">
      <div className="flex items-center justify-between gap-3">
        <Link to="/" className="btn btn-ghost btn-sm px-2" aria-label="返回首页">
          <Icon name="arrowLeft" size={18} />
        </Link>
        <div className="flex-1 text-center">
          <div className="text-[15px] font-semibold text-ink">单词学习</div>
          <div className="mt-0.5 text-[12.5px] text-ink-2">今日计划 · {goal} 个单词</div>
        </div>
        <Link to="/settings" className="btn btn-ghost btn-sm px-2" aria-label="设置">
          <Icon name="settings" size={18} />
        </Link>
      </div>

      <div className="mt-5 flex items-center gap-3">
        <Progress value={goal > 0 ? (done / goal) * 100 : 0} className="flex-1" />
        <span className="shrink-0 text-[12.5px] tabular-nums text-ink-2">已学习 {done} / {goal}</span>
      </div>

      <div className="mt-4 flex items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-line bg-surface-2 p-1">
          {([
            ['cognition', '认知模式'],
            ['memory', '记忆模式'],
          ] as const).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => { void toggleMode(value); }}
              className={`rounded-lg px-3 py-1.5 text-[13.5px] transition-colors ${
                mode === value ? 'bg-surface font-semibold text-primary shadow-sm' : 'text-ink-2 hover:text-ink'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <span className="text-[12.5px] text-ink-3">{index + 1} / {VOCABULARY.length}</span>
      </div>

      {goalReached && !showComplete ? (
        <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-line bg-green-soft px-4 py-3 text-[13px] text-green">
          <span className="flex items-center gap-2"><Icon name="check" size={15} /> 今日单词目标已完成</span>
          <Link to="/practice?mode=daily" className="font-semibold underline-offset-2 hover:underline">去刷题</Link>
        </div>
      ) : null}

      {showComplete ? (
        <section className="card-achievement mt-8 p-6 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-primary text-white">
            <Icon name="check" size={23} strokeWidth={2.4} />
          </div>
          <div className="eyebrow mt-4">今日单词完成</div>
          <h2 className="mt-1 text-[24px] font-semibold text-ink">今天完成了 {done} 个单词</h2>
          <p className="mt-2 text-[14px] text-ink-2">
            累计掌握 {daily?.wordsMastered ?? 0} 个，收藏 {daily?.wordsFavorite ?? 0} 个；保持这个节奏。
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            {!isLast ? (
              <button type="button" className="btn btn-secondary" onClick={continueAfterComplete}>再学一组</button>
            ) : null}
            <Link to="/practice?mode=daily" className="btn btn-primary">接着做练习 <Icon name="arrowRight" size={14} /></Link>
            <Link to="/" className="btn btn-ghost">返回首页</Link>
          </div>
        </section>
      ) : (
        <>
          <section className="word-focus">
            <div className="flex flex-wrap items-center justify-center gap-2">
              {mastered ? <span className="chip tone-green">已掌握</span> : <span className="chip tone-primary">学习中</span>}
              {favorite ? <span className="chip tone-amber">已收藏</span> : null}
              <span className="chip tone-muted">{word.level}</span>
            </div>
            <div className="mt-4 flex items-center justify-center gap-3">
              <h1 className="word-big">{word.word}</h1>
              <button
                type="button"
                className="btn btn-ghost btn-sm px-2"
                onClick={() => speakText(word.word, '单词')}
                disabled={!speechOn}
                title={speechOn ? '播放单词发音' : !soundEnabled ? '发音已在设置中关闭' : '当前浏览器不支持语音朗读'}
                aria-label="播放单词发音"
              >
                <Icon name="volume" size={22} />
              </button>
            </div>
            <div className="word-phonetic">{word.phonetic}</div>
            <div className="word-pos">{word.partOfSpeech}</div>
            {showMeaning ? (
              <div className="word-meaning">{word.meaning}</div>
            ) : (
              <div className="mt-5">
                <button type="button" className="btn btn-secondary min-h-[42px]" onClick={() => setRevealed(true)}>
                  <Icon name="eye" size={16} /> 显示中文释义
                </button>
              </div>
            )}

            <div className="word-toolbar">
              {showMeaning ? (
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setRevealed(false)}>
                  <Icon name="eye" size={15} /> 隐藏释义
                </button>
              ) : null}
              <button type="button" className={`btn btn-secondary btn-sm ${favorite ? 'text-amber' : ''}`} onClick={() => { void toggleFavorite(); }}>
                <Icon name="star" size={15} strokeWidth={favorite ? 2.4 : 1.7} /> {favorite ? '已收藏' : '收藏'}
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => { void markMastered(); }} disabled={busy || mastered}>
                <Icon name="check" size={15} /> {mastered ? '已掌握' : '标记掌握'}
              </button>
            </div>
            {!speechReady ? <div className="mt-3 text-center text-[12.5px] text-ink-3">当前浏览器不支持语音朗读，可用浏览器菜单开启语音服务。</div> : null}
            {speechReady && !soundEnabled ? <div className="mt-3 text-center text-[12.5px] text-ink-3">发音已在设置中关闭。</div> : null}
          </section>

          <section className="word-example-block">
            <div className="flex items-start justify-between gap-3">
              <div className="text-[13px] font-semibold uppercase tracking-[0.12em] text-ink-3">Example</div>
              <button
                type="button"
                className="btn btn-ghost btn-sm px-2"
                onClick={() => speakText(word.example, '例句')}
                disabled={!speechOn}
                title={speechOn ? '播放例句发音' : !soundEnabled ? '发音已在设置中关闭' : '当前浏览器不支持语音朗读'}
                aria-label="播放例句发音"
              >
                <Icon name="volume" size={18} />
              </button>
            </div>
            <div className="word-example mt-2">{word.example}</div>
            {showMeaning ? <div className="word-example-cn">{word.exampleCn}</div> : <div className="word-example-cn text-ink-3">中文释义已隐藏，点击上方按钮查看。</div>}
          </section>

          <div className="word-aux">
            <details>
              <summary>详细词义</summary>
              <div className="word-aux-body">
                <div>{word.word} <span className="text-ink-3">{word.phonetic}</span></div>
                <div className="mt-1">{word.partOfSpeech} {word.meaning}</div>
                <div className="mt-1 text-ink-3">难度：{word.level}</div>
              </div>
            </details>
            <details>
              <summary>例句结构</summary>
              <div className="word-aux-body">
                <div>本词在句中作 <b className="text-ink">{word.partOfSpeech}</b>，例句：</div>
                <div className="mt-1 text-ink">{word.example}</div>
                <div className="mt-1">{word.exampleCn}</div>
              </div>
            </details>
          </div>

          <div className="word-actions">
            <button type="button" className="btn btn-secondary" onClick={previousWord} disabled={index === 0 || busy}>
              <Icon name="chevronLeft" size={16} /> 上一词
            </button>
            <button type="button" className="btn btn-primary" onClick={() => { void nextWord(); }} disabled={busy || isLast}>
              {busy ? '保存中…' : isLast ? '已是最后一个' : '下一词'} {!isLast ? <Icon name="arrowRight" size={15} /> : null}
            </button>
          </div>

          <div className="mt-4 flex items-center justify-between text-[12.5px] text-ink-3">
            <span>学习进度按今天学过的不同单词计算</span>
            <Link to="/practice" className="text-ink-2 hover:text-primary">去做练习 →</Link>
          </div>
        </>
      )}
    </div>
  );
}
