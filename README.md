# 专升本英语 · 刷题库 V4.0

面向广东专升本英语的**纯前端离线学习 PWA**：语法课程 → 单选题 → 自动判题 → 错题本 → 间隔复习 → 学习统计。

- 在线地址：<https://shuan233.github.io/shuatiku/>
- 题库：**29 章 / 62 个知识点 / 426 道经过规则校验的英文单选题**
- 单词：`content/vocabulary.json` 中 **100 个专升本高频词**（音标、词性、释义、例句、例句翻译）
- 技术栈：Vite 7 + React 19 + TypeScript + Tailwind CSS 4 + Dexie 4 / ShuaTiKuDB + sql.js + vite-plugin-pwa
- 部署：GitHub Pages，push 到 `main` 自动构建并发布

> 说明：原始仓库只有语法/题目数据，没有单词表。V4.0 的 100 个单词是本次任务补入的真实人工整理数据，并通过 `scripts/validate-vocabulary.mjs` 校验，不是伪造的统计数据。

## V4.0 主要更新

- **首页**：产品名/今日状态/设置入口、「今天也向目标前进一步」、开始今日学习与专项练习、每日目标（默认 35 词 + 20 题）、三项学习概况；不堆叠趋势图。
- **单词学习**：36–44px 核心单词、音标、词性、释义、例句；认知/记忆模式、朗读、收藏、标记掌握、上一词/下一词、详细词义与例句结构；今日进度与完成反馈。
- **刷题**：大字号英语阅读、辅助内容折叠、专注模式；单选题选择即判题；测试/模拟考试仍为交卷后统一批改；**修复章节测试选项被禁用、无法选择的问题**。
- **错题本与复习**：错题本筛选器折叠；复习页与刷题共用新的 `QuestionView` 排版和自动判题；错题间隔复习仍为 1/3/7/14/30 天。
- **统计**：累计刷题、累计学习天数、总正确率、已掌握知识点；只有一张「近 14 天刷题量与正确率」主图；高频错误/待加强/已掌握列表；真实成就系统。
- **设置**：每日目标、默认单词模式、专注、发音、浅色/深色/跟随系统、PWA 安装说明、检查更新、完整题库缓存状态、数据导出/导入/清除、本地存储估算。
- **PWA**：`registerType: 'prompt'` 自动更新提示（立即更新/稍后更新，不强制刷新、不清 IndexedDB）；断网可刷新学习；manifest、iOS/Android/Windows 安装说明与 `专升本英语.url` 快捷方式。
- **数据**：新增 IndexedDB 数据库 `ShuaTiKuDB`（Dexie 4），表为 `vocabulary`、`wrongQuestions`、`answerHistory`、`studySessions`、`userSettings`、`dailyGoals`；旧 sql.js/SQLite 学习记录首次启动迁移到新库，旧库保留。
- **备份**：导出 `shuatiku-backup-YYYY-MM-DD.json`，包含词库掌握、错题、答题历史、学习计划、统计和设置（附旧版 SQLite 备份）；导入前校验、支持合并/覆盖、失败不破坏数据；兼容旧版 `gd-english-backup`。

## 本地运行

环境要求：Node.js 22+（CI 使用 Node.js 24）。

```bash
npm ci
npm run validate:content
npm test
npm run build
npm run preview
```

打开 **<http://localhost:4173/shuatiku/>**。开发模式：

```bash
npm run dev
# http://localhost:5184/shuatiku/
```

`npm run build` 等价于 `vite build --mode offline`，产物在 `dist-offline/`，可直接作为 GitHub Pages 静态站点。页面路由使用 HashRouter（如 `/#/course`），Pages 不需要 404.html 兜底。

Windows 本地构建如遇到 esbuild 的临时目录权限问题，可先执行：

```powershell
$env:TEMP=(Resolve-Path .tmp).Path
$env:TMP=$env:TEMP
```

## 数据在哪里

| 位置 | 内容 |
| --- | --- |
| `content/plan.json` | 章节、知识点顺序与计划元数据 |
| `content/chapters/c01.json … c29.json` | 每章知识点讲解与单选题 |
| `content/vocabulary.json` | 100 个专升本高频词（V4.0 新增） |
| `src/lib/db.ts` | ShuaTiKuDB 表结构、读写、迁移、导入导出与清除 |
| `src/lib/contentBank.ts` | 构建时导入所有题库与词表 |
| `src/offline/boot.ts` | 打包题库 + sql.js + 旧数据迁移 |
| `src/pages/` | 首页、单词、课程、刷题、错题、复习、统计、设置等 |
| `public/专升本英语.url` | Windows 桌面快捷方式 |
| `docs/` | 设计说明与验收截图（如存在） |

所有题库/词表 JSON 通过 `import.meta.glob(..., { eager: true })` 在**构建时打进 JS bundle**；运行时由 sql.js 在浏览器建库，学习记录同时写入 IndexedDB 的 `ShuaTiKuDB`（新核心库）与旧的 sql.js/SQLite 数据库（保持兼容）。页面没有运行时的 Node 后端依赖。

## PWA 安装与更新

- **Android（Chrome/Edge）**：菜单 → 安装应用 / 添加到主屏幕；页面内安装按钮取决于浏览器是否触发 `beforeinstallprompt`，没有触发时会显示手动说明。
- **iPhone（Safari）**：分享 → 添加到主屏幕。
- **Windows/macOS（Chrome/Edge）**：地址栏/菜单 → 安装应用；独立窗口运行。
- **Windows 快捷方式**：在设置页下载 `专升本英语.url`，指向 <https://shuan233.github.io/shuatiku/#/>；它只是网址快捷方式，不是离线安装包。
- **更新**：新版本部署后，顶部出现「发现新版本」，可选择「立即更新」或「稍后更新」；不会强制刷新或清除 IndexedDB，新旧 Service Worker 资源由 Workbox 分开缓存。

## 验证

```bash
npm run validate:content   # 题库 + 单词表校验
npm test                   # 38 个单元/数据库/词表测试
npm run build              # TypeScript + Vite + PWA
```

V4.0 另外使用真实 Chrome（Playwright）验证了首页、章节测试选答、单选题自动判题、单词模式/收藏/掌握、错题本与复习数据写入、统计页、设置页、导出/导入、断网刷新、旧 SQLite 数据迁移、PWA 更新提示、移动端 390px 无横向溢出。详细清单见仓库提交说明及最终交付报告。

## 已知边界

- 旧版 SQLite/sql.js 数据没有删除：V4.0 采用「新 Dexie 核心库 + 旧 SQLite 兼容镜像」的双存储迁移方式；首次启动读取旧数据写入 `ShuaTiKuDB`，旧答题/错题记录保留，便于回滚。
- 旧的 AI 服务端设置、手机局域网访问/二维码等 Node 服务端功能不属于 Pages 离线版；离线构建不显示这些入口。
- 云同步没有实现；所有数据仅保存在当前浏览器/设备，请定期导出备份。
- 100 个单词由本次任务补入；原始仓库没有单词数据。
