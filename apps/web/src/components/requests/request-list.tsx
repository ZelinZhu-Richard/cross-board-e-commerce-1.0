'use client';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import type { RfqRow } from '@zelo/shared';
import { Link } from '@/i18n/routing';
import { api } from '@/lib/api';
import { Badge } from '@/components/ui/misc';
import { Money } from '@/components/ui/money';
import { Time } from '@/components/ui/time';
import { useLive } from './use-live';

export function RequestList({ initial }: { initial: RfqRow[] }) {
  const t = useTranslations('requests.list');
  const format = useFormatter();
  useLive('rfqs');
  const { data: rows } = useQuery({ queryKey: ['rfqs'], queryFn: ({ signal }) => api.get<RfqRow[]>('/rfqs', signal), initialData: initial, staleTime: 0 });
  const status = (r: RfqRow) => (r.closed ? <Badge>{t('closed')}</Badge> : <Badge tone="ok">{t('open')}</Badge>);
  const th = 'py-2 pr-6 text-left text-xs font-medium text-steel';
  return (
    <>
      <table className="data w-full border-t text-sm">
        <caption className="sr-only">{t('title')}</caption>
        <thead className="border-b max-md:sr-only"><tr>
          <th scope="col" className={th}>{t('request')}</th><th scope="col" className={`${th} text-right max-lg:hidden`}>{t('quantity')}</th><th scope="col" className={`${th} max-md:hidden`}>{t('sent')}</th><th scope="col" className={`${th} max-lg:hidden`}>{t('answerBy')}</th>
          <th scope="col" className={`${th} max-md:hidden`}>{t('offers')}</th><th scope="col" className={`${th} text-right`}>{t('lowest')}</th><th scope="col" className={`${th} pr-0 max-md:hidden`}>{t('status')}</th>
        </tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="relative border-b align-top transition-colors hover:bg-mist">
              <th scope="row" className="py-4 pr-6 text-left font-normal">
                <Link href={`/rfqs/${r.id}`} className="text-base font-semibold break-words [font-stretch:100%] after:absolute after:inset-0 hover:underline" lang={r.locale === 'zh' ? 'zh-Hans' : 'en'}>{r.title}</Link>
                <span className="mt-0.5 block text-xs text-steel">{r.number}</span>
                <span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-steel md:hidden">{status(r)}<span>{t('offersOf', { quotes: r.quotes, suppliers: r.suppliers })}</span><Time value={r.createdAt} /></span>
              </th>
              <td className="py-4 pr-6 text-right max-lg:hidden">{r.fields.quantity ? format.number(r.fields.quantity) : t('notGiven')}</td>
              <td className="py-4 pr-6 max-md:hidden"><Time value={r.createdAt} /></td>
              <td className="py-4 pr-6 max-lg:hidden">{r.closesAt ? <Time value={r.closesAt} /> : <span className="text-steel">{t('noDate')}</span>}</td>
              <td className="py-4 pr-6 max-md:hidden">{t('offersOf', { quotes: r.quotes, suppliers: r.suppliers })}</td>
              <td className="py-4 text-right md:pr-6">{r.bestTotal ? <span className="inline-flex flex-col items-end text-base font-semibold"><Money amount={r.bestTotal.amount} currency={r.bestTotal.currency} /><span className="text-xs font-normal text-steel md:hidden" aria-hidden>{t('lowest')}</span></span> : <span className="text-steel"><span className="max-md:hidden">{t('noneYet')}</span><span className="md:hidden">{t('noOffer')}</span></span>}</td>
              <td className="py-4 max-md:hidden">{status(r)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-4 max-w-prose text-xs text-steel">{t('lowestNote')}</p>
    </>
  );
}
