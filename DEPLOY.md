# GitHub Pages 部署与题库同步

## 1. 站点信息

- 仓库：<https://github.com/shuan233/shuatiku>
- 线上地址：<https://shuan233.github.io/shuatiku/>
- 构建产物：`dist-offline/`
- Vite base：`/shuatiku/`
- 路由：HashRouter（`/shuatiku/#/course`），静态托管不需要 404 兜底
- 数据：纯前端；题库/词表构建时打包，学习记录在 IndexedDB 的 `ShuaTiKuDB`（Dexie），旧 sql.js/SQLite 数据保留并迁移
- PWA：manifest + Workbox Service Worker；`registerType: 'prompt'`，由页面内的「发现新版本」提示控制更新

## 2. 本地构建

```bash
npm ci
npm run validate:content
npm test
npm run build
npm run preview
```

打开 <http://localhost:4173/shuatiku/>。

`npm run build` 等价于 `vite build --mode offline`，会读取 `.env.offline`（`VITE_OFFLINE=1`），输出到 `dist-offline/`。GitHub Actions 中实际执行 `npm run build:pages`（同样是 offline 构建）。

Windows 本地构建如遇到 esbuild 临时目录权限问题：

```powershell
$env:TEMP=(Resolve-Path .tmp).Path
$env:TMP=$env:TEMP
```

## 3. 题库、单词与修改方式

题库与词表全部在源码中：

- `content/plan.json`：章节顺序、知识点顺序、计划元数据
- `content/chapters/c01.json … c29.json`：知识点讲解 + 单选题
- `content/vocabulary.json`：专升本高频词（V4.0 新增 100 个词）
- `content/_SCHEMA.md`：字段规范

打包入口：`src/offline/boot.ts`。它使用 `import.meta.glob('../../content/chapters/*.json', { eager: true })` 和词表导入，构建时把全部 JSON 打进 JS bundle；运行时用 sql.js 在浏览器建库，IndexedDB 保存学习记录。**没有后端接口**。

修改后：

```bash
# 1. 修改 content/plan.json、content/chapters/*.json 或 content/vocabulary.json
# 2. 校验
npm run validate:content

# 3. 本地预览
npm run build
npm run preview

# 4. 提交并推送
git add content
git commit -m "content: 更新题库/单词"
git push origin main
```

推送后 GitHub Actions 自动部署；Actions 页面：<https://github.com/shuan233/shuatiku/actions>。

## 4. GitHub Actions 工作流

文件：`.github/workflows/deploy.yml`

触发条件：

- push 到 `main`
- 手动 `workflow_dispatch`

步骤：checkout → Node.js 24 + npm 缓存 → `npm ci` → `npm run validate:content` → `npm run build:pages` → configure-pages → upload `dist-offline` → deploy-pages。

Pages 仓库设置已经启用 `build_type=workflow`；`configure-pages@v5` 的 `enablement: true` 在已启用状态下可以正常运行。

## 5. 发布后验证

- 首页：<https://shuan233.github.io/shuatiku/>，标题「今天也向目标前进一步」
- 单词：`/#/vocabulary`
- 章测：`/#/practice?mode=test&chapterId=c01`，选项应可选择，交卷后统一批改
- 设置：`/#/settings`，检查版本、离线题库、导出/导入、`专升本英语.url` 链接
- 资源路径：`manifest.webmanifest`、`sw.js`、`assets/index-*.js` 均在 `/shuatiku/` 下
- PWA：首次联网打开等待离线缓存完成；断网刷新仍可进入；SHA 变更后应出现「发现新版本」
- 旧数据：`ShuaTiKuDB` 首次创建后应自动把旧 SQLite 的答题/错题/日统计映射进来，旧数据不删除

## 6. 数据兼容与回滚

- V4.0 没有删除旧的 sql.js/SQLite 数据库；Dexie 只承载新核心数据并做镜像。首次迁移读取旧数据后写入 `answerHistory`、`wrongQuestions`、`studySessions`/`dailyGoals`，并用 `migratedAt` 标记。
- 备份导出文件包含新旧两部分；导入同时写入两边。旧版 `gd-english-backup` 仍支持合并/覆盖导入。
- 若需排查，可在浏览器 DevTools → Application → IndexedDB 查看 `ShuaTiKuDB` 的六张表：`vocabulary`、`wrongQuestions`、`answerHistory`、`studySessions`、`userSettings`、`dailyGoals`。
- 清除学习数据需要输入 `RESET` 二次确认，且只清学习记录，不清题库、语言词表和 Service Worker 缓存。
