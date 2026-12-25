import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { Address, CartView } from '@zelo/shared';
import { serverGet } from '@/lib/server-api';
import { CheckoutScreen } from '@/components/buying/checkout-view';
import { Seed } from '@/components/buying/seed';
import { demoSuppliers, requireMe, WrongAccount } from '@/components/buying/server';

type Props = { params: Promise<{ locale: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  return { title: (await getTranslations({ locale, namespace: 'buying.checkout' }))('title') };
}
export default async function CheckoutPage({ params }: Props) {
  setRequestLocale((await params).locale);
  const me = await requireMe('/checkout');
  if (me.org?.type !== 'BUYER') return <div className="shell wrap-anywhere py-10"><WrongAccount me={me} title={(await getTranslations('buying.checkout'))('title')} /></div>;
  const readAt = Date.now();
  const [cart, addresses] = await Promise.all([serverGet<CartView>('/cart'), serverGet<Address[]>('/addresses')]);
  return <div className="shell wrap-anywhere py-10"><Seed readAt={readAt} data={[[['cart'], cart]]}><CheckoutScreen addresses={addresses} demo={await demoSuppliers(cart.groups.map((g) => g.supplier.slug))} /></Seed></div>;
}
