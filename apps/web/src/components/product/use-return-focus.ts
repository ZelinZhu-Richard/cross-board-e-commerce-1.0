'use client';
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';

/**
 * Puts keyboard focus back where it was when a dialog closes. The shared Dialog has no trigger of its own,
 * so without this focus falls back to the top of the page. Call the returned function first when the opening
 * button is about to be disabled, since a disabled button has already lost focus by the time the dialog opens.
 */
export function useReturnFocus(open: boolean) {
  const from = useRef<HTMLElement | null>(null);
  const was = useRef(false);
  const remember = useCallback(() => { from.current = document.activeElement as HTMLElement | null; }, []);
  useLayoutEffect(() => { if (open && (!from.current?.isConnected || document.activeElement !== document.body)) remember(); }, [open, remember]);
  useEffect(() => {
    if (was.current && !open) {
      const el = from.current;
      from.current = null;
      // After the dialog has let go of focus and the page behind it can be reached again.
      setTimeout(() => { if (el?.isConnected && (document.activeElement === document.body || !document.activeElement)) el.focus(); }, 0);
    }
    was.current = open;
  }, [open]);
  return remember;
}
