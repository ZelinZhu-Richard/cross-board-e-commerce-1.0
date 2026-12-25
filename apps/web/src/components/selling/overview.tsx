'use client';
import { type ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { formatMoney, pickText, type Locale, type ManagedProductRow, type ManagedStorefront, type OrderDetail, type OrderRow, type OrderStage, type Page, type SupplierOverview } from '@zelo/shared';
import { Link } from '@/i18n/routing';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/feedback';
import { Badge, T } from '@/components/ui/misc';
import { Money } from '@/components/ui/money';
import { useMe } from '@/components/shell/preferences';
import { stepFromDetail, stepFromRow } from './order-step';
import { RevenueChart } from './revenue-chart';
import { GAP_LINK, shopGaps } from './shop-gaps';
import { Thumb } from './thumb';

const Block = ({ title, note, action, children }: { title: string; note?: string; action?: ReactNode; children: ReactNode }) => (
  <section className="min-w-0">
    <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1"><h2 className="text-lg">{title}</h2>{action && <div className="-my-2">{action}</div>}</div>
    {note && <p className="-mt-2 mb-3 text-sm text-steel">{note}</p>}
    {children}
  </section>
);
const TextLink = ({ href, children }: { href: string; children: ReactNode }) => <Link href={href} className="inline-flex min-h-10 items-center text-sm font-medium text-navy underline-offset-4 hover:underline">{children}</Link>;

/** One thing to do, the whole line being the link. */
const Todo = ({ href, title, hint, lead }: { href: string; title: ReactNode; hint?: ReactNode; lead?: ReactNode }) => (
  <li>
    <Link href={href} className="group flex min-h-14 items-center gap-4 py-3">
      {lead}
      <span className="min-w-0 flex-1"><span className="block font-medium group-hover:underline">{title}</span>{hint && <span className="block truncate text-sm text-steel">{hint}</span>}</span>
      <ChevronRight className="size-5 shrink-0 text-steel" aria-hidden />
    </Link>
  </li>
);

/** The orders that wait for this supplier, not for the buyer. Unclear ones are looked up one by one. */
function useOrderSteps() {
  const list = useQuery({ queryKey: ['orders', 'selling', 'IN_PROGRESS', 1], queryFn: ({ signal }) => api.get<Page<OrderRow>>('/orders?side=selling&status=IN_PROGRESS', signal) });
  const rows = list.data?.items ?? [];
  const unclear = rows.filter((o) => stepFromRow(o) === 'check');
  const details = useQueries({ queries: unclear.map((o) => ({ queryKey: ['order', o.id], queryFn: ({ signal }: { signal: AbortSignal }) => api.get<OrderDetail>(`/orders/${o.id}`, signal) })) });
  const found = new Map(unclear.map((o, i) => [o.id, details[i]?.data ? stepFromDetail(details[i].data) : null]));
  const steps = rows.flatMap((order): { order: OrderRow; step: OrderStage }[] => { const s = stepFromRow(order); const step = s === 'check' ? found.get(order.id) : s; return step ? [{ order, step }] : []; });
  return { pending: list.isPending || details.some((d) => d.isPending), error: list.error ?? details.find((d) => d.error)?.error ?? null, retry: () => { void list.refetch(); details.forEach((d) => d.error && void d.refetch()); }, steps, shown: rows.length, total: list.data?.total ?? 0 };
}

/** The supplier's front page: what needs an answer, how sales are going, and what the storefront still lacks. */
export function SellingOverview() {
  const t = useTranslations('selling.overview');
  const c = useTranslations('common');
  const list = useTranslations('selling.list');
  const locale = useLocale() as Locale;
  const me = useMe();
  const format = useFormatter();
  const overview = useQuery({ queryKey: ['selling', 'overview'], queryFn: ({ signal }) => api.get<SupplierOverview>('/manage/overview', signal), refetchOnWindowFocus: true });
  const shop = useQuery({ queryKey: ['selling', 'storefront'], queryFn: ({ signal }) => api.get<ManagedStorefront>('/manage/storefront', signal) });
  const published = useQuery({ queryKey: ['selling', 'products', 'PUBLISHED', '', 1], queryFn: ({ signal }) => api.get<Page<ManagedProductRow>>('/manage/products?status=PUBLISHED', signal) });
  const orders = useOrderSteps();

  const heading = <div className="-mt-3 mb-12 flex flex-wrap items-center justify-between gap-4"><p className="flex flex-wrap items-center gap-2 text-steel">{me?.org && <T text={me.org.names} fallback={me.org.name} />}{me?.isDemo && <Badge>{c('demo')}</Badge>}</p><Button asChild variant="secondary"><Link href="/selling/products/new">{list('add')}</Link></Button></div>;
  if (overview.isError) return <>{heading}<ErrorState error={overview.error} onRetry={() => void overview.refetch()} /></>;
  if (!overview.data) return <>{heading}<div role="status" aria-label={c('loading')} className="flex flex-col gap-12"><Skeleton className="h-40" /><Skeleton className="h-64" /><div className="grid gap-10 lg:grid-cols-2"><Skeleton className="h-48" /><Skeleton className="h-48" /></div></div></>;

  const o = overview.data;
  const gaps = shop.data && published.data ? shopGaps(shop.data, published.data.total) : null;
  const missing = shop.data && !shop.data.about.zh ? 'zh' : 'en';
  const quiet = !o.waitingReply && !o.openQuotes && !orders.steps.length && !orders.pending && !orders.error;
  const answer = o.responseMinutes === null ? null : o.responseMinutes < 60 ? t('answerMinutes', { count: Math.max(1, Math.round(o.responseMinutes)) }) : t('answerHours', { count: Math.round(o.responseMinutes / 60) });
  const name = (x: { names: OrderRow['buyer']['names']; name: string }) => pickText(x.names, locale) || x.name;

  return (
    <>
    {heading}
    <div className="grid gap-x-16 gap-y-14 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="flex min-w-0 flex-col gap-14">
        <Block title={t('now')}>
          {quiet && <p className="text-steel">{t('nothing')}</p>}
          <ul className="divide-y border-y empty:hidden">
            {o.waitingReply > 0 && <Todo href="/messages" title={t('waiting', { count: o.waitingReply })} hint={t('openMessages')} />}
            {o.openQuotes > 0 && <Todo href="/messages" title={t('quotes', { count: o.openQuotes })} hint={t('quotesHint')} />}
            {orders.steps.map(({ order, step }) => <Todo key={order.id} href={`/orders/${order.id}`} lead={<Thumb url={order.imageUrl} />} title={t(`step.${step}`)} hint={<><span className="data">{order.number}</span>, {name(order.buyer)}, <T text={order.title} /></>} />)}
          </ul>
          {orders.error ? <div className="mt-4"><ErrorState error={orders.error} onRetry={orders.retry} /></div> : (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4">
              <p className="text-sm text-steel">{orders.pending ? c('loading') : orders.shown < orders.total ? t('ordersPartly', { shown: orders.shown, total: orders.total }) : !orders.steps.length ? t('ordersNone', { count: o.openOrders }) : null}</p>
              <TextLink href="/orders">{t('allOrders')}</TextLink>
            </div>
          )}
        </Block>

        <Block title={t('revenue')}>
          {o.revenue30d > 0 ? (
            <>
              <p className="mb-5 flex flex-wrap items-baseline gap-x-4"><Money amount={o.revenue30d} currency={o.currency} className="text-xl font-semibold" /><span className="text-sm text-steel">{o.revenuePrev30d > 0 ? t('previous', { amount: formatMoney(o.revenuePrev30d, o.currency, locale) }) : t('previousNone')}</span></p>
              <RevenueChart daily={o.daily} currency={o.currency} />
              <p className="mt-3 text-xs text-steel">{t('revenueNote', { currency: o.currency })}</p>
            </>
          ) : <EmptyState title={t('revenueNone')} body={t('revenueNoneBody')} className="py-8" />}
        </Block>

        <Block title={t('best')}>
          {o.topProducts.length ? (
            <table className="w-full text-sm">
              <thead><tr className="border-b text-left text-steel"><th className="py-2 font-normal">{t('product')}</th><th className="px-3 py-2 text-right font-normal">{t('sold')}</th><th className="py-2 text-right font-normal">{t('sales')}</th></tr></thead>
              <tbody>{o.topProducts.map((p) => (
                <tr key={p.productId} className="border-b">
                  <td className="py-2.5"><Link href={`/selling/products/${p.productId}`} className="flex items-center gap-3 font-medium hover:underline"><Thumb url={p.imageUrl} /><span className="line-clamp-2"><T text={p.title} fallback={list('untitled')} /></span></Link></td>
                  <td className="data px-3 py-2.5 text-right">{format.number(p.units)}</td>
                  <td className="py-2.5 text-right"><Money amount={p.revenue} currency={o.currency} /></td>
                </tr>
              ))}</tbody>
            </table>
          ) : <p className="text-steel">{t('bestNone')}</p>}
        </Block>
      </div>

      <div className="flex min-w-0 flex-col gap-12">
        <Block title={t('shop')} action={<TextLink href="/selling/storefront">{t('editShop')}</TextLink>}>
          {shop.isError || published.isError ? <ErrorState error={shop.error ?? published.error} onRetry={() => { void shop.refetch(); void published.refetch(); }} />
            : !gaps ? <Skeleton className="h-32" />
              : gaps.length ? <ul className="divide-y border-y">{gaps.map((g) => <li key={g}><Link href={GAP_LINK[g]} className="group flex min-h-11 items-center justify-between gap-3 py-2 text-sm"><span className="group-hover:underline">{t(`gaps.${g}`, { language: c(`languageNames.${missing}`) })}</span><ChevronRight className="size-4 shrink-0 text-steel" aria-hidden /></Link></li>)}</ul>
                : <p className="text-steel">{t('shopDone')}</p>}
        </Block>
        <Block title={o.lowStock.length ? t('low') : t('stock')} note={o.lowStock.length ? t('lowBody') : undefined}>
          {o.lowStock.length ? <ul className="divide-y border-y">{o.lowStock.map((v) => <li key={v.variantId}><Link href={`/selling/products/${v.productId}#options`} className="group flex min-h-12 items-center justify-between gap-3 py-2 text-sm"><span className="min-w-0"><span className="block truncate group-hover:underline"><T text={v.title} fallback={list('untitled')} /></span><span className="data block text-xs text-steel">{v.sku}</span></span><span className={v.stock ? 'data shrink-0 font-medium' : 'data shrink-0 font-medium text-alert'}>{t('left', { count: v.stock })}</span></Link></li>)}</ul> : <p className="text-sm text-steel">{t('lowNone')}</p>}
        </Block>
        <Block title={t('answer')}><p>{answer ?? <span className="text-steel">{t('answerNone')}</span>}</p>{answer && <p className="mt-1 text-sm text-steel">{t('answerHint')}</p>}</Block>
      </div>
    </div>
    </>
  );
}
