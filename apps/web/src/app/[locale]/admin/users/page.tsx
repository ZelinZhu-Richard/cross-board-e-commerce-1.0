import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { AdminUserRow } from '@zelo/shared';
import { toQuery } from '@/lib/api';
import { serverGet } from '@/lib/server-api';
import { requireAdmin } from '@/components/admin/data';
import { AdminHeading } from '@/components/admin/heading';
import { UsersTable } from '@/components/admin/users-table';
import { AdminSearch } from '@/components/admin/search';
import { EmptyState } from '@/components/ui/feedback';

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ find?: string | string[] }> };
/** The API sends at most this many, newest first. */
const MAX = 200;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: 'admin.users' });
  return { title: t('title'), robots: { index: false } };
}

export default async function AdminUsersPage({ params, searchParams }: Props) {
  setRequestLocale((await params).locale);
  const me = await requireAdmin();
  const asked = (await searchParams).find;
  const q = (typeof asked === 'string' ? asked : '').trim().slice(0, 100);
  const [t, rows] = await Promise.all([getTranslations('admin.users'), serverGet<AdminUserRow[]>(`/admin/users${toQuery({ q })}`)]);
  return (
    <>
      <AdminHeading title={t('title')} body={t('body')}><AdminSearch q={q} label={t('search')} placeholder={t('searchHint')} /></AdminHeading>
      <p role="status" className="mb-3 text-sm text-steel">{rows.length === MAX ? t('newest', { count: MAX }) : q ? t('found', { count: rows.length, q }) : t('count', { count: rows.length })}</p>
      {rows.length ? <UsersTable rows={rows} myId={me.id} /> : <EmptyState title={q ? t('nothing', { q }) : t('empty')} body={q ? t('nothingBody') : undefined} />}
    </>
  );
}
