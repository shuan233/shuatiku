import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon, type IconName } from './icons.tsx';
import { subscribeToasts, type ToastItem } from '../lib/toast.ts';

/* ------------------------------- 基础展示 ------------------------------- */

export type Tone = 'muted' | 'teal' | 'primary' | 'green' | 'amber' | 'rose' | 'sky' | 'violet';

export function Chip({ tone = 'muted', children, className = '' }: {
  tone?: Tone;
  children: ReactNode;
  className?: string;
}) {
  return <span className={`chip tone-${tone} ${className}`}>{children}</span>;
}

export function Progress({ value, tone = 'accent', className = '' }: {
  value: number;
  tone?: 'accent' | 'green' | 'amber' | 'rose' | 'sky';
  className?: string;
}) {
  const color = {
    accent: 'linear-gradient(90deg, var(--accent) 0%, var(--violet) 100%)',
    green: 'linear-gradient(90deg, var(--green) 0%, #32c7a5 100%)',
    amber: 'linear-gradient(90deg, var(--amber) 0%, #f4b860 100%)',
    rose: 'linear-gradient(90deg, var(--rose) 0%, #f16b8b 100%)',
    sky: 'linear-gradient(90deg, var(--sky) 0%, var(--aurora) 100%)',
  }[tone];
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div className={`h-1.5 w-full overflow-hidden rounded-full bg-surface-3 ${className}`} role="progressbar" aria-valuenow={clamped} aria-valuemin={0} aria-valuemax={100}>
      <div
        className="h-full rounded-full transition-[width] duration-500"
        style={{ width: `${clamped}%`, background: color }}
      />
    </div>
  );
}

export function Ring({ value, size = 76, stroke = 6, label, sub, tone = 'var(--accent)', gradient = false, track = 'var(--line)' }: {
  value: number;
  size?: number;
  stroke?: number;
  label?: ReactNode;
  sub?: ReactNode;
  tone?: string;
  gradient?: boolean;
  track?: string;
}) {
  const rawId = useId();
  const gradientId = `ring-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const clamped = Math.max(0, Math.min(100, value));
  const radius = (size - stroke) / 2;
  const circ = 2 * Math.PI * radius;
  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        {gradient ? (
          <defs>
            <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#65b9ff" />
              <stop offset="52%" stopColor="#8b5cf6" />
              <stop offset="100%" stopColor="#625bff" />
            </linearGradient>
          </defs>
        ) : null}
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={track} strokeWidth={stroke} />
        <circle
          className="ring-fill"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={gradient ? `url(#${gradientId})` : tone}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={circ - (clamped / 100) * circ}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        {label !== undefined ? <span className="text-[15px] font-semibold leading-none text-current">{label}</span> : null}
        {sub !== undefined ? <span className="mt-1 text-[10px] leading-none text-current opacity-60">{sub}</span> : null}
      </div>
    </div>
  );
}

export function Stat({ label, value, suffix, hint, icon }: {
  label: string;
  value: ReactNode;
  suffix?: string;
  hint?: string;
  icon?: IconName;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="flex items-center gap-1.5 text-[12px] text-ink-3">
        {icon ? <Icon name={icon} size={13} /> : null}
        <span className="truncate">{label}</span>
      </div>
      <div className="flex items-baseline gap-1">
        <span className="stat-num text-[27px] font-semibold text-ink">{value}</span>
        {suffix ? <span className="text-[12px] text-ink-3">{suffix}</span> : null}
      </div>
      {hint ? <div className="text-[11.5px] text-ink-3">{hint}</div> : null}
    </div>
  );
}

export function SectionHead({ eyebrow, title, desc, action, className = '' }: {
  eyebrow?: string;
  title: ReactNode;
  desc?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex items-end justify-between gap-4 ${className}`}>
      <div className="min-w-0">
        {eyebrow ? <div className="eyebrow mb-1.5">{eyebrow}</div> : null}
        <h2 className="text-[17.5px] font-semibold tracking-[-0.02em] text-ink">{title}</h2>
        {desc ? <p className="mt-1 text-[12.5px] leading-relaxed text-ink-2">{desc}</p> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

export function PageHeader({ eyebrow, title, desc, actions, meta }: {
  eyebrow?: ReactNode;
  title: ReactNode;
  desc?: ReactNode;
  actions?: ReactNode;
  meta?: ReactNode;
}) {
  return (
    <header className="mb-7 flex flex-col gap-4 md:mb-8 md:flex-row md:items-end md:justify-between">
      <div className="min-w-0">
        {eyebrow ? <div className="eyebrow mb-2 flex items-center gap-2">{eyebrow}</div> : null}
        <h1 className="text-[27px] font-semibold leading-[1.15] tracking-[-0.03em] text-ink md:text-[34px]">{title}</h1>
        {desc ? <p className="mt-2.5 max-w-2xl text-[13.5px] leading-[1.75] text-ink-2">{desc}</p> : null}
        {meta ? <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12.5px] text-ink-3">{meta}</div> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

export function Empty({ icon = 'book', title, desc, action }: {
  icon?: IconName;
  title: string;
  desc?: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-line bg-accent-soft text-accent">
        <Icon name={icon} size={20} />
      </div>
      <div className="text-[15px] font-medium text-ink">{title}</div>
      {desc ? <div className="max-w-sm text-[13px] text-ink-3">{desc}</div> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`skeleton ${className}`} />;
}

export function LoadingState({ label = '正在加载' }: { label?: string }) {
  return (
    <div className="flex flex-col gap-3 py-10">
      <div className="skeleton mx-auto h-5 w-40" />
      <div className="mx-auto text-[12px] text-ink-3">{label}…</div>
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="card flex flex-col items-center gap-3 px-6 py-10 text-center">
      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-rose-soft text-rose">
        <Icon name="alert" size={18} />
      </div>
      <div className="text-[14px] font-medium text-ink">加载失败</div>
      <div className="max-w-md text-[13px] text-ink-2">{message}</div>
      {onRetry ? <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>重新加载</button> : null}
    </div>
  );
}

export function Segmented<T extends string>({ options, value, onChange, className = '' }: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <div className={`inline-flex rounded-xl border border-line bg-surface-2/70 p-1 backdrop-blur ${className}`}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          className={`rounded-lg px-3 py-1.5 text-[12.5px] font-medium transition-all ${
            option.value === value
              ? 'bg-surface text-accent-strong shadow-[0_6px_18px_-14px_rgba(31,34,72,.7)]'
              : 'text-ink-3 hover:text-ink-2'
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/* --------------------------------- 弹窗 --------------------------------- */

export function Modal({ open, title, children, onClose, footer, width = 520 }: {
  open: boolean;
  title: ReactNode;
  children: ReactNode;
  onClose: () => void;
  footer?: ReactNode;
  width?: number;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center px-3 pb-3 sm:items-center sm:p-6" role="dialog" aria-modal="true">
      <button type="button" aria-label="关闭" className="absolute inset-0 bg-[#0a0c1a]/50 backdrop-blur-[3px]" onClick={onClose} />
      <div className="fade-in glass-strong relative w-full max-h-[88vh] overflow-y-auto rounded-[26px] p-5 sm:p-6" style={{ maxWidth: width }}>
        <div className="mb-3 flex items-start justify-between gap-4">
          <h3 className="text-[16px] font-semibold text-ink">{title}</h3>
          <button type="button" className="btn btn-ghost btn-sm -mr-2 -mt-1" onClick={onClose} aria-label="关闭">
            <Icon name="x" size={16} />
          </button>
        </div>
        <div className="text-[13.5px] text-ink-2">{children}</div>
        {footer ? <div className="mt-5 flex flex-wrap justify-end gap-2">{footer}</div> : null}
      </div>
    </div>,
    document.body,
  );
}

export function ConfirmDialog({ open, title, message, confirmText = '确认', danger, onConfirm, onClose }: {
  open: boolean;
  title: string;
  message: ReactNode;
  confirmText?: string;
  danger?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Modal
      open={open}
      title={title}
      onClose={onClose}
      width={440}
      footer={(
        <>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>取消</button>
          <button type="button" className={`btn btn-sm ${danger ? 'btn-danger' : 'btn-primary'}`} onClick={onConfirm}>
            {confirmText}
          </button>
        </>
      )}
    >
      <div className="leading-relaxed">{message}</div>
    </Modal>
  );
}

/* --------------------------------- Toast -------------------------------- */

export function ToastHost() {
  const [items, setItems] = useState<ToastItem[]>([]);
  const timers = useRef(new Map<number, number>());

  useEffect(() => subscribeToasts((item) => {
    setItems((prev) => [...prev.slice(-2), item]);
    const timer = window.setTimeout(() => {
      setItems((prev) => prev.filter((t) => t.id !== item.id));
      timers.current.delete(item.id);
    }, 2800);
    timers.current.set(item.id, timer);
    return () => window.clearTimeout(timer);
  }), []);

  useEffect(() => () => {
    timers.current.forEach((timer) => window.clearTimeout(timer));
  }, []);

  return createPortal(
    <div className="pointer-events-none fixed inset-x-0 bottom-20 z-[60] flex flex-col items-center gap-2 px-4 sm:bottom-8">
      {items.map((item) => (
        <div
          key={item.id}
          className={`fade-in pointer-events-auto flex items-center gap-2 rounded-full border px-4 py-2 text-[13px] shadow-[0_18px_40px_-24px_rgba(31,34,72,.5)] ${
            item.tone === 'error'
              ? 'border-rose/40 bg-rose-soft text-rose'
              : item.tone === 'success'
                ? 'border-green/40 bg-green-soft text-green'
                : 'border-line-strong bg-surface/95 text-ink backdrop-blur'
          }`}
        >
          <Icon name={item.tone === 'error' ? 'alert' : item.tone === 'success' ? 'check' : 'info'} size={14} />
          {item.message}
        </div>
      ))}
    </div>,
    document.body,
  );
}

/* ------------------------------ 状态徽章 -------------------------------- */

export function StatusBadge({ status, kind = 'kp' }: { status: string; kind?: 'kp' | 'chapter' }) {
  const map: Record<string, { label: string; tone: Tone }> = {
    not_started: { label: '未开始', tone: 'muted' },
    learning: { label: kind === 'kp' ? '学习中' : '学习中', tone: 'sky' },
    initial: { label: '初步掌握', tone: 'primary' },
    mastered: { label: '已掌握', tone: 'green' },
    review: { label: '需要复习', tone: 'amber' },
    completed: { label: '已完成', tone: 'primary' },
  };
  const meta = map[status] ?? { label: status, tone: 'muted' as Tone };
  return <Chip tone={meta.tone}>{meta.label}</Chip>;
}
