import type { ApiError, ErrorCode } from '@zelo/shared';

export class ApiFailure extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    message: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message);
  }
}

export async function readResponse<T>(res: Response): Promise<T> {
  // An answer that breaks off half way throws here. It must not pass for an empty one.
  const raw = await res.text();
  let body: unknown = null;
  try { body = JSON.parse(raw); } catch { /* Empty, or a page from a proxy. */ }
  if (res.ok) return body as T;
  const e = (body ?? {}) as Partial<ApiError>;
  throw new ApiFailure(res.status, e.code ?? 'INTERNAL', e.message ?? res.statusText, e.fields);
}

/** Browser calls. Path starts with a slash and leaves out /api. */
async function call<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  try {
    const res = await fetch(`/api${path}`, {
      method,
      signal,
      credentials: 'same-origin',
      headers: body === undefined || body instanceof FormData ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
    });
    return await readResponse<T>(res);
  } catch (e) {
    // Running out of time is the same to a person as no connection. Being called off is not an error to show.
    if (e instanceof ApiFailure || (signal?.aborted && (signal.reason as Error | undefined)?.name !== 'TimeoutError')) throw e;
    throw new ApiFailure(0, 'INTERNAL', 'Network unavailable');
  }
}

export const api = {
  get: <T>(path: string, signal?: AbortSignal) => call<T>('GET', path, undefined, signal),
  post: <T>(path: string, body: unknown = {}, signal?: AbortSignal) => call<T>('POST', path, body, signal),
  put: <T>(path: string, body: unknown = {}) => call<T>('PUT', path, body),
  patch: <T>(path: string, body: unknown = {}) => call<T>('PATCH', path, body),
  delete: <T>(path: string) => call<T>('DELETE', path),
};

export function toQuery(params: Record<string, string | number | boolean | null | undefined>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') q.set(k, String(v));
  const s = q.toString();
  return s ? `?${s}` : '';
}

/** Works on plain-http pages too, where crypto.randomUUID is missing. */
export function newId(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}
