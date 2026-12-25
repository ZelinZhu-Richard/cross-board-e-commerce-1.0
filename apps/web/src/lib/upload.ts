import { MAX_FILE_BYTES, type FileView, type UploadedFile } from '@zelo/shared';
import { api, ApiFailure } from './api';

/** Slowest connection we wait for, in bytes per second. A minute more covers the check on the server. */
const SLOWEST = 20_000;

/** The server takes this many at once from one person, so the rest wait here. */
const AT_ONCE = 3;
let sending = 0;
const waiting: (() => void)[] = [];
async function inTurn<T>(job: () => Promise<T>): Promise<T> {
  // Whoever finishes hands its place on, so nobody who arrives in between can take it.
  if (sending < AT_ONCE) sending += 1; else await new Promise<void>((go) => waiting.push(go));
  try { return await job(); } finally { const next = waiting.shift(); if (next) next(); else sending -= 1; }
}

export async function uploadTo(path: string, file: File): Promise<FileView> {
  // Asked here as well: a server that stops reading half way looks like a lost connection.
  if (file.size > MAX_FILE_BYTES) throw new ApiFailure(413, 'FILE_TOO_LARGE', 'File too large');
  const body = new FormData();
  body.append('file', file);
  return inTurn(async () => ({ isAi: false, ...(await api.post<UploadedFile>(path, body, AbortSignal.timeout(60_000 + Math.round((file.size / SLOWEST) * 1000)))) }));
}
