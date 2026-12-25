import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Link, redirect } from '@/i18n/routing';
import { toQuery } from '@/lib/api';
import { getMe } from '@/lib/server-api';
import { AuthFrame } from '@/components/account/auth-frame';
import { homeFor, safeNext } from '@/components/account/next-path';
import { RegisterForm } from '@/components/account/register-form';
import { textLink } from '@/components/account/styles';

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ next?: string | string[]; as?: string | string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await getTranslations({ locale: (await params).locale, namespace: 'account.register' }))('title') };
}
export default async function RegisterPage({ params, searchParams }: Props) {
  const [{ locale }, query, me] = await Promise.all([params, searchParams, getMe()]);
  setRequestLocale(locale);
  const next = safeNext(query.next);
  if (me) redirect({ href: next ?? homeFor(me), locale });
  const t = await getTranslations('account.register');
  return (
    <AuthFrame category="shirts">
      <h1 className="text-2xl">{t('title')}</h1>
      <p className="mt-2 text-sm">{t.rich('have', { link: (x) => <Link href={`/login${toQuery({ next })}`} className={`inline-flex min-h-10 items-center ${textLink}`}>{x}</Link> })}</p>
      <RegisterForm next={next} startAs={query.as === 'supplier' ? 'SUPPLIER' : query.as === 'buyer' ? 'BUYER' : undefined} />
    </AuthFrame>
  );
}
