'use client';
import { useState } from 'react';
import { ArrowDown, ArrowUp, Check, Search, X } from 'lucide-react';
import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import type { ManagedProductRow, Page } from '@zelo/shared';
import { api, toQuery } from '@/lib/api';
import { cn } from '@/lib/cn';
import { Button, IconButton } from '@/components/ui/button';
import { ErrorState, Skeleton } from '@/components/ui/feedback';
import { Input } from '@/components/ui/field';
import { Dialog } from '@/components/ui/overlay';
import { MAX_FEATURED } from './storefront-form';
import { Thumb } from './thumb';
import { useText } from './use-text';

export type Featured = Pick<ManagedProductRow, 'id' | 'title' | 'imageUrl' | 'status' | 'sku'>;

/** The chosen products in order, and a window with the published ones to choose from. */
export function FeaturedPicker({ ids, known, onChange, disabled }: { ids: string[]; known: Featured[]; onChange: (ids: string[]) => void; disabled: boolean }) {
  const t = useTranslations('selling.shop');
  const l = useTranslations('selling.list');
  const c = useTranslations('common');
  const text = useText();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [seen, setSeen] = useState<Featured[]>(known);
  const list = useInfiniteQuery({
    queryKey: ['selling', 'products', 'PUBLISHED', q, 'choose'], enabled: open, placeholderData: keepPreviousData, initialPageParam: 1,
    queryFn: ({ pageParam, signal }) => api.get<Page<ManagedProductRow>>(`/manage/products${toQuery({ status: 'PUBLISHED', q: q.trim(), page: pageParam })}`, signal),
    getNextPageParam: (p) => (p.page * p.pageSize < p.total ? p.page + 1 : undefined),
  });
  const rows = list.data?.pages.flatMap((p) => p.items) ?? [];
  const toggle = (p: ManagedProductRow) => { setSeen((s) => (s.some((x) => x.id === p.id) ? s : [...s, p])); onChange(ids.includes(p.id) ? ids.filter((x) => x !== p.id) : [...ids, p.id]); };
  const swap = (i: number, n: number) => { const next = [...ids]; [next[i], next[n]] = [next[n]!, next[i]!]; onChange(next); };
  return (
    <div>
      {ids.length ? (
        <ol className="mb-4 divide-y border-y">
          {ids.map((id, i) => {
            const p = seen.find((x) => x.id === id);
            const name = p ? text(p.title) || p.sku : id;
            return (
              <li key={id} className="flex items-center gap-3 py-2.5">
                <Thumb url={p?.imageUrl} className="size-14" />
                <div className="min-w-0 flex-1 text-sm"><p className="line-clamp-2 font-medium">{name}</p>{p && p.status !== 'PUBLISHED' && <p className="text-xs text-alert">{t('hidden')}</p>}</div>
                {!disabled && <div className="flex"><IconButton label={t('earlier', { name })} className="size-10" disabled={!i} onClick={() => swap(i, i - 1)}><ArrowUp className="size-4" /></IconButton><IconButton label={t('later', { name })} className="size-10" disabled={i === ids.length - 1} onClick={() => swap(i, i + 1)}><ArrowDown className="size-4" /></IconButton><IconButton label={t('removeItem', { name })} className="size-10" onClick={() => onChange(ids.filter((x) => x !== id))}><X className="size-4" /></IconButton></div>}
              </li>
            );
          })}
        </ol>
      ) : <p className="mb-4 text-sm text-steel">{t('featuredNone')}</p>}
      {!disabled && <Button variant="secondary" onClick={() => setOpen(true)}>{t('choose')}</Button>}
      <Dialog open={open} onOpenChange={setOpen} title={t('chooseTitle')} description={t('chooseBody')} footer={<><p className="data mr-auto self-center text-sm text-steel" aria-live="polite">{t('chosen', { count: ids.length, max: MAX_FEATURED })}</p><Button onClick={() => setOpen(false)}>{c('confirm')}</Button></>}>
        <div className="relative mb-4"><Search className="pointer-events-none absolute top-1/2 left-3 size-4.5 -translate-y-1/2 text-steel" aria-hidden /><Input type="search" aria-label={t('chooseSearch')} placeholder={t('chooseSearch')} maxLength={100} value={q} onChange={(e) => setQ(e.target.value)} className="pl-10" /></div>
        {list.isError ? <ErrorState error={list.error} onRetry={() => void list.refetch()} /> : list.isPending ? <div className="flex flex-col gap-2"><Skeleton className="h-16" /><Skeleton className="h-16" /></div> : !rows.length ? <p className="text-sm text-steel">{q ? t('chooseNone') : t('unpublished')}</p> : (
          <ul className={cn('divide-y', list.isPlaceholderData && 'opacity-60')}>
            {rows.map((p) => {
              const on = ids.includes(p.id);
              return <li key={p.id}><button aria-pressed={on} disabled={!on && ids.length >= MAX_FEATURED} onClick={() => toggle(p)} className="flex w-full items-center gap-3 rounded-sm px-2 py-2 text-left text-sm hover:bg-mist disabled:opacity-50"><Thumb url={p.imageUrl} className="size-14" /><span className="min-w-0 flex-1"><span className="line-clamp-2 font-medium">{text(p.title) || l('untitled')}</span><span className="data text-xs text-steel">{p.sku}</span></span><span className={cn('grid size-6 place-items-center rounded-sm border border-line-strong', on && 'border-navy bg-navy text-white')}>{on && <Check className="size-4" aria-hidden />}</span></button></li>;
            })}
          </ul>
        )}
        {list.hasNextPage && <Button variant="quiet" className="mt-3" busy={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>{c('showMore')}</Button>}
      </Dialog>
    </div>
  );
}
