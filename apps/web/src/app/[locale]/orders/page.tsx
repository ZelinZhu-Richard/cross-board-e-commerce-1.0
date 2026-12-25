import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { OrderRow, OrderStatus, Page } from '@zelo/shared';
import { Link, redirect } from '@/i18n/routing';
import { toQuery } from '@/lib/api';
import { getMe, serverGet } from '@/lib/server-api';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/feedback';
import { PageHeading } from '@/components/ui/misc';
import { Pager } from '@/components/ui/pager';
import { requireMe, WrongAccount } from '@/components/buying/server';
import { OrderTable } from '@/components/orders/order-table';
import { LiveRefresh } from '@/components/orders/use-order';

const STATUSES = ['AWAITING_PAYMENT', 'IN_PROGRESS', 'SHIPPED', 'DELIVERED', 'CANCELLED'] as const satisfies readonly OrderStatus[];
type Props = { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
type View = 'buying' | 'selling' | 'all';
const TITLE = { buying: 'title', selling: 'sellingTitle', all: 'allTitle' } as const;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const me = await getMe();
  return { title: (await getTranslations({ locale, namespace: 'buying.orders' }))(me?.org?.type === 'SUPPLIER' ? 'sellingTitle' : me?.org || !me ? 'title' : 'allTitle') };
}

export default async function OrdersPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const asked = await searchParams;
  const status = STATUSES.find((s) => s === asked.status);
  const page = Math.min(10_000, Math.max(1, Math.trunc(Number(asked.page)) || 1));
  const me = await requireMe(`/orders${toQuery({ status, page: page > 1 ? page : undefined })}`);
  if (!me.org && !me.isAdmin) return <div className="shell wrap-anywhere py-10"><WrongAccount me={me} title={(await getTranslations('buying.orders'))('title')} /></div>;
  // A company only ever buys or only ever sells, so its type decides which side it sees, whatever the link says.
  const view: View = !me.org ? 'all' : me.org.type === 'SUPPLIER' ? 'selling' : 'buying';
  const orders = await serverGet<Page<OrderRow>>(`/orders${toQuery({ side: view === 'all' ? undefined : view, status, page })}`);
  const pages = Math.max(1, Math.ceil(orders.total / orders.pageSize));
  if (page > pages) redirect({ href: `/orders${toQuery({ status, page: pages > 1 ? pages : undefined })}`, locale });
  const [t, all] = await Promise.all([getTranslations('buying'), getTranslations('common')]);
  const tab = 'inline-flex min-h-10 items-center rounded-md px-3 text-sm font-medium text-steel transition-colors hover:bg-mist hover:text-ink aria-[current=page]:bg-navy-tint aria-[current=page]:text-navy';
  return (
    <div className="shell wrap-anywhere py-10">
      <LiveRefresh />
      <PageHeading title={t(`orders.${TITLE[view]}`)} body={orders.total ? t('orders.count', { count: orders.total }) : undefined} />
      <nav aria-label={t('orders.filter')} className="-mx-3 mb-6 flex flex-wrap gap-1">
        {[undefined, ...STATUSES].map((s) => <Link key={s ?? 'all'} href={`/orders${toQuery({ status: s })}`} aria-current={s === status ? 'page' : undefined} className={tab}>{s ? t(`statuses.${s}`) : all('all')}</Link>)}
      </nav>
      {orders.items.length ? <OrderTable orders={orders.items} view={view} />
        : status ? <EmptyState title={t('orders.emptyFilter')} action={<Button asChild variant="secondary"><Link href="/orders">{t('orders.showAll')}</Link></Button>} />
        : <EmptyState title={t('orders.emptyTitle')} body={view === 'buying' ? t('orders.emptyBuying') : t('orders.emptySelling')} action={view === 'buying' ? <Button asChild><Link href="/market">{t('cart.browse')}</Link></Button> : undefined} />}
      <Pager page={orders.page} pageSize={orders.pageSize} total={orders.total} href={(n) => `/orders${toQuery({ status, page: n > 1 ? n : undefined })}`} />
    </div>
  );
}
