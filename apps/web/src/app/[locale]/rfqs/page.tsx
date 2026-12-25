import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { Locale, RfqRow } from '@zelo/shared';
import { Link, redirect } from '@/i18n/routing';
import { getMe, serverGet } from '@/lib/server-api';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/feedback';
import { PageHeading } from '@/components/ui/misc';
import { AccountNote } from '@/components/requests/account-note';
import { RequestList } from '@/components/requests/request-list';

type Props = { params: Promise<{ locale: Locale }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  return { title: (await getTranslations({ locale, namespace: 'requests.list' }))('title') };
}
export default async function RequestsPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [me, t] = await Promise.all([getMe(), getTranslations('requests.list')]);
  if (!me) redirect({ href: '/login?next=/rfqs', locale });
  if (me!.org?.type !== 'BUYER') return <AccountNote kind={me!.org ? 'supplier' : 'none'} />;
  const rows = await serverGet<RfqRow[]>('/rfqs');
  const start = <Button asChild><Link href="/rfqs/new">{t('new')}</Link></Button>;
  return (
    <div className="shell wrap-anywhere py-8 md:py-10">
      <PageHeading title={t('title')} actions={rows.length ? start : undefined} />
      {rows.length ? <RequestList initial={rows} /> : <EmptyState title={t('emptyTitle')} body={t('emptyBody')} action={start} />}
    </div>
  );
}
