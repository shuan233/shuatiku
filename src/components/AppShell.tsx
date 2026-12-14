import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { daysBetween, dayKey } from '../../shared/domain.ts';
import type { DashboardData } from '../../shared/types.ts';
import { Icon, type IconName } from './icons.tsx';
import { useApi } from '../lib/useApi.ts';
import { useTheme } from '../lib/theme.ts';
import { IS_OFFLINE } from '../lib/env.ts';
import { Modal, Progress, Ring } from './ui.tsx';
import { OfflineNotice } from './OfflineNotice.tsx';

interface NavItem {
  to: string;
  label: string;
  icon: IconName;
  end?: boolean;
}

const NAV: NavItem[] = [
  { to: '/', label: '学习首页', icon: 'home', end: true },
  { to: '/course', label: '课程目录', icon: 'book' },
  { to: '/practice', label: '刷题训练', icon: 'pencil' },
  { to: '/wrong', label: '错题本', icon: 'alert' },
  { to: '/progress', label: '学习进度', icon: 'chart' },
  { to: '/plan', label: '每日计划', icon: 'calendar' },
  { to: '/settings', label: '设置与备份', icon: 'settings' },
];

const MOBILE_NAV = NAV.filter((item) => ['/', '/course', '/practice', '/wrong', '/progress'].includes(item.to));

function isActive(pathname: string, item: NavItem): boolean {
  if (item.end) return pathname === item.to;
  return pathname === item.to || pathname.startsWith(`${item.to}/`);
}

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className="relative flex h-9 w-9 items-center justify-center rounded-[11px] bg-[linear-gradient(135deg,#24234a_0%,#625bff_58%,#8b5cf6_100%)] shadow-[0_10px_24px_-12px_rgba(98,91,255,.9)]">
        <span className="text-[17px] font-semibold leading-none text-white">E</span>
        <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-[#65b9ff] shadow-[0_0_8px_#65b9ff]" />
      </div>
      <div className="leading-tight">
        <div className={`${compact ? 'text-[13.5px]' : 'text-[14.5px]'} font-semibold tracking-[-0.01em] text-ink`}>专升本英语</div>
        <div className="text-[10px] tracking-[0.04em] text-ink-3">
          {IS_OFFLINE ? '离线版 · 2027 备考' : '广东 · 2027 备考'}
        </div>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { theme, toggle } = useTheme();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const { data } = useApi<DashboardData>('/api/dashboard');
  const daysToExam = data?.daysToExam ?? Math.max(0, daysBetween(dayKey(), '2027-03-28'));

  useEffect(() => {
    setMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [location.pathname, location.search]);

  return (
    <div className="app-shell min-h-screen">
      {/* Desktop floating glass rail */}
      <aside className="glass fixed bottom-4 left-4 top-4 z-30 hidden w-[236px] flex-col rounded-[28px] px-4 py-5 md:flex">
        <div className="px-1"><Brand /></div>

        <nav className="mt-7 flex flex-col gap-0.5" aria-label="主导航">
          {NAV.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive: active }) => `nav-link ${active ? 'active' : ''}`}>
              {({ isActive: active }) => (
                <>
                  <Icon name={item.icon} size={17} className={active ? '' : 'text-ink-3'} />
                  <span>{item.label}</span>
                  <span className="nav-dot" />
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="mt-auto space-y-3">
          <div className="rounded-[20px] border border-line bg-surface-2/70 p-3.5">
            <div className="flex items-center justify-between text-[10.5px] text-ink-3">
              <span>距考试</span>
              <span className="flex items-center gap-1 font-medium text-amber">
                <Icon name="clock" size={11} /> {daysToExam} 天
              </span>
            </div>
            <div className="mt-3 flex items-center gap-3">
              <Ring
                value={data?.stats.courseProgress ?? 0}
                size={48}
                stroke={4}
                gradient
                track="var(--surface-3)"
                label={`${data?.stats.courseProgress ?? 0}%`}
              />
              <div className="min-w-0">
                <div className="text-[11px] text-ink-3">课程完成</div>
                <div className="mt-0.5 text-[12px] text-ink">
                  {data?.stats.masteredKps ?? 0} 个知识点已掌握
                </div>
                <Progress value={data?.stats.courseProgress ?? 0} className="mt-1.5" />
              </div>
            </div>
            <div className="mt-3 flex items-center gap-3 border-t border-line pt-2.5 text-[10.5px] text-ink-3">
              <span className="flex items-center gap-1">
                <Icon name="flame" size={11} className="text-amber" /> {data?.stats.streakDays ?? 0} 天连续
              </span>
              <span className="flex items-center gap-1">
                <Icon name="alert" size={11} className="text-rose" /> {data?.stats.dueWrong ?? 0} 道待复习
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between px-1">
            {IS_OFFLINE ? (
              <span className="flex items-center gap-1.5 text-[10.5px] text-ink-3">
                <Icon name="phone" size={11} /> 手机离线版
              </span>
            ) : (
              <Link
                to="/settings#mobile"
                className="flex items-center gap-1.5 text-[10.5px] text-ink-3 transition-colors hover:text-ink"
              >
                <Icon name="phone" size={11} /> 手机访问
              </Link>
            )}
            <button
              type="button"
              className="btn btn-ghost btn-sm px-2"
              onClick={toggle}
              title={theme === 'dark' ? '切换到浅色' : '切换到深色'}
            >
              <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={15} />
            </button>
          </div>
          <div className="px-1 text-[9.5px] leading-tight text-ink-3">
            {IS_OFFLINE ? '数据保存在手机浏览器' : '数据保存在本机 SQLite'}
          </div>
        </div>
      </aside>

      <div className="md:pl-[268px]">
        {/* Mobile floating glass header */}
        <header className="glass sticky top-3 z-30 mx-3 mt-3 flex items-center justify-between rounded-[20px] px-3.5 py-2.5 md:hidden">
          <Brand compact />
          <div className="flex items-center gap-1">
            <button type="button" className="btn btn-ghost btn-sm px-2" onClick={toggle} aria-label="切换主题">
              <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={16} />
            </button>
            <button type="button" className="btn btn-ghost btn-sm px-2" onClick={() => setMenuOpen(true)} aria-label="打开菜单">
              <Icon name="menu" size={18} />
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1220px] px-4 pb-28 pt-5 md:px-8 md:pb-16 md:pt-8">
          <OfflineNotice />
          {children}
        </main>
      </div>

      {/* Mobile floating glass bottom nav */}
      <nav className="glass bottom-nav safe-bottom fixed bottom-3 left-3 right-3 z-30 rounded-[24px] px-1.5 pb-1 pt-1.5 md:hidden" aria-label="底部导航">
        <div className="grid grid-cols-5">
          {MOBILE_NAV.map((item) => {
            const active = isActive(location.pathname, item);
            return (
              <NavLink key={item.to} to={item.to} end={item.end} className={`mobile-nav-item ${active ? 'active' : ''}`}>
                <span className="mobile-nav-icon"><Icon name={item.icon} size={19} /></span>
                {item.label.replace('学习', '').replace('训练', '')}
              </NavLink>
            );
          })}
        </div>
      </nav>

      <Modal open={menuOpen} title="全部功能" onClose={() => setMenuOpen(false)} width={380}>
        <div className="grid gap-1">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setMenuOpen(false)}
              className={({ isActive: active }) => `nav-link ${active ? 'active' : ''}`}
            >
              <Icon name={item.icon} size={17} />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </div>
      </Modal>
    </div>
  );
}
