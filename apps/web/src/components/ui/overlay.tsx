'use client';
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { Dialog as D } from 'radix-ui';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/cn';
import { IconButton } from './button';

interface OverlayProps { open: boolean; onOpenChange: (open: boolean) => void; title: string; description?: string; children: ReactNode; footer?: ReactNode; className?: string }

/**
 * Gives the keyboard back to where it was. Our dialogs open by state and have no trigger of their own, so
 * without this it would start again at the top of the page. When the button that opened it is gone (its row
 * was removed), the heading of the section takes the focus.
 */
function useReturnFocus(open: boolean) {
  const from = useRef<{ opener: HTMLElement; section: Element | null } | null>(null);
  useLayoutEffect(() => {
    const el = document.activeElement;
    if (open && el instanceof HTMLElement && el !== document.body) from.current = { opener: el, section: el.closest('section') };
  }, [open]);
  useEffect(() => {
    if (open || !from.current) return;
    const { opener, section } = from.current;
    from.current = null;
    const timer = setTimeout(() => {
      if (document.activeElement && document.activeElement !== document.body) return; // The page already put it somewhere.
      if (opener.isConnected) return opener.focus();
      const heading = section?.querySelector<HTMLElement>('h2');
      if (heading) { heading.tabIndex = -1; heading.focus(); }
    }, 0);
    return () => clearTimeout(timer);
  }, [open]);
}

function Frame({ open, onOpenChange, title, description, children, footer, panel }: Omit<OverlayProps, 'className'> & { panel: string }) {
  const t = useTranslations('common');
  useReturnFocus(open);
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 bg-ink/45" />
        <D.Content className={cn('fixed z-50 flex flex-col bg-white shadow-float outline-none', panel)} {...(description ? {} : { 'aria-describedby': undefined })}>
          <div className="flex items-start justify-between gap-4 border-b py-3 pr-3 pl-5">
            <div className="py-1.5">
              <D.Title className="text-lg">{title}</D.Title>
              {description && <D.Description className="mt-1 text-sm text-steel">{description}</D.Description>}
            </div>
            <D.Close asChild><IconButton label={t('close')}><X className="size-5" /></IconButton></D.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">{children}</div>
          {footer && <div className="flex flex-wrap justify-end gap-2 border-t px-5 py-3">{footer}</div>}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

/** Centred dialog; fills the screen from the bottom on phones. */
export const Dialog = ({ className, ...p }: OverlayProps) => (
  <Frame {...p} panel={cn('inset-x-0 bottom-0 max-h-[92dvh] rounded-t-lg md:inset-auto md:top-1/2 md:left-1/2 md:w-[min(92vw,36rem)] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-lg', className)} />
);
/** Panel from the side, for filters and menus. */
export const Sheet = ({ className, side = 'right', ...p }: OverlayProps & { side?: 'left' | 'right' }) => (
  <Frame {...p} panel={cn('inset-y-0 w-[min(92vw,26rem)]', side === 'right' ? 'right-0' : 'left-0', className)} />
);
