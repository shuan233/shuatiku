#!/usr/bin/env node
/**
 * 开发模式：同时启动 API（8787）与 Vite（5183）。
 * 生产模式请使用 npm run build && npm start。
 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import url from 'node:url';

const root = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '..');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

const api = spawn(process.execPath, ['--watch', 'server/index.ts'], {
  cwd: root, stdio: 'inherit', env: process.env,
});
const web = spawn(npm, ['run', 'dev:web'], {
  cwd: root, stdio: 'inherit', env: process.env, shell: process.platform === 'win32',
});

let closing = false;
function shut() {
  if (closing) return;
  closing = true;
  api.kill();
  web.kill();
  setTimeout(() => process.exit(0), 300);
}
process.on('SIGINT', shut);
process.on('SIGTERM', shut);
api.on('exit', (code) => {
  if (!closing) { console.error(`API 进程退出（${code}）`); shut(); }
});
web.on('exit', (code) => {
  if (!closing) { console.error(`Vite 进程退出（${code}）`); shut(); }
});
