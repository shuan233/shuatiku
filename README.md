# 广东专升本英语 · 刷题库

面向广东普通专升本英语备考的**纯前端离线刷题网页**：语法课程 → 单选刷题 → 自动批改 → 错题本 → 间隔复习 → 进度追踪。

- 在线地址：<https://shuan233.github.io/shuatiku/>
- 题库：**29 章 / 62 个知识点 / 426 道经过规则校验的自编单选题**
- 数据：全部保存在浏览器 IndexedDB，不依赖后端接口
- 技术栈：Vite 7 + React 19 + TypeScript + Tailwind CSS 4 + sql.js + vite-plugin-pwa
- 部署：GitHub Pages，push 到 `main` 自动构建并发布

## 本地运行

环境要求：Node.js 22+（CI 使用 Node.js 24）。

```bash
npm ci
npm run validate:content
npm run build
npm run preview
```

打开 **http://localhost:4173/shuatiku/**。

开发模式：

```bash
npm run dev
# http://localhost:5184/shuatiku/
```

`npm run build` 产物在 `dist-offline/`，可直接作为 GitHub Pages 静态站点。页面路由使用 HashRouter，例如 `/#/course`，因此 Pages 上不需要 404.html 兜底。

## 题库数据在哪里

| 文件 | 内容 |
| --- | --- |
| `content/plan.json` | 章节、知识点顺序与计划元数据 |
| `content/chapters/c01.json … c29.json` | 每章知识点讲解与单选题 |
| `content/_SCHEMA.md` | 题库字段规范 |

所有题库 JSON 通过 `src/offline/boot.ts` 里的 `import.meta.glob(..., { eager: true })` 在**构建时打进 JS bundle**；运行时用 sql.js 建库、IndexedDB 持久化，没有 `fetch('/api/questions')` 之类的后端请求。

## 修改题库并同步到线上

1. 修改 `content/plan.json` 和/或 `content/chapters/*.json`；
2. 本地校验：`npm run validate:content`（严格模式，题量/ID/解析/选项都会检查）；
3. 本地构建预览：`npm run build && npm run preview`；
4. 提交并推送：
   ```bash
   git add content
   git commit -m "content: 更新题库"
   git push origin main
   ```
5. GitHub Actions 自动执行：安装依赖 → 校验题库 → 构建 `dist-offline` → 上传并部署 Pages；
6. 手机/浏览器联网打开一次新版本；Service Worker 会在后台更新。学习记录保存在 IndexedDB，不会因题库更新丢失。

完整部署说明、Actions 配置和验证步骤见 **[DEPLOY.md](./DEPLOY.md)**。

## 项目结构

```text
content/                题库源文件（构建时打包）
src/offline/boot.ts     离线启动：打包题库 + sql.js + IndexedDB
src/pages/              课程、刷题、错题本、进度、计划、设置
src/components/         布局、题目、图表、UI
src/offline/shims/      浏览器端 node:* 模块 shim
public/icons/           PWA 图标
vite.config.js          Pages 构建配置（base=/shuatiku/，outDir=dist-offline）
.github/workflows/      GitHub Pages 自动部署
```

## 说明

本仓库是原学习应用的 **GitHub Pages 纯前端离线版**。`server/` 中的业务路由与数据库逻辑仍被离线启动器复用，但**运行时不需要 Node 服务端，也不需要网络接口**；页面加载后所有请求由本地 transport 处理。
