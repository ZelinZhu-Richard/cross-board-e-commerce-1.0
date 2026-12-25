'use client';
import { useTranslations } from 'next-intl';
import type { OrderRow } from '@zelo/shared';
import { Link } from '@/i18n/routing';
import { cn } from '@/lib/cn';
import { T } from '@/components/ui/misc';
import { Money } from '@/components/ui/money';
import { Time } from '@/components/ui/time';
import { thumb } from '../buying/options';
import { OrderStatusBadge } from './status';

/** Orders as a table; on a phone each row folds into photo, words and total. */
export function OrderTable({ orders, view }: { orders: OrderRow[]; view: 'buying' | 'selling' | 'all' }) {
  const t = useTranslations('buying');
  const head = 'px-3 pb-2 text-left text-sm font-normal text-steel first:pl-0 last:pr-0';
  const cell = 'px-3 py-3.5 first:pl-0 last:pr-0';
  const now = (o: OrderRow) => (view === 'buying' && o.status === 'AWAITING_PAYMENT' ? t('orders.payNext') : view === 'buying' && o.status === 'SHIPPED' ? t('orders.confirmNext') : o.status === 'IN_PROGRESS' ? t(`steps.${o.stage}.done`) : null);
  const image = (o: OrderRow) => (o.imageUrl ? <img src={thumb(o.imageUrl)} alt="" loading="lazy" className="size-16 shrink-0 rounded-md bg-mist object-cover" /> : <div className="size-16 shrink-0 rounded-md bg-mist" />);
  const more = (o: OrderRow) => o.itemCount > 1 && <span className="font-normal text-steel"> {t('orders.more', { count: o.itemCount - 1 })}</span>;
  return (
    <>
      <table className="hidden w-full text-sm wrap-normal md:table">
        <thead className="border-b-2 border-ink"><tr>
          <th scope="col" className={head}>{t('orders.columns.order')}</th>
          {view !== 'selling' && <th scope="col" className={head}>{t('orders.columns.supplier')}</th>}
          {view !== 'buying' && <th scope="col" className={head}>{t('orders.columns.buyer')}</th>}
          <th scope="col" className={head}>{t('orders.columns.status')}</th><th scope="col" className={head}>{t('orders.columns.placed')}</th><th scope="col" className={`${head} text-right`}>{t('orders.columns.total')}</th>
        </tr></thead>
        <tbody className="divide-y border-b">
          {orders.map((o) => (
            <tr key={o.id} className="group relative hover:bg-mist">
              <td className={cell}><div className="flex items-center gap-4">{image(o)}<div className="min-w-0"><p className="max-w-md font-medium wrap-anywhere"><Link href={`/orders/${o.id}`} className="after:absolute after:inset-0 group-hover:underline"><T text={o.title} /></Link>{more(o)}</p><p className="data mt-0.5 text-steel">{o.number}, {t(`kinds.${o.kind}`)}</p></div></div></td>
              {view !== 'selling' && <td className={cn(cell, 'min-w-36 wrap-anywhere')}><T text={o.supplier.names} fallback={o.supplier.name} /></td>}
              {view !== 'buying' && <td className={cn(cell, 'min-w-36 wrap-anywhere')}><T text={o.buyer.names} fallback={o.buyer.name} /></td>}
              <td className={cell}><OrderStatusBadge status={o.status} />{now(o) && <span className="mt-1 block text-xs text-steel">{now(o)}</span>}</td>
              <td className={`${cell} data whitespace-nowrap`}><Time value={o.createdAt} /></td>
              <td className={`${cell} text-right font-semibold`}><Money amount={o.total} currency={o.currency} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="divide-y border-y md:hidden">
        {orders.map((o) => (
          <li key={o.id} className="relative flex gap-4 py-4">
            {image(o)}
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-medium"><Link href={`/orders/${o.id}`} className="after:absolute after:inset-0"><T text={o.title} /></Link>{more(o)}</p>
              <p className="mt-0.5 text-steel">{view === 'selling' ? <T text={o.buyer.names} fallback={o.buyer.name} /> : <T text={o.supplier.names} fallback={o.supplier.name} />}</p>
              <p className="data mt-0.5 text-steel">{o.number}, <Time value={o.createdAt} /></p>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2"><span className="flex flex-wrap items-center gap-x-2 gap-y-1"><OrderStatusBadge status={o.status} />{now(o) && <span className="text-xs text-steel">{now(o)}</span>}</span><Money amount={o.total} currency={o.currency} className="font-semibold" /></div>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
