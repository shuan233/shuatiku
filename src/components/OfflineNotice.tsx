import { useEffect, useState } from 'react';
import { IS_OFFLINE } from '../lib/env.ts';
import { Icon } from './icons.tsx';

/**
 * 离线版首次打开时提示 Service Worker 的缓存进度。
 * 缓存完成后会明确告诉用户可以断网，避免装到一半就离线导致打不开。
 */
export function OfflineNotice() {
  const [ready, setReady] = useState(false);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    if (!IS_OFFLINE) return;
    const markReady = () => setReady(true);
    window.addEventListener('gd-offline-ready', markReady);
    if ((window as unknown as { __GD_OFFLINE_READY__?: boolean }).__GD_OFFLINE_READY__) {
      setReady(true);
    }
    if (navigator.serviceWorker?.controller) setReady(true);
    if (!navigator.onLine) setReady(true);
    navigator.serviceWorker?.ready.then(() => setReady(true)).catch(() => undefined);
    return () => window.removeEventListener('gd-offline-ready', markReady);
  }, []);

  if (!IS_OFFLINE || hidden) return null;

  return (
    <div
      className={`mb-4 flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-[11.5px] ${
        ready
          ? 'border-green/30 bg-green-soft/60 text-green'
          : 'border-amber/30 bg-amber-soft/60 text-amber'
      }`}
      role="status"
    >
      <Icon name={ready ? 'check' : 'refresh'} size={13} className={ready ? '' : 'animate-spin'} />
      <span className="min-w-0 flex-1">
        {ready
          ? '离线缓存已就绪：现在关闭网络也能继续使用。'
          : '离线版正在缓存页面，请保持网络连接，完成后会提示。'}
      </span>
      <button type="button" className="shrink-0 text-[10.5px] opacity-70 hover:opacity-100" onClick={() => setHidden(true)}>
        收起
      </button>
    </div>
  );
}
