import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { AdminReportRow } from '@zelo/shared';
import { serverGet } from '@/lib/server-api';
import { requireAdmin } from '@/components/admin/data';
import { AdminHeading } from '@/components/admin/heading';
import { ReportsList } from '@/components/admin/reports-list';
import { EmptyState } from '@/components/ui/feedback';

type Props = { params: Promise<{ locale: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: 'admin.reports' });
  return { title: t('title'), robots: { index: false } };
}

export default async function AdminReportsPage({ params }: Props) {
  setRequestLocale((await params).locale);
  await requireAdmin();
  const [t, rows] = await Promise.all([getTranslations('admin.reports'), serverGet<AdminReportRow[]>('/admin/reports')]);
  const open = rows.filter((r) => !r.resolved);
  const closed = rows.filter((r) => r.resolved);
  return (
    <>
      <AdminHeading title={t('title')} body={t('body')} />
      {open.length ? <ReportsList rows={open} /> : <EmptyState title={t('empty')} body={t('emptyBody')} />}
      {closed.length > 0 && (
        <details className="mt-8">
          <summary className="inline-flex min-h-11 items-center rounded-sm font-medium text-navy underline-offset-4 hover:underline">{t('showResolved', { count: closed.length })}</summary>
          <div className="mt-2"><ReportsList rows={closed} /></div>
        </details>
      )}
    </>
  );
}
