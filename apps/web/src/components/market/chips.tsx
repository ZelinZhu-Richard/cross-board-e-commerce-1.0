'use client';
import { useRef } from 'react';
import { X } from 'lucide-react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { formatMoney, isCurrency, type Locale } from '@zelo/shared';
import { toMinor } from '@/lib/parse';
import { useFilterNav } from './nav';
import { activeFilters, type Params } from './query';
import { useCountryName } from './use-country-name';

/** Says a filter in words, for the chips and for the ways out of an empty result. */
export function useFilterWords(names: { category?: string; supplier?: string }) {
  const t = useTranslations('market.chips');
  const caps = useTranslations('market.capabilities');
  const format = useFormatter();
  const locale = useLocale() as Locale;
  const country = useCountryName();
  return (id: string, p: Params): string => {
    switch (id) {
      case 'q': return t('q', { q: p.q! });
      case 'category': return names.category ?? p.category!;
      case 'supplier': return t('supplier', { name: names.supplier ?? p.supplier! });
      case 'quantity': return t('quantity', { count: format.number(Number(p.quantity)) });
      case 'maxLeadDays': return t('maxLeadDays', { count: Number(p.maxLeadDays) });
      case 'country': return t('country', { country: country(p.country!) });
      case 'capability': return caps.has(p.capability!) ? caps(p.capability!) : p.capability!;
      case 'price': {
        const currency = isCurrency(p.currency) ? p.currency : 'USD';
        const money = (v: string) => formatMoney(toMinor(v) ?? Math.round(Number(v) * 100), currency, locale);
        if (p.minPrice && p.maxPrice) return t('priceBetween', { min: money(p.minPrice), max: money(p.maxPrice) });
        return p.maxPrice ? t('priceUpTo', { max: money(p.maxPrice) }) : t('priceFrom', { min: money(p.minPrice!) });
      }
      default: return t(id);
    }
  };
}

export function FilterChips({ category, supplier, label }: { category?: string; supplier?: string; label?: string }) {
  const t = useTranslations('market.chips');
  const { params, open } = useFilterNav();
  const words = useFilterWords({ category, supplier });
  const list = useRef<HTMLUListElement>(null);
  const filters = activeFilters(params);
  const take = (next: Params, at: number) => {
    // The pressed chip disappears, so move on to its neighbour instead of losing the keyboard position.
    const buttons = [...(list.current?.querySelectorAll('button') ?? [])];
    (buttons[at + 1] ?? buttons[at - 1] ?? document.getElementById('results-title'))?.focus();
    open(next);
  };
  if (!filters.length) return null;
  return (
    <ul ref={list} aria-label={label ?? t('label')} className="flex flex-wrap gap-2">
      {filters.map((f, i) => {
        const text = words(f.id, params);
        return (
          <li key={f.id}>
            <button aria-label={t('remove', { filter: text })} onClick={() => take(f.without, i)} className="group flex min-h-10 items-center gap-1.5 rounded-md border border-line-strong bg-white pr-2 pl-3 text-left text-sm hover:border-navy hover:bg-mist">
              <span className="line-clamp-1 max-w-64 break-all">{text}</span><X className="size-4 shrink-0 text-steel group-hover:text-ink" aria-hidden />
            </button>
          </li>
        );
      })}
      {filters.length > 1 && <li><button onClick={() => { document.getElementById('results-title')?.focus(); open(params.mode ? { mode: params.mode } : {}); }} className="min-h-10 rounded-md px-2 text-sm font-medium text-navy underline-offset-4 hover:underline">{t('clear')}</button></li>}
    </ul>
  );
}
