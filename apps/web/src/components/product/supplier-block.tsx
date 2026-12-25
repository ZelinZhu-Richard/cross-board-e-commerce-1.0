import { useLocale, useTranslations } from 'next-intl';
import { pickText, type Locale, type ProductDetail } from '@zelo/shared';
import { Link } from '@/i18n/routing';
import { Button } from '@/components/ui/button';
import { Badge, OrgMark, Rating, T, Verified } from '@/components/ui/misc';
import { SaveButton } from '@/components/catalog/save-button';
import { Thumb } from '@/components/selling/thumb';
import { placeOf } from '@/components/storefront/place';

/** Who makes it, shown by the other things they make. */
export function SupplierBlock({ product: p }: { product: ProductDetail }) {
  const t = useTranslations('product');
  const common = useTranslations('common');
  const locale = useLocale() as Locale;
  const s = p.supplierCard;
  const facts: [string, string][] = [];
  if (s.minOrderQty) facts.push([t('store.minimum'), t('units.amount', { unit: s.capacityUnit, count: s.minOrderQty })]);
  if (s.monthlyCapacity) facts.push([t('store.capacity'), t('units.monthly', { amount: t('units.amount', { unit: s.capacityUnit, count: s.monthlyCapacity }) })]);
  if (s.leadTimeMinDays !== null && s.leadTimeMaxDays !== null) facts.push([t('store.production'), t('details.days', { min: s.leadTimeMinDays, max: s.leadTimeMaxDays })]);
  if (s.responseMinutes !== null) facts.push([t('store.answers'), s.responseMinutes < 60 ? common('card.minutes', { count: Math.max(1, Math.round(s.responseMinutes)) }) : common('card.hours', { count: Math.round(s.responseMinutes / 60) })]);
  if (s.foundedYear) facts.push([t('store.since'), String(s.foundedYear)]);
  const other = s.previewImages.filter((i) => i.url !== p.image?.url).slice(0, 3);
  return (
    <section aria-labelledby="supplier-title">
      <h2 id="supplier-title" className="mb-4 text-xl">{t('supplier.title')}</h2>
      <div className="flex items-start gap-3">
        <OrgMark name={pickText(s.names, locale) || s.name} logoUrl={s.logoUrl} logoIsAi={!!s.logoUrl && s.aiImageUrls.includes(s.logoUrl)} />
        <div className="min-w-0 flex-1">
          <p className="font-semibold"><Link href={`/suppliers/${s.slug}`} className="inline-flex min-h-10 items-center underline-offset-4 hover:underline"><T text={s.names} fallback={s.name} /></Link></p>
          <p className="flex flex-wrap items-center gap-x-3 text-sm text-steel"><span>{placeOf(s, common, locale)}</span>{s.verified && <Verified />}{s.ratingCount > 0 && <Rating value={s.ratingAvg} count={s.ratingCount} />}</p>
        </div>
        <SaveButton kind="suppliers" item={s} className="-mt-1.5 -mr-2" />
      </div>
      <p className="mt-3 text-sm"><T text={s.tagline} /></p>
      {other.length > 0 && <Link href={`/suppliers/${s.slug}#products`} aria-label={t('supplier.products', { count: s.productCount })} className="mt-4 grid grid-cols-3 gap-2">{other.map((i) => <Thumb key={i.url} image={i} px={300} className="aspect-square h-auto w-full rounded-md" />)}</Link>}
      {facts.length > 0 && <dl className="data mt-4 divide-y border-y text-sm">{facts.map(([k, v]) => <div key={k} className="flex justify-between gap-4 py-2"><dt className="text-steel">{k}</dt><dd className="text-right font-medium">{v}</dd></div>)}</dl>}
      {p.isDemo && <p className="mt-4 flex flex-wrap items-center gap-2 text-xs text-steel"><Badge>{common('demo')}</Badge><span className="min-w-48 flex-1">{common('demoHint')}</span></p>}
      <Button asChild variant="secondary" className="mt-4 w-full"><Link href={`/suppliers/${s.slug}`}>{t('supplier.visit')}</Link></Button>
    </section>
  );
}
