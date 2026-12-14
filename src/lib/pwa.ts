import { useSyncExternalStore } from 'react';
import { registerSW } from 'virtual:pwa-register';

type UpdateSW = (reloadPage?: boolean) => Promise<void>;

let updateServiceWorker: UpdateSW | null = null;
let initialized = false;
let needRefresh = false;
let offlineReady = false;
let snapshot = { needRefresh: false, offlineReady: false };
const listeners = new Set<() => void>();

function emit(): void {
  snapshot = { needRefresh, offlineReady };
  for (const listener of listeners) listener();
}

export interface PwaState {
  needRefresh: boolean;
  offlineReady: boolean;
}

export function initPwa(): void {
  if (initialized) return;
  initialized = true;
  try {
    offlineReady = localStorage.getItem('gd-offline-ready') === '1';
  } catch { /* ignore */ }
  if (offlineReady) (window as Window & { __GD_OFFLINE_READY__?: boolean }).__GD_OFFLINE_READY__ = true;
  updateServiceWorker = registerSW({
    immediate: true,
    onNeedRefresh() {
      needRefresh = true;
      emit();
    },
    onOfflineReady() {
      offlineReady = true;
      try { localStorage.setItem('gd-offline-ready', '1'); } catch { /* ignore */ }
      (window as Window & { __GD_OFFLINE_READY__?: boolean }).__GD_OFFLINE_READY__ = true;
      window.dispatchEvent(new Event('gd-offline-ready'));
      emit();
    },
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      if (registration.waiting) {
        needRefresh = true;
        emit();
      }
      window.setInterval(() => { void registration.update().catch(() => undefined); }, 60 * 60 * 1000);
    },
    onRegisterError(error) {
      console.warn('Service Worker 注册失败', error);
    },
  });
  emit();
}

export async function applyUpdate(): Promise<void> {
  if (!updateServiceWorker) return;
  await updateServiceWorker(true);
  needRefresh = false;
  emit();
}

export function dismissUpdate(): void {
  needRefresh = false;
  emit();
}

export async function checkForUpdate(): Promise<'update' | 'latest' | 'unsupported'> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return 'unsupported';
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    if (!registration) return 'unsupported';
    await registration.update();
    await new Promise((resolve) => window.setTimeout(resolve, 800));
    const waiting = registration.waiting || registration.installing;
    if (registration.waiting) {
      needRefresh = true;
      emit();
      return 'update';
    }
    return waiting ? 'update' : 'latest';
  } catch {
    return 'unsupported';
  }
}

export function subscribePwa(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getPwaSnapshot(): PwaState {
  return snapshot;
}

export function usePwaState(): PwaState {
  return useSyncExternalStore(subscribePwa, getPwaSnapshot, getPwaSnapshot);
}
