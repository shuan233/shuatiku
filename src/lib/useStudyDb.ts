import { useEffect, useState } from 'react';
import {
  DB_CHANGE_EVENT,
  getAppSettings,
  getDailyState,
  getDbMeta,
  getVocabularyRecords,
  type DailyState,
  type UserSettingsRecord,
  type VocabularyRecord,
} from './db.ts';
import { useStudyEvent } from './useApi.ts';

function useDbVersion(): number {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const listener = () => setVersion((v) => v + 1);
    window.addEventListener(DB_CHANGE_EVENT, listener);
    return () => window.removeEventListener(DB_CHANGE_EVENT, listener);
  }, []);
  useStudyEvent(() => setVersion((v) => v + 1));
  return version;
}

export function useAppSettings(): UserSettingsRecord | null {
  const version = useDbVersion();
  const [settings, setSettings] = useState<UserSettingsRecord | null>(null);
  useEffect(() => {
    let cancelled = false;
    getAppSettings().then((value) => { if (!cancelled) setSettings(value); }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [version]);
  return settings;
}

export function useDailyState(): DailyState | null {
  const version = useDbVersion();
  const [state, setState] = useState<DailyState | null>(null);
  useEffect(() => {
    let cancelled = false;
    getDailyState().then((value) => { if (!cancelled) setState(value); }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [version]);
  return state;
}

export function useVocabularyRecords(): Map<string, VocabularyRecord> {
  const version = useDbVersion();
  const [records, setRecords] = useState<Map<string, VocabularyRecord>>(() => new Map());
  useEffect(() => {
    let cancelled = false;
    getVocabularyRecords().then((value) => { if (!cancelled) setRecords(value); }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [version]);
  return records;
}

export function useDbMeta() {
  const version = useDbVersion();
  const [meta, setMeta] = useState<Awaited<ReturnType<typeof getDbMeta>> | null>(null);
  useEffect(() => {
    let cancelled = false;
    getDbMeta().then((value) => { if (!cancelled) setMeta(value); }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [version]);
  return meta;
}

export function useOnlineStatus(): boolean {
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}
