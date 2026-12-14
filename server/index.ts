import http from 'node:http';
import path from 'node:path';
import url from 'node:url';
import fs from 'node:fs';
import { openDatabase, seedContent } from './db.ts';
import { loadContent } from './content.ts';
import { createApi } from './api.ts';
import { HttpError, readBody, sendJson, serveStatic } from './http.ts';
import { lanEndpoints, primaryLanEndpoint } from './network.ts';

const ROOT = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '..');
const DATA_DIR = process.env.GD_DATA_DIR ? path.resolve(process.env.GD_DATA_DIR) : path.join(ROOT, 'data');
const PORT = Number(process.env.PORT ?? 8787);
// 默认监听所有网卡，手机才能通过局域网 IP 打开；只想本机访问时设置 HOST=127.0.0.1
const HOST = process.env.HOST ?? '0.0.0.0';
const DIST = path.join(ROOT, 'dist');

fs.mkdirSync(DATA_DIR, { recursive: true });

const db = openDatabase(path.join(DATA_DIR, 'study.db'));
const bundle = loadContent(ROOT);
const seed = seedContent(db, bundle);
const router = createApi({ db, root: ROOT, dataDir: DATA_DIR, port: PORT });

const contentNote = bundle.issues.length
  ? `内容加载完成（${bundle.questions} 题），但有 ${bundle.issues.length} 个文件有问题：${bundle.issues.join('；')}`
  : `内容加载完成：${bundle.chapters.length} 章 / ${bundle.kps} 知识点 / ${bundle.questions} 道题`;

const server = http.createServer(async (req, res) => {
  const started = Date.now();
  const host = req.headers.host ?? `${HOST}:${PORT}`;
  const parsed = new URL(req.url ?? '/', `http://${host}`);
  const origin = req.headers.origin;

  if (origin && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,PUT,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');
  }
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  try {
    if (parsed.pathname.startsWith('/api/')) {
      const match = router.match(req.method ?? 'GET', parsed.pathname);
      if (!match) throw new HttpError(404, `接口不存在：${req.method} ${parsed.pathname}`, 'not_found');
      const body = await readBody(req);
      const result = await match.handler({ req, res, params: match.params, url: parsed, body });
      if (!res.headersSent) {
        if (result === undefined) {
          res.writeHead(204);
          res.end();
        } else {
          sendJson(res, 200, result);
        }
      }
    } else {
      serveStatic(res, DIST, parsed.pathname);
    }
  } catch (e) {
    if (res.headersSent) {
      res.end();
      return;
    }
    if (e instanceof HttpError) {
      sendJson(res, e.status, { error: e.code, message: e.message });
    } else {
      console.error(`[api] ${req.method} ${parsed.pathname} 失败：`, e);
      sendJson(res, 500, { error: 'internal_error', message: '服务器内部错误，请查看终端日志' });
    }
  } finally {
    if (process.env.GD_LOG === '1') {
      console.log(`${req.method} ${parsed.pathname} ${res.statusCode} ${Date.now() - started}ms`);
    }
  }
});

server.listen(PORT, HOST, () => {
  const lan = lanEndpoints(PORT);
  const primary = primaryLanEndpoint(PORT);
  console.log('');
  console.log('  广东专升本英语智能学习系统 V1.0');
  console.log(`  本机访问：http://127.0.0.1:${PORT}`);
  if (HOST === '0.0.0.0' || HOST === '::') {
    if (primary) {
      console.log(`  手机访问：${primary.url}  ← 手机与电脑连同一个 Wi-Fi 后打开`);
    } else {
      console.log('  手机访问：未检测到局域网 IP，请先连接 Wi-Fi / 路由器');
    }
    for (const endpoint of lan.slice(1)) {
      console.log(`  其他网卡：${endpoint.url}（${endpoint.iface}）`);
    }
    console.log('  提示：同一局域网内的设备无需密码即可访问，学习数据仅保存在本机。');
  } else {
    console.log(`  当前只监听 ${HOST}，手机无法访问；去掉 HOST 环境变量即可开启局域网访问`);
  }
  console.log(`  数据文件：${path.join(DATA_DIR, 'study.db')}`);
  console.log(`  ${contentNote}`);
  console.log(`  题库同步：${seed.reseeded ? '已更新' : '无变化'}`);
  if (!fs.existsSync(path.join(DIST, 'index.html'))) {
    console.log('  提示：尚未构建前端，请运行 npm run build（开发模式请运行 npm run dev）');
  }
  console.log('');
});

function shutdown(signal: string): void {
  console.log(`\n收到 ${signal}，正在关闭服务……`);
  server.close(() => {
    try { db.close(); } catch { /* ignore */ }
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 3000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
