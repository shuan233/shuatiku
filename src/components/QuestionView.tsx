import type { ReactNode } from 'react';
import { DIFFICULTY_META } from '../../shared/domain.ts';
import type { Difficulty } from '../../shared/types.ts';
import { Icon } from './icons.tsx';
import { Chip } from './ui.tsx';

export interface QuestionLike {
  id: string | number;
  stem: string;
  options: { key: string; text: string }[];
  difficulty?: Difficulty;
  source?: string;
  kpId?: string;
  pattern?: string;
}

export interface QuestionResult {
  correct: boolean;
  answer: string;
  explanation: string;
  selected?: string;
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
  return (
    <div className={compact ? '' : 'space-y-4'}>
      {!hideMeta ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-[11.5px] text-ink-3">
            {index !== undefined && total !== undefined ? (
              <span className="tabular-nums">第 {index} / {total} 题</span>
            ) : null}
            {question.difficulty ? (
              <Chip tone={question.difficulty === 'hard' ? 'rose' : question.difficulty === 'medium' ? 'amber' : 'sky'}>
                {DIFFICULTY_META[question.difficulty].label}
              </Chip>
            ) : null}
            {question.pattern ? <span className="hidden sm:inline">题型 · {question.pattern}</span> : null}
            {question.source ? <span className="hidden sm:inline">来源 · {question.source}</span> : null}
          </div>
          {onToggleFavorite ? (
            <button
              type="button"
              onClick={onToggleFavorite}
              className={`btn btn-ghost btn-sm px-2 ${favorited ? 'text-amber' : ''}`}
              title={favorited ? '取消收藏' : '收藏这道题'}
              aria-pressed={favorited}
            >
              <Icon name="star" size={15} strokeWidth={favorited ? 2.4 : 1.7} />
              <span className="text-[11.5px]">{favorited ? '已收藏' : '收藏'}</span>
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="text-[15px] font-medium leading-[1.85] text-ink">
        <StemText stem={question.stem} />
      </div>

      <div className="grid gap-2.5" role="radiogroup" aria-label="选项">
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
                <span className="flex shrink-0 items-center gap-1 pt-0.5 text-[11px] font-semibold text-green">
                  <Icon name="check" size={12} strokeWidth={2.6} /> 正确答案
                </span>
              ) : isChosenWrong ? (
                <span className="flex shrink-0 items-center gap-1 pt-0.5 text-[11px] font-semibold text-rose">
                  <Icon name="x" size={12} strokeWidth={2.6} /> 你的选择
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {result ? (
        <div className={`result-panel rounded-2xl border p-4 ${result.correct ? 'border-green/30 bg-green-soft/50' : 'border-rose/25 bg-rose-soft/45'}`}>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`flex h-5 w-5 items-center justify-center rounded-full ${result.correct ? 'bg-green text-white' : 'bg-rose text-white'}`}>
              <Icon name={result.correct ? 'check' : 'x'} size={11} strokeWidth={3} />
            </span>
            <span className={`text-[13.5px] font-semibold ${result.correct ? 'text-green' : 'text-rose'}`}>
              {result.correct ? '回答正确' : '回答错误'}
            </span>
            <span className="text-[12px] text-ink-2">
              正确答案 <b className="text-ink">{result.answer}</b>
              {!result.correct && selected ? <> · 你的选择 <b className="text-ink">{selected}</b></> : null}
            </span>
          </div>
          <div className="mt-2.5 text-[13px] leading-[1.8] text-ink-2">
            <span className="font-medium text-ink">解析：</span>
            {result.explanation}
          </div>
          {children ? <div className="mt-3 flex flex-wrap items-center gap-2">{children}</div> : null}
        </div>
      ) : children ? (
        <div className="flex flex-wrap items-center gap-2">{children}</div>
      ) : null}
    </div>
  );
}
