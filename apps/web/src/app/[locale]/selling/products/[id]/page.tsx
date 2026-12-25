import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { CategoryNode, ManagedProduct } from '@zelo/shared';
import { serverGet, serverGetOr404 } from '@/lib/server-api';
import { sellerPage } from '@/components/selling/gate';
import { ProductEditor } from '@/components/selling/product-editor';

type Props = { params: Promise<{ locale: string; id: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await getTranslations({ locale: (await params).locale, namespace: 'selling.meta' }))('editProduct') };
}
export default async function EditProductPage({ params }: Props) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  return sellerPage(locale, `/selling/products/${id}`, async () => {
    const [product, categories] = await Promise.all([serverGetOr404<ManagedProduct>(`/manage/products/${encodeURIComponent(decodeURIComponent(id))}`), serverGet<CategoryNode[]>('/categories')]);
    return <ProductEditor key={product.id} initial={product} categories={categories} />;
  });
}
