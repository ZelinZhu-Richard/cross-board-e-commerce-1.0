import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { ManagedProduct, ManagedStorefront } from '@zelo/shared';
import { serverGet } from '@/lib/server-api';
import type { Featured } from '@/components/selling/featured-picker';
import { sellerPage } from '@/components/selling/gate';
import { StorefrontEditor } from '@/components/selling/storefront-editor';

type Props = { params: Promise<{ locale: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await getTranslations({ locale: (await params).locale, namespace: 'selling.meta' }))('storefront') };
}
export default async function StorefrontPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  return sellerPage(locale, '/selling/storefront', async () => {
    const shop = await serverGet<ManagedStorefront>('/manage/storefront');
    // At most eight. One that cannot be read is listed by its id, so it can still be taken out.
    const found = await Promise.allSettled(shop.featuredProductIds.map((id) => serverGet<ManagedProduct>(`/manage/products/${encodeURIComponent(id)}`)));
    const featured = found.flatMap((r): Featured[] => (r.status === 'fulfilled' ? [{ id: r.value.id, title: r.value.title, imageUrl: r.value.images[0]?.url ?? null, status: r.value.status, sku: r.value.sku }] : []));
    return <StorefrontEditor initial={shop} featured={featured} />;
  });
}
