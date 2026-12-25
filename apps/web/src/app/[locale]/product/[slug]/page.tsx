import type { Metadata } from 'next';
import { cache } from 'react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { formatMoney, LOCALE_META, LOCALES, pickText, type Locale, type Page, type ProductCard, type ProductDetail, type ReviewView, type Storefront } from '@zelo/shared';
import { Link } from '@/i18n/routing';
import { serverGet, serverGetOr404 } from '@/lib/server-api';
import { toCount } from '@/lib/parse';
import { ProductGrid } from '@/components/catalog/product-card';
import { SaveButton } from '@/components/catalog/save-button';
import { AddedDialog } from '@/components/product/added-dialog';
import { BuyBar } from '@/components/product/buy-bar';
import { BuyProvider } from '@/components/product/buy-context';
import { BuyPanel } from '@/components/product/buy-panel';
import { Description } from '@/components/product/description';
import { Gallery } from '@/components/product/gallery';
import { ReportButton } from '@/components/product/report-button';
import { Reviews } from '@/components/product/reviews';
import { productData, safeJson } from '@/components/product/structured-data';
import { SupplierBlock } from '@/components/product/supplier-block';
import { siteUrl } from '@/components/info/site-url';
import { Badge, Rating, T, Verified } from '@/components/ui/misc';

type Props = { params: Promise<{ locale: Locale; slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
/** Asked for by both the metadata and the page; fetched, and counted as a view, once. */
const getProduct = cache((slug: string) => serverGetOr404<ProductDetail>(`/products/${encodeURIComponent(slug)}`));
const one = (v: string | string[] | undefined) => (typeof v === 'string' ? v : undefined);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const p = await getProduct(slug);
  const title = pickText(p.title, locale);
  const text = pickText(p.description, locale).replace(/\s+/g, ' ');
  const description = text.length > 160 ? `${text.slice(0, 157)}…` : text || undefined;
  // A shared link has no room for the AI label, so it only ever shows a photograph.
  const picture = p.images.find((i) => !i.isAi);
  return {
    title, description,
    alternates: { canonical: `/${locale}/product/${p.slug}`, languages: Object.fromEntries(LOCALES.map((l) => [LOCALE_META[l].bcp47, `/${l}/product/${p.slug}`])) },
    openGraph: { type: 'website', title, description, url: `/${locale}/product/${p.slug}`, locale: locale === 'zh' ? 'zh_CN' : 'en_US', images: picture ? [{ url: picture.url, alt: pickText(picture.alt, locale) || title }] : undefined },
    twitter: { card: 'summary_large_image' },
  };
}

export default async function ProductPage({ params, searchParams }: Props) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const [query, p] = await Promise.all([searchParams, getProduct(slug)]);
  // The rest of the page is worth showing even when one of these does not answer.
  const quiet = <T,>(path: string, empty: T) => serverGet<T>(path).catch(() => empty);
  const [t, common, reviews, similar, store] = await Promise.all([
    getTranslations('product'), getTranslations('common'),
    quiet<Page<ReviewView> | null>(`/products/${p.slug}/reviews`, null), quiet<ProductCard[]>(`/products/${p.slug}/similar`, []), quiet<Storefront | null>(`/suppliers/${p.supplier.slug}`, null),
  ]);
  const s = p.supplierCard;
  const amount = (count: number) => t('units.amount', { unit: s.capacityUnit, count });
  const minutes = s.responseMinutes;
  const time = minutes === null ? null : minutes < 60 ? common('card.minutes', { count: Math.max(1, Math.round(minutes)) }) : common('card.hours', { count: Math.round(minutes / 60) });
  const specs: { key: string; label: React.ReactNode; value: React.ReactNode }[] = [
    ...p.specs.map((r, i) => ({ key: `${i}`, label: <T text={r.label} fallback={r.key} />, value: <T text={r.value} /> })),
    ...(p.weightGrams ? [{ key: 'weight', label: t('details.weight'), value: t('details.grams', { count: p.weightGrams }) }] : []),
    { key: 'minimum', label: t('details.minimum'), value: amount(p.moq) },
    { key: 'time', label: t('details.production'), value: t('details.days', { min: p.leadTimeMinDays, max: p.leadTimeMaxDays }) },
  ];
  return (
    <BuyProvider key={p.id} product={p} start={{ variantId: one(query.variant), quantity: toCount(one(query.quantity) ?? '') || undefined }}>
      {/* Search engines must not list example goods as real offers. */}
      {!p.supplier.isDemo && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJson(productData(p, locale, siteUrl(), `${siteUrl()}/${locale}/product/${p.slug}`)) }} />}
      <div className="shell wrap-anywhere pt-3 lg:pt-5">
        <nav aria-label={t('path')} className="mb-2 lg:mb-4">
          <ol className="flex flex-wrap text-sm text-steel">
            {p.categoryPath.map((c, i) => <li key={c.slug} className="flex items-center">{i > 0 && <span aria-hidden className="px-2">/</span>}<Link href={`/market?category=${c.slug}`} className="inline-flex min-h-10 items-center underline-offset-4 hover:text-ink hover:underline"><T text={c.names} /></Link></li>)}
          </ol>
        </nav>
        {/* Two columns that each run on at their own pace: a long price table never leaves a hole under the photograph. */}
        <div className="flow-root max-lg:flex max-lg:flex-col">
          <div className="lg:float-left lg:w-[55%]"><Gallery images={p.images} title={pickText(p.title, locale)} /></div>
          <div className="mt-6 min-w-0 lg:float-right lg:mt-0 lg:w-[40%]">
            <div className="flex items-start gap-3">
              <h1 className="flex-1 text-xl lg:text-[1.75rem] lg:leading-tight"><T text={p.title} /></h1>
              <SaveButton kind="products" item={p} className="-mt-1.5 -mr-2" />
            </div>
            <div className="mt-3 mb-5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              <Link href={`/suppliers/${s.slug}`} className="inline-flex min-h-10 items-center font-medium underline-offset-4 hover:underline"><T text={s.names} fallback={s.name} /></Link>
              {s.verified && <Verified />}
              {p.isDemo && <Badge>{common('demo')}</Badge>}
              {p.ratingCount > 0 ? <a href="#reviews" className="inline-flex min-h-10 items-center"><Rating value={p.ratingAvg} count={p.ratingCount} /></a> : <Rating value={0} count={0} />}
              {time && <span className="basis-full text-steel">{t('answers', { time })}</span>}
            </div>
            <BuyPanel />
          </div>
          <div className="mt-12 flex min-w-0 flex-col gap-12 lg:float-left lg:clear-left lg:w-[55%]">
            <section><h2 className="mb-4 text-xl">{t('details.about')}</h2><Description text={p.description} aiTranslated={p.aiTranslated} /></section>
            <section>
              <h2 className="mb-3 text-xl">{t('details.specs')}</h2>
              <table className="data w-full border-b text-sm"><tbody>{specs.map((r) => <tr key={r.key} className="border-t align-top"><th scope="row" className="w-2/5 py-2.5 pr-4 text-left font-normal text-steel">{r.label}</th><td className="py-2.5">{r.value}</td></tr>)}</tbody></table>
            </section>
            <section>
              <h2 className="mb-3 text-xl">{t('details.delivery')}</h2>
              <dl className="flex max-w-prose flex-col gap-4 text-sm">
                <div><dt className="font-medium">{t('details.single')}</dt><dd className="mt-1">{p.retailShipping ? t('buy.shipping', { price: formatMoney(p.retailShipping, p.currency, locale) }) : t('buy.shippingFree')}</dd></div>
                {store && <><div><dt className="font-medium">{t('details.bulk')}</dt><dd className="mt-1"><T text={store.shippingPolicy} fallback={t('details.askDelivery')} /></dd></div>
                <div><dt className="font-medium">{t('details.returns')}</dt><dd className="mt-1"><T text={store.returnPolicy} fallback={t('details.askDelivery')} /></dd></div></>}
              </dl>
            </section>
          </div>
          <div className="mt-12 min-w-0 lg:float-right lg:clear-right lg:w-[40%]"><SupplierBlock product={p} /></div>
        </div>

        <section id="reviews" className="mt-16 scroll-mt-40">
          <div className="mb-4 flex flex-wrap items-baseline gap-x-4"><h2 className="text-xl">{t('reviews.title')}</h2>{p.ratingCount > 0 && <Rating value={p.ratingAvg} count={p.ratingCount} />}</div>
          <Reviews slug={p.slug} first={reviews} />
        </section>

        {similar.length > 0 && <section className="mt-16"><h2 className="mb-6 text-xl">{t('similar')}</h2>{/* A long price range may wrap on a phone, or it would push the page sideways. */}<ProductGrid products={similar.slice(0, 8)} className="max-md:[&_.data]:whitespace-normal" /></section>}
        <div className="mt-12 border-t pt-3"><ReportButton type="PRODUCT" id={p.id} ownerId={p.supplier.id} /></div>
        <BuyBar />
      </div>
      <AddedDialog />
    </BuyProvider>
  );
}
