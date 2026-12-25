import type { ReactNode } from 'react';
import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { redirect } from '@/i18n/routing';
import { getMe } from '@/lib/server-api';
import { MessagesFrame } from '@/components/chat/messages-frame';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('chat.list'))('title') };
}
export default async function MessagesLayout({ children }: { children: ReactNode }) {
  const [me, locale] = await Promise.all([getMe(), getLocale()]);
  if (!me) redirect({ href: '/login?next=/messages', locale });
  if (!me!.org) redirect({ href: '/dashboard', locale });
  return <MessagesFrame>{children}</MessagesFrame>;
}
