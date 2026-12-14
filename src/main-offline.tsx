import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import { registerSW } from 'virtual:pwa-register';
import '@fontsource-variable/inter';
import App from './App.tsx';
import './index.css';
import { startOffline } from './offline/boot.ts';

declare global {
  interface Window {
    __GD_OFFLINE_READY__?: boolean;
  }
}

registerSW({
  immediate: true,
  onOfflineReady() {
    window.__GD_OFFLINE_READY__ = true;
    window.dispatchEvent(new Event('gd-offline-ready'));
  },
  onRegisteredSW(_swUrl, registration) {
    if (!registration) return;
    // 每隔一段时间检查一次更新，避免长期停留在旧版本
    window.setInterval(() => { void registration.update().catch(() => undefined); }, 60 * 60 * 1000);
  },
});

startOffline()
  .then(() => {
    createRoot(document.getElementById('root')!).render(
      <StrictMode>
        <HashRouter>
          <App />
        </HashRouter>
      </StrictMode>,
    );
  })
  .catch((error: unknown) => {
    const root = document.getElementById('root');
    const message = error instanceof Error ? error.message : String(error);
    if (root) {
      root.innerHTML = `
        <div style="min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:24px;text-align:center;font-family:system-ui,'PingFang SC',sans-serif;color:#191a2e;">
          <div style="font-size:16px;font-weight:600;">离线数据初始化失败</div>
          <div style="font-size:13px;color:#6d7190;max-width:420px;line-height:1.7;">${message}</div>
          <button onclick="location.reload()" style="margin-top:8px;padding:9px 16px;border-radius:10px;border:none;background:#625bff;color:#fff;font-size:14px;">重新加载</button>
        </div>`;
    }
  });
