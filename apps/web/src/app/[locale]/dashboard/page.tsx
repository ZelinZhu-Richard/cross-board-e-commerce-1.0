import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { BuyerOverview, ConversationRow, DesignRow, RfqRow } from '@zelo/shared';
import { serverGet } from '@/lib/server-api';
import { BuyerDashboard } from '@/components/buying/dashboard-view';
import { PageHeading } from '@/components/ui/misc';
import { requireMe, WrongAccount } from '@/components/buying/server';
import { LiveRefresh } from '@/components/orders/use-order';
import { SuspendedNotice } from '@/components/selling/gate';
import { SellingOverview } from '@/components/selling/overview';

type Props = { params: Promise<{ locale: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  return { title: (await getTranslations({ locale, namespace: 'buying.dashboard' }))('title') };
}

async function Buyer() {
  const [overview, chats, rfqs, designs] = await Promise.all([serverGet<BuyerOverview>('/buying/overview'), serverGet<ConversationRow[]>('/conversations'), serverGet<RfqRow[]>('/rfqs'), serverGet<DesignRow[]>('/designs')]);
  // Only what is drawn goes to the browser: these lists can hold hundreds of rows. An empty list still means there is nothing at all.
  const quoted = new Set(overview.openQuotes.map((q) => q.conversationId));
  const open = rfqs.filter((r) => r.state === 'OPEN');
  const drawn = designs.flatMap((d) => { const v = d.versions.filter((x) => x.file).sort((a, b) => b.version - a.version)[0]; return v ? [{ ...d, versions: [v] }] : []; });
  return <><LiveRefresh /><BuyerDashboard overview={overview} chats={chats.filter((c, i) => i < 5 || quoted.has(c.id))} rfqs={(open.length ? open : rfqs).slice(0, 4)} designs={(drawn.length ? drawn : designs).slice(0, 4)} /></>;
}

export default async function DashboardPage({ params }: Props) {
  setRequestLocale((await params).locale);
  const me = await requireMe('/dashboard');
  return <div className="shell wrap-anywhere py-10">{me.org?.type === 'BUYER' ? <Buyer /> : me.org?.type === 'SUPPLIER' ? <><PageHeading title={(await getTranslations('buying.dashboard'))('title')} />{me.org.suspended && <div className="mb-10"><SuspendedNotice reason={me.org.suspended.reason} /></div>}<SellingOverview /></> : <WrongAccount me={me} title={(await getTranslations('buying.dashboard'))('title')} />}</div>;
}
