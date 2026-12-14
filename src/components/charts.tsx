import { useId } from 'react';
import { formatDayLabel } from '../lib/format.ts';

/* 手写 SVG 图表：无第三方依赖，随容器宽度自适应 */

function pointsGeometry(values: (number | null)[]) {
  const n = values.length;
  const pts: { x: number; y: number; v: number; i: number }[] = [];
  values.forEach((v, i) => {
    if (v === null || Number.isNaN(v)) return;
    const x = n === 1 ? 50 : (i / (n - 1)) * 100;
    const y = 100 - Math.max(0, Math.min(1, v)) * 100;
    pts.push({ x, y, v, i });
  });
  return pts;
}

/** 移动端也能读懂的坐标标签：只显示 0 / 若干等分 / 最后一天，避免 14 个日期挤在一起被裁掉。 */
function AxisLabels({ data, maxLabels = 6, align = 'between' }: {
  data: { day: string }[];
  maxLabels?: number;
  align?: 'center' | 'between';
}) {
  const n = data.length;
  if (!n) return <div className="h-4" />;
  const step = Math.max(1, Math.ceil((n - 1) / Math.max(1, maxLabels - 1)));
  const indices = new Set<number>([0, n - 1]);
  for (let i = step; i < n - 1; i += step) {
    // 避免最后一个等分标签与末尾日期挤在一起
    if (n - 1 - i >= Math.max(1, Math.ceil(step / 2))) indices.add(i);
  }
  return (
    <div className="relative h-4 text-[9.5px] tabular-nums text-ink-3">
      {[...indices].sort((a, b) => a - b).map((i) => {
        const pos = align === 'between' ? (n === 1 ? 50 : (i / (n - 1)) * 100) : ((i + 0.5) / n) * 100;
        const transform = i === 0 ? 'translateX(0)' : i === n - 1 ? 'translateX(-100%)' : 'translateX(-50%)';
        return (
          <span key={data[i].day} className="absolute whitespace-nowrap" style={{ left: `${pos}%`, transform }}>
            {formatDayLabel(data[i].day)}
          </span>
        );
      })}
    </div>
  );
}

export function AccuracyChart({ data, height = 150 }: {
  data: { day: string; accuracy: number | null; attempts: number }[];
  height?: number;
}) {
  const rawId = useId();
  const id = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const values = data.map((d) => d.accuracy);
  const pts = pointsGeometry(values);
  const line = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');
  const area = pts.length
    ? `M${pts[0].x.toFixed(2)},100 ${pts.map((p) => `L${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ')} L${pts[pts.length - 1].x.toFixed(2)},100 Z`
    : '';

  return (
    <div>
      <div className="flex gap-3">
        <div className="flex w-7 shrink-0 flex-col justify-between py-0.5 text-right text-[9.5px] tabular-nums text-ink-3">
          <span>100%</span><span>50%</span><span>0%</span>
        </div>
        <div className="relative min-w-0 flex-1" style={{ height }}>
          <div className="absolute inset-0 flex flex-col justify-between">
            <div className="border-t border-dashed border-line" />
            <div className="border-t border-dashed border-line" />
            <div className="border-t border-line-strong" />
          </div>
          <svg className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id={`line-${id}`} x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#65b9ff" />
                <stop offset="55%" stopColor="#8b5cf6" />
                <stop offset="100%" stopColor="#625bff" />
              </linearGradient>
              <linearGradient id={`area-${id}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#8b5cf6" stopOpacity="0.22" />
                <stop offset="100%" stopColor="#8b5cf6" stopOpacity="0" />
              </linearGradient>
            </defs>
            {area ? <path d={`M${pts[0].x.toFixed(2)},100 ${pts.map((p) => `L${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ')} L${pts[pts.length - 1].x.toFixed(2)},100 Z`} fill={`url(#area-${id})`} /> : null}
            {line ? (
              <path
                d={line}
                fill="none"
                stroke={`url(#line-${id})`}
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ) : null}
          </svg>
          {pts.map((p) => (
            <span
              key={p.i}
              title={`${data[p.i].day} · ${Math.round(p.v * 100)}%（${data[p.i].attempts} 题）`}
              className="absolute h-[7px] w-[7px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-accent shadow-[0_0_0_1px_rgba(98,91,255,.35)]"
              style={{ left: `${p.x}%`, top: `${p.y}%` }}
            />
          ))}
          {pts.length === 0 ? (
            <div className="absolute inset-0 flex items-center justify-center text-[12px] text-ink-3">
              还没有答题记录
            </div>
          ) : null}
        </div>
      </div>
      <div className="ml-10 mt-2">
        <AxisLabels data={data} maxLabels={6} />
      </div>
    </div>
  );
}

export function MinutesBars({ data, height = 96 }: {
  data: { day: string; minutes: number }[];
  height?: number;
}) {
  const max = Math.max(30, ...data.map((d) => d.minutes));
  return (
    <div>
      <div className="flex items-end gap-1.5" style={{ height }}>
        {data.map((d) => {
          const h = d.minutes > 0 ? Math.max(3, (d.minutes / max) * 100) : 2;
          return (
            <div key={d.day} className="group relative flex flex-1 flex-col items-center justify-end" style={{ height }}>
              <span
                title={`${d.day} · ${Math.round(d.minutes)} 分钟`}
                className={`w-full rounded-t-[5px] transition-all ${d.minutes > 0 ? 'group-hover:brightness-110' : 'bg-surface-3'}`}
                style={{
                  height: `${h}%`,
                  background: d.minutes > 0 ? 'linear-gradient(180deg, var(--violet) 0%, var(--accent) 100%)' : undefined,
                  opacity: d.minutes > 0 ? 0.9 : 1,
                }}
              />
            </div>
          );
        })}
      </div>
      <div className="mt-1.5">
        <AxisLabels data={data} maxLabels={6} align="center" />
      </div>
    </div>
  );
}

export function Donut({ segments, size = 118, thickness = 12, center }: {
  segments: { value: number; color: string; label: string }[];
  size?: number;
  thickness?: number;
  center?: React.ReactNode;
}) {
  const total = segments.reduce((s, x) => s + x.value, 0);
  const radius = (size - thickness) / 2;
  const circ = 2 * Math.PI * radius;
  let offset = 0;
  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="var(--line)" strokeWidth={thickness} />
        {total > 0 && segments.map((seg) => {
          const len = (seg.value / total) * circ;
          const el = (
            <circle
              key={seg.label}
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={seg.color}
              strokeWidth={thickness}
              strokeDasharray={`${Math.max(0, len - 1.5)} ${circ - Math.max(0, len - 1.5)}`}
              strokeDashoffset={-offset}
            />
          );
          offset += len;
          return el;
        })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{center}</div>
    </div>
  );
}

export function ScoreBars({ data }: {
  data: { label: string; attempts: number; accuracy: number | null }[];
}) {
  return (
    <div className="space-y-3">
      {data.map((d) => (
        <div key={d.label} className="flex items-center gap-3">
          <span className="w-10 shrink-0 text-[12px] text-ink-2">{d.label}</span>
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-3">
            <div
              className="h-full rounded-full"
              style={{
                width: `${d.accuracy === null ? 0 : Math.round(d.accuracy * 100)}%`,
                background: 'linear-gradient(90deg, var(--accent), var(--violet))',
              }}
            />
          </div>
          <span className="w-20 shrink-0 text-right text-[11.5px] tabular-nums text-ink-3">
            {d.accuracy === null ? '暂无' : `${Math.round(d.accuracy * 100)}% · ${d.attempts} 题`}
          </span>
        </div>
      ))}
    </div>
  );
}

/** 近 14 天刷题量（柱）与正确率（折线）放在同一张图里，减少统计页的图表数量。 */
export function PracticeTrendChart({ data, height = 180 }: {
  data: { day: string; attempts: number; accuracy: number | null }[];
  height?: number;
}) {
  const n = data.length;
  const maxAttempts = Math.max(1, ...data.map((item) => item.attempts));
  const pts = data
    .map((item, i) => (item.accuracy === null ? null : {
      x: n === 1 ? 50 : (i / (n - 1)) * 100,
      y: 100 - Math.max(0, Math.min(1, item.accuracy)) * 100,
      item,
    }))
    .filter((item): item is NonNullable<typeof item> => Boolean(item));
  const line = pts.map((point, i) => `${i === 0 ? 'M' : 'L'}${point.x.toFixed(2)},${point.y.toFixed(2)}`).join(' ');
  if (!n) return <div className="flex h-32 items-center justify-center text-[12.5px] text-ink-3">还没有学习记录</div>;
  return (
    <div>
      <div className="flex flex-wrap items-center gap-4 text-[12px] text-ink-2">
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-primary/50" />刷题量</span>
        <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 rounded-full bg-primary" />正确率</span>
      </div>
      <div className="mt-3 flex gap-2">
        <div className="flex w-7 shrink-0 flex-col justify-between py-0.5 text-right text-[10.5px] tabular-nums text-ink-3">
          <span>100%</span><span>50%</span><span>0%</span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative" style={{ height }}>
            <div className="absolute inset-0 flex flex-col justify-between">
              <div className="border-t border-dashed border-line" />
              <div className="border-t border-dashed border-line" />
              <div className="border-t border-line-strong" />
            </div>
            <div className="absolute inset-0 flex items-end gap-1">
              {data.map((item) => (
                <div key={item.day} className="flex h-full flex-1 items-end" title={`${formatDayLabel(item.day)} · ${item.attempts} 题${item.accuracy !== null ? ` · ${Math.round(item.accuracy * 100)}%` : ''}`}>
                  <div
                    className="w-full rounded-t-[4px] bg-primary/25"
                    style={{ height: `${Math.max(2, (item.attempts / maxAttempts) * 100)}%` }}
                  />
                </div>
              ))}
            </div>
            <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              {line ? <path d={line} fill="none" stroke="var(--primary)" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round" /> : null}
            </svg>
            {pts.map((point, i) => (
              <span
                key={i}
                className="absolute h-[7px] w-[7px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-primary"
                style={{ left: `${point.x}%`, top: `${point.y}%` }}
              />
            ))}
            {pts.length === 0 ? (
              <div className="absolute inset-0 flex items-center justify-center text-[12.5px] text-ink-3">还没有完成过练习</div>
            ) : null}
          </div>
          <div className="mt-2 flex justify-between text-[11px] tabular-nums text-ink-3">
            <span>{formatDayLabel(data[0].day)}</span>
            <span>{formatDayLabel(data[Math.floor(n / 2)].day)}</span>
            <span>{formatDayLabel(data[n - 1].day)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function MiniSpark({ values, color = 'var(--accent)' }: { values: (number | null)[]; color?: string }) {
  const pts = pointsGeometry(values);
  if (!pts.length) return <div className="h-8" />;
  const line = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="h-8 w-full" aria-hidden="true">
      <path d={line} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
