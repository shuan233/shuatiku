import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, apiGet } from './api.ts';

interface ApiState<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
  reload: () => void;
  setData: (updater: T | ((prev: T | null) => T | null)) => void;
}

const STUDY_EVENT = 'gd-study-changed';

export function notifyStudyChanged(): void {
  window.dispatchEvent(new Event(STUDY_EVENT));
}

export function useStudyEvent(handler: () => void): void {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    const listener = () => ref.current();
    window.addEventListener(STUDY_EVENT, listener);
    return () => window.removeEventListener(STUDY_EVENT, listener);
  }, []);
}

export function useApi<T>(
  path: string | null,
  deps: unknown[] = [],
  options: { refreshOnStudy?: boolean } = {},
): ApiState<T> {
  const [data, setDataState] = useState<T | null>(null);
  const [loading, setLoading] = useState(Boolean(path));
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const pathRef = useRef(path);
  pathRef.current = path;
  const refreshOnStudy = useRef(options.refreshOnStudy !== false);
  refreshOnStudy.current = options.refreshOnStudy !== false;

  useEffect(() => {
    if (!path) {
      setLoading(false);
      setDataState(null);
      return;
    }
    const controller = new AbortController();
    let cancelled = false;
    setLoading(true);
    setError(null);
    apiGet<T>(path, controller.signal)
      .then((result) => {
        if (cancelled) return;
        setDataState(result);
        setLoading(false);
      })
      .catch((e: unknown) => {
        if (cancelled || (e instanceof DOMException && e.name === 'AbortError')) return;
        setError(e instanceof ApiError ? e.message : '网络请求失败，请确认本地服务正在运行');
        setLoading(false);
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, version, ...deps]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  const setData = useCallback((updater: T | ((prev: T | null) => T | null)) => {
    setDataState((prev) => (typeof updater === 'function' ? (updater as (p: T | null) => T | null)(prev) : updater));
  }, []);

  // 作答、复习后自动刷新依赖当前页面的数据；
  // 刷题会话自身的题组不能刷新，否则会把已作答的题目换成新题。
  useStudyEvent(() => {
    if (refreshOnStudy.current) reload();
  });

  return { data, loading, error, reload, setData };
}

export function useDocumentTitle(title: string): void {
  useEffect(() => {
    document.title = title ? `${title} · 广东专升本英语` : '广东专升本英语 · 智能学习';
  }, [title]);
}
