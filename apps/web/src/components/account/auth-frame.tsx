import type { ReactNode } from 'react';
import { getLocale, getTranslations } from 'next-intl/server';
import type { CategoryNode } from '@zelo/shared';
import { Link } from '@/i18n/routing';
import { serverGet } from '@/lib/server-api';

/** A form beside a photograph of the goods. The picture is extra: without it the form stands alone. */
export async function AuthFrame({ category, children }: { category: 'bags' | 'hats' | 'shirts' | 'shoes'; children: ReactNode }) {
  const [t, names, locale, categories] = await Promise.all([getTranslations('account'), getTranslations('common.nav.category'), getLocale(), serverGet<CategoryNode[]>('/categories').catch(() => [])]);
  const found = categories.find((c) => c.slug === category && c.imageUrl);
  return (
    <div className="lg:-mb-24 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      {/* The form lines up with the logo above it, and the picture runs to the edge of the window. */}
      <div className="px-4 py-10 md:px-8 md:py-14 lg:pr-12 lg:pl-[max(2rem,calc(50vw-40rem))]"><div className="mx-auto w-full max-w-108 lg:mx-0">{children}</div></div>
      {found && (
        <div className="relative hidden min-h-176 lg:block">
          <img src={found.imageUrl!.replace('w=1200&h=1200', 'w=1400&h=1600')} alt="" className="absolute inset-0 size-full object-cover" />
          <Link href={`/market?category=${category}`} className="absolute bottom-6 left-6 inline-flex min-h-11 items-center rounded-md bg-white px-4 text-sm font-medium transition-colors hover:bg-navy-tint">{t('photo', { category: locale === 'en' ? names(category).toLowerCase() : names(category) })}</Link>
        </div>
      )}
    </div>
  );
}
