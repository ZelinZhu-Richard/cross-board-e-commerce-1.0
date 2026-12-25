import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { HomeFeed, ManagedProductRow, Page, ProductCard, ProductSearchResult, SupplierOverview } from '@zelo/shared';
import { BRAND } from '@/lib/brand';
import { getMe, serverGet } from '@/lib/server-api';
import { EXAMPLE_PRODUCT, exampleTalk } from '@/components/home/example-talk';
import { Exchange } from '@/components/home/exchange';
import { BuyerOpening, SupplierOpening, VisitorOpening } from '@/components/home/openings';
import { Browse, Makers, Recent, SellHere, Shelf } from '@/components/home/sections';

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
  const cap = await exampleProduct(feed);
  const talk = exampleTalk();

  if (me?.org?.type === 'SUPPLIER') {
    const org = me.org;
    const [overview, listed] = await Promise.all([
      serverGet<SupplierOverview>('/manage/overview').catch(() => null),
      serverGet<Page<ManagedProductRow>>('/manage/products').then((r) => r.total, () => null),
    ]);
    return (
      <div className="shell flex flex-col gap-16 pt-10 md:gap-20">
        <SupplierOpening overview={overview} listed={listed} />
        <Exchange talk={talk} product={cap} heading={t('exchange.titleSupplier')} />
        <Shelf title={t('supplier.newest')} body={t('supplier.newestBody')} products={feed.newest.filter((p) => p.supplier.id !== org.id)} href="/market?mode=wholesale&sort=newest" link={t('supplier.newestAll')} mode="wholesale" long />
        <Makers suppliers={feed.suppliers.filter((s) => s.id !== org.id)} title={t('supplier.others')} body={t('supplier.othersBody')} />
      </div>
    );
  }
  if (me) {
    return (
      <div className="shell flex flex-col gap-14 pt-10 md:gap-20">
        <BuyerOpening />
        <Recent products={feed.recent} />
        <Shelf title={t('suggested.title')} body={feed.recent.length ? t('suggested.body') : t('suggested.bodyNew')} products={feed.recommended} href="/market" link={t('suggested.all')} />
        <Browse feed={feed} />
        <Exchange talk={talk} product={cap} heading={t('exchange.title')} />
      </div>
    );
  }
  return (
    <div className="shell flex flex-col gap-10 pt-10 md:pt-14">
      <VisitorOpening />
      <Exchange talk={talk} product={cap} heading={t('exchange.title')} />
      <div className="mt-10 md:mt-14"><Browse feed={feed} /></div>
      <div className="mt-10 md:mt-14"><SellHere /></div>
    </div>
  );
}
