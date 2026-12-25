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
    return <div className="shell py-16"><h1 className="sr-only">{t('title')}</h1><EmptyState title={t('title')} body={me.org ? t('buyer') : t('none')} action={<Button asChild variant="secondary"><Link href="/market">{t('browse')}</Link></Button>} /></div>;
  }
  return page({ ...me, org: me.org });
}
