import { useSyncExternalStore } from 'react';
import type { FileView } from '@zelo/shared';
import { newId } from '@/lib/api';

/** A picked file. `view` is set once it is on the server. `upload` exists only in the tab where it was picked: a reload cannot bring the file back. */
export interface Attachment { key: string; name: string; view: FileView | null; upload?: () => Promise<FileView> }

/** Starts an upload when first asked, shares it with everyone who asks, and starts again after a failure. */
export function attach(file: File, send: (file: File) => Promise<FileView>): Attachment {
  let running: Promise<FileView> | null = null;
  return { key: newId(), name: file.name, view: null, upload: () => (running ??= send(file).catch((e: unknown) => { running = null; throw e; })) };
}

/** Files waiting in the message box, per person and conversation. Kept outside the page, so leaving a chat or changing the language does not drop them. */
const NONE: readonly Attachment[] = [];
const kept = new Map<string, readonly Attachment[]>();
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => { listeners.add(fn); return () => void listeners.delete(fn); };
export const attached = {
  of: (key: string) => kept.get(key) ?? NONE,
  change(key: string, fn: (now: readonly Attachment[]) => readonly Attachment[]) { kept.set(key, fn(attached.of(key))); listeners.forEach((l) => l()); },
  clear() { kept.clear(); listeners.forEach((l) => l()); },
};
export const useAttached = (key: string) => useSyncExternalStore(subscribe, () => attached.of(key), () => NONE);
