import type { Metadata } from 'next';
import { cache } from 'react';
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { LOCALE_META, LOCALES, pickText, type Locale, type ProductSearchResult, type Storefront } from '@zelo/shared';
import { Link } from '@/i18n/routing';
import { toQuery } from '@/lib/api';
import { getMe, serverGet, serverGetOr404 } from '@/lib/server-api';
import { ProductGrid } from '@/components/catalog/product-card';
import { SaveButton } from '@/components/catalog/save-button';
import { StartChat } from '@/components/chat/start-chat';
import { Description } from '@/components/product/description';
import { imageAt, srcSetOf } from '@/components/product/images';
import { ReportButton } from '@/components/product/report-button';
import { StoreFacts } from '@/components/storefront/facts';
import { placeOf } from '@/components/storefront/place';
import { StoreMark } from '@/components/storefront/store-mark';
import { Workshop } from '@/components/storefront/workshop';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/feedback';
import { Badge, Rating, T, Verified } from '@/components/ui/misc';
import { Pager } from '@/components/ui/pager';

type Props = { params: Promise<{ locale: Locale; slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
const PAGE_SIZE = 20;
/** A long price range may wrap on a phone, or it would push the page sideways. */
const WRAP = 'max-md:[&_.data]:whitespace-normal';
const getStore = cache((slug: string) => serverGetOr404<Storefront>(`/suppliers/${encodeURIComponent(slug)}`));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const s = await getStore(slug);
  const title = pickText(s.names, locale) || s.name;
  const description = pickText(s.tagline, locale) || undefined;
  // A shared link has no room for a label, so an AI picture is left out.
  const picture = (s.bannerUrl && !s.aiImageUrls.includes(s.bannerUrl) ? s.bannerUrl : null) ?? s.previewImages.find((i) => !i.isAi)?.url;
  return {
    title, description,
    alternates: { canonical: `/${locale}/suppliers/${s.slug}`, languages: Object.fromEntries(LOCALES.map((l) => [LOCALE_META[l].bcp47, `/${l}/suppliers/${s.slug}`])) },
    openGraph: { type: 'website', title, description, url: `/${locale}/suppliers/${s.slug}`, images: picture ? [{ url: picture }] : undefined },
    twitter: { card: 'summary_large_image' },
  };
}

/** Category names inside an English sentence: "Tote bags" reads "tote bags", "T-shirts" stays. */
const inSentence = (name: string, locale: Locale) => (locale === 'en' && /^[A-Z][a-z]/.test(name) ? name[0]!.toLowerCase() + name.slice(1) : name);

export default async function StorefrontPage({ params, searchParams }: Props) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const [query, s, me, t, common, format] = await Promise.all([searchParams, getStore(slug), getMe(), getTranslations('product'), getTranslations('common'), getFormatter()]);
  const category = typeof query.category === 'string' && /^[\w-]{1,80}$/.test(query.category) ? query.category : undefined;
  const page = Math.min(500, Math.max(1, Math.trunc(Number(query.page)) || 1));
  const found = await serverGet<ProductSearchResult>(`/products${toQuery({ supplier: s.slug, category, page, pageSize: PAGE_SIZE })}`);
  const own = me?.org?.id === s.id;
  const name = pickText(s.names, locale) || s.name;
  const others = LOCALES.filter((l) => l !== locale && s.names[l] && s.names[l] !== name);
  // The parent category counts everything its children do. When it covers the whole shop it filters nothing.
  const filters = found.facets.categories.filter((c) => c.count < s.productCount);
  const makes = found.facets.categories.filter((c) => s.categories.includes(c.slug)).map((c) => inSentence(pickText(c.names, locale), locale));
  const href = (next: { category?: string; page?: number }) => `/suppliers/${s.slug}${toQuery({ category: next.category, page: next.page && next.page > 1 ? next.page : null })}#products`;
  const policies = [['shipping', s.shippingPolicy], ['returns', s.returnPolicy]] as const;
  return (
    <div className="shell wrap-anywhere pt-4 lg:pt-8">
      {own && <p className="mb-6 flex flex-wrap items-center gap-x-4 rounded-md bg-mist px-4 py-2 text-sm"><span>{t('store.own')}</span><Link href="/selling/storefront" className="inline-flex min-h-10 items-center font-medium text-navy underline underline-offset-4 hover:no-underline">{t('store.edit')}</Link></p>}
      <header className={s.bannerUrl ? 'grid items-center gap-x-12 gap-y-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]' : 'max-w-3xl'}>
        <div className="min-w-0">
          <StoreMark name={name} logoUrl={s.logoUrl} logoIsAi={!!s.logoUrl && s.aiImageUrls.includes(s.logoUrl)} accent={s.accentColor} className="size-14 text-lg" />
          <h1 className="mt-5 text-2xl break-normal lg:text-3xl"><T text={s.names} fallback={s.name} /></h1>
          {others.map((l) => <p key={l} lang={LOCALE_META[l].bcp47} className="mt-1.5 text-lg text-steel">{s.names[l]}</p>)}
          <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm"><span>{placeOf(s, common, locale)}</span>{s.verified && <Verified />}<Rating value={s.ratingAvg} count={s.ratingCount} /></p>
          <p className="mt-4 max-w-prose text-lg"><T text={s.tagline} /></p>
          {makes.length > 0 && <p className="mt-1 text-sm text-steel">{t('store.makes', { list: format.list(makes) })}</p>}
          {s.isDemo && <p className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-steel"><Badge>{common('demo')}</Badge>{common('demoHint')}</p>}
          <div className="mt-6 flex flex-wrap items-center gap-2"><StartChat supplierOrgId={s.id} size="lg" className="max-sm:flex-1">{t('store.chat')}</StartChat><SaveButton kind="suppliers" item={s} className="size-13 border border-line-strong" /></div>
        </div>
        {s.bannerUrl && <div className="relative max-lg:order-first"><img src={imageAt(s.bannerUrl, 1200, 800)} srcSet={srcSetOf(s.bannerUrl, [600, 1000, 1600], 2 / 3)} sizes="(min-width: 64rem) 46rem, 100vw" alt="" width={1200} height={800} fetchPriority="high" className="aspect-2/1 w-full rounded-lg bg-mist object-cover lg:aspect-3/2" />{s.aiImageUrls.includes(s.bannerUrl) && <Badge className="absolute bottom-3 left-3 bg-white">{common('aiImage')}</Badge>}</div>}
      </header>

      <div className="mt-14 flex flex-col gap-16">
        <StoreFacts store={s} />
        {/* A short list says it all once, so best sellers only stand apart in a longer one. */}
        {s.featured.length > 0 && s.featured.length < s.productCount && <section aria-labelledby="featured-title"><h2 id="featured-title" className="mb-5 text-xl">{t('store.featured')}</h2><ProductGrid inStore products={s.featured} className={WRAP} /></section>}
        <div className={s.galleryUrls.length ? 'grid gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]' : undefined}>
          <section aria-labelledby="about-title">
            <h2 id="about-title" className="mb-4 text-xl">{t('store.about')}</h2>
            {pickText(s.about, locale) ? <Description text={s.about} aiTranslated={[]} /> : <p className="text-steel">{t('store.aboutEmpty')}</p>}
          </section>
          <Workshop urls={s.galleryUrls} ai={s.aiImageUrls} isDemo={s.isDemo} />
        </div>
        <section id="products" aria-labelledby="products-title" className="scroll-mt-32">
          <div className="mb-4 flex items-baseline gap-3"><h2 id="products-title" className="text-xl">{t('store.products')}</h2>{s.productCount > 0 && <span className="text-sm text-steel">{t('supplier.products', { count: s.productCount })}</span>}</div>
          {filters.length > 0 && (
            <nav aria-label={t('store.filter')} className="mb-6 flex flex-wrap gap-2">
              {[{ slug: undefined, label: common('all'), count: s.productCount }, ...filters.map((c) => ({ slug: c.slug, label: pickText(c.names, locale), count: c.count }))].map((c) => (
                <Link key={c.slug ?? 'all'} href={href({ category: c.slug })} aria-current={c.slug === category ? 'page' : undefined} className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-line-strong px-3 text-sm transition-colors hover:border-navy aria-[current]:border-navy aria-[current]:bg-navy aria-[current]:text-white">{c.label}<span className="data opacity-80">{c.count}</span></Link>
              ))}
            </nav>
          )}
          {found.items.length > 0
            ? <ProductGrid inStore products={found.items} className={`${WRAP} lg:grid-cols-5`} />
            : s.productCount === 0
              ? <EmptyState title={t('store.emptyTitle')} body={t('store.emptyBody')} action={<StartChat supplierOrgId={s.id} variant="secondary">{t('store.chat')}</StartChat>} />
              : <EmptyState title={t('store.emptyFilter')} action={<Button asChild variant="secondary"><Link href={href({})}>{t('store.showAll')}</Link></Button>} />}
          <Pager page={page} pageSize={PAGE_SIZE} total={found.total} href={(n) => href({ category, page: n })} />
        </section>
        <section aria-labelledby="policies-title" className="border-t pt-8">
          <h2 id="policies-title" className="mb-4 text-xl">{t('store.policies')}</h2>
          <dl className="grid gap-x-12 gap-y-6 md:grid-cols-2">{policies.map(([k, text]) => <div key={k}><dt className="font-medium">{t(`store.${k}`)}</dt><dd className="mt-1.5 max-w-prose text-sm">{pickText(text, locale) ? <Description text={text} aiTranslated={[]} /> : t('details.askDelivery')}</dd></div>)}</dl>
        </section>
        {!own && <div className="border-t pt-3"><ReportButton type="SUPPLIER" id={s.id} /></div>}
      </div>
    </div>
  );
}
