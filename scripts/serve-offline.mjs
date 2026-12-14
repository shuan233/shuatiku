#!/usr/bin/env node
/**
 * 手机离线版静态服务器：
 * - 服务 dist-offline
 * - 支持 SPA 路由回退到 index.html
 * - 正确的 wasm / manifest MIME
 * 默认只监听 127.0.0.1，配合内网穿透给手机安装。
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const ROOT = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist-offline');
const PORT = Number(process.env.PORT ?? 8788);
const HOST = process.env.HOST ?? '127.0.0.1';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
};

function sendFile(req, res, file) {
  const ext = path.extname(file).toLowerCase();
  const noCache = file.endsWith('sw.js') || file.endsWith('index.html') || file.endsWith('.webmanifest');
  const acceptsGzip = String(req.headers['accept-encoding'] ?? '').includes('gzip');
  const gzFile = `${file}.gz`;
  const useGzip = acceptsGzip && ext !== '.png' && fs.existsSync(gzFile);
  const target = useGzip ? gzFile : file;
  const stat = fs.statSync(target);
  res.writeHead(200, {
    'Content-Type': MIME[ext] ?? 'application/octet-stream',
    'Content-Length': stat.size,
    'Cache-Control': noCache ? 'no-cache' : ext === '.wasm' ? 'public, max-age=31536000, immutable' : 'public, max-age=604800',
    Vary: 'Accept-Encoding',
    ...(useGzip ? { 'Content-Encoding': 'gzip' } : {}),
  });
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  fs.createReadStream(target).pipe(res);
}

const server = http.createServer((req, res) => {
  if (!['GET', 'HEAD'].includes(req.method ?? 'GET')) {
    res.writeHead(405);
    res.end('Method Not Allowed');
    return;
  }
  const parsed = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
  let pathname = decodeURIComponent(parsed.pathname);
  if (pathname === '/') pathname = '/offline.html';
  const safePath = path.normalize(pathname).replace(/^(\.\.[/\\])+/, '');
  let file = path.join(DIST, safePath);
  if (!file.startsWith(DIST)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  if (fs.existsSync(file) && fs.statSync(file).isFile()) {
    sendFile(req, res, file);
    return;
  }
  if (!path.extname(pathname)) {
    const fallback = path.join(DIST, 'offline.html');
    if (fs.existsSync(fallback)) {
      sendFile(req, res, fallback);
      return;
    }
  }
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not found');
});

server.listen(PORT, HOST, () => {
  console.log('');
  console.log('  手机离线版静态服务已启动');
  console.log(`  本机预览：http://127.0.0.1:${PORT}`);
  console.log('  手机安装：用内网穿透把这个地址变成公网 HTTPS 链接后扫码安装');
  console.log(`  目录：${DIST}`);
  console.log('');
});
