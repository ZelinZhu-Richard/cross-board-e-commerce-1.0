'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ACCEPTED_CHAT_FILES, MAX_FILE_BYTES, type FileView } from '@zelo/shared';
import { ApiFailure } from '@/lib/api';
import { uploadTo } from '@/lib/upload';

const PICTURES: readonly string[] = ACCEPTED_CHAT_FILES.find((k) => k.kind === 'picture')!.mimes;
export interface Upload { key: string; name: string; preview: string; file: File; state: 'waiting' | 'sending' | 'failed'; error?: unknown }
let last = 0;

/**
 * Sends pictures one after another, so they arrive in the order they were chosen. Each file shows its
 * own state and a failed one can be sent again without the others.
 */
export function useUploads(purpose: 'PRODUCT' | 'STOREFRONT', onDone: (file: FileView) => void) {
  const [items, setItems] = useState<Upload[]>([]);
  const [batch, setBatch] = useState({ done: 0, total: 0 });
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; });
  const open = useRef(new Set<string>());
  const sending = useRef(false);
  useEffect(() => { const urls = open.current; return () => urls.forEach((u) => URL.revokeObjectURL(u)); }, []);
  const drop = useCallback((u: Upload) => { URL.revokeObjectURL(u.preview); open.current.delete(u.preview); setItems((l) => l.filter((x) => x.key !== u.key)); }, []);
  const next = items.find((u) => u.state === 'waiting');

  useEffect(() => {
    if (!next || sending.current) return;
    sending.current = true;
    setItems((l) => l.map((x) => (x.key === next.key ? { ...x, state: 'sending' } : x)));
    uploadTo(`/files?purpose=${purpose}`, next.file)
      .then((f) => { done.current(f); setBatch((b) => ({ ...b, done: b.done + 1 })); drop(next); })
      .catch((error: unknown) => { setBatch((b) => ({ ...b, total: b.total - 1 })); setItems((l) => l.map((x) => (x.key === next.key ? { ...x, state: 'failed', error } : x))); })
      .finally(() => { sending.current = false; setItems((l) => [...l]); });
  }, [next, items, purpose, drop]);

  const active = items.some((u) => u.state !== 'failed');
  const add = useCallback((files: File[]) => {
    const fresh = files.map((file): Upload => {
      const preview = URL.createObjectURL(file);
      open.current.add(preview);
      // The server checks again; saying so now saves a long wait on a slow line.
      const error = !PICTURES.includes(file.type) ? new ApiFailure(415, 'FILE_TYPE', '') : file.size > MAX_FILE_BYTES ? new ApiFailure(413, 'FILE_TOO_LARGE', '') : undefined;
      return { key: `u${++last}`, name: file.name, preview, file, state: error ? 'failed' : 'waiting', error };
    });
    const sendable = fresh.filter((u) => u.state === 'waiting').length;
    setBatch((b) => (sending.current ? { ...b, total: b.total + sendable } : { done: 0, total: sendable }));
    setItems((l) => [...l, ...fresh]);
  }, []);
  const retry = useCallback((u: Upload) => { setBatch((b) => (sending.current ? { ...b, total: b.total + 1 } : { done: 0, total: 1 })); setItems((l) => l.map((x) => (x.key === u.key ? { ...x, state: 'waiting', error: undefined } : x))); }, []);
  return { items, active, batch, add, retry, drop };
}
export type Uploads = ReturnType<typeof useUploads>;
