export type ToastTone = 'info' | 'success' | 'error';

export interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

let seq = 0;
const listeners = new Set<(item: ToastItem) => void>();

export function toast(message: string, tone: ToastTone = 'info'): void {
  seq += 1;
  const item: ToastItem = { id: seq, message, tone };
  listeners.forEach((listener) => listener(item));
}

export function subscribeToasts(listener: (item: ToastItem) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
