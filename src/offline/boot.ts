/**
 * 离线版启动：浏览器内 SQLite + 打包的课程题库 + 复用服务端业务路由。
 * 页面发出的 /api/* 请求由本地 transport 直接调用路由，不经过网络。
 */
import initSqlJs from 'sql.js';
import { get as idbGet, set as idbSet, del as idbDel } from 'idb-keyval';
import wasmUrl from './sql-wasm.wasm?url';
import planJson from '../../content/plan.json';
import type { ChapterFile, ContentBundle, Plan } from '../../server/content.ts';
import { openDatabase, seedContent } from '../../server/db.ts';
import { createApi } from '../../server/api.ts';
import { HttpError } from '../../server/http.ts';
import { ApiError, setApiTransport } from '../lib/api.ts';
import {
  flushPersistence, setInitialDatabase, setPersistHandler, setSqlModule,
} from './shims/sqlite.ts';

const DB_KEY = 'gd-english-offline-db-v1';

function bundleHash(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 = (Math.imul(h2 ^ code, 0x85ebca6b) + i) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

function buildBundle(): ContentBundle {
  const plan = planJson as unknown as Plan;
  const modules = import.meta.glob('../../content/chapters/*.json', {
    eager: true,
    import: 'default',
  }) as Record<string, ChapterFile>;
  const order = new Map(plan.chapters.map((chapter, index) => [chapter.id, index]));
  const chapters = Object.entries(modules)
    .map(([path, value]) => ({ path, data: value }))
    .filter((item) => Boolean(item.data?.chapter?.id))
    .sort((a, b) => {
      const ai = order.get(a.data.chapter.id) ?? 99;
      const bi = order.get(b.data.chapter.id) ?? 99;
      return ai - bi || a.path.localeCompare(b.path);
    })
    .map((item) => item.data);

  const signature = chapters
    .map((file) => `${file.chapter.id}:${file.questions.length}`)
    .join('|');
  return {
    plan,
    chapters,
    hash: bundleHash(`offline-v1|${signature}|${JSON.stringify(plan).length}`),
    questions: chapters.reduce((sum, file) => sum + file.questions.length, 0),
    kps: chapters.reduce((sum, file) => sum + file.chapter.knowledgePoints.length, 0),
    issues: [],
  };
}

async function loadSavedDatabase(): Promise<Uint8Array | null> {
  try {
    const saved = await idbGet<Uint8Array | ArrayBuffer>(DB_KEY);
    if (saved instanceof Uint8Array && saved.byteLength > 0) return saved;
    if (saved instanceof ArrayBuffer && saved.byteLength > 0) return new Uint8Array(saved.slice(0));
    return null;
  } catch {
    return null;
  }
}

export async function startOffline(): Promise<void> {
  const SQL = await initSqlJs({ locateFile: () => wasmUrl });
  setSqlModule(SQL);

  let saved = await loadSavedDatabase();
  let db: ReturnType<typeof openDatabase>;
  try {
    setInitialDatabase(saved);
    db = openDatabase('/offline/study.db');
  } catch (error) {
    // 旧数据损坏时重建数据库，避免应用完全打不开
    console.warn('离线数据库读取失败，已重建', error);
    await idbDel(DB_KEY).catch(() => undefined);
    saved = null;
    setInitialDatabase(null);
    db = openDatabase('/offline/study.db');
  }

  setPersistHandler((bytes) => {
    idbSet(DB_KEY, bytes).catch((error) => console.warn('离线数据保存失败', error));
  });

  const bundle = buildBundle();
  seedContent(db, bundle);
  flushPersistence();

  const router = createApi({
    db,
    root: '/',
    dataDir: '/offline',
    port: 0,
    offline: true,
  });

  setApiTransport(async (method, path, body) => {
    const localUrl = new URL(path, 'http://offline.local');
    const match = router.match(method, localUrl.pathname);
    if (!match) throw new ApiError(404, `离线版不支持这个接口：${path}`, 'offline_not_supported');
    try {
      const result = await match.handler({
        req: null as never,
        res: null as never,
        params: match.params,
        url: localUrl,
        body,
      });
      return result ?? null;
    } catch (error) {
      if (error instanceof HttpError) {
        throw new ApiError(error.status, error.message, error.code);
      }
      throw error;
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushPersistence();
  });
  window.addEventListener('pagehide', flushPersistence);
  window.addEventListener('pageshow', () => {
    /* 直接从 bfcache 恢复时无需处理 */
  });

}
