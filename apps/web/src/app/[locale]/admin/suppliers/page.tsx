import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { AdminSupplierRow, AuditRow, VerificationStatus } from '@zelo/shared';
import { Link } from '@/i18n/routing';
import { serverGet } from '@/lib/server-api';
import { requireAdmin } from '@/components/admin/data';
import { FilterLinks } from '@/components/admin/filter-links';
import { AdminHeading } from '@/components/admin/heading';
import { SuppliersList } from '@/components/admin/suppliers-list';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/feedback';

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ status?: string | string[] }> };
const FILTERS = ['PENDING', 'VERIFIED', 'REJECTED', 'UNVERIFIED', 'ALL'] as const satisfies readonly (VerificationStatus | 'ALL')[];

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: 'admin.suppliers' });
  return { title: t('title'), robots: { index: false } };
}

export default async function AdminSuppliersPage({ params, searchParams }: Props) {
  setRequestLocale((await params).locale);
  await requireAdmin();
  const asked = (await searchParams).status;
  const status = FILTERS.find((f) => f === asked) ?? 'PENDING';
  const [t, rows, audit] = await Promise.all([getTranslations('admin.suppliers'), serverGet<AdminSupplierRow[]>(`/admin/suppliers${status === 'ALL' ? '' : `?status=${status}`}`), serverGet<AuditRow[]>('/admin/audit')]);
  const history: Record<string, AuditRow[]> = {};
  for (const a of audit) if (a.target && a.action.startsWith('supplier.')) (history[a.target] ??= []).push(a);
  return (
    <>
      <AdminHeading title={t('title')} body={t('body')}>
        <FilterLinks label={t('filter')} current={status} items={FILTERS.map((f) => ({ key: f, href: f === 'PENDING' ? '/admin/suppliers' : `/admin/suppliers?status=${f}`, text: t(`filters.${f}`) }))} />
      </AdminHeading>
      {rows.length ? <SuppliersList rows={rows} history={history} /> : <EmptyState title={t(`empty.${status}`)} action={status === 'ALL' ? undefined : <Button asChild variant="secondary"><Link href="/admin/suppliers?status=ALL">{t('showAll')}</Link></Button>} />}
      {rows.length > 0 && <p className="mt-4 text-sm text-steel">{t('limits')}</p>}
    </>
  );
}
