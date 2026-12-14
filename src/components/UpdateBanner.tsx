import { usePwaState, applyUpdate, dismissUpdate } from '../lib/pwa.ts';
import { Icon } from './icons.tsx';

export function UpdateBanner() {
  const { needRefresh } = usePwaState();
  if (!needRefresh) return null;
  return (
    <div className="update-banner" role="status" aria-live="polite">
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
          <Icon name="refresh" size={17} />
        </span>
        <div>
          <div className="text-[14px] font-semibold text-ink">发现新版本</div>
          <div className="mt-0.5 text-[12.5px] leading-relaxed text-ink-2">
            更新会保留你的学习记录，答案和错题都在本机。
          </div>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <button type="button" className="btn btn-ghost btn-sm" onClick={dismissUpdate}>稍后更新</button>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => { void applyUpdate(); }}>立即更新</button>
      </div>
    </div>
  );
}
