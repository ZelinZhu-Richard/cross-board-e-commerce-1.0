'use client';
import { useDeferredValue, useId, useState, type Ref } from 'react';
import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { CAPABILITIES, pickText, type CategoryNode, type Locale, type Page, type SupplierCard, placeText } from '@zelo/shared';
import { Link } from '@/i18n/routing';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/button';
import { ErrorState, Skeleton } from '@/components/ui/feedback';
import { Checkbox, Field, Select } from '@/components/ui/field';
import { Badge, OrgMark, Rating, T, Verified } from '@/components/ui/misc';
import { MAX_SUPPLIERS, type PickedSupplier } from './draft';
import { supplierPath, type SupplierFilter } from './supplier-path';

const sameFilter = (a: SupplierFilter, b: SupplierFilter) => a.category === b.category && a.capability === b.capability && a.quantity === b.quantity;

function SupplierRow({ supplier: s, picked, blocked, onToggle }: { supplier: SupplierCard; picked: boolean; blocked: boolean; onToggle: () => void }) {
  const t = useTranslations('requests.pick');
  const locale = useLocale() as Locale;
  const c = useTranslations('common');
  const format = useFormatter();
  const id = useId();
  const facts = [
    s.minOrderQty ? [c('card.minOrder'), format.number(s.minOrderQty)] : null,
    s.leadTimeMinDays !== null && s.leadTimeMaxDays !== null ? [c('card.production'), c('units.dayRange', { min: s.leadTimeMinDays, max: s.leadTimeMaxDays })] : null,
    s.responseMinutes !== null ? [c('card.answers'), s.responseMinutes < 60 ? c('card.minutes', { count: Math.max(1, Math.round(s.responseMinutes)) }) : c('card.hours', { count: Math.round(s.responseMinutes / 60) })] : null,
  ].filter((x) => x !== null);
  return (
    <li className={cn('relative flex gap-3 border-b px-2 py-4 transition-colors sm:gap-4', picked ? 'bg-navy-tint' : !blocked && 'hover:bg-mist')}>
      <input type="checkbox" id={id} checked={picked} disabled={blocked} onChange={onToggle} aria-labelledby={`${id}-name`} aria-describedby={`${id}-facts`} className="relative z-10 mt-1 size-5 shrink-0 accent-navy" />
      <div className="min-w-0 flex-1">
        <label id={`${id}-name`} htmlFor={id} className={cn('font-semibold after:absolute after:inset-0', blocked && 'cursor-not-allowed')}><T text={s.names} fallback={s.name} /></label>
        <p className="flex flex-wrap items-center gap-x-3 text-xs text-steel">
          <span>{placeText(s.city, c.has(`countries.${s.country}`) ? c(`countries.${s.country}`) : s.country, locale)}</span>
          {s.verified && <Verified />}{s.isDemo && <Badge>{c('demo')}</Badge>}{s.ratingCount > 0 && <Rating value={s.ratingAvg} count={s.ratingCount} />}
        </p>
        <p className="mt-1 text-sm"><T text={s.tagline} /></p>
        <dl id={`${id}-facts`} className="data mt-1.5 flex flex-wrap gap-x-5 gap-y-0.5 text-xs">{facts.map(([k, v]) => <div key={k} className="flex gap-1.5"><dt className="text-steel">{k}</dt><dd className="font-medium">{v}</dd></div>)}</dl>
        <Link href={`/suppliers/${s.slug}`} target="_blank" className="relative z-10 mt-1 -mb-2 inline-flex min-h-10 items-center text-sm font-medium text-navy underline-offset-4 hover:underline">{t('storefront')}<span className="sr-only">, {s.name}, {t('newTab')}</span></Link>
      </div>
      <div className="flex shrink-0 gap-1.5 self-start">
        {s.previewImages.length ? [...new Set(s.previewImages)].slice(0, 3).map((u, n) => <img key={u} src={u.replace('w=1200&h=1200', 'w=300&h=300')} alt="" loading="lazy" width={96} height={96} className={cn('size-16 rounded-sm bg-mist object-cover sm:size-24', n > 0 && 'hidden xl:block')} />) : <OrgMark name={s.name} logoUrl={s.logoUrl} className="size-16 sm:size-24" />}
      </div>
    </li>
  );
}

/** Who can make this. The quantity typed above narrows the list, because a maker's minimum order decides. */
export function SupplierPicker({ filter, initial, categories, picked, error, headingRef, onFilter, onToggle }: {
  filter: SupplierFilter; initial: { filter: SupplierFilter; page: Page<SupplierCard> } | null; categories: CategoryNode[]; picked: PickedSupplier[]; error: string | null; headingRef: Ref<HTMLHeadingElement>;
  onFilter: (change: { category?: string; capability?: string }) => void; onToggle: (s: SupplierCard) => void;
}) {
  const t = useTranslations('requests.pick');
  const c = useTranslations('common');
  const locale = useLocale() as Locale;
  // A minimum order can often be talked about, so the limit can be lifted.
  const [fits, setFits] = useState(true);
  const f = { ...filter, quantity: useDeferredValue(fits ? filter.quantity : null) };
  const query = useInfiniteQuery({
    queryKey: ['suppliers', 'pick', f.category, f.capability, f.quantity],
    queryFn: ({ pageParam, signal }) => api.get<Page<SupplierCard>>(supplierPath(f, pageParam), signal),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page * last.pageSize < last.total ? last.page + 1 : undefined),
    initialData: initial && sameFilter(initial.filter, f) ? { pages: [initial.page], pageParams: [1] } : undefined,
    placeholderData: keepPreviousData,
  });
  const rows = query.data?.pages.flatMap((p) => p.items) ?? [];
  const total = query.data?.pages[0]?.total ?? 0;
  const full = picked.length >= MAX_SUPPLIERS;
  return (
    <section aria-labelledby="pick-heading">
      <h2 id="pick-heading" ref={headingRef} tabIndex={-1} className="text-xl">{t('title')}</h2>
      <p className="mt-1 text-sm text-steel">{t('body', { max: MAX_SUPPLIERS })}</p>
      {error && <p role="alert" className="mt-2 text-sm font-medium text-alert">{error}</p>}
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Field label={t('category')}>
          <Select value={filter.category} onChange={(e) => onFilter({ category: e.target.value })}>
            <option value="">{t('anyCategory')}</option>
            {categories.map((g) => (
              <optgroup key={g.slug} label={pickText(g.names, locale)}>
                <option value={g.slug}>{t('allOf', { name: pickText(g.names, locale) })}</option>
                {g.children.map((x) => <option key={x.slug} value={x.slug}>{pickText(x.names, locale)}</option>)}
              </optgroup>
            ))}
          </Select>
        </Field>
        <Field label={t('capability')}>
          <Select value={filter.capability} onChange={(e) => onFilter({ capability: e.target.value })}>
            <option value="">{t('anyCapability')}</option>
            {CAPABILITIES.map((k) => <option key={k} value={k}>{t(`capabilities.${k}`)}</option>)}
          </Select>
        </Field>
      </div>
      {filter.quantity !== null && <Checkbox className="mt-2 min-h-10 w-fit" label={t('onlyFitting', { quantity: filter.quantity })} checked={fits} onChange={(e) => setFits(e.target.checked)} />}
      <p aria-live="polite" className="mt-2 border-b pb-2 text-sm text-steel">
        {query.data && t('fit', { count: total })}{full && ` ${t('full', { max: MAX_SUPPLIERS })}`}
      </p>
      {query.isPending ? <div className="flex flex-col gap-3 pt-4" aria-busy>{[1, 2, 3].map((n) => <Skeleton key={n} className="h-28" />)}</div>
        : query.error && !rows.length ? <div className="pt-4"><ErrorState error={query.error} onRetry={() => void query.refetch()} /></div>
        : rows.length ? <ul aria-busy={query.isPlaceholderData} className={cn('transition-opacity', query.isPlaceholderData && 'opacity-60')}>{rows.map((s) => { const on = picked.some((p) => p.id === s.id); return <SupplierRow key={s.id} supplier={s} picked={on} blocked={full && !on} onToggle={() => onToggle(s)} />; })}</ul>
        : <div className="flex flex-col items-start gap-3 mt-4 rounded-lg bg-mist px-5 py-6"><p className="font-semibold">{t('noneTitle')}</p><p className="text-sm text-steel">{f.quantity ? t('noneQuantity') : t('noneBody')}</p>{(filter.category || filter.capability) && <Button size="sm" variant="secondary" className="h-10" onClick={() => onFilter({ category: '', capability: '' })}>{t('clear')}</Button>}</div>}
      {query.hasNextPage && <Button variant="secondary" className="mt-4" busy={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>{c('showMore')}</Button>}
    </section>
  );
}
