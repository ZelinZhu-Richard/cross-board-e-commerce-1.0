import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { CategoryNode } from '@zelo/shared';
import { serverGet } from '@/lib/server-api';
import { sellerPage } from '@/components/selling/gate';
import { ProductEditor } from '@/components/selling/product-editor';

type Props = { params: Promise<{ locale: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await getTranslations({ locale: (await params).locale, namespace: 'selling.meta' }))('newProduct') };
}
export default async function NewProductPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  return sellerPage(locale, '/selling/products/new', async () => <ProductEditor initial={null} categories={await serverGet<CategoryNode[]>('/categories')} />);
}
