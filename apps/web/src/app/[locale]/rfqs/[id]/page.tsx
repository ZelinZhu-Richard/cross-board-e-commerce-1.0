import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { ConversationRow, Locale, RfqDetail } from '@zelo/shared';
import { redirect } from '@/i18n/routing';
import { getMe, serverGet, serverGetOr404 } from '@/lib/server-api';
import { AccountNote } from '@/components/requests/account-note';
import { RequestDetail } from '@/components/requests/request-detail';

type Props = { params: Promise<{ locale: Locale; id: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  return { title: (await getTranslations({ locale, namespace: 'requests.detail' }))('request') };
}
export default async function RequestPage({ params }: Props) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const me = await getMe();
  if (!me) redirect({ href: `/login?next=${encodeURIComponent(`/rfqs/${id}`)}`, locale });
  if (me!.org?.type !== 'BUYER') return <AccountNote kind={me!.org ? 'supplier' : 'none'} />;
  // Last messages are an extra: without them the offers still compare.
  const [rfq, conversations] = await Promise.all([serverGetOr404<RfqDetail>(`/rfqs/${encodeURIComponent(id)}`), serverGet<ConversationRow[]>('/conversations').catch(() => [])]);
  return <RequestDetail key={rfq.id} initial={rfq} conversations={conversations} />;
}
