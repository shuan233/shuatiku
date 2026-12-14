import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

const root = process.cwd();
const BASE = '/shuatiku/';

/**
 * GitHub Pages 离线版构建。
 * - 站点地址：https://shuan233.github.io/shuatiku/
 * - 纯前端：题库 JSON 通过 import.meta.glob 在构建时打进 JS，运行时用 sql.js + IndexedDB。
 * - 路由用 HashRouter，Pages 上不需要 404.html 兜底。
 * - 产物：dist-offline，可直接作为 Pages 静态站点。
 */
export default defineConfig({
  base: BASE,
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: [
        'icons/icon-192.png',
        'icons/icon-512.png',
        'icons/apple-touch-icon.png',
      ],
      manifest: {
        id: BASE,
        name: '广东专升本英语 · 刷题库',
        short_name: '专升本英语',
        description: '广东专升本英语语法课程、单选刷题、错题本与间隔复习，断网可用。',
        lang: 'zh-CN',
        theme_color: '#625bff',
        background_color: '#f5f6fc',
        display: 'standalone',
        orientation: 'portrait',
        start_url: BASE,
        scope: BASE,
        icons: [
          { src: `${BASE}icons/icon-192.png`, sizes: '192x192', type: 'image/png' },
          { src: `${BASE}icons/icon-512.png`, sizes: '512x512', type: 'image/png' },
          { src: `${BASE}icons/maskable-512.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2,wasm,webmanifest}'],
        navigateFallback: `${BASE}index.html`,
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
      },
    }),
  ],
  resolve: {
    alias: {
      'node:sqlite': path.resolve(root, 'src/offline/shims/sqlite.ts'),
      'node:fs': path.resolve(root, 'src/offline/shims/fs.ts'),
      'node:path': path.resolve(root, 'src/offline/shims/path.ts'),
      'node:crypto': path.resolve(root, 'src/offline/shims/crypto.ts'),
      'node:os': path.resolve(root, 'src/offline/shims/os.ts'),
    },
  },
  build: {
    outDir: 'dist-offline',
    emptyOutDir: true,
  },
  server: {
    host: true,
    port: 5184,
    strictPort: true,
  },
  preview: {
    host: true,
    port: 4173,
    strictPort: true,
  },
});
