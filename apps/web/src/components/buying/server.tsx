import 'server-only';
import { getLocale, getTranslations } from 'next-intl/server';
import type { Me } from '@zelo/shared';
import { Link, redirect } from '@/i18n/routing';
import { getMe } from '@/lib/server-api';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/feedback';
import { PageHeading } from '@/components/ui/misc';

/** The signed-in person. Visitors sign in first and come back to this page. */
export async function requireMe(path: string): Promise<Me> {
  const me = await getMe();
  if (!me) redirect({ href: `/login?next=${encodeURIComponent(path)}`, locale: await getLocale() });
  return me!;
}

/** Why there is nothing here for this kind of account, and where to go instead. */
export async function WrongAccount({ me, title }: { me: Me; title: string }) {
  return <><PageHeading title={title} /><Explain me={me} /></>;
}
async function Explain({ me }: { me: Me }) {
  const t = await getTranslations('buying.gate');
  if (me.org?.type === 'SUPPLIER') return <EmptyState title={t('supplierTitle')} body={t('supplierBody', { company: me.org.name })} action={<Button asChild><Link href="/orders">{t('supplierAction')}</Link></Button>} />;
  if (me.isAdmin) return <EmptyState title={t('adminTitle')} body={t('adminBody')} action={<div className="flex flex-wrap gap-2"><Button asChild><Link href="/admin">{t('adminAction')}</Link></Button><Button asChild variant="secondary"><Link href="/orders">{t('ordersAction')}</Link></Button></div>} />;
  return <EmptyState title={t('noCompanyTitle')} body={t('noCompanyBody')} action={<Button asChild><Link href="/market">{t('home')}</Link></Button>} />;
}
