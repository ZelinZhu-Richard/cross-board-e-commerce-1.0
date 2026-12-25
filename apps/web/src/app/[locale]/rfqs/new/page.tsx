import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { pickText, type CategoryNode, type Locale, type Page, type ProductDetail, type Storefront, type SupplierCard } from '@zelo/shared';
import { toQuery } from '@/lib/api';
import { toCount } from '@/lib/parse';
import { getMe, serverGet } from '@/lib/server-api';
import { PageHeading } from '@/components/ui/misc';
import { AccountNote } from '@/components/requests/account-note';
import { emptyDraft, placeQuery, type PickedSupplier, type RfqDraft } from '@/components/requests/draft';
import { RequestForm } from '@/components/requests/request-form';
import { supplierPath } from '@/components/requests/supplier-path';

type Props = { params: Promise<{ locale: Locale }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  return { title: (await getTranslations({ locale, namespace: 'requests.new' }))('heading') };
}
const picked = (s: SupplierCard): PickedSupplier => ({ id: s.id, slug: s.slug, name: s.name, names: s.names, minOrderQty: s.minOrderQty });
const orNull = <T,>(p: Promise<T>) => p.catch(() => null);

export default async function NewRequestPage({ params, searchParams }: Props) {
  const [{ locale }, query] = await Promise.all([params, searchParams]);
  setRequestLocale(locale);
  const one = (k: string) => { const v = query[k]; return (Array.isArray(v) ? v[0] : v)?.trim() || undefined; };
  const asked = { q: one('q')?.slice(0, 4000), product: one('product'), quantity: one('quantity'), supplier: one('supplier') };
  const [me, t] = await Promise.all([getMe(), getTranslations('requests.new')]);
  if (me && me.org?.type !== 'BUYER') return <AccountNote kind={me.org ? 'supplier' : 'none'} />;
  const [categories, product, store] = await Promise.all([
    orNull(serverGet<CategoryNode[]>('/categories')),
    asked.product ? orNull(serverGet<ProductDetail>(`/products/${encodeURIComponent(asked.product)}`)) : null,
    asked.supplier ? orNull(serverGet<Storefront>(`/suppliers/${encodeURIComponent(asked.supplier)}`)) : null,
  ]);
  const quantity = toCount(asked.quantity ?? '');
  const blank = emptyDraft('USD');
  const words = placeQuery(asked.q ?? '');
  const chosen = [product?.supplierCard, store].filter((s) => !!s).map(picked);
  const start: RfqDraft = {
    ...blank, ...words, title: words.title || (product ? pickText(product.title, locale).slice(0, 200) : ''), quantity: quantity ? String(quantity) : '', category: product?.categorySlug ?? '',
    product: product && { id: product.id, slug: product.slug, title: product.title, image: product.image, moq: product.moq, supplierId: product.supplier.id },
    suppliers: chosen.filter((s, i) => chosen.findIndex((x) => x.id === s.id) === i),
  };
  const filter = { category: start.category, capability: '', quantity };
  const suppliers = await orNull(serverGet<Page<SupplierCard>>(supplierPath(filter)));
  return (
    <div className="shell wrap-anywhere py-8 md:py-10">
      <PageHeading title={t('heading')} body={t('intro')} />
      <RequestForm key={toQuery(asked)} start={start} blank={blank} origin={toQuery(asked)} categories={categories ?? []} suppliers={suppliers && { filter, page: suppliers }} notFound={(!!asked.product && !product) || (!!asked.supplier && !store)} />
    </div>
  );
}
