import { dayKey } from '../../shared/domain.ts';

export function formatMinutes(minutes: number): string {
  if (!minutes || minutes <= 0) return '0 分钟';
  if (minutes < 60) return `${Math.round(minutes)} 分钟`;
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return m > 0 ? `${h} 小时 ${m} 分` : `${h} 小时`;
}

export function formatDayLabel(day: string): string {
  return day.slice(5).replace('-', '/');
}

export function formatDateLong(day: string): string {
  const d = new Date(`${day}T12:00:00+08:00`);
  return new Intl.DateTimeFormat('zh-CN', {
    month: 'long', day: 'numeric', weekday: 'long', timeZone: 'Asia/Shanghai',
  }).format(d);
}

export function weekdayOf(day: string): string {
  const d = new Date(`${day}T12:00:00+08:00`);
  return new Intl.DateTimeFormat('zh-CN', { weekday: 'short', timeZone: 'Asia/Shanghai' }).format(d);
}

export function formatWhen(iso: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const day = dayKey(date);
  const today = dayKey();
  const diff = Math.round((new Date(`${today}T12:00:00+08:00`).getTime() - new Date(`${day}T12:00:00+08:00`).getTime()) / 86400000);
  const time = new Intl.DateTimeFormat('zh-CN', {
    hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Shanghai',
  }).format(date);
  if (diff === 0) return `今天 ${time}`;
  if (diff === 1) return `昨天 ${time}`;
  if (diff > 1 && diff < 7) return `${diff} 天前`;
  return `${formatDayLabel(day)} ${time}`;
}

export function formatNextReview(iso: string): string {
  if (!iso) return '—';
  const target = new Date(iso).getTime();
  const diffMs = target - Date.now();
  const diffDay = Math.ceil(diffMs / 86400000);
  if (diffMs <= 0) return '今天到期';
  if (diffDay <= 1) return '明天复习';
  return `${diffDay} 天后复习`;
}

export function percent(value: number | null, digits = 0): string {
  if (value === null || Number.isNaN(value)) return '—';
  return `${(value * 100).toFixed(digits)}%`;
}

export function fractionPercent(numerator: number, denominator: number): number {
  if (denominator <= 0) return 0;
  return Math.round((numerator / denominator) * 100);
}

export function greeting(): string {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Asia/Shanghai' }).format(new Date()));
  if (hour < 6) return '夜深了';
  if (hour < 11) return '早上好';
  if (hour < 14) return '中午好';
  if (hour < 18) return '下午好';
  return '晚上好';
}

export function plural(count: number, unit: string): string {
  return `${count} ${unit}`;
}
