'use client';
import { useLocale, useTranslations } from 'next-intl';
import { pickText, type Locale, type ProductCard as Product } from '@zelo/shared';
import { Link } from '@/i18n/routing';
import { cn } from '@/lib/cn';
import { Badge, DemoBadge, Rating, T, Verified } from '@/components/ui/misc';
import { Money, MoneyRange } from '@/components/ui/money';
import { usePreferences, type ShopMode } from '@/components/shell/preferences';
import { SaveButton } from './save-button';

/** The price that matters for the way this person is shopping leads; the other one follows. */
function Price({ p, mode }: { p: Product; mode: ShopMode }) {
  const t = useTranslations('common.card');
  const tiers = p.tierRange;
  if (mode === 'retail' && p.retailPrice !== null) {
    return <><p className="text-lg leading-tight font-semibold"><Money amount={p.retailPrice} currency={p.currency} approx /></p>{tiers && <p className="text-xs text-steel">{t('bulkFrom')} <Money amount={tiers.min} currency={p.currency} /></p>}</>;
  }
  if (tiers) return <><p className="text-lg leading-tight font-semibold"><MoneyRange min={tiers.min} max={tiers.max} currency={p.currency} /></p><p className="data text-xs text-steel">{t('moq', { count: p.moq })}</p></>;
  return <p className="text-lg leading-tight font-semibold"><Money amount={p.retailPrice ?? 0} currency={p.currency} approx /></p>;
}

export function ProductCard({ product: p, mode: forced, priority, inStore, className }: { product: Product; mode?: ShopMode; priority?: boolean; /** On the supplier's own page, where the name would only repeat. */ inStore?: boolean; className?: string }) {
  const t = useTranslations('common');
  const locale = useLocale() as Locale;
  const { mode: preferred } = usePreferences();
  const mode = forced ?? preferred;
  return (
    <article className={cn('group relative flex min-w-0 flex-col', className)}>
      <div className="relative overflow-hidden rounded-md bg-mist">
        {p.image ? <img src={p.image.url.replace('w=1200&h=1200', 'w=600&h=600')} alt={pickText(p.image.alt, locale) || pickText(p.title, locale)} width={600} height={600} loading={priority ? 'eager' : 'lazy'} className="aspect-square w-full object-cover" /> : <div className="aspect-square" />}
        {p.image?.isAi && <Badge className="absolute bottom-2 left-2 bg-white">{t('aiImage')}</Badge>}
        <SaveButton kind="products" item={p} className="absolute top-1.5 right-1.5 z-10 bg-white/90 hover:bg-white" />
      </div>
      <div className="flex flex-1 flex-col gap-1 pt-3">
        <h3 className="line-clamp-2 text-sm leading-snug font-medium [font-stretch:100%]"><Link href={`/product/${p.slug}`} className="after:absolute after:inset-0 group-hover:underline"><T text={p.title} /></Link></h3>
        <Price p={p} mode={mode} />
        <p className="text-xs text-steel">{mode === 'custom' ? (p.customizable ? t('card.customDays', { count: p.leadTimeMaxDays }) : t('card.notCustom')) : p.readyToShip ? t('card.ready') : t('card.madeIn', { count: p.leadTimeMaxDays })}</p>
        {!inStore && <p className="mt-auto flex flex-wrap items-center gap-x-2 pt-1 text-xs text-steel"><span className="truncate"><T text={p.supplier.names} fallback={p.supplier.name} /></span>{p.supplier.verified && <Verified />}{p.supplier.isDemo && <DemoBadge />}</p>}
        {p.ratingCount > 0 && <Rating value={p.ratingAvg} count={p.ratingCount} />}
      </div>
    </article>
  );
}
export const ProductGrid = ({ products, mode, inStore, className }: { products: Product[]; mode?: ShopMode; inStore?: boolean; className?: string }) => (
  <ul className={cn('grid grid-cols-2 gap-x-4 gap-y-9 md:grid-cols-3 lg:grid-cols-4', className)}>{products.map((p, i) => <li key={p.id} className="min-w-0"><ProductCard product={p} mode={mode} priority={i < 4} inStore={inStore} className="h-full" /></li>)}</ul>
);
