'use client';
import { useEffect, useTransition, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { placeText, pickText, type Locale, type ProductDetail } from '@zelo/shared';
import { Link, useRouter } from '@/i18n/routing';
import { cn } from '@/lib/cn';
import { MAX_COMPARE, useCompare } from '@/components/catalog/use-compare';
import { StartChat } from '@/components/chat/start-chat';
import { Button, IconButton } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/feedback';
import { Badge, Rating, T, Verified } from '@/components/ui/misc';
import { Money } from '@/components/ui/money';
import { compareRows, type CompareRow } from './compare-rows';
import { useCountryName } from './use-country-name';

function Value({ row, p, at }: { row: CompareRow; p: ProductDetail; at: number }) {
  const t = useTranslations('market.compare');
  const locale = useLocale() as Locale;
  const c = useTranslations('common');
  const format = useFormatter();
  const country = useCountryName();
  if (row.keys[at] === null) return <span className="text-steel">{t('notStated')}</span>;
  switch (row.id) {
    case 'retail': return <Money amount={p.retailPrice!} currency={p.currency} approx className="font-semibold whitespace-normal" />;
    case 'shipping': return p.retailShipping ? <Money amount={p.retailShipping} currency={p.currency} /> : t('freeShipping');
    case 'sample': return <Money amount={p.samplePrice!} currency={p.currency} />;
    case 'tiers': return <ul>{p.priceTiers.map((x) => <li key={x.minQty} className="data max-md:mb-1.5"><span className="text-steel max-md:block max-md:text-xs">{t('fromQuantity', { count: format.number(x.minQty) })}</span> <Money amount={x.unitPrice} currency={p.currency} className="font-semibold" /></li>)}</ul>;
    case 'moq': return <span className="data">{format.number(p.moq)}</span>;
    case 'leadTime': return p.leadTimeMinDays === p.leadTimeMaxDays ? c('units.days', { count: p.leadTimeMaxDays }) : c('units.dayRange', { min: p.leadTimeMinDays, max: p.leadTimeMaxDays });
    case 'ready': return p.readyToShip ? c('yes') : c('no');
    case 'custom': return p.customizable ? c('yes') : c('no');
    case 'weight': return t('grams', { count: format.number(p.weightGrams!) });
    case 'rating': return <Rating value={p.ratingAvg} count={p.ratingCount} />;
    case 'from': return placeText(p.supplier.city, country(p.supplier.country), locale);
    default: return <T text={p.specs.find((s) => `spec:${s.key}` === row.id)?.value} />;
  }
}

/** `ids` come from the address, so a comparison can be shared. Without them, whatever was ticked in this tab. */
export function CompareScreen({ ids, products }: { ids: string[]; products: ProductDetail[] }) {
  const t = useTranslations('market.compare');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const chosen = useCompare();
  const [pending, start] = useTransition();
  const show = (next: string[]) => start(() => router.replace(next.length ? `/compare?ids=${next.join(',')}` : '/compare', { scroll: false }));
  const shown = products.map((p) => p.id);

  // Keep the ticks on the marketplace in step with this page, one change per pass.
  const extra = chosen.ids.find((id) => !shown.includes(id));
  const missing = shown.find((id) => !chosen.has(id));
  useEffect(() => {
    if (pending) return;
    if (!ids.length) { if (chosen.ids.length) show(chosen.ids); return; }
    const next = extra ?? missing;
    if (next) chosen.toggle(next);
  }, [pending, ids.length, extra, missing, chosen.ids.length]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!products.length) return <EmptyState title={t('emptyTitle')} body={t('emptyBody', { max: MAX_COMPARE })} action={<Button asChild><Link href="/market">{t('browse')}</Link></Button>} />;
  const drop = (id: string) => {
    document.getElementById('compare-title')?.focus();
    // Without this an empty address would bring the last tick straight back.
    if (shown.length === 1) chosen.clear();
    show(shown.filter((x) => x !== id));
  };

  const { differ, same } = compareRows(products, locale);
  const labelOf = (r: CompareRow): ReactNode => (r.label ? <T text={r.label} fallback={r.id.slice(5)} /> : t(`rows.${r.id}`));
  const lines = (rows: CompareRow[], quiet: boolean) => rows.map((r) => (
    <tbody key={r.id} className={cn('border-t', quiet && 'text-steel')}>
      {/* On a phone the label sits above its values and leaves the width to them. */}
      <tr className="md:hidden"><th scope="rowgroup" colSpan={products.length} className="pt-3 text-left text-xs font-normal text-steel"><span className="sticky left-0">{labelOf(r)}</span></th></tr>
      <tr>
        <th scope="row" className="hidden py-3 pr-6 text-left align-top font-normal text-steel md:table-cell">{labelOf(r)}</th>
        {products.map((p, i) => <td key={p.id} className="py-3 pr-4 align-top break-words max-md:pt-1 md:pr-6"><Value row={r} p={p} at={i} /></td>)}
      </tr>
    </tbody>
  ));
  const heading = (text: string) => <tbody><tr><th scope="rowgroup" colSpan={products.length + 1} className="pt-8 pb-3 text-left text-base font-semibold"><span className="sticky left-0">{text}</span></th></tr></tbody>;

  return (
    <div aria-busy={pending} className={cn('transition-opacity', pending && 'opacity-50')}>
      <div role="region" aria-label={t('table')} tabIndex={0} className="relative overflow-x-auto">
        <table className="w-full table-fixed text-sm" style={{ minWidth: `${products.length * 9.5}rem` }}>
          <caption className="sr-only">{t('table')}</caption>
          <thead>
            <tr>
              <td className="hidden w-44 md:table-cell" />
              {products.map((p) => (
                <th key={p.id} scope="col" className="pr-4 text-left align-top font-normal md:pr-6">
                  <div className="relative">
                    {p.image && <img src={p.image.url.replace('w=1200&h=1200', 'w=600&h=600')} alt={pickText(p.image.alt, locale)} width={600} height={600} className={cn('aspect-square w-full rounded-md bg-mist object-cover', products.length < 3 && 'md:aspect-4/3')} />}
                    <IconButton label={t('remove', { product: pickText(p.title, locale) })} onClick={() => drop(p.id)} className="absolute top-1.5 right-1.5 bg-white/90 hover:bg-white"><X className="size-5" aria-hidden /></IconButton>
                    {p.image?.isAi && <AiBadge />}
                  </div>
                  <Link href={`/product/${p.slug}`} className="mt-1 block py-2 text-base leading-snug font-semibold hover:underline"><T text={p.title} /></Link>
                </th>
              ))}
            </tr>
            <tr>
              <td className="hidden md:table-cell" />
              {products.map((p) => (
                <td key={p.id} className="pt-2 pr-4 pb-6 align-top md:pr-6">
                  <Link href={`/suppliers/${p.supplier.slug}`} className="inline-block py-2 text-steel underline-offset-2 hover:underline"><T text={p.supplier.names} fallback={p.supplier.name} /></Link>
                  <p className="mb-3 flex flex-wrap items-center gap-2">{p.supplier.verified && <Verified />}{p.isDemo && <DemoBadge />}</p>
                  <StartChat productId={p.id} size="sm" variant="secondary" icon={null} className="h-auto min-h-10 w-full max-w-52 py-2 whitespace-normal">{t('ask')}</StartChat>
                </td>
              ))}
            </tr>
          </thead>
          {products.length > 1 && heading(t('differ'))}
          {lines(differ, false)}
          {same.length > 0 && heading(t('same'))}
          {lines(same, true)}
        </table>
      </div>
      {products.length < MAX_COMPARE && <Button asChild variant="secondary" className="mt-8"><Link href="/market">{products.length === 1 ? t('addSecond') : t('addMore')}</Link></Button>}
    </div>
  );
}
function AiBadge() { const t = useTranslations('common'); return <Badge className="absolute bottom-2 left-2 bg-white">{t('aiImage')}</Badge>; }
function DemoBadge() { const t = useTranslations('common'); return <Badge><span title={t('demoHint')}>{t('demo')}</span></Badge>; }
