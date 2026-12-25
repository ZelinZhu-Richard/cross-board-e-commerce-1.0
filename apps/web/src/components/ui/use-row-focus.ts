'use client';
import { useEffect, useRef } from 'react';

const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled)';

/**
 * A button or a row that is taken off the page takes the keyboard with it. This gives it to a control beside it in
 * the row, to the same control of the next row, or to the heading of the section. Call it once in the component that draws the rows.
 */
export function useRowFocus() {
  const last = useRef<{ el: HTMLElement; near: Element[]; fromEnd: number; section: Element | null } | null>(null);
  useEffect(() => {
    const note = (e: FocusEvent) => {
      const el = e.target as HTMLElement;
      // Dialogs and menus give the focus back by themselves.
      if (el.closest('[role=dialog], [role=menu]')) return;
      const row = el.closest('li, tr');
      const near = [row, row?.nextElementSibling, row?.previousElementSibling].filter((x) => !!x);
      const inRow = row ? [...row.querySelectorAll(FOCUSABLE)] : [];
      last.current = { el, near, fromEnd: inRow.length - inRow.indexOf(el), section: el.closest('section') };
    };
    // A click elsewhere is the person's own choice of place.
    const forget = () => { last.current = null; };
    document.addEventListener('focusin', note);
    document.addEventListener('pointerdown', forget, true);
    return () => { document.removeEventListener('focusin', note); document.removeEventListener('pointerdown', forget, true); };
  }, []);
  useEffect(() => {
    const was = last.current;
    if (!was || was.el.isConnected) return;
    last.current = null;
    if (document.activeElement && document.activeElement !== document.body) return;
    const controls = [...(was.near.find((x) => x.isConnected)?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])];
    const next = controls.at(-was.fromEnd) ?? controls.at(-1);
    if (next) return next.focus();
    const heading = (was.section?.isConnected ? was.section : document.getElementById('main'))?.querySelector<HTMLElement>('h1, h2');
    if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
  });
}
