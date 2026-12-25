import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { pickText, type CategoryNode, type Locale, type Page, type ProductSearchResult, type SupplierCard } from '@zelo/shared';
import { redirect } from '@/i18n/routing';
import { toQuery } from '@/lib/api';
import { serverGet } from '@/lib/server-api';
import { change, hrefOf, readSupplierParams, type RawSearch } from '@/components/market/query';
import { SuppliersScreen } from '@/components/market/suppliers-screen';

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<RawSearch> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  return { title: (await getTranslations({ locale, namespace: 'market.suppliers' }))('title') };
}

export default async function SuppliersPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const query = readSupplierParams(await searchParams);
  const [result, categories, products] = await Promise.all([
    serverGet<Page<SupplierCard>>(`/suppliers${toQuery({ ...query, pageSize: 18 })}`),
    serverGet<CategoryNode[]>('/categories'),
    // Supplier search has no facets, so the countries come from the goods on sale.
    serverGet<ProductSearchResult>('/products?pageSize=1'),
  ]);
  const last = Math.max(1, Math.ceil(result.total / result.pageSize));
  if (result.page > last) redirect({ href: hrefOf('/suppliers', change(query, { page: last })), locale });
  // Two products may share a photo; the card shows each picture once.
  const items = result.items.map((s) => ({ ...s, previewImages: [...new Set(s.previewImages)] }));
  const category = categories.flatMap((c) => [c, ...c.children]).find((c) => c.slug === query.category);
  return <SuppliersScreen params={query} result={{ ...result, items }} categories={categories} countries={products.facets.countries.map((c) => c.country)} category={category && pickText(category.names, locale as Locale)} />;
}
