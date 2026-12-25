import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { serverGet } from '@/lib/server-api';
import { SavedScreen } from '@/components/buying/saved-view';
import { Seed } from '@/components/buying/seed';
import { requireMe, WrongAccount } from '@/components/buying/server';

type Props = { params: Promise<{ locale: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  return { title: (await getTranslations({ locale, namespace: 'buying.saved' }))('title') };
}
export default async function SavedPage({ params }: Props) {
  setRequestLocale((await params).locale);
  const me = await requireMe('/saved');
  const readAt = Date.now();
  return <div className="shell wrap-anywhere py-10">{me.org?.type === 'BUYER' ? <Seed readAt={readAt} data={[[['saved'], await serverGet('/saved')]]}><SavedScreen /></Seed> : <WrongAccount me={me} title={(await getTranslations('buying.saved'))('title')} />}</div>;
}
