import type { Metadata } from 'next';
import { cache } from 'react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { ConversationDetail, Locale, OrderDetail } from '@zelo/shared';
import { serverGet, serverGetOr404 } from '@/lib/server-api';
import { Seed } from '@/components/buying/seed';
import { demoSuppliers, requireMe } from '@/components/buying/server';
import { OrderScreen, type OrderExtras } from '@/components/orders/order-view';

type Props = { params: Promise<{ locale: string; id: string }> };
const getOrder = cache(async (id: string) => {
  const readAt = Date.now();
  return { readAt, order: await serverGet<OrderDetail>(`/orders/${encodeURIComponent(id)}`) };
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, id } = await params;
  const t = await getTranslations({ locale, namespace: 'buying' });
  const found = await getOrder(id).catch(() => null);
  return { title: found ? t('order.number', { number: found.order.number }) : t('orders.title') };
}

/** The agreed design's origin and the sheet's translation are kept with the conversation, not with the order. */
async function readExtras(o: OrderDetail, locale: Locale): Promise<OrderExtras> {
  const [demo, talk] = await Promise.all([demoSuppliers([o.supplier.slug]), o.conversationId ? serverGet<ConversationDetail>(`/conversations/${o.conversationId}`).catch(() => null) : null]);
  const file = talk?.designs.flatMap((d) => d.versions).find((v) => v.file?.url === o.designImage)?.file;
  const sheet = talk?.spec;
  // The sheet may have changed since the order was made. A translation is only used for words that are still the same.
  const words = Object.entries(sheet?.translations[locale] ?? {}).filter(([k]) => JSON.stringify(sheet!.fields[k as 'notes']) === JSON.stringify(o.spec?.[k as 'notes']));
  return { demo: demo.length > 0 || !!talk?.isDemo, designIsAi: file?.isAi ?? false, specTranslations: Object.fromEntries(words) };
}

export default async function OrderPage({ params }: Props) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  await requireMe(`/orders/${id}`);
  const startedAt = Date.now();
  const { order, readAt } = await getOrder(id).catch(async () => ({ readAt: startedAt, order: await serverGetOr404<OrderDetail>(`/orders/${encodeURIComponent(id)}`) }));
  return <div className="shell wrap-anywhere py-8"><Seed readAt={readAt} data={[[['order', id], order]]}><OrderScreen id={id} extras={await readExtras(order, locale as Locale)} /></Seed></div>;
}
