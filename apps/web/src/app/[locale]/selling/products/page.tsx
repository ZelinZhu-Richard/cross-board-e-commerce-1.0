import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { ManagedProductRow, Page, ProductStatus } from '@zelo/shared';
import { redirect } from '@/i18n/routing';
import { toQuery } from '@/lib/api';
import { serverGet } from '@/lib/server-api';
import { sellerPage } from '@/components/selling/gate';
import { ProductList, type ListParams } from '@/components/selling/product-list';

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await getTranslations({ locale: (await params).locale, namespace: 'selling.meta' }))('products') };
}
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';
const known: readonly string[] = ['DRAFT', 'PUBLISHED', 'ARCHIVED', 'BLOCKED'] satisfies ProductStatus[];

export default async function ProductsPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const s = await searchParams;
  // Anything odd in the address falls back to the plain list instead of an error.
  const list: ListParams = { status: known.includes(one(s.status)) ? (one(s.status) as ProductStatus) : undefined, q: one(s.q).trim().slice(0, 100), page: Math.min(500, Math.max(1, Math.trunc(Number(one(s.page))) || 1)) };
  const query = toQuery({ status: list.status, q: list.q, page: list.page });
  return sellerPage(locale, `/selling/products${query}`, async () => {
    const initial = await serverGet<Page<ManagedProductRow>>(`/manage/products${query}`);
    // An old link can point past the end once products are filtered or archived.
    const last = Math.max(1, Math.ceil(initial.total / initial.pageSize));
    if (list.page > last) return redirect({ href: `/selling/products${toQuery({ status: list.status, q: list.q, page: last > 1 ? last : null })}`, locale });
    return <ProductList key={query} params={list} initial={initial} />;
  });
}
