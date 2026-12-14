import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { daysBetween, dayKey } from '../../shared/domain.ts';
import type { DashboardData } from '../../shared/types.ts';
import { Icon, type IconName } from './icons.tsx';
import { useApi } from '../lib/useApi.ts';
import { useTheme } from '../lib/theme.ts';
import { saveAppSettings } from '../lib/db.ts';
import { IS_OFFLINE } from '../lib/env.ts';
import { UpdateBanner } from './UpdateBanner.tsx';

interface NavItem {
  to: string;
  label: string;
  icon: IconName;
  end?: boolean;
}

const NAV: NavItem[] = [
  { to: '/', label: '学习首页', icon: 'home', end: true },
  { to: '/vocabulary', label: '单词学习', icon: 'book' },
  { to: '/course', label: '课程目录', icon: 'graduation' },
  { to: '/practice', label: '刷题训练', icon: 'pencil' },
  { to: '/wrong', label: '错题本', icon: 'alert' },
  { to: '/progress', label: '学习统计', icon: 'chart' },
  { to: '/settings', label: '设置', icon: 'settings' },
];

const MOBILE_NAV: NavItem[] = [
  { to: '/', label: '首页', icon: 'home', end: true },
  { to: '/vocabulary', label: '单词', icon: 'book' },
  { to: '/practice', label: '刷题', icon: 'pencil' },
  { to: '/wrong', label: '错题', icon: 'alert' },
  { to: '/settings', label: '我的', icon: 'user' },
];

function isActive(pathname: string, item: NavItem): boolean {
  if (item.end) return pathname === item.to;
  return pathname === item.to || pathname.startsWith(`${item.to}/`);
}

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link to="/" className="flex items-center gap-2.5" aria-label="返回首页">
      <span className="flex h-9 w-9 items-center justify-center rounded-[11px] bg-primary text-[18px] font-bold leading-none text-white shadow-[0_8px_18px_-12px_var(--primary)]">
        E
      </span>
      <span className="leading-tight">
        <span className={`block ${compact ? 'text-[14px]' : 'text-[15px]'} font-semibold tracking-[-0.01em] text-ink`}>专升本英语</span>
        <span className="block text-[10.5px] tracking-[0.04em] text-ink-3">广东 · 2027 备考</span>
      </span>
    </Link>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { resolved, toggle } = useTheme();
  const toggleTheme = () => {
    toggle();
    void saveAppSettings({ theme: resolved === 'dark' ? 'light' : 'dark' }).catch(() => undefined);
  };
  const location = useLocation();
  const { data } = useApi<DashboardData>('/api/dashboard');
  const daysToExam = data?.daysToExam ?? Math.max(0, daysBetween(dayKey(), '2027-03-28'));
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [location.pathname, location.search]);

  const bare = location.pathname.startsWith('/practice') || location.pathname.startsWith('/vocabulary');

  return (
    <div className="app-shell">
      <aside className="app-sidebar fixed inset-y-0 left-0 z-30 hidden w-[236px] flex-col px-4 py-6 md:flex">
        <div className="px-1"><Brand /></div>

        <nav className="mt-8 flex flex-col gap-0.5" aria-label="主导航">
          {NAV.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive: active }) => `nav-link ${active ? 'active' : ''}`}>
              {({ isActive: active }) => (
                <>
                  <Icon name={item.icon} size={18} className={active ? '' : 'text-ink-3'} />
                  <span>{item.label}</span>
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="mt-auto space-y-4">
          <div className="rounded-2xl border border-line bg-surface-2 p-4">
            <div className="flex items-center justify-between text-[12px] text-ink-2">
              <span>距离考试</span>
              <span className="flex items-center gap-1 font-semibold text-primary">
                <Icon name="clock" size={13} /> {daysToExam} 天
              </span>
            </div>
            <div className="mt-3 flex items-center justify-between text-[12px] text-ink-2">
              <span>连续学习</span>
              <span className="flex items-center gap-1 font-medium text-ink">
                <Icon name="flame" size={13} className="text-amber" /> {data?.stats.streakDays ?? 0} 天
              </span>
            </div>
            <div className="mt-2 flex items-center justify-between text-[12px] text-ink-2">
              <span>待复习</span>
              <span className="flex items-center gap-1 font-medium text-ink">
                <Icon name="alert" size={13} className="text-rose" /> {data?.stats.dueWrong ?? 0} 道
              </span>
            </div>
          </div>
          <div className="flex items-center justify-between px-1">
            <span className="flex items-center gap-1.5 text-[11px] text-ink-3">
              <span className={`h-1.5 w-1.5 rounded-full ${online ? 'bg-green' : 'bg-amber'}`} />
              {online ? '已联网' : '已离线，可继续学习'}
            </span>
            <button
              type="button"
              className="btn btn-ghost btn-sm px-2"
              onClick={toggleTheme}
              title={resolved === 'dark' ? '切换到浅色' : '切换到深色'}
              aria-label="切换主题"
            >
              <Icon name={resolved === 'dark' ? 'sun' : 'moon'} size={16} />
            </button>
          </div>
          <div className="px-1 text-[10.5px] leading-tight text-ink-3">
            {IS_OFFLINE ? '离线版 · 数据保存在本机' : '数据保存在本机'}
          </div>
        </div>
      </aside>

      <div className="app-content md:pl-[236px]">
        {!bare ? (
          <header className="app-mobile-header sticky top-0 z-30 flex items-center justify-between border-b border-line bg-surface px-4 py-3 md:hidden">
            <Brand compact />
            <div className="flex items-center gap-1">
              <button type="button" className="btn btn-ghost btn-sm px-2" onClick={toggleTheme} aria-label="切换主题">
                <Icon name={resolved === 'dark' ? 'sun' : 'moon'} size={17} />
              </button>
              <Link to="/settings" className="btn btn-ghost btn-sm px-2" aria-label="设置">
                <Icon name="settings" size={18} />
              </Link>
            </div>
          </header>
        ) : null}

        <main className="app-main">
          {children}
        </main>
      </div>

      <nav className="bottom-nav safe-bottom fixed bottom-0 left-0 right-0 z-40 md:hidden" aria-label="底部导航">
        <div className="grid grid-cols-5 px-2 pt-1.5">
          {MOBILE_NAV.map((item) => {
            const active = isActive(location.pathname, item);
            return (
              <NavLink key={item.to} to={item.to} end={item.end} className={`bottom-nav-item ${active ? 'active' : ''}`}>
                <span className="bottom-nav-icon"><Icon name={item.icon} size={20} /></span>
                {item.label}
              </NavLink>
            );
          })}
        </div>
      </nav>

      <UpdateBanner />
    </div>
  );
}
