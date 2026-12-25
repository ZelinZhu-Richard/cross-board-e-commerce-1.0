import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { pickText, type CategoryNode, type Locale, type ProductSearchResult, type Storefront } from '@zelo/shared';
import { redirect } from '@/i18n/routing';
import { serverGet } from '@/lib/server-api';
import type { ShopMode } from '@/components/shell/preferences';
import { MarketScreen, type WayOut } from '@/components/market/market-screen';
import { activeFilters, apiQuery, change, hrefOf, readProductParams, type Params, type RawSearch } from '@/components/market/query';

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<RawSearch> };
const MODES: ShopMode[] = ['retail', 'wholesale', 'custom'];
const MAX_WAYS_OUT = 5;

const flat = (tree: CategoryNode[]): CategoryNode[] => tree.flatMap((c) => [c, ...flat(c.children)]);
const search = (params: Params, mode: ShopMode, pageSize = 24) => serverGet<ProductSearchResult>(`/products${apiQuery(params, mode, { pageSize })}`);

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { locale } = await params;
  const p = readProductParams(await searchParams);
  const t = await getTranslations({ locale, namespace: 'market' });
  if (p.q) return { title: t('titleSearch', { q: p.q }) };
  if (!p.category) return { title: t('titleAll') };
  const names = flat(await serverGet<CategoryNode[]>('/categories')).find((c) => c.slug === p.category)?.names;
  return { title: pickText(names, locale as Locale) || t('titleAll') };
}

/** What each single step back would give, counted by the same search. */
async function findWaysOut(params: Params, mode: ShopMode): Promise<WayOut[]> {
  const base = change(params, {});
  const tries = [
    ...activeFilters(base).map((f) => ({ id: f.id, params: { ...f.without, mode } as Params, mode })),
    ...MODES.filter((m) => m !== mode).map((m) => ({ id: `mode:${m}`, params: { ...base, mode: m } as Params, mode: m })),
  ];
  const counted = await Promise.all(tries.map(async (x) => ({ id: x.id, params: x.params, total: await search(x.params, x.mode, 1).then((r) => r.total, () => 0) })));
  return counted.filter((w) => w.total > 0).sort((a, b) => a.total - b.total).slice(0, MAX_WAYS_OUT);
}

export default async function MarketPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const query = readProductParams(await searchParams);
  const saved = (await cookies()).get('zelo_mode')?.value as ShopMode | undefined;
  const mode = (query.mode as ShopMode | undefined) ?? (saved && MODES.includes(saved) ? saved : 'retail');
  const [result, categories] = await Promise.all([search(query, mode), serverGet<CategoryNode[]>('/categories')]);
  const last = Math.max(1, Math.ceil(result.total / result.pageSize));
  if (result.page > last) redirect({ href: hrefOf('/market', change(query, { page: last })), locale });

  const category = flat(categories).find((c) => c.slug === query.category);
  const maker = query.supplier ? result.items[0]?.supplier ?? await serverGet<Storefront>(`/suppliers/${encodeURIComponent(query.supplier)}`).catch(() => null) : null;
  return (
    <MarketScreen
      params={query} mode={mode} result={result} categories={categories}
      waysOut={result.total ? [] : await findWaysOut(query, mode)}
      names={{ category: category && pickText(category.names, locale as Locale), supplier: maker ? pickText(maker.names, locale as Locale) || maker.name : undefined }}
    />
  );
}
