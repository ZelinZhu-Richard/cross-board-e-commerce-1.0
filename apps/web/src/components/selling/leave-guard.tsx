'use client';
import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { LOCALES } from '@zelo/shared';
import { useRouter } from '@/i18n/routing';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/overlay';

/**
 * Asks before a link takes the person away from unsaved work. Closing the tab gets the browser's own
 * question. Ways out that cannot be stopped (back button, menus) are covered by the kept draft.
 */
export function LeaveGuard({ active, onLeave }: { active: boolean; onLeave: () => void }) {
  const t = useTranslations('selling.editor');
  const router = useRouter();
  const locale = useLocale();
  const [to, setTo] = useState<string | null>(null);
  useEffect(() => {
    if (!active) return;
    const unload = (e: BeforeUnloadEvent) => e.preventDefault();
    const click = (e: MouseEvent) => {
      if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download') || a.origin !== location.origin || (a.pathname === location.pathname && a.search === location.search)) return;
      e.preventDefault();
      e.stopPropagation();
      setTo(a.pathname + a.search + a.hash);
    };
    window.addEventListener('beforeunload', unload);
    // On window and in the capture phase, so it runs before the router sees the click.
    window.addEventListener('click', click, true);
    return () => { window.removeEventListener('beforeunload', unload); window.removeEventListener('click', click, true); };
  }, [active]);
  const go = () => {
    const [, first, ...rest] = to!.split('/');
    onLeave();
    setTo(null);
    // The address already carries a language; the router adds it again itself.
    if ((LOCALES as readonly string[]).includes(first!)) router.push(`/${rest.join('/')}`, { locale: first as (typeof LOCALES)[number] });
    else router.push(to!, { locale });
  };
  return <Dialog open={!!to} onOpenChange={(o) => !o && setTo(null)} title={t('leaveTitle')} footer={<><Button variant="danger" onClick={go}>{t('leave')}</Button><Button onClick={() => setTo(null)}>{t('stay')}</Button></>}><p>{t('leaveBody')}</p></Dialog>;
}
