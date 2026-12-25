import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { NotificationView } from '@zelo/shared';
import { redirect } from '@/i18n/routing';
import { getMe, serverGet } from '@/lib/server-api';
import { NotificationList } from '@/components/account/notification-list';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await getTranslations({ locale: (await params).locale, namespace: 'account.notifications' }))('title') };
}
export default async function NotificationsPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (!(await getMe())) redirect({ href: '/login?next=/notifications', locale });
  return <div className="shell py-10 md:py-14"><div className="max-w-4xl"><NotificationList initial={await serverGet<NotificationView[]>('/notifications')} /></div></div>;
}
