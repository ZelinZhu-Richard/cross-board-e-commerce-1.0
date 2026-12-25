'use client';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { pickText, placeText, type Locale, type SupplierCard as Supplier } from '@zelo/shared';
import { Link } from '@/i18n/routing';
import { cn } from '@/lib/cn';
import { Badge, OrgMark, Rating, T, Verified } from '@/components/ui/misc';
import { Thumb } from '@/components/selling/thumb';
import { SaveButton } from './save-button';

/** A maker at a glance: who, what they can do, and how fast they answer. */
export function SupplierCard({ supplier: s, className }: { supplier: Supplier; className?: string }) {
  const t = useTranslations('common');
  const locale = useLocale() as Locale;
  const format = useFormatter();
  const images = s.previewImages.slice(0, 3);
  const facts: [string, string][] = [];
  if (s.minOrderQty) facts.push([t('card.minOrder'), format.number(s.minOrderQty)]);
  if (s.leadTimeMinDays !== null && s.leadTimeMaxDays !== null) facts.push([t('card.production'), t('units.dayRange', { min: s.leadTimeMinDays, max: s.leadTimeMaxDays })]);
  if (s.responseMinutes !== null) facts.push([t('card.answers'), s.responseMinutes < 60 ? t('card.minutes', { count: Math.max(1, Math.round(s.responseMinutes)) }) : t('card.hours', { count: Math.round(s.responseMinutes / 60) })]);
  return (
    <article className={cn('relative flex flex-col gap-4 rounded-lg border bg-white p-5 transition-colors hover:border-navy', className)}>
      <div className="flex items-start gap-3">
        <OrgMark name={pickText(s.names, locale) || s.name} logoUrl={s.logoUrl} logoIsAi={!!s.logoUrl && s.aiImageUrls.includes(s.logoUrl)} />
        <div className="min-w-0 flex-1">
          <h3 className="text-base leading-snug"><Link href={`/suppliers/${s.slug}`} className="after:absolute after:inset-0"><T text={s.names} fallback={s.name} /></Link></h3>
          <p className="flex flex-wrap items-center gap-x-2 text-xs text-steel"><span>{placeText(s.city, t.has(`countries.${s.country}`) ? t(`countries.${s.country}`) : s.country, locale)}</span>{s.verified && <Verified />}{s.isDemo && <Badge>{t('demo')}</Badge>}</p>
        </div>
        <SaveButton kind="suppliers" item={s} className="relative z-10 -mt-1.5 -mr-1.5" />
      </div>
      <p className="line-clamp-2 text-sm empty:hidden"><T text={s.tagline} /></p>
      {images.length > 0 ? <div className="grid grid-cols-3 gap-1.5">{images.map((i) => <Thumb key={i.url} image={i} px={300} className="aspect-square h-auto w-full" />)}</div> : s.productCount === 0 && <p className="text-sm text-steel">{t('card.noProducts')}</p>}
      {facts.length > 0 && <dl className="mt-auto grid grid-cols-3 gap-3 border-t pt-3">{facts.map(([k, v]) => <div key={k}><dt className="text-xs text-steel">{k}</dt><dd className="data text-sm font-medium">{v}</dd></div>)}</dl>}
      {s.ratingCount > 0 && <Rating value={s.ratingAvg} count={s.ratingCount} />}
    </article>
  );
}
