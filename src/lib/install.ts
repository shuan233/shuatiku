import { useSyncExternalStore } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export interface InstallState {
  canInstall: boolean;
  installed: boolean;
  standalone: boolean;
  ios: boolean;
  android: boolean;
  desktop: boolean;
}

let deferred: BeforeInstallPromptEvent | null = null;
let installed = false;
let initialized = false;
let snapshot: InstallState = {
  canInstall: false,
  installed: false,
  standalone: false,
  ios: false,
  android: false,
  desktop: false,
};

function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(display-mode: standalone)').matches
    || (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function compute(): InstallState {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  const ios = /iphone|ipad|ipod/i.test(ua);
  const android = /android/i.test(ua);
  const standalone = isStandalone();
  return {
    canInstall: Boolean(deferred),
    installed: installed || standalone,
    standalone,
    ios,
    android,
    desktop: !ios && !android,
  };
}

function emit(): void {
  snapshot = compute();
  for (const listener of listeners) listener();
}

const listeners = new Set<() => void>();

export function initInstallCapture(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  installed = isStandalone();
  snapshot = compute();
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferred = event as BeforeInstallPromptEvent;
    emit();
  });
  window.addEventListener('appinstalled', () => {
    installed = true;
    deferred = null;
    emit();
  });
}

export async function promptInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  if (!deferred) return 'unavailable';
  const event = deferred;
  try {
    await event.prompt();
    const choice = await event.userChoice;
    if (choice.outcome === 'accepted') {
      installed = true;
      deferred = null;
      emit();
    }
    return choice.outcome;
  } catch {
    return 'unavailable';
  }
}

export function useInstallState(): InstallState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => snapshot,
    () => snapshot,
  );
}
