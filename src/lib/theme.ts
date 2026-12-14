import { useCallback, useEffect, useState } from 'react';

export type Theme = 'light' | 'dark' | 'system';
const KEY = 'gd-english-theme';

function storedTheme(): Theme {
  try {
    const value = localStorage.getItem(KEY);
    if (value === 'light' || value === 'dark' || value === 'system') return value;
  } catch { /* ignore */ }
  return 'system';
}

function effectiveTheme(theme: Theme): 'light' | 'dark' {
  if (theme === 'system') {
    return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return theme;
}

function applyTheme(theme: Theme): void {
  const effective = effectiveTheme(theme);
  document.documentElement.classList.toggle('dark', effective === 'dark');
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', effective === 'dark' ? '#111321' : '#f7f8fc');
}

export function useTheme() {
  const [theme, setThemeState] = useState<Theme>(storedTheme);
  const [resolved, setResolved] = useState<'light' | 'dark'>(() => effectiveTheme(storedTheme()));

  useEffect(() => {
    applyTheme(theme);
    setResolved(effectiveTheme(theme));
    try { localStorage.setItem(KEY, theme); } catch { /* ignore */ }
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => {
      if (theme !== 'system') return;
      applyTheme('system');
      setResolved(effectiveTheme('system'));
    };
    media.addEventListener?.('change', onChange);
    return () => media.removeEventListener?.('change', onChange);
  }, [theme]);

  const setTheme = useCallback((next: Theme) => setThemeState(next), []);
  const toggle = useCallback(() => {
    setThemeState((prev) => (effectiveTheme(prev) === 'dark' ? 'light' : 'dark'));
  }, []);

  return { theme, resolved, setTheme, toggle };
}
