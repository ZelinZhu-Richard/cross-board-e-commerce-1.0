'use client';
import type { FormEvent } from 'react';
import { Search } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { CAPABILITIES, pickText, type CategoryNode, type Locale, type Page, type SupplierCard as Supplier } from '@zelo/shared';
import { Link } from '@/i18n/routing';
import { SupplierCard } from '@/components/catalog/supplier-card';
import { useMe } from '@/components/shell/preferences';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/button';
import { Checkbox, Field, Input, Select } from '@/components/ui/field';
import { Badge } from '@/components/ui/misc';
import { Pager } from '@/components/ui/pager';
import { FilterChips } from './chips';
import { FilterSheet } from './filter-sheet';
import { QuantityForm } from './filters';
import { FilterNav, Results, useFilterNav } from './nav';
import { change, hrefOf, type Params } from './query';
import { UnderstandRequest } from './understand';
import { useCountryName } from './use-country-name';

interface Props { params: Params; result: Page<Supplier>; categories: CategoryNode[]; countries: string[]; category?: string }

function SupplierSearch() {
  const t = useTranslations('market.suppliers');
  const { params, go } = useFilterNav();
  const submit = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); go({ q: String(new FormData(e.currentTarget).get('q') ?? '').trim() }); };
  return (
    <form role="search" aria-label={t('search')} onSubmit={submit} className="flex min-w-0 flex-1 gap-2">
      <div className="relative min-w-0 flex-1">
        <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4.5 -translate-y-1/2 text-steel" aria-hidden />
        <Input key={params.q} name="q" type="search" maxLength={200} aria-label={t('search')} placeholder={t('searchHint')} defaultValue={params.q} className="pl-10" />
      </div>
      <Button type="submit" variant="secondary" className="hidden md:inline-flex">{t('go')}</Button>
    </form>
  );
}

function VerifiedOnly({ className }: { className: string }) {
  const t = useTranslations('market.filters');
  const { params, go } = useFilterNav();
  return <Checkbox className={cn('min-h-11', className)} label={t('verified')} checked={params.verified === 'true'} onChange={(e) => go({ verified: e.target.checked })} />;
}

function SupplierFilters({ categories, countries }: Pick<Props, 'categories' | 'countries'>) {
  const t = useTranslations('market');
  const locale = useLocale() as Locale;
  const nameOf = useCountryName();
  const { params, go } = useFilterNav();
  const select = (key: string, label: string, any: string, options: { value: string; text: string }[]) => (
    <Field label={label}><Select value={params[key] ?? ''} onChange={(e) => go({ [key]: e.target.value })}><option value="">{any}</option>{options.map((o) => <option key={o.value} value={o.value}>{o.text}</option>)}</Select></Field>
  );
  const known = params.country && !countries.includes(params.country) ? [...countries, params.country] : countries;
  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-[1.1fr_1.1fr_1fr_1.2fr]">
      {select('category', t('suppliers.makes'), t('suppliers.anything'), categories.flatMap((c) => [{ value: c.slug, text: pickText(c.names, locale) }, ...c.children.map((k) => ({ value: k.slug, text: `\u2003${pickText(k.names, locale)}` }))]))}
      {select('capability', t('suppliers.offers'), t('suppliers.anything'), CAPABILITIES.map((c) => ({ value: c, text: t(`capabilities.${c}`) })))}
      {select('country', t('filters.country'), t('filters.anyCountry'), known.map((c) => ({ value: c, text: nameOf(c) })))}
      <QuantityForm label={t('filters.quantity')} />
      <VerifiedOnly className="md:hidden" />
    </div>
  );
}

function Screen({ params, result, categories, countries, category }: Props) {
  const t = useTranslations('market.suppliers');
  const m = useTranslations('market');
  const c = useTranslations('common');
  const me = useMe();
  const filters = <SupplierFilters categories={categories} countries={countries} />;
  return (
    <div className="shell wrap-anywhere pt-10">
      <h1 className="text-2xl">{t('title')}</h1>
      <p className="mt-2 mb-7 max-w-prose text-steel">{t('body')}</p>
      <div className="mb-5 flex gap-2 md:gap-8"><SupplierSearch /><VerifiedOnly className="hidden shrink-0 md:flex" /><FilterSheet iconOnly show={t('show', { count: result.total })} className="md:hidden">{filters}</FilterSheet></div>
      <div className="hidden md:block">{filters}</div>
      <div className="mt-6 mb-6 flex flex-wrap items-center gap-x-5 gap-y-3 border-t pt-5">
        <h2 id="results-title" tabIndex={-1} role="status" className="text-base outline-none [font-stretch:100%]">{t('count', { count: result.total })}</h2>
        {!params.asked && <FilterChips category={category} />}
      </div>
      <UnderstandRequest key={params.q ?? ''} path="/suppliers" category={category} canRequest={me?.org?.type !== 'SUPPLIER'} />
      <Results>
        {result.items.length ? (
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {result.items.map((s) => (
              <li key={s.id} className="min-w-0"><SupplierCard supplier={s} className="h-full" /></li>
            ))}
          </ul>
        ) : (
          <div className="max-w-prose py-6">
            <p className="text-lg font-semibold">{t('emptyTitle')}</p>
            <p className="mt-2 mb-5 text-steel">{t(me?.org?.type === 'SUPPLIER' ? 'emptyBodySupplier' : 'emptyBody')}</p>
            <div className="flex flex-wrap gap-2">
              {me?.org?.type !== 'SUPPLIER' && <Button asChild><Link href={params.q ? `/rfqs/new?q=${encodeURIComponent(params.q)}` : '/rfqs/new'}>{m('empty.ask')}</Link></Button>}
              <Button asChild variant="secondary"><Link href="/suppliers">{t('seeAll')}</Link></Button>
            </div>
          </div>
        )}
        <Pager page={result.page} pageSize={result.pageSize} total={result.total} href={(page) => hrefOf('/suppliers', change(params, { page }))} />
      </Results>
    </div>
  );
}
export const SuppliersScreen = (props: Props) => <FilterNav path="/suppliers" params={props.params}><Screen {...props} /></FilterNav>;
