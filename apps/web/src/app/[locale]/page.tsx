import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { HomeFeed, Locale, ManagedProductRow, Page, ProductCard, ProductSearchResult, SupplierOverview } from '@zelo/shared';
import { BRAND } from '@/lib/brand';
import { getMe, serverGet } from '@/lib/server-api';
import { EXAMPLE_PRODUCT, exampleTalk } from '@/components/home/example-talk';
import { Exchange } from '@/components/home/exchange';
import { BuyerOpening, SupplierOpening, VisitorOpening } from '@/components/home/openings';
import { Browse, Makers, Recent, SellHere, Shelf } from '@/components/home/sections';
import { varied } from '@/components/home/varied';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'common.meta' });
  return { title: { absolute: t('title', { brand: BRAND }) }, description: t('description') };
}

/** The cap the example conversation is about. The page works without it, should it ever be taken down. */
async function exampleProduct(feed: HomeFeed): Promise<ProductCard | null> {
  const near = [...feed.bulk, ...feed.readyToShip, ...feed.recommended, ...feed.newest].find((p) => p.slug === EXAMPLE_PRODUCT);
  if (near) return near;
  const found = await serverGet<ProductSearchResult>('/products?q=mustard%20yellow%20baseball%20cap&pageSize=5').catch(() => null);
  return found?.items.find((p) => p.slug === EXAMPLE_PRODUCT) ?? null;
}

export default async function HomePage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [me, feed, t] = await Promise.all([getMe(), serverGet<HomeFeed>('/home'), getTranslations('home')]);
  const reader = locale as Locale;
  const cap = await exampleProduct(feed);
  const talk = exampleTalk();

  if (me?.org?.type === 'SUPPLIER') {
    const org = me.org;
    const [overview, listed] = await Promise.all([
      serverGet<SupplierOverview>('/manage/overview').catch(() => null),
      serverGet<Page<ManagedProductRow>>('/manage/products').then((r) => r.total, () => null),
    ]);
    // The example is for people who have not had a buyer yet. The others know how it looks.
    const busy = overview && overview.waitingReply + overview.openQuotes + overview.openOrders > 0;
    const newest = varied(feed.newest.filter((p) => p.supplier.id !== org.id), reader, 5);
    return (
      <div className="shell flex flex-col gap-16 pt-10 md:gap-20">
        <SupplierOpening overview={overview} listed={listed} />
        {!busy && <Exchange talk={talk} product={cap} heading={t('exchange.titleSupplier')} />}
        <Shelf title={t('supplier.newest')} body={t('supplier.newestBody')} products={newest} href="/market?mode=wholesale&sort=newest" link={t('supplier.newestAll')} mode="wholesale" />
        <Makers suppliers={feed.suppliers.filter((s) => s.id !== org.id)} title={t('supplier.others')} body={t('supplier.othersBody')} />
      </div>
    );
  }
  if (me) {
    const suggested = varied(feed.recommended.filter((p) => !feed.recent.some((r) => r.id === p.id)), reader, 5);
    return (
      <div className="shell flex flex-col gap-14 pt-10 md:gap-20">
        <BuyerOpening />
        <Recent products={feed.recent} />
        <Shelf title={t('suggested.title')} body={feed.recent.length ? t('suggested.body') : t('suggested.bodyNew')} products={suggested} href="/market" link={t('suggested.all')} />
        <Browse feed={feed} above={[...feed.recent, ...suggested].flatMap((p) => p.image?.url ?? [])} />
        {!feed.recent.length && <Exchange talk={talk} product={cap} heading={t('exchange.title')} />}
      </div>
    );
  }
  return (
    <>
      <div className="bg-navy-deep text-white"><div className="shell pt-12 pb-32 md:pt-20 md:pb-52"><VisitorOpening /></div></div>
      {/* The conversation lies half on the opening: it is what the headline promises. */}
      <div className="shell relative -mt-20 max-md:px-2 md:-mt-36"><div className="rounded-lg bg-white px-3 py-6 shadow-float md:p-8 lg:p-10"><Exchange talk={talk} product={cap} heading={t('exchange.title')} /></div></div>
      <div className="shell mt-20 flex flex-col gap-20 md:mt-28 md:gap-28"><Browse feed={feed} /><SellHere /></div>
    </>
  );
}
