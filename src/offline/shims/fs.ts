/** 离线版没有文件系统：数据库持久化走 IndexedDB，文件备份功能降级为空操作。 */

export function mkdirSync(): void {
  /* no-op */
}

export function writeFileSync(): void {
  /* no-op：离线版用 /api/backup/export-json 导出，不落文件 */
}

export function existsSync(): boolean {
  return false;
}

export function readFileSync(): never {
  throw new Error('离线版无法读取本地文件');
}

export function readdirSync(): string[] {
  return [];
}

export function statSync(): { size: number; isDirectory: () => boolean; mtime: Date } {
  return { size: 0, isDirectory: () => false, mtime: new Date() };
}

export function createReadStream(): never {
  throw new Error('离线版没有文件流');
}

export default {
  mkdirSync,
  writeFileSync,
  existsSync,
  readFileSync,
  readdirSync,
  statSync,
  createReadStream,
};
