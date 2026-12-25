'use client';
import { useEffect, useRef } from 'react';

/**
 * Puts the keyboard back where it was when a window closes. The windows here have no trigger of
 * their own, so nothing else does it. If the button is gone because the order moved on, the
 * summary of the next step takes the focus.
 */
export function useReturnFocus(open: boolean, fallbackId: string) {
  const last = useRef<HTMLElement | null>(null);
  const was = useRef(false);
  useEffect(() => {
    const note = (e: FocusEvent) => { const el = e.target as HTMLElement; if (!el.closest('[role=dialog]') && el.matches('button, a')) last.current = el; };
    document.addEventListener('focusin', note);
    return () => document.removeEventListener('focusin', note);
  }, []);
  useEffect(() => {
    if (open) { was.current = true; return; }
    if (!was.current) return;
    was.current = false;
    // After the window has let go of the focus.
    const id = setTimeout(() => {
      if (document.activeElement && document.activeElement !== document.body) return;
      (last.current?.isConnected ? last.current : document.getElementById(fallbackId))?.focus();
    }, 50);
    return () => clearTimeout(id);
  }, [open, fallbackId]);
}
