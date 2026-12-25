'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { dropDraft, readDraft, writeDraft } from '@/lib/drafts';
import { useMe } from '@/components/shell/preferences';

interface Kept<V> { at: string; value: V }
/**
 * Keeps unsaved work in this browser tab, so a language switch, the back button or a crash does not
 * cost it. `found` is what an earlier visit left; nothing new is kept until the person decides about it.
 */
export function useDraft<V>(key: string, value: V, dirty: boolean) {
  const who = useMe()?.id ?? null;
  const [found, setFound] = useState<Kept<V> | null>(null);
  const [looked, setLooked] = useState(false);
  const latest = useRef(value);
  useEffect(() => { latest.current = value; });
  const clear = useCallback(() => dropDraft(who, key), [who, key]);
  useEffect(() => {
    try { const raw = readDraft(who, key); if (raw) setFound(JSON.parse(raw) as Kept<V>); } catch { /* damaged */ }
    setLooked(true);
  }, [who, key]);
  const live = useRef(false);
  const write = useCallback(() => { if (live.current) writeDraft(who, key, JSON.stringify({ at: new Date().toISOString(), value: latest.current } satisfies Kept<V>)); }, [who, key]);
  const on = looked && !found && dirty;
  useEffect(() => {
    if (!on) return;
    const timer = setTimeout(write, 600);
    return () => clearTimeout(timer);
  }, [value, on, write]);
  // Leaving within that moment must not lose the last words.
  useEffect(() => { live.current = on; }, [on]);
  useEffect(() => write, [write]);
  /** Forget the kept copy. Also stops the write on leaving. */
  const forget = useCallback(() => { live.current = false; clear(); setFound(null); }, [clear]);
  useEffect(() => { if (looked && !found && !dirty) clear(); }, [looked, found, dirty, clear]);
  return { found, forget };
}
