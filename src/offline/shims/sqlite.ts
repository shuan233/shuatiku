/**
 * 浏览器内 SQLite 适配层：用 sql.js（WASM）实现 node:sqlite 的 DatabaseSync 子集，
 * 让 server/ 下的业务代码（批改、错题、复习、进度）在离线版里原样复用。
 * 数据库文件以 Uint8Array 形式持久化到 IndexedDB，写入后防抖保存。
 */

/* eslint-disable @typescript-eslint/no-explicit-any */
import type { BindParams, Database, SqlJsStatic } from 'sql.js';

let SQL: SqlJsStatic | null = null;
let pendingBytes: Uint8Array | null = null;
let persistHandler: ((bytes: Uint8Array) => void) | null = null;
let activeDb: Database | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;

export function setSqlModule(mod: SqlJsStatic): void {
  SQL = mod;
}

export function setInitialDatabase(bytes: Uint8Array | null): void {
  pendingBytes = bytes;
}

export function setPersistHandler(fn: ((bytes: Uint8Array) => void) | null): void {
  persistHandler = fn;
}

function saveNow(): void {
  if (!persistHandler || !activeDb) return;
  try {
    persistHandler(activeDb.export());
  } catch {
    /* 存储失败不阻断答题，下一次写入会重试 */
  }
}

function scheduleSave(): void {
  if (!persistHandler || saveTimer !== null) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    saveNow();
  }, 600);
}

/** 页面隐藏/退出前立即落盘。 */
export function flushPersistence(): void {
  if (saveTimer !== null) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  saveNow();
}

type Param = string | number | null | Uint8Array;

function bindParams(statement: { bind: (values?: BindParams) => boolean }, params: unknown[]): void {
  if (!params.length) return;
  statement.bind(params.map((p) => (p === undefined ? null : p)) as BindParams);
}

class Statement {
  private sql: string;

  constructor(private db: Database, sql: string) {
    this.sql = sql;
  }

  all(...params: unknown[]): any[] {
    const stmt = this.db.prepare(this.sql);
    try {
      bindParams(stmt, params as Param[]);
      const rows: any[] = [];
      while (stmt.step()) rows.push(stmt.getAsObject());
      return rows;
    } finally {
      stmt.free();
    }
  }

  get(...params: unknown[]): any {
    return this.all(...params)[0];
  }

  run(...params: unknown[]): { changes: number; lastInsertRowid: number } {
    const stmt = this.db.prepare(this.sql);
    try {
      bindParams(stmt, params as Param[]);
      stmt.step();
      const changes = this.db.getRowsModified();
      const result = this.db.exec('SELECT last_insert_rowid() AS id');
      const lastInsertRowid = Number(result?.[0]?.values?.[0]?.[0] ?? 0);
      return { changes, lastInsertRowid };
    } finally {
      stmt.free();
      scheduleSave();
    }
  }
}

export class DatabaseSync {
  private db: Database;

  constructor(_file?: string) {
    if (!SQL) throw new Error('sql.js 尚未初始化');
    this.db = pendingBytes ? new SQL.Database(pendingBytes) : new SQL.Database();
    pendingBytes = null;
    activeDb = this.db;
  }

  exec(sql: string): void {
    this.db.run(sql);
    scheduleSave();
  }

  prepare(sql: string): Statement {
    return new Statement(this.db, sql);
  }

  close(): void {
    if (activeDb === this.db) {
      saveNow();
      activeDb = null;
    }
    this.db.close();
  }
}

export default { DatabaseSync };
