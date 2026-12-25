'use client';
import { useSyncExternalStore } from 'react';

/** Up to four products to look at side by side. Lives in this browser tab only. */
export const MAX_COMPARE = 4;
const KEY = 'compare';
const listeners = new Set<() => void>();
let cache: { raw: string | null; ids: string[] } = { raw: null, ids: [] };
const NONE: string[] = [];
function read(): string[] {
  let raw: string | null = null;
  try { raw = sessionStorage.getItem(KEY); } catch { return NONE; }
  if (raw !== cache.raw) { let ids: string[] = []; try { ids = (JSON.parse(raw ?? '[]') as unknown[]).filter((x): x is string => typeof x === 'string').slice(0, MAX_COMPARE); } catch { /* damaged entry */ } cache = { raw, ids }; }
  return cache.ids;
}
function write(ids: string[]) { try { sessionStorage.setItem(KEY, JSON.stringify(ids)); } catch { /* private window */ } listeners.forEach((l) => l()); }

export function useCompare() {
  const ids = useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, read, () => NONE);
  return { ids, has: (id: string) => ids.includes(id), full: ids.length >= MAX_COMPARE, toggle: (id: string) => write(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id].slice(0, MAX_COMPARE)), clear: () => write([]) };
}
