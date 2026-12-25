import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { redirect } from '@/i18n/routing';
import { getMe } from '@/lib/server-api';
import { AuthFrame } from '@/components/account/auth-frame';
import { LoginForm } from '@/components/account/login-form';
import { homeFor, safeNext } from '@/components/account/next-path';

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ next?: string | string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await getTranslations({ locale: (await params).locale, namespace: 'account.login' }))('title') };
}
export default async function LoginPage({ params, searchParams }: Props) {
  const [{ locale }, query, me] = await Promise.all([params, searchParams, getMe()]);
  setRequestLocale(locale);
  const next = safeNext(query.next);
  if (me) redirect({ href: next ?? homeFor(me), locale });
  return <AuthFrame category="shoes"><LoginForm next={next} /></AuthFrame>;
}
