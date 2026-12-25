import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { BuyerOverview, ConversationRow, DesignRow, OrderDetail, RfqRow } from '@zelo/shared';
import { serverGet } from '@/lib/server-api';
import { BuyerDashboard } from '@/components/buying/dashboard-view';
import { PageHeading } from '@/components/ui/misc';
import { requireMe, WrongAccount } from '@/components/buying/server';
import { LiveRefresh } from '@/components/orders/use-order';
import { SellingOverview } from '@/components/selling/overview';

type Props = { params: Promise<{ locale: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  return { title: (await getTranslations({ locale, namespace: 'buying.dashboard' }))('title') };
}

async function Buyer() {
  const [overview, chats, rfqs, designs] = await Promise.all([serverGet<BuyerOverview>('/buying/overview'), serverGet<ConversationRow[]>('/conversations'), serverGet<RfqRow[]>('/rfqs'), serverGet<DesignRow[]>('/designs')]);
  // The overview lists orders without their payments and steps, and those decide whose turn it is.
  const orders = (await Promise.all(overview.activeOrders.map((o) => serverGet<OrderDetail>(`/orders/${o.id}`).catch(() => null)))).filter((o) => o !== null);
  return <><LiveRefresh /><BuyerDashboard overview={overview} orders={orders} chats={chats} rfqs={rfqs} designs={designs} /></>;
}

export default async function DashboardPage({ params }: Props) {
  setRequestLocale((await params).locale);
  const me = await requireMe('/dashboard');
  return <div className="shell wrap-anywhere py-10">{me.org?.type === 'BUYER' ? <Buyer /> : me.org?.type === 'SUPPLIER' ? <><PageHeading title={(await getTranslations('buying.dashboard'))('title')} /><SellingOverview /></> : <WrongAccount me={me} title={(await getTranslations('buying.dashboard'))('title')} />}</div>;
}
