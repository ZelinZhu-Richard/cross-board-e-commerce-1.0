import '../globals.css';
import type { Metadata } from 'next';
import { Archivo } from 'next/font/google';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { hasLocale, NextIntlClientProvider } from 'next-intl';
import { getMessages, getTranslations, setRequestLocale } from 'next-intl/server';
import { isCurrency, LOCALE_META } from '@zelo/shared';
import { routing } from '@/i18n/routing';
import { BRAND } from '@/lib/brand';
import { siteUrl } from '@/components/info/site-url';
import { getConfig, getMe } from '@/lib/server-api';
import { Providers } from '@/components/shell/providers';
import { Header } from '@/components/shell/header';
import { OutsideChat } from '@/components/shell/outside-chat';
import { Footer } from '@/components/shell/footer';
import type { ShopMode } from '@/components/shell/preferences';

const archivo = Archivo({ subsets: ['latin'], axes: ['wdth'], variable: '--font-archivo', display: 'swap' });

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'common.meta' });
  return {
    metadataBase: new URL(siteUrl()),
    title: { default: t('title', { brand: BRAND }), template: `%s | ${BRAND}` },
    description: t('description'),
  };
}

export default async function LocaleLayout({ children, params }: { children: ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const [me, config, jar] = await Promise.all([getMe(), getConfig(), cookies()]);
  // The long help and legal texts are drawn on the server, so the browser does not need them.
  const { info: _info, ...messages } = await getMessages();
  const saved = jar.get('zelo_currency')?.value;
  const mode = jar.get('zelo_mode')?.value;
  return (
    <html lang={LOCALE_META[locale].bcp47} className={archivo.variable}>
      <body>
        <NextIntlClientProvider messages={messages}>
          <Providers
            key={me?.id ?? 'guest'}
            me={me}
            config={config}
            initialCurrency={me?.currency ?? (isCurrency(saved) ? saved : locale === 'zh' ? 'CNY' : 'USD')}
            initialMode={(['retail', 'wholesale', 'custom'].includes(mode ?? '') ? mode : 'retail') as ShopMode}
          >
            <Suspense><Header /></Suspense>
            <main id="main">{children}</main>
            <OutsideChat><Footer /></OutsideChat>
          </Providers>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
