import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { DIFFICULTY_META } from '../../shared/domain.ts';
import type { Difficulty } from '../../shared/types.ts';
import { Icon } from './icons.tsx';
import { Chip } from './ui.tsx';
import { findWordsInText, getKpInfo, patternLabel } from '../lib/contentBank.ts';
import { useSpeech } from '../lib/speech.ts';

export interface QuestionLike {
  id: string | number;
  stem: string;
  options: { key: string; text: string }[];
  difficulty?: Difficulty;
  source?: string;
  kpId?: string;
  chapterId?: string;
  pattern?: string;
}

export interface QuestionResult {
  correct: boolean;
  answer: string;
  explanation: string;
  selected?: string;
  kp?: { kpId?: string; title?: string; mastery?: number; status?: string };
}

const BLANK = /_{3,}/g;

export function StemText({ stem }: { stem: string }) {
  const parts = stem.split(BLANK);
  return (
    <span>
      {parts.map((part, i) => (
        <span key={i}>
          {part}
          {i < parts.length - 1 ? (
            <span
              aria-label="空格"
              className="mx-1 inline-block min-w-[3.2rem] border-b-2 border-ink-3/60 align-baseline"
              style={{ height: '1em' }}
            />
          ) : null}
        </span>
      ))}
    </span>
  );
}

export function QuestionView({
  question,
  selected,
  onSelect,
  result,
  disabled,
  favorited,
  onToggleFavorite,
  index,
  total,
  children,
  hideMeta,
  compact,
}: {
  question: QuestionLike;
  selected: string | null;
  onSelect?: (key: string) => void;
  result?: QuestionResult | null;
  disabled?: boolean;
  favorited?: boolean;
  onToggleFavorite?: () => void;
  index?: number;
  total?: number;
  children?: ReactNode;
  hideMeta?: boolean;
  compact?: boolean;
}) {
  const { available: speechReady, speak } = useSpeech();
  const kp = getKpInfo(question.kpId);
  const keywords = findWordsInText(question.stem);
  const pattern = patternLabel(question.pattern);
  const resultKp = result?.kp;

  function readStem(): void {
    if (!speechReady) return;
    speak(question.stem, 0.9);
  }

  return (
    <div className={compact ? '' : 'space-y-5'}>
      {!hideMeta ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-ink-3">
            {index !== undefined && total !== undefined ? (
              <span className="tabular-nums text-ink-2">第 {index} / {total} 题</span>
            ) : null}
            {question.difficulty ? (
              <Chip tone={question.difficulty === 'hard' ? 'rose' : question.difficulty === 'medium' ? 'amber' : 'sky'}>
                {DIFFICULTY_META[question.difficulty].label}
              </Chip>
            ) : null}
            <span>{pattern}</span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              className="btn btn-ghost btn-sm px-2"
              onClick={readStem}
              disabled={!speechReady}
              title={speechReady ? '朗读题干' : '当前浏览器不支持语音朗读'}
              aria-label="朗读题干"
            >
              <Icon name="volume" size={17} />
            </button>
            {onToggleFavorite ? (
              <button
                type="button"
                onClick={onToggleFavorite}
                className={`btn btn-ghost btn-sm px-2 ${favorited ? 'text-amber' : ''}`}
                title={favorited ? '取消收藏' : '收藏这道题'}
                aria-pressed={favorited}
              >
                <Icon name="star" size={16} strokeWidth={favorited ? 2.4 : 1.7} />
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      <div className="question-stem">
        <StemText stem={question.stem} />
      </div>

      <div className="reading-aux">
        <details>
          <summary>重点词汇</summary>
          <div className="reading-aux-body">
            {keywords.length ? (
              <div className="grid gap-2 sm:grid-cols-2">
                {keywords.map((word) => (
                  <div key={word.id} className="flex items-baseline justify-between gap-3 border-b border-dashed border-line pb-2">
                    <span className="min-w-0">
                      <b className="text-ink">{word.word}</b>
                      <span className="ml-2 text-[13px] text-ink-3">{word.phonetic}</span>
                    </span>
                    <span className="shrink-0 text-[14px] text-ink-2">{word.meaning}</span>
                  </div>
                ))}
              </div>
            ) : <span>本题暂无词表内的重点词。</span>}
          </div>
        </details>
        <details>
          <summary>句子结构</summary>
          <div className="reading-aux-body">
            <div>题型：<b className="text-ink">{pattern}</b></div>
            {kp ? (
              <>
                <div className="mt-1">考点：<b className="text-ink">{kp.title}</b></div>
                <div className="mt-1">{kp.oneLiner}</div>
              </>
            ) : null}
          </div>
        </details>
        <details>
          <summary>语法提示</summary>
          <div className="reading-aux-body">
            {kp?.core?.length ? (
              <ul className="space-y-2">
                {kp.core.slice(0, 2).map((line, i) => (
                  <li key={i} className="flex gap-2">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            ) : <span>完成本题后可以结合解析理解相关语法。</span>}
          </div>
        </details>
        <details>
          <summary>中文解析</summary>
          <div className="reading-aux-body">
            {result ? (
              <>
                <div className="text-ink-2">句意与解析</div>
                <p className="mt-1 whitespace-pre-wrap">{result.explanation}</p>
              </>
            ) : <span>完成本题后显示原始中文解析（含句意）。</span>}
          </div>
        </details>
      </div>

      <div className="grid gap-3" role="radiogroup" aria-label="选项">
        {question.options.map((option) => {
          const isCorrect = result ? option.key === result.answer : false;
          const isChosenWrong = result ? !result.correct && option.key === selected : false;
          const isSelected = !result && option.key === selected;
          const classes = [
            'option',
            isCorrect ? 'is-correct' : '',
            isChosenWrong ? 'is-wrong' : '',
            isSelected ? 'is-selected' : '',
            result || disabled ? 'is-disabled' : '',
          ].filter(Boolean).join(' ');
          return (
            <button
              key={option.key}
              type="button"
              role="radio"
              aria-checked={isSelected}
              disabled={Boolean(result) || Boolean(disabled)}
              onClick={() => onSelect?.(option.key)}
              className={classes}
            >
              <span className="option-key">{option.key}</span>
              <span className="min-w-0 flex-1">{option.text}</span>
              {isCorrect ? (
                <span className="flex shrink-0 items-center gap-1 text-[12.5px] font-semibold text-green">
                  <Icon name="check" size={14} strokeWidth={2.4} /> 正确答案
                </span>
              ) : isChosenWrong ? (
                <span className="flex shrink-0 items-center gap-1 text-[12.5px] font-semibold text-rose">
                  <Icon name="x" size={14} strokeWidth={2.4} /> 你的选择
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {result ? (
        <div className={`result-panel rounded-2xl border p-5 ${result.correct ? 'border-green/30 bg-green-soft' : 'border-rose/25 bg-rose-soft'}`}>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`flex h-5 w-5 items-center justify-center rounded-full ${result.correct ? 'bg-green text-white' : 'bg-rose text-white'}`}>
              <Icon name={result.correct ? 'check' : 'x'} size={12} strokeWidth={2.8} />
            </span>
            <span className={`text-[15px] font-semibold ${result.correct ? 'text-green' : 'text-rose'}`}>
              {result.correct ? '回答正确' : '回答错误'}
            </span>
            <span className="text-[13.5px] text-ink-2">
              正确答案 <b className="text-ink">{result.answer}</b>
              {!result.correct && selected ? <> · 你的选择 <b className="text-ink">{selected}</b></> : null}
            </span>
          </div>
          <div className="mt-3 text-[15.5px] leading-[1.8] text-ink-2">
            <span className="font-semibold text-ink">解析：</span>
            {result.explanation}
          </div>
          {resultKp?.title && (resultKp.kpId || question.kpId) ? (
            <div className="mt-3 text-[13.5px] text-ink-2">
              相关知识点：
              <Link to={`/lesson/${resultKp.kpId ?? question.kpId}`} className="font-medium text-primary hover:underline">
                {resultKp.title}
              </Link>
              {resultKp.mastery !== undefined ? <span className="ml-2 text-ink-3">掌握度 {resultKp.mastery}%</span> : null}
            </div>
          ) : null}
          {children ? <div className="mt-4 flex flex-wrap items-center gap-2">{children}</div> : null}
        </div>
      ) : children ? (
        <div className="flex flex-wrap items-center gap-2">{children}</div>
      ) : null}
    </div>
  );
}
