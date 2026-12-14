# GitHub Pages 部署与题库同步

## 1. 站点信息

- 仓库：<https://github.com/shuan233/shuatiku>
- 线上地址：<https://shuan233.github.io/shuatiku/>
- 构建产物：`dist-offline/`
- Vite base：`/shuatiku/`
- 路由：HashRouter（`/shuatiku/#/course`），静态托管不需要 404 兜底
- 数据：纯前端，题库在构建时打包，学习记录在浏览器 IndexedDB

## 2. 本地构建

```bash
npm ci
npm run validate:content
npm run build
npm run preview
```

打开 <http://localhost:4173/shuatiku/>。

`npm run build` 等价于 `vite build --mode offline`，会读取 `.env.offline`（`VITE_OFFLINE=1`），输出到 `dist-offline/`。

## 3. 题库数据与修改方式

题库全部在源码中：

- `content/plan.json`：章节顺序、知识点顺序、计划元数据
- `content/chapters/c01.json … c29.json`：知识点讲解 + 单选题
- `content/_SCHEMA.md`：字段规范

打包入口：`src/offline/boot.ts`。它使用 `import.meta.glob('../../content/chapters/*.json', { eager: true })`，构建时把全部 JSON 打进 JS bundle；运行时用 sql.js 在浏览器建库，IndexedDB 保存学习记录。**没有后端接口**。

新增/修改题目：

```bash
# 1. 修改 content/plan.json 或 content/chapters/*.json
# 2. 校验
npm run validate:content

# 3. 本地预览
npm run build
npm run preview

# 4. 提交并推送
git add content
git commit -m "content: 更新题库"
git push origin main
```

推送后 GitHub Actions 自动部署；Actions 页面：<https://github.com/shuan233/shuatiku/actions>。

## 4. GitHub Actions 工作流

文件：`.github/workflows/deploy.yml`

触发条件：

- push 到 `main`
- 手动 `workflow_dispatch`

流程：

1. `actions/checkout@v4`
2. `actions/setup-node@v4`（Node 24，npm 缓存）
3. `npm ci`
4. `npm run validate:content`（严格校验题库）
5. `npm run build:pages` → `dist-offline`
6. `actions/configure-pages@v5`（`enablement: true`）
7. `actions/upload-pages-artifact@v3`（上传 `dist-offline`）
8. `actions/deploy-pages@v4`（部署到 Pages）

权限与并发：

```yaml
permissions:
  contents: read
  pages: write
  id-token: write
concurrency:
  group: pages
  cancel-in-progress: true
```

## 5. 首次部署设置

1. 把本仓库推到 `main`；
2. 打开仓库 **Settings → Pages**；
3. **Build and deployment → Source** 选择 **GitHub Actions**；
4. 等待 Actions 的 `Deploy to GitHub Pages` 变绿；
5. 打开 <https://shuan233.github.io/shuatiku/>。

如果 `configure-pages` 的 `enablement: true` 无法自动开启 Pages，手动完成第 3 步后重新运行 workflow。

## 6. 路径与重命名

当前仓库名是 `shuatiku`，所以：

- `vite.config.js`：`const BASE = '/shuatiku/'`
- manifest：`start_url` / `scope` / 图标都以 `BASE` 拼接
- Service Worker：`navigateFallback = '/shuatiku/index.html'`

如果仓库改名，必须同步修改 `BASE`、manifest 和 `navigateFallback`，否则资源会 404。

## 7. 推送后验证

1. **Actions**：`build` 和 `deploy` 都成功；
2. **首页**：`https://shuan233.github.io/shuatiku/` 返回 200，能看到驾驶舱；
3. **资源**：Network 中所有 JS/CSS/字体/WASM 都在 `/shuatiku/assets/` 下，无 404；
4. **路由**：点击课程/刷题/错题本，URL 为 `#/course` 等，刷新不 404；
5. **PWA**：DevTools → Application：
   - Manifest 的 `start_url`、`scope` 为 `/shuatiku/`；
   - Service Worker 已激活，scope 为 `/shuatiku/`；
6. **离线**：先在线打开一次，等 Service Worker 就绪，切离线后刷新仍能进入；
7. **题库更新**：
   - 修改 `content/` 中某道题的题干；
   - `npm run validate:content && npm run build` 本地确认；
   - push 后等 Actions 完成；
   - 线上刷新（必要时关闭再打开 PWA）看到新题干，原学习记录仍在。

## 8. 常见问题

**Q：为什么用 HashRouter？**  
GitHub Pages 是纯静态托管，直接访问 `/shuatiku/course` 会 404。HashRouter 把路由放在 `#` 后，任何深链接都从同一个 `index.html` 进入，无需服务端回退。

**Q：构建时为什么要 `--mode offline`？**  
它加载 `.env.offline` 的 `VITE_OFFLINE=1`，让 UI 切换到离线版（隐藏服务端 AI / 手机访问入口），并确保 `IS_OFFLINE` 为真。

**Q：题库数据会丢吗？**  
题库是源码，部署时打包；学习记录在浏览器 IndexedDB。更新题库不会清除 IndexedDB；清理浏览器数据或卸载 PWA 才会丢记录。

**Q：新增章节要改哪里？**  
同时改 `content/plan.json`（章节/知识点顺序）和新增 `content/chapters/cXX.json`，然后运行 `npm run validate:content`。校验器会检查 ID、题量、选项和解析。
