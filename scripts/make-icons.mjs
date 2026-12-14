#!/usr/bin/env node
/** 生成离线版 PWA 图标（普通 + maskable + iOS 主屏幕图标）。 */
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'public', 'icons');
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath: CHROME, headless: true });

async function make(size, name, maskable = false) {
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
  const font = Math.round(size * (maskable ? 0.4 : 0.54));
  const inset = Math.round(size * 0.055);
  await page.setContent(`<!doctype html><html><body style="margin:0;width:${size}px;height:${size}px;background:linear-gradient(135deg,#24234a 0%,#625bff 58%,#8b5cf6 100%);overflow:hidden;">
    <div style="position:absolute;inset:${inset}px;border:1px solid rgba(244,242,236,.16);border-radius:${Math.round(size * 0.16)}px;"></div>
    <div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;">
      <span style="font-family:Inter,'Segoe UI',Arial,sans-serif;font-size:${font}px;font-weight:700;color:#f5f6fc;line-height:1;letter-spacing:-.03em;">E</span>
    </div>
  </body></html>`);
  await page.screenshot({ path: path.join(OUT, name), type: 'png' });
  await page.close();
  console.log('icon', name);
}

await make(192, 'icon-192.png');
await make(512, 'icon-512.png');
await make(512, 'maskable-512.png', true);
await make(180, 'apple-touch-icon.png');
await browser.close();
