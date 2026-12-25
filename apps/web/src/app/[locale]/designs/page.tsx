import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { DesignRow, Locale } from '@zelo/shared';
import { Link, redirect } from '@/i18n/routing';
import { getMe, serverGet } from '@/lib/server-api';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/feedback';
import { PageHeading } from '@/components/ui/misc';
import { AccountNote } from '@/components/requests/account-note';
import { DesignWall } from '@/components/requests/design-wall';

type Props = { params: Promise<{ locale: Locale }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  return { title: (await getTranslations({ locale, namespace: 'requests.designs' }))('title') };
}
export default async function DesignsPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [me, t] = await Promise.all([getMe(), getTranslations('requests.designs')]);
  if (!me) redirect({ href: '/login?next=/designs', locale });
  const org = me!.org;
  if (!org) return <AccountNote kind="noDesigns" />;
  const rows = await serverGet<DesignRow[]>('/designs');
  return (
    <div className="shell py-8 md:py-10">
      <PageHeading title={t('title')} body={rows.length ? t(org.type === 'BUYER' ? 'bodyBuyer' : 'bodySupplier') : undefined} />
      {rows.length ? <DesignWall initial={rows} side={org.type} /> : <EmptyState title={t('emptyTitle')} body={t(org.type === 'BUYER' ? 'emptyBuyer' : 'emptySupplier')} action={<Button asChild><Link href="/messages">{t('openMessages')}</Link></Button>} />}
    </div>
  );
}
