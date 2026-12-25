import type { MetadataRoute } from 'next';
import { LOCALE_META, LOCALES, type Page, type ProductSearchResult, type SupplierCard } from '@zelo/shared';
import { siteUrl } from '@/components/info/site-url';
import { LEGAL_DOCS } from '@/components/info/legal-docs';

export const dynamic = 'force-dynamic';

const PAGES = ['', '/market', '/suppliers', '/about', '/help', '/protection', '/plans', ...LEGAL_DOCS.map((d) => `/legal/${d}`)];
const MAX_PAGES = 100;

/** Every page of a public list, as visitors see it. Without the API the fixed pages still go out. */
async function slugs(path: string, pageSize: number): Promise<string[]> {
  const found: string[] = [];
  try {
    for (let page = 1; page <= MAX_PAGES; page++) {
      const res = await fetch(`${process.env.API_INTERNAL_URL ?? 'http://localhost:4000'}/api${path}?page=${page}&pageSize=${pageSize}`, { cache: 'no-store' });
      if (!res.ok) break;
      const list = (await res.json()) as ProductSearchResult | Page<SupplierCard>;
      found.push(...list.items.map((x) => x.slug));
      if (!list.items.length || page * list.pageSize >= list.total) break;
    }
  } catch { /* the API is away: leave these out this time */ }
  return found;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [products, suppliers] = await Promise.all([slugs('/products', 60), slugs('/suppliers', 60)]);
  const base = siteUrl();
  const paths = [...PAGES, ...suppliers.map((s) => `/suppliers/${encodeURIComponent(s)}`), ...products.map((s) => `/product/${encodeURIComponent(s)}`)];
  return paths.flatMap((path) => {
    const languages = Object.fromEntries(LOCALES.map((l) => [LOCALE_META[l].bcp47, `${base}/${l}${path}`]));
    return LOCALES.map((l) => ({ url: `${base}/${l}${path}`, alternates: { languages } }));
  });
}
