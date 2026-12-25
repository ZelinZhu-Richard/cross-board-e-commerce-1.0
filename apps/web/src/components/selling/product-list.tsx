'use client';
import { useState, type FormEvent } from 'react';
import { MoreHorizontal, Plus, Search, X } from 'lucide-react';
import { DropdownMenu as Drop } from 'radix-ui';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { pickText, type Locale, type ManagedProductRow, type Page, type ProductStatus } from '@zelo/shared';
import { Link, useRouter } from '@/i18n/routing';
import { ApiFailure, api, toQuery } from '@/lib/api';
import { cn } from '@/lib/cn';
import { Button, IconButton } from '@/components/ui/button';
import { EmptyState, ErrorState, useToast } from '@/components/ui/feedback';
import { PageHeading, T } from '@/components/ui/misc';
import { useRowFocus } from '@/components/ui/use-row-focus';
import { Money, MoneyRange } from '@/components/ui/money';
import { Pager } from '@/components/ui/pager';
import { Time } from '@/components/ui/time';
import { ProductStatusBadge } from './product-status';
import { StockDialog } from './stock-dialog';
import { Thumb } from './thumb';

export const STATUSES: ProductStatus[] = ['PUBLISHED', 'DRAFT', 'ARCHIVED', 'BLOCKED'];
export interface ListParams { status?: ProductStatus; q: string; page: number }
const href = (p: ListParams) => `/selling/products${toQuery({ status: p.status, q: p.q, page: p.page > 1 ? p.page : undefined })}`;
type Settable = Exclude<ProductStatus, 'BLOCKED'>;
const NEXT: Record<Settable, { to: Settable; key: string }[]> = {
  DRAFT: [{ to: 'PUBLISHED', key: 'publish' }, { to: 'ARCHIVED', key: 'archive' }],
  PUBLISHED: [{ to: 'DRAFT', key: 'unpublish' }, { to: 'ARCHIVED', key: 'archive' }],
  ARCHIVED: [{ to: 'DRAFT', key: 'restore' }, { to: 'PUBLISHED', key: 'publish' }],
};
const item = 'flex min-h-10 cursor-pointer items-center rounded-sm px-3 text-sm outline-none data-highlighted:bg-navy-tint';

function Price({ p }: { p: ManagedProductRow }) {
  const t = useTranslations('selling.list');
  return (
    <>
      {p.retailPrice !== null && <Money amount={p.retailPrice} currency={p.currency} className="block" />}
      {p.tierRange && <span className={cn('block', p.retailPrice !== null && 'text-xs text-steel')}>{p.retailPrice !== null && <>{t('wholesale')} </>}<MoneyRange min={p.tierRange.min} max={p.tierRange.max} currency={p.currency} /></span>}
    </>
  );
}

export function ProductList({ params, initial }: { params: ListParams; initial: Page<ManagedProductRow> }) {
  const t = useTranslations('selling.list');
  const st = useTranslations('selling.status');
  const need = useTranslations('selling.editor');
  const c = useTranslations('common');
  const locale = useLocale() as Locale;
  const format = useFormatter();
  const toast = useToast();
  const router = useRouter();
  const client = useQueryClient();
  // It stays in place when it closes, so the keyboard returns to the button that opened it. A new count starts it fresh.
  const [stock, setStock] = useState<{ product: ManagedProductRow; open: boolean; n: number } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  useRowFocus();
  const q = useQuery({
    queryKey: ['selling', 'products', params.status ?? 'ALL', params.q, params.page],
    queryFn: ({ signal }) => api.get<Page<ManagedProductRow>>(`/manage/products${toQuery({ status: params.status, q: params.q, page: params.page })}`, signal),
    initialData: initial, placeholderData: keepPreviousData, refetchOnWindowFocus: true,
  });
  const refresh = () => { void client.invalidateQueries({ queryKey: ['selling'] }); };
  const nameOf = (p: ManagedProductRow) => pickText(p.title, locale) || t('untitled');
  const search = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); router.push(href({ ...params, q: String(new FormData(e.currentTarget).get('q') ?? '').trim(), page: 1 })); };
  const move = async (p: ManagedProductRow, to: Settable) => {
    setBusy(p.id);
    try {
      await api.post(`/manage/products/${p.id}/status`, { status: to });
      toast.ok(t(`now.${to}`));
    } catch (e) {
      if (e instanceof ApiFailure && e.code === 'VALIDATION' && e.fields) { toast.fail(`${need('ready')}: ${Object.keys(e.fields).map((f) => (need.has(`needs.${f}`) ? need(`needs.${f}`) : f)).join(', ')}`); router.push(`/selling/products/${p.id}`); }
      else toast.fail(e);
    } finally { setBusy(null); refresh(); }
  };
  const menu = (p: ManagedProductRow) => (
    <Drop.Root>
      <Drop.Trigger asChild><IconButton label={t('actionsFor', { name: nameOf(p) })} aria-busy={busy === p.id || undefined}><MoreHorizontal className="size-5" /></IconButton></Drop.Trigger>
      <Drop.Portal>
        <Drop.Content align="end" sideOffset={4} className="z-50 min-w-48 rounded-md border bg-white p-1.5 shadow-float">
          <Drop.Item className={item} onSelect={() => router.push(`/selling/products/${p.id}`)}>{t('edit')}</Drop.Item>
          {p.status === 'PUBLISHED' && <Drop.Item className={item} onSelect={() => router.push(`/product/${p.slug}`)}>{t('view')}</Drop.Item>}
          {p.status !== 'BLOCKED' && <><Drop.Separator className="my-1 border-t" />{NEXT[p.status].map((n) => <Drop.Item key={n.to} className={item} onSelect={() => void move(p, n.to)}>{t(n.key)}</Drop.Item>)}</>}
        </Drop.Content>
      </Drop.Portal>
    </Drop.Root>
  );
  const stockButton = (p: ManagedProductRow) => <button aria-label={t('changeStock', { name: nameOf(p), count: p.stock })} onClick={() => setStock((s) => ({ product: p, open: true, n: (s?.n ?? 0) + 1 }))} className={cn('data inline-flex min-h-10 min-w-10 items-center justify-end rounded-sm px-2 underline decoration-line-strong underline-offset-4 hover:bg-navy-tint hover:decoration-navy', !p.stock && 'text-alert')}>{format.number(p.stock)}</button>;
  const data = q.data;
  const nothingYet = !params.status && !params.q && data.total === 0;

  return (
    <div className="shell pt-10">
      <PageHeading title={t('title')} body={nothingYet ? undefined : t('count', { count: data.total })} actions={<Button asChild><Link href="/selling/products/new"><Plus className="size-4.5" aria-hidden />{t('add')}</Link></Button>} />
      {nothingYet ? <EmptyState title={t('emptyTitle')} body={t('emptyBody')} action={<Button asChild variant="secondary"><Link href="/selling/products/new">{t('add')}</Link></Button>} /> : (
        <>
          <div className="mb-4 flex flex-col-reverse justify-between gap-x-8 gap-y-4 border-b lg:flex-row lg:items-end">
            <nav aria-label={t('tabs')} className="-mx-4 flex overflow-x-auto px-4 md:mx-0 md:px-0">
              {[undefined, ...STATUSES].map((s) => <Link key={s ?? 'all'} href={href({ ...params, status: s, page: 1 })} aria-current={params.status === s ? 'page' : undefined} className="-mb-px flex min-h-11 items-center border-b-2 border-transparent px-3 text-sm font-medium whitespace-nowrap text-steel hover:text-ink aria-[current=page]:border-navy aria-[current=page]:text-ink">{s ? st(s) : c('all')}</Link>)}
            </nav>
            <form role="search" aria-label={t('search')} onSubmit={search} className="flex gap-2 lg:mb-2 lg:w-96">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4.5 -translate-y-1/2 text-steel" aria-hidden />
                <input key={params.q} name="q" defaultValue={params.q} maxLength={100} aria-label={t('search')} placeholder={t('search')} className="h-11 w-full rounded-md border border-line-strong bg-white pr-11 pl-10 text-base placeholder:text-steel hover:border-steel focus:border-navy focus:outline-2 focus:outline-offset-0" />
                {params.q && <Link href={href({ ...params, q: '', page: 1 })} aria-label={t('clear')} title={t('clear')} className="absolute top-0.5 right-0.5 grid size-10 place-items-center rounded-sm text-steel hover:text-ink"><X className="size-4.5" aria-hidden /></Link>}
              </div>
              <Button type="submit" variant="secondary">{t('find')}</Button>
            </form>
          </div>
          {q.isError && !q.isFetching ? <ErrorState error={q.error} onRetry={() => void q.refetch()} /> : !data.items.length ? <EmptyState title={t('noneTitle')} body={t('noneBody')} action={<Button asChild variant="secondary"><Link href="/selling/products">{t('showAll')}</Link></Button>} /> : (
            <>
              <table className={cn('hidden w-full text-sm transition-opacity md:table', q.isPlaceholderData && 'opacity-60')}>
                <thead><tr className="border-b text-left text-steel">
                  <th className="py-2 pr-4 font-normal">{t('product')}</th><th className="px-3 py-2 font-normal">{t('statusLabel')}</th><th className="px-3 py-2 text-right font-normal">{t('price')}</th><th className="hidden px-3 py-2 text-right font-normal lg:table-cell">{t('moq')}</th><th className="px-3 py-2 text-right font-normal">{t('stock')}</th><th className="hidden px-3 py-2 text-right font-normal lg:table-cell">{t('sold')}</th><th className="hidden px-3 py-2 font-normal xl:table-cell">{t('updated')}</th><th className="py-2 text-right font-normal"><span className="sr-only">{t('actions')}</span></th>
                </tr></thead>
                <tbody>{data.items.map((p) => (
                  <tr key={p.id} className="border-b hover:bg-mist">
                    <td className="py-3 pr-4"><Link href={`/selling/products/${p.id}`} className="flex min-w-56 items-center gap-4 rounded-sm"><Thumb url={p.imageUrl} className="size-16" /><span className="min-w-0"><span className="line-clamp-2 font-medium underline-offset-4 hover:underline"><T text={p.title} fallback={t('untitled')} /></span><span className="data block text-xs text-steel">{p.sku}</span></span></Link></td>
                    <td className="px-3 py-3"><ProductStatusBadge status={p.status} /></td>
                    <td className="px-3 py-3 text-right"><Price p={p} /></td>
                    <td className="data hidden px-3 py-3 text-right lg:table-cell">{format.number(p.moq)}</td>
                    <td className="px-1 py-3 text-right">{stockButton(p)}</td>
                    <td className="data hidden px-3 py-3 text-right lg:table-cell">{format.number(p.soldCount)}</td>
                    <td className="data hidden px-3 py-3 whitespace-nowrap text-steel xl:table-cell"><Time value={p.updatedAt} /></td>
                    <td className="py-3 text-right">{menu(p)}</td>
                  </tr>
                ))}</tbody>
              </table>
              <ul className={cn('divide-y md:hidden', q.isPlaceholderData && 'opacity-60')}>{data.items.map((p) => (
                <li key={p.id} className="flex gap-3 py-4">
                  <Link href={`/selling/products/${p.id}`} tabIndex={-1} aria-hidden><Thumb url={p.imageUrl} className="size-20" /></Link>
                  <div className="min-w-0 flex-1 text-sm">
                    <Link href={`/selling/products/${p.id}`} className="-my-2 block py-2 font-medium"><span className="line-clamp-2"><T text={p.title} fallback={t('untitled')} /></span></Link>
                    <p className="data mt-0.5 mb-1.5 text-xs text-steel">{p.sku}</p>
                    <Price p={p} />
                    <div className="mt-1 flex flex-wrap items-center gap-x-3"><ProductStatusBadge status={p.status} /><span className="inline-flex items-center text-steel">{t('stock')}<span className="text-ink">{stockButton(p)}</span></span></div>
                  </div>
                  <div className="-mt-2 -mr-2">{menu(p)}</div>
                </li>
              ))}</ul>
              <Pager page={data.page} pageSize={data.pageSize} total={data.total} href={(page) => href({ ...params, page })} />
            </>
          )}
        </>
      )}
      {stock && <StockDialog key={stock.n} open={stock.open} product={stock.product} onClose={() => setStock({ ...stock, open: false })} onSaved={refresh} />}
    </div>
  );
}
