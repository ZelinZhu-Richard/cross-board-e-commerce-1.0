'use client';
import { useQuery } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { pickText, type Locale, type ProductCard as Product, type ProductDetail } from '@zelo/shared';
import { Link } from '@/i18n/routing';
import { api } from '@/lib/api';
import { MAX_COMPARE, useCompare } from '@/components/catalog/use-compare';
import { ProductCard } from '@/components/catalog/product-card';
import type { ShopMode } from '@/components/shell/preferences';
import { Button } from '@/components/ui/button';
import { AiMark } from '@/components/ui/misc';

const small = (url: string) => url.replace('w=1200&h=1200', 'w=120&h=120');

/** Products with a tick box under each, to line up beside others. */
export function ComparableGrid({ products, mode }: { products: Product[]; mode: ShopMode }) {
  const t = useTranslations('market.compare');
  const locale = useLocale() as Locale;
  const { has, full, toggle } = useCompare();
  return (
    <ul className="grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-3 xl:grid-cols-4">
      {products.map((p, i) => {
        const on = has(p.id);
        return (
          <li key={p.id} className="flex min-w-0 flex-col">
            <ProductCard product={p} mode={mode} priority={i < 4} className="flex-1" />
            <label className="mt-1 flex min-h-10 w-fit items-center gap-2 pr-2 text-xs text-steel has-checked:font-medium has-checked:text-navy has-disabled:cursor-not-allowed has-disabled:opacity-60">
              <input type="checkbox" className="size-4.5 accent-navy" checked={on} disabled={full && !on} aria-describedby={full && !on ? 'compare-full' : undefined} aria-label={t('add', { product: pickText(p.title, locale) })} onChange={() => toggle(p.id)} />
              {t('word')}
            </label>
          </li>
        );
      })}
    </ul>
  );
}

/** Stays at the bottom of the window while something is chosen. */
export function CompareTray({ products }: { products: Product[] }) {
  const t = useTranslations('market.compare');
  const locale = useLocale() as Locale;
  const { ids, toggle, clear, full } = useCompare();
  // Choices made on an earlier page are looked up; those on this page are already here.
  const unknown = ids.filter((id) => !products.some((p) => p.id === id));
  const { data } = useQuery({ queryKey: ['compare', unknown], queryFn: ({ signal }) => api.get<ProductDetail[]>(`/products/compare?ids=${unknown.join(',')}`, signal), enabled: unknown.length > 0 });
  if (!ids.length) return null;
  const known = new Map<string, Product>([...products, ...(data ?? [])].map((p) => [p.id, p]));
  return (
    <section aria-label={t('tray')} className="sticky bottom-0 z-30 mt-10 border-t bg-white shadow-float">
      <div className="shell flex flex-wrap items-center gap-x-5 gap-y-2 py-3">
        <ul className="flex gap-2">
          {ids.map((id) => {
            const p = known.get(id);
            const name = p ? pickText(p.title, locale) : t('product');
            return (
              <li key={id} className="relative">
                {p?.image ? <img src={small(p.image.url)} alt={name} title={name} className="size-12 rounded-sm object-cover" /> : <span className="block size-12 rounded-sm bg-mist" />}{p?.image?.isAi && <AiMark />}
                <button aria-label={t('remove', { product: name })} onClick={(e) => { const list = e.currentTarget.closest('ul')!; const all = [...list.querySelectorAll('button')]; const at = all.indexOf(e.currentTarget); (all[at + 1] ?? all[at - 1] ?? document.getElementById('results-title'))?.focus(); toggle(id); }} className="absolute -top-2 -right-2 grid size-6 place-items-center rounded-full border bg-white after:absolute after:-inset-2 hover:border-navy"><X className="size-3.5" aria-hidden /></button>
              </li>
            );
          })}
        </ul>
        <p id="compare-full" role="status" className="text-sm text-steel max-md:order-last max-md:w-full">{full ? t('full', { max: MAX_COMPARE }) : ids.length === 1 ? t('addAnother') : t('chosen', { count: ids.length })}</p>
        <div className="ml-auto flex gap-1">
          <Button variant="quiet" onClick={() => { document.getElementById('results-title')?.focus(); clear(); }}>{t('clear')}</Button>
          {ids.length > 1 ? <Button asChild><Link href={`/compare?ids=${ids.join(',')}`}>{t('open')}</Link></Button> : <Button disabled>{t('open')}</Button>}
        </div>
      </div>
    </section>
  );
}
