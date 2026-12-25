import 'server-only';
import type { ReactNode } from 'react';
import { getTranslations } from 'next-intl/server';
import type { Me } from '@zelo/shared';
import { Link, redirect } from '@/i18n/routing';
import { getMe } from '@/lib/server-api';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/feedback';

/** Suppliers get the page. Visitors sign in and come back; anyone else reads why it is not for them. */
export async function sellerPage(locale: string, path: string, page: (me: Me & { org: NonNullable<Me['org']> }) => Promise<ReactNode>): Promise<ReactNode> {
  const me = await getMe();
  if (!me) return redirect({ href: `/login?next=${encodeURIComponent(path)}`, locale });
  if (me.org?.type !== 'SUPPLIER') {
    const t = await getTranslations('selling.gate');
    return <div className="shell py-16"><EmptyState heading title={t('title')} body={me.org ? t('buyer') : t('none')} action={<Button asChild variant="secondary"><Link href="/market">{t('browse')}</Link></Button>} /></div>;
  }
  const inside = await page({ ...me, org: me.org });
  return me.org.suspended ? <><div className="shell pt-8"><SuspendedNotice reason={me.org.suspended.reason} /></div>{inside}</> : inside;
}

/** Everything still opens while a company is suspended, because its orders go on. Why nobody can find it has to be said. */
export async function SuspendedNotice({ reason }: { reason: string }) {
  const t = await getTranslations('selling.gate');
  return (
    <div role="status" className="rounded-lg bg-alert-tint px-5 py-4">
      <p className="font-semibold text-alert">{t('suspendedTitle')}</p>
      <p className="mt-1 max-w-prose text-sm">{t('suspendedBody')}</p>
      <p className="mt-3 text-sm font-medium">{t('suspendedReason')}</p>
      <blockquote className="mt-1 max-w-prose border-l-2 border-alert pl-3 text-sm break-words whitespace-pre-wrap">{reason}</blockquote>
    </div>
  );
}
