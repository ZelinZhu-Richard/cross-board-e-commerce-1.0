import type { Metadata } from 'next';
import { getLocale, getTranslations, setRequestLocale } from 'next-intl/server';
import type { AdminProductRow, AdminSupplierRow, AdminUserRow, AuditRow, Locale } from '@zelo/shared';
import { Link } from '@/i18n/routing';
import { serverGet } from '@/lib/server-api';
import { actionKey, AREAS, areaOf, auditFacts, targetNames, type Area } from '@/components/admin/audit-text';
import { requireAdmin } from '@/components/admin/data';
import { FilterLinks } from '@/components/admin/filter-links';
import { AdminHeading } from '@/components/admin/heading';
import { Cell, Row, Table } from '@/components/admin/table';
import { EmptyState } from '@/components/ui/feedback';
import { Time } from '@/components/ui/time';

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ area?: string | string[] }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: 'admin.audit' });
  return { title: t('title'), robots: { index: false } };
}

export default async function AdminAuditPage({ params, searchParams }: Props) {
  setRequestLocale((await params).locale);
  await requireAdmin();
  const locale = (await getLocale()) as Locale;
  const asked = (await searchParams).area;
  const area: Area | 'all' = AREAS.find((a) => a === asked) ?? 'all';
  const [t, s, all, suppliers, products, users] = await Promise.all([
    getTranslations('admin.audit'), getTranslations('admin'), serverGet<AuditRow[]>('/admin/audit'), serverGet<AdminSupplierRow[]>('/admin/suppliers'), serverGet<AdminProductRow[]>('/admin/products'), serverGet<AdminUserRow[]>('/admin/users'),
  ]);
  const names = targetNames(locale, suppliers, products, users);
  const rows = area === 'all' ? all : all.filter((r) => areaOf(r.action) === area);
  const word = (key: string, raw: string) => (s.has(key) ? s(key) : raw);
  const target = (id: string | null) => {
    const known = id ? names.get(id) : undefined;
    return known ? <Link href={known.href} className="underline-offset-4 hover:underline">{known.name}</Link> : id ? <span className="text-xs break-all text-steel">{id}</span> : null;
  };
  return (
    <>
      <AdminHeading title={t('title')} body={t('body')}>
        <FilterLinks label={t('filter')} current={area} items={(['all', ...AREAS] as const).map((a) => ({ key: a, href: a === 'all' ? '/admin/audit' : `/admin/audit?area=${a}`, text: t(`areas.${a}`) }))} />
      </AdminHeading>
      {rows.length ? (
        <Table label={t('title')} head={[t('when'), t('who'), t('what'), t('target'), t('detail')]}>
          {rows.map((r) => {
            const f = auditFacts(r, locale);
            const subject = r.action === 'report.resolve' ? f.subject : r.target;
            return (
              <Row key={r.id}>
                <Cell label={t('when')} className="whitespace-nowrap"><Time value={r.createdAt} format="full" /></Cell>
                <Cell label={t('who')}>{r.actor ?? t('nobody')}</Cell>
                <Cell label={t('what')}><span className="font-medium">{word(`audit.actions.${actionKey(r.action)}`, r.action)}</span></Cell>
                <Cell label={t('target')}>{target(subject) ?? <span className="text-steel">{t('none')}</span>}</Cell>
                <Cell className="max-lg:block lg:w-1/4 lg:text-left">
                  {f.names && <p>{t('renamed', f.names)}</p>}
                  {f.from && f.to && <p>{t('fromTo', { from: word(`status.${f.from}`, f.from), to: word(`status.${f.to}`, f.to) })}</p>}
                  {f.role && <p>{t('role', { role: word(`audit.roles.${f.role}`, f.role) })}</p>}
                  {f.figuresDiffer && <p>{t('figuresDiffer')}</p>}
                  {f.note && <p className="break-words whitespace-pre-wrap text-steel">{f.note}</p>}
                </Cell>
              </Row>
            );
          })}
        </Table>
      ) : <EmptyState title={t('empty')} />}
      {all.length === 200 && <p className="mt-4 text-sm text-steel">{t('limit')}</p>}
    </>
  );
}
