'use client';
import { useState, type FormEvent, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { isCurrency, type CategoryNode, type ProductSearchResult } from '@zelo/shared';
import { Link } from '@/i18n/routing';
import { cn } from '@/lib/cn';
import { CURRENCY_SIGN, fromMinor, toCount, toMinor } from '@/lib/parse';
import { usePreferences } from '@/components/shell/preferences';
import { Button } from '@/components/ui/button';
import { Checkbox, Field, Input, Select } from '@/components/ui/field';
import { T } from '@/components/ui/misc';
import { useFilterNav } from './nav';
import { useCountryName } from './use-country-name';

const LEAD_DAYS = [15, 20, 30, 45];

const Group = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="border-t py-5 first:border-t-0 first:pt-0"><h3 className="mb-2 text-sm [font-stretch:100%]">{title}</h3>{children}</section>
);

function Choice({ href, on, count, className, children }: { href: string; on: boolean; count?: number; className?: string; children: ReactNode }) {
  return (
    <Link href={href} scroll={false} prefetch={false} aria-current={on ? 'true' : undefined} className={cn('-mx-2 flex min-h-10 items-center justify-between gap-3 rounded-sm px-2 text-sm hover:bg-mist', on && 'bg-navy-tint font-semibold text-navy hover:bg-navy-tint', className)}>
      <span className="min-w-0">{children}</span>{count !== undefined && <span className="data font-normal text-steel">{count}</span>}
    </Link>
  );
}

function PriceForm() {
  const t = useTranslations('market.filters');
  const { params, go } = useFilterNav();
  const { currency: preferred } = usePreferences();
  const [error, setError] = useState<string | null>(null);
  // A shared link keeps the currency it was made with; otherwise the reader's own.
  const currency = params.minPrice || params.maxPrice ? (isCurrency(params.currency) ? params.currency : 'USD') : preferred;
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const [from, to] = [data.get('from'), data.get('to')].map((v) => String(v ?? '').trim());
    const [min, max] = [from ? toMinor(from) : undefined, to ? toMinor(to) : undefined];
    if (min === null || max === null) { setError(t('badPrice')); return; }
    if (min !== undefined && max !== undefined && min > max) { setError(t('priceOrder')); return; }
    setError(null);
    go({ minPrice: fromMinor(min), maxPrice: fromMinor(max), currency });
  };
  return (
    <form key={`${params.minPrice}|${params.maxPrice}|${currency}`} onSubmit={submit} noValidate>
      <div className="flex items-center gap-2">
        <Input name="from" inputMode="decimal" aria-label={t('priceFrom', { currency })} aria-invalid={!!error} aria-describedby={error ? 'price-error' : undefined} defaultValue={params.minPrice} placeholder={`${CURRENCY_SIGN[currency]} ${t('from')}`} />
        <Input name="to" inputMode="decimal" aria-label={t('priceTo', { currency })} aria-invalid={!!error} aria-describedby={error ? 'price-error' : undefined} defaultValue={params.maxPrice} placeholder={`${CURRENCY_SIGN[currency]} ${t('to')}`} />
        <Button type="submit" variant="secondary" className="px-3">{t('apply')}</Button>
      </div>
      {error && <p id="price-error" role="alert" className="mt-1.5 text-xs font-medium text-alert">{error}</p>}
    </form>
  );
}

export function QuantityForm({ label, hint }: { label: string; hint?: string }) {
  const t = useTranslations('market.filters');
  const { params, go } = useFilterNav();
  const [error, setError] = useState<string | null>(null);
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const text = String(new FormData(e.currentTarget).get('quantity') ?? '').trim();
    const n = text ? toCount(text) : null;
    if (text && !n) { setError(t('badQuantity')); return; }
    setError(null);
    go({ quantity: n });
  };
  return (
    <form key={params.quantity} onSubmit={submit} noValidate className="flex items-start gap-2">
      <Field label={label} hint={hint} error={error} className="min-w-0 flex-1"><Input name="quantity" inputMode="text" autoComplete="off" defaultValue={params.quantity} placeholder="500" /></Field>
      <Button type="submit" variant="secondary" className="mt-6.5 px-3">{t('apply')}</Button>
    </form>
  );
}

export function MarketFilters({ categories, facets }: { categories: CategoryNode[]; facets: ProductSearchResult['facets'] }) {
  const t = useTranslations('market.filters');
  const country = useCountryName();
  const { params, href, go } = useFilterNav();
  const countOf = new Map(facets.categories.map((c) => [c.slug, c.count]));
  const countries = facets.countries.some((c) => c.country === params.country) || !params.country ? facets.countries : [...facets.countries, { country: params.country, count: 0 }];
  const days = [...new Set([...LEAD_DAYS, ...(params.maxLeadDays ? [Number(params.maxLeadDays)] : [])])].sort((a, b) => a - b);
  return (
    <div>
      <Group title={t('category')}>
        <ul>
          <li><Choice href={href({ category: null })} on={!params.category}>{t('allCategories')}</Choice></li>
          {categories.map((c) => {
            const open = c.slug === params.category || c.children.some((k) => k.slug === params.category);
            return (
              <li key={c.id}>
                <Choice href={href({ category: c.slug })} on={c.slug === params.category} count={countOf.get(c.slug) ?? 0}><T text={c.names} /></Choice>
                {open && <ul className="ml-3 border-l pl-3">{c.children.filter((k) => countOf.get(k.slug) || k.slug === params.category).map((k) => <li key={k.id}><Choice href={href({ category: k.slug })} on={k.slug === params.category} count={countOf.get(k.slug) ?? 0}><T text={k.names} /></Choice></li>)}</ul>}
              </li>
            );
          })}
        </ul>
      </Group>
      <Group title={t('order')}>
        <div className="flex flex-col gap-4">
          <QuantityForm label={t('quantity')} hint={t('quantityHint')} />
          <Field label={t('leadTime')}>
            <Select value={params.maxLeadDays ?? ''} onChange={(e) => go({ maxLeadDays: e.target.value })}>
              <option value="">{t('anyTime')}</option>
              {days.map((d) => <option key={d} value={d}>{t('withinDays', { count: d })}</option>)}
            </Select>
          </Field>
        </div>
      </Group>
      <Group title={t('price')}><PriceForm /></Group>
      <Group title={t('supply')}>
        <Checkbox className="min-h-10" label={t('readyToShip')} checked={params.readyToShip === 'true'} onChange={(e) => go({ readyToShip: e.target.checked })} />
        <Checkbox className="min-h-10" label={t('verified')} checked={params.verified === 'true'} onChange={(e) => go({ verified: e.target.checked })} />
      </Group>
      {countries.length > 0 && (
        <Group title={t('country')}>
          <ul>
            <li><Choice href={href({ country: null })} on={!params.country}>{t('anyCountry')}</Choice></li>
            {countries.map((c) => <li key={c.country}><Choice href={href({ country: c.country })} on={c.country === params.country} count={c.count}>{country(c.country)}</Choice></li>)}
          </ul>
        </Group>
      )}
    </div>
  );
}
