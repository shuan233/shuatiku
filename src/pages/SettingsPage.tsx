import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import qrcode from 'qrcode-generator';
import type { BackupInfo, NetworkInfo, SettingsPublic } from '../../shared/types.ts';
import { Icon } from '../components/icons.tsx';
import {
  Chip, ErrorState, Modal, PageHeader, SectionHead, Skeleton,
} from '../components/ui.tsx';
import { apiGet, apiPost, apiPut } from '../lib/api.ts';
import { toast } from '../lib/toast.ts';
import { useApi, useDocumentTitle } from '../lib/useApi.ts';
import { useTheme } from '../lib/theme.ts';
import { IS_OFFLINE } from '../lib/env.ts';
import { formatMinutes, formatWhen } from '../lib/format.ts';

function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${checked ? 'bg-accent' : 'bg-line-strong'}`}
    >
      <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${checked ? 'left-[18px]' : 'left-0.5'}`} />
    </button>
  );
}

export function SettingsPage() {
  useDocumentTitle('设置与数据备份');
  const settingsApi = useApi<SettingsPublic>('/api/settings');
  const backupApi = useApi<BackupInfo>('/api/backup/info');
  const networkApi = useApi<NetworkInfo>(IS_OFFLINE ? null : '/api/network');
  const { theme, toggle } = useTheme();
  const fileRef = useRef<HTMLInputElement>(null);
  const location = useLocation();

  const [examDate, setExamDate] = useState('2027-03-28');
  const [dailyNewKps, setDailyNewKps] = useState(4);
  const [aiBase, setAiBase] = useState('');
  const [aiModel, setAiModel] = useState('');
  const [aiKey, setAiKey] = useState('');
  const [aiEnabled, setAiEnabled] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [importSummary, setImportSummary] = useState<string | null>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetText, setResetText] = useState('');
  const [snapshotInfo, setSnapshotInfo] = useState<string | null>(null);
  const network = networkApi.data;
  const primaryUrl = network?.primaryUrl ?? null;

  const qrSvg = useMemo(() => {
    if (!primaryUrl) return '';
    try {
      const qr = qrcode(0, 'M');
      qr.addData(primaryUrl);
      qr.make();
      return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
    } catch {
      return '';
    }
  }, [primaryUrl]);

  useEffect(() => {
    if (!settingsApi.data) return;
    setExamDate(settingsApi.data.examDate);
    setDailyNewKps(settingsApi.data.dailyNewKps);
    setAiBase(settingsApi.data.ai.baseUrl);
    setAiModel(settingsApi.data.ai.model);
    setAiEnabled(settingsApi.data.ai.enabled);
    setAiKey('');
  }, [settingsApi.data]);

  useEffect(() => {
    if (location.hash !== '#mobile') return;
    const timer = window.setTimeout(() => {
      document.getElementById('mobile-access')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 120);
    return () => window.clearTimeout(timer);
  }, [location.hash]);

  async function copyUrl(url: string): Promise<void> {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(url);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = url;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        textarea.remove();
      }
      toast('访问地址已复制', 'success');
    } catch {
      toast('复制失败，请手动输入地址', 'error');
    }
  }

  if (settingsApi.loading && !settingsApi.data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-16 w-1/2" />
        <Skeleton className="h-48 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }
  if (settingsApi.error || !settingsApi.data) {
    return <ErrorState message={settingsApi.error ?? '设置加载失败'} onRetry={settingsApi.reload} />;
  }
  const settings = settingsApi.data;
  const info = backupApi.data;

  async function saveSettings(extraAi?: Record<string, unknown>): Promise<void> {
    setSaving(true);
    try {
      await apiPut<SettingsPublic>('/api/settings', {
        examDate,
        dailyNewKps,
        ai: {
          baseUrl: aiBase,
          model: aiModel,
          enabled: aiEnabled,
          ...(aiKey.trim() ? { apiKey: aiKey.trim() } : {}),
          ...(extraAi ?? {}),
        },
      });
      setAiKey('');
      toast('设置已保存', 'success');
      settingsApi.reload();
      backupApi.reload();
    } catch (e) {
      toast(e instanceof Error ? e.message : '保存失败', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function testAi(): Promise<void> {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await apiPost<{ ok: boolean; model: string; latencyMs: number; reply: string }>('/api/ai/test');
      setTestResult(`连接成功 · ${res.model} · ${res.latencyMs}ms · 返回「${res.reply.slice(0, 40)}」`);
      toast('AI 连接正常', 'success');
    } catch (e) {
      setTestResult(e instanceof Error ? e.message : '连接失败');
      toast('AI 连接失败', 'error');
    } finally {
      setTesting(false);
    }
  }

  async function clearAiKey(): Promise<void> {
    setSaving(true);
    try {
      await apiPut('/api/settings', { ai: { baseUrl: aiBase, model: aiModel, enabled: false, apiKey: '' } });
      setAiEnabled(false);
      toast('已清除 API Key 并关闭 AI', 'success');
      settingsApi.reload();
    } catch (e) {
      toast(e instanceof Error ? e.message : '操作失败', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function exportBackup(): Promise<void> {
    try {
      const data = await apiGet<unknown>('/api/backup/export-json');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `gd-english-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 2000);
      toast('备份文件已开始下载', 'success');
      window.setTimeout(() => backupApi.reload(), 800);
    } catch (e) {
      toast(e instanceof Error ? e.message : '导出失败', 'error');
    }
  }

  async function snapshot(): Promise<void> {
    try {
      const res = await apiPost<{ ok: boolean; file: string }>('/api/backup/snapshot');
      setSnapshotInfo(`已保存服务端备份 ${res.file}`);
      toast('已生成服务端备份', 'success');
      backupApi.reload();
    } catch (e) {
      toast(e instanceof Error ? e.message : '备份失败', 'error');
    }
  }

  async function importFile(file: File): Promise<void> {
    setImporting(true);
    setImportSummary(null);
    try {
      const text = await file.text();
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        throw new Error('文件不是合法 JSON');
      }
      const res = await apiPost<{ ok: boolean; imported: Record<string, number>; skipped: number; errors?: string[] }>('/api/backup/import', { backup: parsed });
      const summary = Object.entries(res.imported).map(([k, v]) => `${k} ${v}`).join('，');
      setImportSummary(`导入完成：${summary}${res.skipped ? `；跳过 ${res.skipped} 条无效记录` : ''}`);
      toast('学习数据已恢复', 'success');
      settingsApi.reload();
      backupApi.reload();
    } catch (e) {
      const message = e instanceof Error ? e.message : '导入失败';
      setImportSummary(`导入失败：${message}`);
      toast('导入失败，请检查备份文件', 'error');
    } finally {
      setImporting(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  async function resetProgress(): Promise<void> {
    if (resetText !== 'RESET') return;
    try {
      await apiPost('/api/progress/reset', { confirm: 'RESET' });
      toast(IS_OFFLINE ? '学习记录已清空' : '学习记录已清空（已自动生成一份备份）', 'success');
      setResetOpen(false);
      setResetText('');
      settingsApi.reload();
      backupApi.reload();
    } catch (e) {
      toast(e instanceof Error ? e.message : '清空失败', 'error');
    }
  }

  return (
    <div className="page-enter">
      <PageHeader
        eyebrow="设置与数据"
        title="配置学习节奏与数据安全"
        desc={IS_OFFLINE
          ? '离线版：课程与题库已打包在页面里，学习数据保存在这台手机的浏览器中，断网也能使用。'
          : '学习数据保存在本机 SQLite 数据库，刷新或关闭浏览器都不会丢失。AI 为可选能力，不配置也能正常学习和刷题。'}
      />

      {IS_OFFLINE ? (
        <section className="card-achievement mb-4 p-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="eyebrow">离线版</span>
            <Chip tone="green">已启用</Chip>
          </div>
          <h2 className="mt-1 text-[17px] font-semibold text-ink">课程与题库已经打包在这台手机里</h2>
          <p className="mt-1.5 max-w-2xl text-[12.5px] leading-relaxed text-ink-2">
            断网也能学习，数据保存在浏览器本地（IndexedDB）。清理浏览器数据或卸载应用会丢失学习记录，建议定期在下方导出 JSON 备份。
          </p>
          <div className="mt-3 grid gap-1.5 text-[11.5px] text-ink-3 sm:grid-cols-2">
            <span>① Android Chrome：菜单 → 添加到主屏幕</span>
            <span>② iPhone Safari：分享 → 添加到主屏幕</span>
            <span>③ 从主屏幕图标打开，断网可用</span>
            <span>④ 换手机前先导出 JSON 备份</span>
          </div>
        </section>
      ) : (
      <section id="mobile-access" className="card-soft mb-4 scroll-mt-24 p-5">
        <div className="flex flex-col gap-5 md:flex-row md:items-center">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="eyebrow">手机访问</span>
              <Chip tone={primaryUrl ? 'green' : 'amber'}>{primaryUrl ? '局域网已就绪' : '未检测到局域网'}</Chip>
              <button type="button" className="btn btn-ghost btn-sm px-2" onClick={networkApi.reload} title="重新检测网络">
                <Icon name="refresh" size={12} />
              </button>
            </div>
            <h2 className="mt-1 text-[17px] font-semibold text-ink">扫码在手机上继续学</h2>
            <p className="mt-1.5 max-w-xl text-[12.5px] leading-relaxed text-ink-2">
              手机和电脑连接同一个 Wi-Fi，用相机扫描二维码，或直接在手机浏览器输入下面的地址。
              学习数据仍然保存在这台电脑上，手机只是访问端，两边看到的是同一份进度。
            </p>
            {primaryUrl ? (
              <>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <code className="min-w-0 break-all rounded-lg border border-line bg-surface-2 px-3 py-2 font-mono text-[13px] text-ink">
                    {primaryUrl}
                  </code>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => copyUrl(primaryUrl)}>
                    <Icon name="note" size={13} /> 复制地址
                  </button>
                </div>
                {network && network.urls.length > 1 ? (
                  <div className="mt-2 text-[11px] text-ink-3">
                    其他网卡：{network.urls.slice(1).map((item) => item.url).join('、')}
                  </div>
                ) : null}
                <div className="mt-3 grid gap-1.5 text-[11.5px] text-ink-3 sm:grid-cols-2">
                  <span>① 手机和电脑连同一个 Wi-Fi</span>
                  <span>② 相机扫码，或在浏览器输入地址</span>
                  <span>③ 打不开时关闭电脑上的 VPN / 代理</span>
                  <span>④ 仍不行可让电脑连手机热点再扫码</span>
                </div>
              </>
            ) : (
              <div className="mt-3 text-[12px] text-ink-2">
                没有检测到局域网 IP。请先让电脑连上 Wi-Fi 或路由器，再点右上角刷新。
              </div>
            )}
          </div>
          {qrSvg ? (
            <div className="flex shrink-0 flex-col items-center gap-2 self-center">
              <div className="qr-box w-[132px]" dangerouslySetInnerHTML={{ __html: qrSvg }} />
              <span className="text-[10.5px] text-ink-3">手机扫码打开</span>
            </div>
          ) : null}
        </div>
      </section>
      )}

      <div className="grid gap-4 xl:grid-cols-[1.15fr_1fr]">
        <div className="space-y-4">
          <section className="card p-5">
            <SectionHead eyebrow="学习设置" title="考试日期与每日节奏" />
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="exam-date">预计考试日期</label>
                <input id="exam-date" type="date" className="field" value={examDate} onChange={(e) => setExamDate(e.target.value)} />
                <div className="mt-1 text-[10.5px] text-ink-3">默认 2027-03-28，仅用于倒计时</div>
              </div>
              <div>
                <label className="label" htmlFor="new-kps">每天新知识点数量</label>
                <select id="new-kps" className="field" value={dailyNewKps} onChange={(e) => setDailyNewKps(Number(e.target.value))}>
                  {[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n} 个 / 天</option>)}
                </select>
                <div className="mt-1 text-[10.5px] text-ink-3">建议 3-4 个，配合专项练习更稳</div>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-3 text-[11.5px] text-ink-3">
              <span>开始备考：{settings.startDate}</span>
              <span>每日时长：{formatMinutes(Object.values(settings.dailyMinutes).reduce((a, b) => a + b, 0))}</span>
              <Link to="/plan" className="text-accent hover:underline">去调整学习时间</Link>
            </div>
            <button type="button" className="btn btn-primary btn-sm mt-4" onClick={() => saveSettings()} disabled={saving}>
              {saving ? '保存中…' : '保存学习设置'}
            </button>
          </section>

          {!IS_OFFLINE ? (
          <section className="card p-5">
            <SectionHead
              eyebrow="AI 接口（可选）"
              title="OpenAI 兼容接口"
              action={<Chip tone={settings.ai.hasKey ? 'green' : 'muted'}>{settings.ai.hasKey ? '已配置 Key' : '未配置'}</Chip>}
            />
            <p className="mt-2 text-[12px] leading-relaxed text-ink-3">
              支持 DeepSeek、Qwen、GLM 等 OpenAI 兼容服务。API Key 只保存在本机服务端数据库，不会出现在前端代码或备份文件中。
            </p>
            <div className="mt-4 space-y-3">
              <div>
                <label className="label" htmlFor="ai-base">API Base URL</label>
                <input id="ai-base" className="field" value={aiBase} onChange={(e) => setAiBase(e.target.value)} placeholder="https://api.deepseek.com/v1" />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="label" htmlFor="ai-model">模型名</label>
                  <input id="ai-model" className="field" value={aiModel} onChange={(e) => setAiModel(e.target.value)} placeholder="deepseek-chat" />
                </div>
                <div>
                  <label className="label" htmlFor="ai-key">API Key</label>
                  <input
                    id="ai-key"
                    type="password"
                    className="field"
                    value={aiKey}
                    onChange={(e) => setAiKey(e.target.value)}
                    placeholder={settings.ai.hasKey ? '已保存，留空表示不修改' : 'sk-…'}
                    autoComplete="off"
                  />
                </div>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-line bg-surface-2 px-3 py-2.5">
                <div>
                  <div className="text-[12.5px] text-ink">启用 AI 讲解</div>
                  <div className="text-[10.5px] text-ink-3">关闭时课程、刷题、错题复习完全不受影响</div>
                </div>
                <Switch checked={aiEnabled} onChange={setAiEnabled} label="启用 AI 讲解" />
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn btn-primary btn-sm" onClick={() => saveSettings()} disabled={saving}>保存 AI 设置</button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={testAi} disabled={testing}>
                  {testing ? '测试中…' : '测试连接'}
                </button>
                {settings.ai.hasKey ? (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={clearAiKey}>清除已保存 Key</button>
                ) : null}
              </div>
              {testResult ? (
                <div className={`rounded-lg border px-3 py-2 text-[11.5px] ${testResult.startsWith('连接成功') ? 'border-green/30 bg-green-soft/60 text-green' : 'border-rose/30 bg-rose-soft/60 text-rose'}`}>
                  {testResult}
                </div>
              ) : null}
            </div>
          </section>
          ) : null}

          <section className="card p-5">
            <SectionHead eyebrow="外观" title="浅色 / 深色" desc="默认跟随系统，切换后会记住选择。" />
            <div className="mt-3 flex items-center justify-between rounded-lg border border-line bg-surface-2 px-3 py-2.5">
              <div className="flex items-center gap-2 text-[12.5px] text-ink">
                <Icon name={theme === 'dark' ? 'moon' : 'sun'} size={15} />
                当前：{theme === 'dark' ? '深色模式' : '浅色模式'}
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={toggle}>切换主题</button>
            </div>
          </section>
        </div>

        <div className="space-y-4">
          <section className="card p-5">
            <SectionHead
              eyebrow="数据备份"
              title="导出、恢复与清空"
              desc={IS_OFFLINE ? '离线版数据存在手机浏览器里，换手机或清理浏览器前请先导出 JSON。' : undefined}
            />
            <div className="mt-4 grid grid-cols-2 gap-3">
              {[
                { label: '答题记录', value: info?.counts.attempts ?? 0 },
                { label: '错题记录', value: info?.counts.wrong ?? 0 },
                { label: '复习记录', value: info?.counts.reviews ?? 0 },
                { label: '题库', value: info?.counts.questions ?? settings.data.questions },
              ].map((item) => (
                <div key={item.label} className="rounded-lg bg-surface-2 px-3 py-2">
                  <div className="text-[10.5px] text-ink-3">{item.label}</div>
                  <div className="stat-num mt-0.5 text-[17px] font-semibold text-ink">{item.value}</div>
                </div>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className="btn btn-primary btn-sm" onClick={exportBackup}>
                <Icon name="download" size={13} /> 导出 JSON
              </button>
              {!IS_OFFLINE ? (
                <button type="button" className="btn btn-secondary btn-sm" onClick={snapshot}>
                  <Icon name="refresh" size={13} /> 立即备份
                </button>
              ) : null}
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => fileRef.current?.click()} disabled={importing}>
                <Icon name="upload" size={13} /> {importing ? '导入中…' : '导入 JSON'}
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={(e) => { const file = e.target.files?.[0]; if (file) importFile(file); }}
              />
            </div>
            {importSummary ? (
              <div className={`mt-3 rounded-lg border px-3 py-2 text-[11.5px] ${importSummary.startsWith('导入完成') ? 'border-green/30 bg-green-soft/60 text-green' : 'border-rose/30 bg-rose-soft/60 text-rose'}`}>
                {importSummary}
              </div>
            ) : null}
            {snapshotInfo ? <div className="mt-2 text-[11px] text-ink-3">{snapshotInfo}</div> : null}

            <div className="mt-4 space-y-1.5 rounded-lg border border-line bg-surface-2 px-3 py-2.5 text-[11px] text-ink-3">
              <div className="flex justify-between gap-3"><span>数据库</span><span className="truncate text-right text-ink-2" title={settings.data.dbPath}>{settings.data.dbPath}</span></div>
              {!IS_OFFLINE ? (
                <>
                  <div className="flex justify-between"><span>最近备份</span><span className="text-ink-2">{info?.lastBackup ? formatWhen(info.lastBackup) : '还没有'}</span></div>
                  <div className="flex justify-between"><span>服务端备份数量</span><span className="tabular-nums text-ink-2">{info?.backups.length ?? 0}</span></div>
                </>
              ) : (
                <div className="flex justify-between"><span>存储位置</span><span className="text-ink-2">这台手机浏览器</span></div>
              )}
            </div>

            {!IS_OFFLINE && info?.backups.length ? (
              <div className="mt-3 max-h-32 space-y-1 overflow-y-auto">
                {info.backups.slice(0, 8).map((file) => (
                  <div key={file.file} className="flex items-center justify-between rounded-md px-1 py-1 text-[10.5px] text-ink-3">
                    <span className="truncate">{file.file}</span>
                    <span className="shrink-0 tabular-nums">{Math.round(file.size / 1024)} KB</span>
                  </div>
                ))}
              </div>
            ) : null}

            <button
              type="button"
              className="btn btn-danger btn-sm mt-4 w-full"
              onClick={() => setResetOpen(true)}
            >
              <Icon name="trash" size={13} /> 清空全部学习记录
            </button>
            <div className="mt-2 text-[10.5px] text-ink-3">
              {IS_OFFLINE ? '清空前请先导出 JSON 备份；题库与设置不会被删除。' : '清空前会自动在服务端生成一份备份；题库与设置不会被删除。'}
            </div>
          </section>

          <section className="card p-5">
            <SectionHead eyebrow="关于" title="V1.0 数据说明" />
            <div className="mt-3 space-y-2 text-[11.5px] leading-relaxed text-ink-2">
              <div className="flex justify-between"><span className="text-ink-3">知识点</span><span>{settings.data.kps} 个</span></div>
              <div className="flex justify-between"><span className="text-ink-3">章节</span><span>{settings.data.chapters} 章</span></div>
              <div className="flex justify-between"><span className="text-ink-3">题库</span><span>{settings.data.questions} 道单选</span></div>
              <div className="flex justify-between"><span className="text-ink-3">掌握度算法</span><span>正确率 + 作答次数 + 题目覆盖 + 学习天数</span></div>
              <div className="flex justify-between"><span className="text-ink-3">复习间隔</span><span>1 / 3 / 7 / 14 / 30 天</span></div>
            </div>
            <div className="mt-3 rounded-lg border border-dashed border-line px-3 py-2 text-[10.5px] leading-relaxed text-ink-3">
              题库均为自编练习题，按广东专升本英语语法考点组织，不包含来源不明的「真题原文」。
              {IS_OFFLINE ? '离线版学习数据只保存在这台手机的浏览器中。' : '学习数据只保存在本机。'}
            </div>
          </section>
        </div>
      </div>

      <Modal
        open={resetOpen}
        title="清空全部学习记录"
        onClose={() => { setResetOpen(false); setResetText(''); }}
        footer={(
          <>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setResetOpen(false); setResetText(''); }}>取消</button>
            <button type="button" className="btn btn-danger btn-sm" onClick={resetProgress} disabled={resetText !== 'RESET'}>确认清空</button>
          </>
        )}
      >
        <div className="space-y-3">
          <p>
            这会删除答题记录、错题本、复习计划、收藏与统计。
            {IS_OFFLINE ? '离线版不会自动生成文件备份，请先导出 JSON 再操作。' : '系统会先自动做一次备份。建议先导出 JSON 再操作。'}
          </p>
          <p className="text-[12px] text-ink-2">请输入 <b>RESET</b> 确认：</p>
          <input className="field" value={resetText} onChange={(e) => setResetText(e.target.value)} placeholder="RESET" />
        </div>
      </Modal>
    </div>
  );
}
