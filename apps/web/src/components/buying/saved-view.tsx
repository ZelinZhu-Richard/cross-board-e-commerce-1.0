'use client';
import { useState } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { Link } from '@/i18n/routing';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/feedback';
import { PageHeading } from '@/components/ui/misc';
import { ProductGrid } from '@/components/catalog/product-card';
import { SupplierCard } from '@/components/catalog/supplier-card';
import { useSaved, type SavedItems } from '@/components/catalog/use-saved';

/**
 * Something whose heart was just switched off stays in its place until the page is opened again,
 * so a slip of the finger is undone by pressing once more and the keyboard keeps its position.
 */
function useKept(now: SavedItems | undefined): SavedItems | undefined {
  const [kept, setKept] = useState(now);
  if (!now) return kept;
  if (!kept) { setKept(now); return now; }
  const merge = <I extends { id: string }>(old: I[], fresh: I[]) => { const known = new Set(old.map((x) => x.id)); const added = fresh.filter((x) => !known.has(x.id)); return added.length ? [...added, ...old] : old; };
  const next = { products: merge(kept.products, now.products), suppliers: merge(kept.suppliers, now.suppliers) };
  if (next.products !== kept.products || next.suppliers !== kept.suppliers) setKept(next);
  return next;
}

export function SavedScreen() {
  const t = useTranslations('buying.saved');
  const format = useFormatter();
  const saved = useSaved();
  const shown = useKept(saved.data);
  if (!shown) return saved.error ? <ErrorState error={saved.error} onRetry={() => void saved.refetch()} /> : <Skeleton className="h-96" />;
  const actions = <div className="flex flex-wrap gap-2"><Button asChild><Link href="/market">{t('browse')}</Link></Button><Button asChild variant="secondary"><Link href="/suppliers">{t('browseSuppliers')}</Link></Button></div>;
  if (!shown.products.length && !shown.suppliers.length) return <><PageHeading title={t('title')} /><EmptyState title={t('emptyTitle')} body={t('emptyBody')} action={actions} /></>;
  const heading = (id: string, name: string, n: number) => <h2 id={id} className="mb-6 flex items-baseline gap-2.5 border-b-2 border-ink pb-2 text-lg">{name}<span className="data text-base font-normal text-steel">{format.number(n)}</span></h2>;
  return (
    <>
      <PageHeading title={t('title')} />
      <section aria-labelledby="saved-products">
        {heading('saved-products', t('products'), saved.data?.products.length ?? 0)}
        {shown.products.length ? <ProductGrid products={shown.products} className="xl:grid-cols-5" /> : <p className="text-sm text-steel">{t('noProducts')}</p>}
      </section>
      <section aria-labelledby="saved-suppliers" className="mt-16">
        {heading('saved-suppliers', t('suppliers'), saved.data?.suppliers.length ?? 0)}
        {shown.suppliers.length ? <ul className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">{shown.suppliers.map((s) => <li key={s.id} className="min-w-0"><SupplierCard supplier={s} className="h-full" /></li>)}</ul> : <p className="text-sm text-steel">{t('noSuppliers')}</p>}
      </section>
    </>
  );
}
