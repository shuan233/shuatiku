import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { SettingsPublic } from '../../shared/types.ts';
import { dayKey } from '../../shared/domain.ts';
import { Icon } from '../components/icons.tsx';
import { Chip, Modal, PageHeader, Progress, SectionHead } from '../components/ui.tsx';
import { apiPut } from '../lib/api.ts';
import { toast } from '../lib/toast.ts';
import { useApi, useDocumentTitle } from '../lib/useApi.ts';
import { useTheme, type Theme } from '../lib/theme.ts';
import { useInstallState, promptInstall } from '../lib/install.ts';
import { checkForUpdate, usePwaState } from '../lib/pwa.ts';
import { useOnlineStatus } from '../lib/useStudyDb.ts';
import { useAppSettings, useDailyState, useDbMeta } from '../lib/useStudyDb.ts';
import { QUESTION_COUNT, VOCABULARY_COUNT } from '../lib/contentBank.ts';
import {
  buildAppBackup,
  clearLearningData,
  downloadJsonFile,
  getAppSettings,
  getStorageEstimate,
  importAppBackup,
  importLegacyBackup,
  requestPersistentStorage,
  saveAppSettings,
  validateAppBackup,
} from '../lib/db.ts';
import { APP_VERSION, SHORTCUT_FILE } from '../lib/version.ts';

interface PendingImport {
  kind: 'shuatiku' | 'legacy';
  raw: unknown;
  name: string;
  summary: Record<string, number>;
}

function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${checked ? 'bg-primary' : 'bg-line-strong'}`}
    >
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${checked ? 'left-[22px]' : 'left-0.5'}`} />
    </button>
  );
}

function formatBytes(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes)) return '浏览器未提供';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function goalOptions(values: number[], current: number): number[] {
  return Array.from(new Set([...values, current])).filter((value) => value > 0).sort((a, b) => a - b);
}

export function SettingsPage() {
  useDocumentTitle('设置');
  const settingsApi = useApi<SettingsPublic>('/api/settings');
  const { theme, setTheme } = useTheme();
  const install = useInstallState();
  const pwa = usePwaState();
  const online = useOnlineStatus();
  const appSettings = useAppSettings();
  const daily = useDailyState();
  const meta = useDbMeta();
  const fileRef = useRef<HTMLInputElement>(null);

  const [examDate, setExamDate] = useState('2027-03-28');
  const [dailyNewKps, setDailyNewKps] = useState(4);
  const [savingApi, setSavingApi] = useState(false);
  const [wordGoal, setWordGoal] = useState(35);
  const [questionGoal, setQuestionGoal] = useState(20);
  const [vocabMode, setVocabMode] = useState<'cognition' | 'memory'>('cognition');

  const [storage, setStorage] = useState<{ usage: number | null; quota: number | null; persisted: boolean | null } | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [pendingImport, setPendingImport] = useState<PendingImport | null>(null);
  const [importMode, setImportMode] = useState<'merge' | 'overwrite'>('merge');
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importSummary, setImportSummary] = useState<string | null>(null);
  const [clearOpen, setClearOpen] = useState(false);
  const [clearText, setClearText] = useState('');
  const [swReady, setSwReady] = useState(false);
  const [checkingBank, setCheckingBank] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);

  useEffect(() => {
    if (!settingsApi.data) return;
    setExamDate(settingsApi.data.examDate);
    setDailyNewKps(settingsApi.data.dailyNewKps);
  }, [settingsApi.data]);

  useEffect(() => {
    if (!appSettings) return;
    setWordGoal(appSettings.dailyVocabularyGoal);
    setQuestionGoal(appSettings.dailyQuestionGoal);
    setVocabMode(appSettings.defaultVocabularyMode);
  }, [appSettings]);

  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.ready.then((registration) => setSwReady(Boolean(registration.active))).catch(() => undefined);
    }
  }, []);

  async function refreshStorage(): Promise<void> {
    setStorage(await getStorageEstimate());
  }

  useEffect(() => { void refreshStorage(); }, []);

  async function saveApiSettings(): Promise<void> {
    setSavingApi(true);
    try {
      const current = settingsApi.data;
      await apiPut<SettingsPublic>('/api/settings', {
        examDate,
        dailyNewKps,
        ai: current ? { baseUrl: current.ai.baseUrl, model: current.ai.model, enabled: current.ai.enabled } : undefined,
      });
      toast('考试日期与学习节奏已保存', 'success');
      settingsApi.reload();
    } catch (error) {
      toast(error instanceof Error ? error.message : '保存失败', 'error');
    } finally {
      setSavingApi(false);
    }
  }

  async function saveGoal(patch: { dailyVocabularyGoal?: number; dailyQuestionGoal?: number }): Promise<void> {
    try {
      await saveAppSettings(patch);
      toast('每日目标已更新', 'success');
    } catch {
      toast('目标保存失败', 'error');
    }
  }

  async function changeMode(value: 'cognition' | 'memory'): Promise<void> {
    setVocabMode(value);
    try { await saveAppSettings({ defaultVocabularyMode: value }); } catch { /* ignore */ }
  }

  async function changeTheme(value: Theme): Promise<void> {
    setTheme(value);
    try { await saveAppSettings({ theme: value }); } catch { /* ignore */ }
  }

  async function installNow(): Promise<void> {
    const result = await promptInstall();
    if (result === 'accepted') toast('已开始安装', 'success');
    else if (result === 'dismissed') toast('已取消安装', 'info');
    else toast('当前浏览器没有弹出安装提示，请按下方说明手动添加', 'info');
  }

  async function checkBank(): Promise<void> {
    if (!('serviceWorker' in navigator)) {
      toast('当前浏览器不支持离线缓存', 'error');
      return;
    }
    setCheckingBank(true);
    try {
      const registration = await navigator.serviceWorker.ready;
      await registration.update();
      await new Promise((resolve) => window.setTimeout(resolve, 900));
      setSwReady(Boolean(registration.active));
      toast(pwa.offlineReady ? '完整题库已保存在本地，可离线学习' : '已检查离线缓存，请保持联网等待资源准备完成', 'info');
    } catch {
      toast('离线缓存检查失败', 'error');
    } finally {
      setCheckingBank(false);
    }
  }

  async function checkUpdates(): Promise<void> {
    setCheckingUpdate(true);
    try {
      const result = await checkForUpdate();
      if (result === 'update') toast('发现新版本，请点击页面上的更新提示', 'success');
      else if (result === 'latest') toast('当前已经是最新版本', 'success');
      else toast('当前浏览器不支持更新检查', 'info');
    } finally {
      setCheckingUpdate(false);
    }
  }

  function openImportFile(file: File): void {
    void (async () => {
      try {
        const text = await file.text();
        let parsed: unknown;
        try { parsed = JSON.parse(text); } catch { throw new Error('文件不是合法 JSON'); }
        const obj = parsed as Record<string, unknown>;
        if (obj && obj.format === 'shuatiku-backup') {
          const checked = validateAppBackup(parsed);
          if (!checked.ok) throw new Error(checked.error);
          const data = checked.backup.data;
          setPendingImport({
            kind: 'shuatiku',
            raw: parsed,
            name: file.name,
            summary: {
              单词记录: data.vocabulary.length,
              答题历史: data.answerHistory.length,
              错题: data.wrongQuestions.length,
              学习日: data.studySessions.length,
              每日目标: data.dailyGoals.length,
            },
          });
        } else if (obj && obj.format === 'gd-english-backup') {
          const data = (obj.data ?? {}) as Record<string, unknown>;
          const count = (key: string) => Array.isArray(data[key]) ? (data[key] as unknown[]).length : 0;
          setPendingImport({
            kind: 'legacy',
            raw: parsed,
            name: file.name,
            summary: { 答题记录: count('attempts'), 错题记录: count('wrongItems'), 复习记录: count('reviews'), 学习日: count('dailyStats') },
          });
        } else {
          throw new Error('不是支持的专升本英语备份文件');
        }
        setImportMode('merge');
        setImportError(null);
        setImportOpen(true);
      } catch (error) {
        toast(error instanceof Error ? error.message : '导入失败', 'error');
      } finally {
        if (fileRef.current) fileRef.current.value = '';
      }
    })();
  }

  async function confirmImport(): Promise<void> {
    if (!pendingImport) return;
    setImporting(true);
    setImportError(null);
    try {
      const result = pendingImport.kind === 'shuatiku'
        ? await importAppBackup(pendingImport.raw, importMode)
        : await importLegacyBackup(pendingImport.raw, importMode);
      const labels: Record<string, string> = {
        vocabulary: '单词', wrongQuestions: '错题', answerHistory: '答题', studySessions: '学习日',
        dailyGoals: '每日目标', attempts: '答题', wrongItems: '错题', reviews: '复习', dailyStats: '学习日',
      };
      const summary = Object.entries(result.counts).map(([key, value]) => `${labels[key] ?? key} ${value}`).join('，');
      setImportSummary(`导入完成（${importMode === 'merge' ? '合并' : '覆盖'}）：${summary}`);
      toast('学习数据已导入', 'success');
      try {
        const importedSettings = await getAppSettings();
        if (importedSettings?.theme) setTheme(importedSettings.theme);
      } catch { /* ignore */ }
      setImportOpen(false);
      setPendingImport(null);
      settingsApi.reload();
      void refreshStorage();
    } catch (error) {
      const message = error instanceof Error ? error.message : '导入失败';
      setImportError(message);
      toast('导入失败，原数据未改动', 'error');
    } finally {
      setImporting(false);
    }
  }

  async function exportData(): Promise<void> {
    try {
      const backup = await buildAppBackup();
      downloadJsonFile(backup, `shuatiku-backup-${dayKey()}.json`);
      toast('学习数据已导出', 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : '导出失败', 'error');
    }
  }

  async function clearData(): Promise<void> {
    if (clearText !== 'RESET') return;
    try {
      await clearLearningData();
      setClearOpen(false);
      setClearText('');
      toast('本设备上的学习记录已清除', 'success');
      settingsApi.reload();
      void refreshStorage();
    } catch (error) {
      toast(error instanceof Error ? error.message : '清除失败', 'error');
    }
  }

  async function persistStorage(): Promise<void> {
    const result = await requestPersistentStorage();
    await refreshStorage();
    toast(result ? '已申请持久化存储' : '浏览器未授予持久化存储，仍可正常使用，请定期导出备份', 'info');
  }

  const mobile = install.android || install.ios;
  const bankReady = pwa.offlineReady;
  const bankState = bankReady
    ? '完整题库已保存到本地'
    : swReady
      ? '离线资源正在准备 / 已由 Service Worker 接管'
      : '首次联网打开后会自动缓存离线资源';
  const shortcutHref = `${import.meta.env.BASE_URL}${encodeURIComponent(SHORTCUT_FILE)}`;

  return (
    <div className="page-enter">
      <PageHeader
        eyebrow="设置 · 数据与安装"
        title="把学习环境调成自己的节奏"
        desc="每日目标、默认单词模式、安装、离线题库和数据管理都在这里。所有学习记录保存在浏览器 IndexedDB 的 ShuaTiKuDB 中。"
        actions={<Link to="/" className="btn btn-secondary">返回首页</Link>}
      />

      <div className="grid gap-4 xl:grid-cols-[1.05fr_0.95fr]">
        <div className="space-y-4">
          <section className="card p-5">
            <SectionHead eyebrow="学习设置" title="每天学多少，由你决定" />
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="vocab-goal">每日单词目标</label>
                <select
                  id="vocab-goal"
                  className="field"
                  value={wordGoal}
                  onChange={(event) => {
                    const value = Number(event.target.value);
                    setWordGoal(value);
                    void saveGoal({ dailyVocabularyGoal: value });
                  }}
                >
                  {goalOptions([20, 35, 50, 80], wordGoal).map((value) => <option key={value} value={value}>{value} 个 / 天</option>)}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="question-goal">每日刷题目标</label>
                <select
                  id="question-goal"
                  className="field"
                  value={questionGoal}
                  onChange={(event) => {
                    const value = Number(event.target.value);
                    setQuestionGoal(value);
                    void saveGoal({ dailyQuestionGoal: value });
                  }}
                >
                  {goalOptions([10, 20, 30, 50], questionGoal).map((value) => <option key={value} value={value}>{value} 道 / 天</option>)}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="vocab-mode">默认单词学习模式</label>
                <select id="vocab-mode" className="field" value={vocabMode} onChange={(event) => { void changeMode(event.target.value as 'cognition' | 'memory'); }}>
                  <option value="cognition">认知模式 · 先看释义</option>
                  <option value="memory">记忆模式 · 先遮住中文</option>
                </select>
              </div>
              <div>
                <div className="label">今日进度</div>
                <div className="rounded-xl border border-line bg-surface-2 px-3 py-2 text-[13px] text-ink-2">
                  单词 {daily?.vocabularyDone ?? 0}/{wordGoal} · 刷题 {daily?.questionDone ?? 0}/{questionGoal}
                </div>
              </div>
              <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface-2 px-3 py-2.5 sm:col-span-2">
                <div>
                  <div className="text-[14px] font-medium text-ink">默认开启专注阅读模式</div>
                  <div className="mt-0.5 text-[12.5px] text-ink-2">刷题时隐藏侧栏和底部导航，扩大英文区域</div>
                </div>
                <Switch checked={appSettings?.focusMode ?? false} onChange={(value) => { void saveAppSettings({ focusMode: value }); }} label="默认开启专注阅读模式" />
              </div>
              <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface-2 px-3 py-2.5 sm:col-span-2">
                <div>
                  <div className="text-[14px] font-medium text-ink">单词与例句发音</div>
                  <div className="mt-0.5 text-[12.5px] text-ink-2">使用浏览器语音朗读，不可用时会有明确提示</div>
                </div>
                <Switch checked={appSettings?.soundEnabled ?? true} onChange={(value) => { void saveAppSettings({ soundEnabled: value }); }} label="开启发音" />
              </div>
            </div>
          </section>

          <section className="card p-5">
            <SectionHead eyebrow="外观" title="浅色、深色或跟随系统" />
            <div className="mt-4 grid grid-cols-3 gap-2">
              {([
                ['light', '浅色', 'sun'],
                ['dark', '深色', 'moon'],
                ['system', '跟随系统', 'settings'],
              ] as const).map(([value, label, icon]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => { void changeTheme(value); }}
                  className={`flex flex-col items-center gap-2 rounded-2xl border px-3 py-4 text-[13.5px] transition-colors ${
                    theme === value ? 'border-primary bg-primary-soft font-semibold text-primary' : 'border-line bg-surface text-ink-2 hover:border-line-strong'
                  }`}
                >
                  <Icon name={icon} size={19} />
                  {label}
                </button>
              ))}
            </div>
          </section>

          <section className="card p-5">
            <SectionHead eyebrow="考试设置" title="考试日期与每日节奏" action={<Chip tone={settingsApi.error ? 'amber' : 'muted'}>{settingsApi.error ? '服务端设置不可用' : '同步到桌面端设置'}</Chip>} />
            {settingsApi.loading && !settingsApi.data ? (
              <div className="skeleton mt-4 h-20 w-full" />
            ) : (
              <>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="label" htmlFor="exam-date">预计考试日期</label>
                    <input id="exam-date" type="date" className="field" value={examDate} onChange={(event) => setExamDate(event.target.value)} />
                  </div>
                  <div>
                    <label className="label" htmlFor="new-kps">每天新知识点数量</label>
                    <select id="new-kps" className="field" value={dailyNewKps} onChange={(event) => setDailyNewKps(Number(event.target.value))}>
                      {[1, 2, 3, 4, 5, 6].map((value) => <option key={value} value={value}>{value} 个 / 天</option>)}
                    </select>
                  </div>
                </div>
                <button type="button" className="btn btn-secondary btn-sm mt-4" onClick={() => { void saveApiSettings(); }} disabled={savingApi}>
                  {savingApi ? '保存中…' : '保存考试与节奏设置'}
                </button>
                {settingsApi.error ? <div className="mt-2 text-[12.5px] text-ink-3">当前无法读取服务端设置：{settingsApi.error}</div> : null}
              </>
            )}
          </section>
        </div>

        <div className="space-y-4">
          <section className="card p-5">
            <SectionHead eyebrow="安装与更新" title="装到手机或电脑" action={<Chip tone={install.installed ? 'green' : 'muted'}>{install.installed ? '已安装' : `v${APP_VERSION}`}</Chip>} />
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-line bg-surface-2 p-4">
                <div className="flex items-center gap-2 text-[14px] font-semibold text-ink"><Icon name="phone" size={17} /> 手机桌面</div>
                {mobile ? (
                  <>
                    <button type="button" className="btn btn-primary btn-sm mt-3 w-full" onClick={() => { void installNow(); }} disabled={install.installed}>
                      {install.installed ? '已安装到手机' : '安装到手机桌面'}
                    </button>
                    <p className="mt-2 text-[12.5px] leading-relaxed text-ink-2">
                      {install.ios ? 'iPhone 需用 Safari：分享 → 添加到主屏幕。' : 'Android Chrome / Edge：菜单 → 安装应用或添加到主屏幕。'}
                    </p>
                  </>
                ) : (
                  <p className="mt-2 text-[12.5px] leading-relaxed text-ink-2">请在手机浏览器打开本页。Android 用 Chrome/Edge，iPhone 用 Safari 添加到主屏幕。</p>
                )}
              </div>
              <div className="rounded-2xl border border-line bg-surface-2 p-4">
                <div className="flex items-center gap-2 text-[14px] font-semibold text-ink"><Icon name="chart" size={17} /> 电脑桌面</div>
                {!mobile ? (
                  <>
                    <button type="button" className="btn btn-primary btn-sm mt-3 w-full" onClick={() => { void installNow(); }} disabled={install.installed}>
                      {install.installed ? '已安装到电脑' : '安装到电脑'}
                    </button>
                    <p className="mt-2 text-[12.5px] leading-relaxed text-ink-2">Chrome / Edge 菜单 → 安装应用；独立窗口、桌面图标，离线可用。</p>
                  </>
                ) : (
                  <p className="mt-2 text-[12.5px] leading-relaxed text-ink-2">请在电脑 Chrome / Edge 打开本页，使用地址栏或菜单的安装应用。</p>
                )}
              </div>
            </div>
            {!install.canInstall && !install.installed ? (
              <div className="mt-3 rounded-xl border border-dashed border-line px-3 py-2.5 text-[12.5px] leading-relaxed text-ink-2">
                当前浏览器没有弹出安装提示：请用 Chrome / Edge 打开本页，或 iPhone Safari 分享 → 添加到主屏幕。Quark 等浏览器的 PWA 支持不稳定。
              </div>
            ) : null}
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => { void checkUpdates(); }} disabled={checkingUpdate}>
                <Icon name="refresh" size={14} /> {checkingUpdate ? '检查中…' : '检查更新'}
              </button>
              <a href={shortcutHref} download={SHORTCUT_FILE} className="btn btn-ghost btn-sm">
                <Icon name="download" size={14} /> 下载桌面快捷方式
              </a>
            </div>
            <div className="mt-2 text-[12px] leading-relaxed text-ink-3">
              快捷方式只是指向网站的 .url 文件，不是离线应用；离线请通过上面的 PWA 安装。当前版本 v{APP_VERSION}。
            </div>
          </section>

          <section className="card p-5">
            <SectionHead eyebrow="离线题库" title="断网也能继续学" action={<Chip tone={bankReady ? 'green' : 'amber'}>{bankReady ? '已离线可用' : '准备中'}</Chip>} />
            <div className="mt-4 flex flex-wrap items-center gap-2 text-[13px] text-ink-2">
              <span className={`h-1.5 w-1.5 rounded-full ${online ? 'bg-green' : 'bg-amber'}`} />
              {online ? '已联网' : '已离线，可继续学习'}
              <span className="text-ink-3">·</span>
              <span>{QUESTION_COUNT} 道题 · {VOCABULARY_COUNT} 个单词已内置</span>
            </div>
            <div className="mt-3">
              <Progress value={bankReady ? 100 : 0} />
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-ink-2">
                <span>{bankState}</span>
                <span className="tabular-nums">{bankReady ? '100%' : '等待缓存'}</span>
              </div>
            </div>
            <button type="button" className="btn btn-secondary btn-sm mt-4" onClick={() => { void checkBank(); }} disabled={checkingBank}>
              <Icon name="download" size={14} /> {checkingBank ? '检查中…' : '下载 / 检查完整题库'}
            </button>
            <p className="mt-2 text-[12px] leading-relaxed text-ink-3">
              完整题库已随应用打包；首次联网打开并等待 Service Worker 缓存完成后，断网也能学习。缓存不会写入 localStorage。
            </p>
          </section>
        </div>
      </div>

      <section className="card mt-4 p-5 sm:p-6">
        <SectionHead
          eyebrow="数据管理"
          title="导出、导入与本地存储"
          desc="学习记录保存在这台设备的 ShuaTiKuDB（IndexedDB）和旧版 SQLite 数据中；导出文件包含全部记录与设置。"
          action={<Chip tone="primary">ShuaTiKuDB v{meta?.version ?? 1}</Chip>}
        />
        <div className="mt-5 grid gap-5 xl:grid-cols-[1fr_0.9fr]">
          <div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {[
                ['单词记录', meta?.counts.vocabulary ?? 0],
                ['答题历史', meta?.counts.answerHistory ?? 0],
                ['错题记录', meta?.counts.wrongQuestions ?? 0],
                ['学习日', meta?.counts.studySessions ?? 0],
                ['每日目标', meta?.counts.dailyGoals ?? 0],
                ['题库单词', meta?.vocabularyCount ?? VOCABULARY_COUNT],
              ].map(([label, value]) => (
                <div key={label} className="rounded-xl border border-line bg-surface-2 px-3 py-2.5">
                  <div className="text-[12px] text-ink-3">{label}</div>
                  <div className="stat-num mt-1 text-[22px] font-semibold text-ink">{value}</div>
                </div>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" className="btn btn-primary btn-sm" onClick={() => { void exportData(); }}>
                <Icon name="download" size={14} /> 导出学习数据
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => fileRef.current?.click()}>
                <Icon name="upload" size={14} /> 导入学习数据
              </button>
              <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) openImportFile(file); }} />
            </div>
            {importSummary ? <div className="mt-3 rounded-xl border border-green/25 bg-green-soft px-3 py-2 text-[12.5px] text-green">{importSummary}</div> : null}
            <div className="mt-4 rounded-xl border border-line bg-surface-2 px-3.5 py-3 text-[12.5px] leading-relaxed text-ink-2">
              <div className="flex justify-between gap-3"><span>存储使用（浏览器估算）</span><span className="text-ink">{formatBytes(storage?.usage ?? null)}</span></div>
              <div className="mt-1.5 flex justify-between gap-3"><span>可用配额</span><span className="text-ink">{formatBytes(storage?.quota ?? null)}</span></div>
              <div className="mt-1.5 flex justify-between gap-3"><span>持久化状态</span><span className="text-ink">{storage?.persisted === true ? '已授予' : storage?.persisted === false ? '未授予' : '未知'}</span></div>
              <div className="mt-1.5 flex justify-between gap-3"><span>数据库版本</span><span className="text-ink">ShuaTiKuDB v{meta?.version ?? 1}</span></div>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => { void persistStorage(); }}>申请持久化存储</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => { void refreshStorage(); }}>刷新存储信息</button>
            </div>
          </div>
          <div>
            <div className="rounded-2xl border border-line bg-surface-2 p-4">
              <div className="text-[14px] font-semibold text-ink">导入说明</div>
              <ul className="mt-2 space-y-2 text-[12.5px] leading-relaxed text-ink-2">
                <li>支持本应用导出的 <code>shuatiku-backup-YYYY-MM-DD.json</code>，也兼容旧版 <code>gd-english-backup</code>。</li>
                <li>导入前会校验 JSON、版本和字段；失败不会清空原有数据。</li>
                <li>合并模式保留本机数据并加入导入数据；覆盖模式会替换本机学习记录。</li>
                <li>清除学习记录只清空答题、单词、错题和目标，不会删除题库、应用缓存或设置。</li>
              </ul>
            </div>
            <div className="mt-4 rounded-2xl border border-rose/25 bg-rose-soft p-4">
              <div className="text-[14px] font-semibold text-ink">清除学习数据</div>
              <p className="mt-1 text-[12.5px] leading-relaxed text-ink-2">
                清除后，本设备上的学习记录将被删除。请先导出备份。题库、单词表和设置不会被删除。
              </p>
              <button type="button" className="btn btn-danger btn-sm mt-3" onClick={() => setClearOpen(true)}>
                <Icon name="trash" size={14} /> 清除学习数据
              </button>
            </div>
          </div>
        </div>
      </section>

      <section className="mt-4 rounded-2xl border border-line bg-surface px-5 py-4 text-[12.5px] leading-relaxed text-ink-3">
        专升本英语 V4.0 · 纯前端离线学习应用 · 题库与单词表在构建时打包 · 学习记录只保存在本机浏览器。
      </section>

      <Modal
        open={importOpen}
        title="确认导入学习数据"
        onClose={() => { if (!importing) { setImportOpen(false); setPendingImport(null); setImportError(null); } }}
        width={560}
        footer={(
          <>
            <button type="button" className="btn btn-secondary btn-sm" disabled={importing} onClick={() => { setImportOpen(false); setPendingImport(null); setImportError(null); }}>取消</button>
            <button type="button" className={`btn btn-sm ${importMode === 'overwrite' ? 'btn-danger' : 'btn-primary'}`} disabled={importing} onClick={() => { void confirmImport(); }}>
              {importing ? '导入中…' : importMode === 'overwrite' ? '覆盖导入' : '合并导入'}
            </button>
          </>
        )}
      >
        {pendingImport ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-line bg-surface-2 px-3 py-2 text-[12.5px] text-ink-2">
              文件：<b className="text-ink">{pendingImport.name}</b>
            </div>
            <div className="flex flex-wrap gap-2 text-[12.5px]">
              {Object.entries(pendingImport.summary).map(([label, value]) => (
                <span key={label} className="rounded-full bg-surface-2 px-3 py-1 text-ink-2">{label} {value}</span>
              ))}
            </div>
            <div className="grid gap-2">
              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line p-3">
                <input type="radio" name="import-mode" checked={importMode === 'merge'} onChange={() => setImportMode('merge')} className="mt-1" />
                <span>
                  <span className="block text-[14px] font-medium text-ink">合并导入</span>
                  <span className="mt-0.5 block text-[12.5px] text-ink-2">保留本机现有记录，把导入的记录按 id 合并进来。</span>
                </span>
              </label>
              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line p-3">
                <input type="radio" name="import-mode" checked={importMode === 'overwrite'} onChange={() => setImportMode('overwrite')} className="mt-1" />
                <span>
                  <span className="block text-[14px] font-medium text-ink">覆盖导入</span>
                  <span className="mt-0.5 block text-[12.5px] text-ink-2">用导入文件替换本机学习记录，题库和设置不受影响。</span>
                </span>
              </label>
            </div>
            {importMode === 'overwrite' ? (
              <div className="rounded-xl border border-rose/25 bg-rose-soft px-3 py-2 text-[12.5px] leading-relaxed text-ink-2">
                覆盖导入会删除本机当前的答题历史、单词学习记录、错题和目标进度。确认前建议先导出备份。
              </div>
            ) : null}
            {importError ? <div className="rounded-xl border border-rose/25 bg-rose-soft px-3 py-2 text-[12.5px] text-rose">{importError}</div> : null}
          </div>
        ) : null}
      </Modal>

      <Modal
        open={clearOpen}
        title="清除本设备的学习数据"
        onClose={() => { setClearOpen(false); setClearText(''); }}
        width={480}
        footer={(
          <>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setClearOpen(false); setClearText(''); }}>取消</button>
            <button type="button" className="btn btn-danger btn-sm" disabled={clearText !== 'RESET'} onClick={() => { void clearData(); }}>确认清除</button>
          </>
        )}
      >
        <div className="space-y-3">
          <p className="text-[14px] font-medium text-ink">清除后，本设备上的学习记录将被删除。请先导出备份。</p>
          <p className="text-[13px] leading-relaxed text-ink-2">
            答题历史、单词掌握、错题本、每日目标和学习统计会被清空；题库、单词表、应用缓存和设置不会删除。
          </p>
          <p className="text-[13px] text-ink-2">请输入 <b className="text-ink">RESET</b> 确认：</p>
          <input className="field" value={clearText} onChange={(event) => setClearText(event.target.value)} placeholder="RESET" autoComplete="off" />
        </div>
      </Modal>
    </div>
  );
}
