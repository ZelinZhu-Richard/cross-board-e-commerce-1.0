import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { ProductDetail } from '@zelo/shared';
import { serverGet } from '@/lib/server-api';
import { CompareScreen } from '@/components/market/compare-screen';

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ ids?: string | string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  return { title: (await getTranslations({ locale, namespace: 'market.compare' }))('title') };
}

export default async function ComparePage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const raw = [(await searchParams).ids].flat()[0] ?? '';
  // Same shape and limit as the API, so a damaged link shows what it can.
  const ids = [...new Set(raw.split(',').map((s) => s.trim()).filter((s) => /^[\w-]{1,64}$/.test(s)))].slice(0, 4);
  const [products, t] = await Promise.all([ids.length ? serverGet<ProductDetail[]>(`/products/compare?ids=${ids.join(',')}`) : [], getTranslations('market.compare')]);
  return (
    <div className="shell pt-10">
      <h1 id="compare-title" tabIndex={-1} className="mb-8 text-2xl outline-none">{t('title')}</h1>
      <CompareScreen ids={ids} products={products} />
    </div>
  );
}
