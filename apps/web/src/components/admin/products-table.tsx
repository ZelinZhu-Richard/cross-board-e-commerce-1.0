'use client';
import { useLocale, useTranslations } from 'next-intl';
import { pickText, type AdminProductRow, type Locale } from '@zelo/shared';
import { Link } from '@/i18n/routing';
import { api } from '@/lib/api';
import { Time } from '@/components/ui/time';
import { ConfirmButton } from './confirm-button';
import { isDemoId } from './demo';
import { DemoBadge, StatusBadge } from './status';
import { Cell, Row, Table } from './table';

export function ProductsTable({ rows }: { rows: AdminProductRow[] }) {
  const t = useTranslations('admin.products');
  const locale = useLocale() as Locale;
  return (
    <Table actions label={t('title')} head={[t('product'), t('supplier'), t('state'), t('added'), t('action')]}>
      {rows.map((p) => {
        const name = pickText(p.title, locale) || t('untitled');
        const blocked = p.status === 'BLOCKED';
        return (
          <Row key={p.id}>
            <Cell className="max-lg:block lg:w-2/5">
              {p.status === 'PUBLISHED' ? <Link href={`/product/${p.slug}`} className="font-medium underline-offset-4 hover:underline">{name}</Link> : <span className="font-medium">{name}</span>}
              {isDemoId(p.id) && <span className="ml-2"><DemoBadge /></span>}
            </Cell>
            <Cell label={t('supplier')}>{p.supplierName}</Cell>
            <Cell label={t('state')}><StatusBadge status={p.status} /></Cell>
            <Cell label={t('added')}><Time value={p.createdAt} className="whitespace-nowrap" /></Cell>
            <Cell className="max-lg:pt-3 lg:text-right">
              {/* One button for both ways, so the keyboard stays on the row. */}
              <ConfirmButton label={t(blocked ? 'unblock' : 'block')} about={t(blocked ? 'unblockNamed' : 'blockNamed', { name })} danger={!blocked} title={t(blocked ? 'unblockTitle' : 'blockTitle', { name })} confirm={t(blocked ? 'unblock' : 'block')} done={t(blocked ? 'unblocked' : 'blocked', { name })}
                note={blocked ? { label: t('note'), hint: t('noteHint') } : { label: t('reason'), hint: t('reasonHint'), required: t('reasonMissing') }}
                run={(reason) => api.post(`/admin/products/${p.id}/block`, { blocked: !blocked, reason: reason || undefined })}>
                <p>{t(blocked ? 'unblockBody' : 'blockBody', { supplier: p.supplierName })}</p>
              </ConfirmButton>
            </Cell>
          </Row>
        );
      })}
    </Table>
  );
}
