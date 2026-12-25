import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { CartView } from '@zelo/shared';
import { serverGet } from '@/lib/server-api';
import { CartScreen } from '@/components/buying/cart-view';
import { Seed } from '@/components/buying/seed';
import { demoSuppliers, requireMe, WrongAccount } from '@/components/buying/server';

type Props = { params: Promise<{ locale: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  return { title: (await getTranslations({ locale, namespace: 'buying.cart' }))('title') };
}
export default async function CartPage({ params }: Props) {
  setRequestLocale((await params).locale);
  const me = await requireMe('/cart');
  if (me.org?.type !== 'BUYER') return <div className="shell wrap-anywhere py-10"><WrongAccount me={me} title={(await getTranslations('buying.cart'))('title')} /></div>;
  const readAt = Date.now();
  const cart = await serverGet<CartView>('/cart');
  return <div className="shell wrap-anywhere py-10"><Seed readAt={readAt} data={[[['cart'], cart]]}><CartScreen demo={await demoSuppliers(cart.groups.map((g) => g.supplier.slug))} /></Seed></div>;
}
