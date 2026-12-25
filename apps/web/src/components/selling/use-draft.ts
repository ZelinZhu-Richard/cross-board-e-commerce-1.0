'use client';
import { useCallback, useEffect, useRef, useState } from 'react';

interface Kept<V> { at: string; value: V }
/**
 * Keeps unsaved work in this browser tab, so a language switch, the back button or a crash does not
 * cost it. `found` is what an earlier visit left; nothing new is kept until the person decides about it.
 */
export function useDraft<V>(key: string, value: V, dirty: boolean) {
  const [found, setFound] = useState<Kept<V> | null>(null);
  const [looked, setLooked] = useState(false);
  const latest = useRef(value);
  useEffect(() => { latest.current = value; });
  const clear = useCallback(() => { try { sessionStorage.removeItem(key); } catch { /* private window */ } }, [key]);
  useEffect(() => {
    try { const raw = sessionStorage.getItem(key); if (raw) setFound(JSON.parse(raw) as Kept<V>); } catch { /* damaged or blocked */ }
    setLooked(true);
  }, [key]);
  const live = useRef(false);
  const write = useCallback(() => { if (live.current) try { sessionStorage.setItem(key, JSON.stringify({ at: new Date().toISOString(), value: latest.current } satisfies Kept<V>)); } catch { /* full or blocked */ } }, [key]);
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
