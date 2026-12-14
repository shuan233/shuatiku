import { useEffect } from 'react';
import { apiPost } from './api.ts';
import { addStudyDuration } from './db.ts';

/**
 * 学习时长心跳：页面可见时每 45 秒上报一次，切到后台立即补报。
 * 服务端会再按 0-120 秒裁剪，避免异常数据污染统计。
 */
export function useStudyHeartbeat(): void {
  useEffect(() => {
    let last = Date.now();
    let stopped = false;

    const send = () => {
      if (stopped) return;
      const seconds = Math.floor((Date.now() - last) / 1000);
      if (seconds < 5) return;
      last = Date.now();
      apiPost('/api/study/heartbeat', { seconds: Math.min(seconds, 120) }).catch(() => {
        /* 心跳失败不打扰学习 */
      });
      void addStudyDuration(Math.min(seconds, 120)).catch(() => undefined);
    };

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') send();
    }, 45000);

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') send();
      else last = Date.now();
    };

    const onPageHide = () => {
      const seconds = Math.floor((Date.now() - last) / 1000);
      if (seconds >= 5 && navigator.sendBeacon) {
        last = Date.now();
        void addStudyDuration(Math.min(seconds, 120)).catch(() => undefined);
        navigator.sendBeacon('/api/study/heartbeat', JSON.stringify({ seconds: Math.min(seconds, 120) }));
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);

    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
      send();
    };
  }, []);
}
