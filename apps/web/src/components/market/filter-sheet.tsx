'use client';
import { useRef, useState, type ReactNode } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/button';
import { Sheet } from '@/components/ui/overlay';
import { useFilterNav } from './nav';

/** The filters on a phone. Results change behind it; the button at the bottom says how many are left. */
export function FilterSheet({ show, iconOnly, className, children }: { show: string; iconOnly?: boolean; className?: string; children: ReactNode }) {
  const t = useTranslations('market.filters');
  const { pending } = useFilterNav();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  // Sheet has no trigger of its own, so nothing else puts the keyboard back where it was.
  const change = (next: boolean) => { setOpen(next); if (!next) setTimeout(() => button.current?.focus()); };
  return (
    <>
      <Button ref={button} variant="secondary" aria-label={iconOnly ? t('title') : undefined} icon={<SlidersHorizontal className="size-4.5" aria-hidden />} className={cn(iconOnly && 'px-3', className)} onClick={() => setOpen(true)}>{!iconOnly && t('title')}</Button>
      <Sheet open={open} onOpenChange={change} side="left" title={t('title')} footer={<Button busy={pending} className="w-full" onClick={() => change(false)}>{show}</Button>}>{children}</Sheet>
    </>
  );
}
