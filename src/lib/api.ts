export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, message: string, code = 'error') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export type ApiTransport = (
  method: string,
  path: string,
  body?: unknown,
) => Promise<unknown>;

let apiTransport: ApiTransport | null = null;

/** 离线版在启动时注入本地 transport，请求不再走网络。 */
export function setApiTransport(transport: ApiTransport | null): void {
  apiTransport = transport;
}

async function parseResponse(res: Response): Promise<unknown> {
  const text = await res.text();
  let payload: unknown = null;
  if (text) {
    try { payload = JSON.parse(text); } catch { payload = text; }
  }
  if (!res.ok) {
    const p = (payload ?? {}) as { message?: string; error?: string };
    throw new ApiError(res.status, p.message ?? `请求失败（${res.status}）`, p.error ?? 'error');
  }
  return payload;
}

export async function apiGet<T>(path: string, signal?: AbortSignal): Promise<T> {
  if (apiTransport) return (await apiTransport('GET', path)) as T;
  const res = await fetch(path, { signal, headers: { Accept: 'application/json' } });
  return (await parseResponse(res)) as T;
}

export async function apiSend<T>(method: 'POST' | 'PATCH' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T> {
  if (apiTransport) return (await apiTransport(method, path, body)) as T;
  const res = await fetch(path, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return (await parseResponse(res)) as T;
}

export const apiPost = <T,>(path: string, body?: unknown) => apiSend<T>('POST', path, body);
export const apiPatch = <T,>(path: string, body?: unknown) => apiSend<T>('PATCH', path, body);
export const apiPut = <T,>(path: string, body?: unknown) => apiSend<T>('PUT', path, body);

export function qs(params: Record<string, string | number | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

export function download(path: string): void {
  const a = document.createElement('a');
  a.href = path;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}
