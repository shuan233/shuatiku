/** 浏览器版 path：只实现服务端代码用到的一小部分（join/dirname/basename/resolve/extname）。 */

export const sep = '/';

export function normalize(input: string): string {
  const parts: string[] = [];
  for (const part of input.replace(/\\/g, '/').split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') parts.pop();
    else parts.push(part);
  }
  return (input.startsWith('/') ? '/' : '') + parts.join('/');
}

export function join(...parts: string[]): string {
  return normalize(parts.filter(Boolean).join('/'));
}

export function dirname(input: string): string {
  const normalized = input.replace(/\\/g, '/').replace(/\/+$/, '');
  const index = normalized.lastIndexOf('/');
  if (index < 0) return '.';
  if (index === 0) return '/';
  return normalized.slice(0, index);
}

export function basename(input: string, ext?: string): string {
  const normalized = input.replace(/\\/g, '/').replace(/\/+$/, '');
  const name = normalized.slice(normalized.lastIndexOf('/') + 1);
  if (ext && name.endsWith(ext)) return name.slice(0, -ext.length);
  return name;
}

export function extname(input: string): string {
  const name = basename(input);
  const index = name.lastIndexOf('.');
  return index > 0 ? name.slice(index) : '';
}

export function resolve(...parts: string[]): string {
  let resolved = '';
  for (const part of parts) {
    if (part.startsWith('/')) resolved = part;
    else resolved = `${resolved}/${part}`;
  }
  return normalize(resolved || '.');
}

export default { sep, normalize, join, dirname, basename, extname, resolve };
