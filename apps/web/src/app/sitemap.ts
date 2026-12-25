import type { MetadataRoute } from 'next';
import { LOCALE_META, LOCALES, type Page, type ProductSearchResult, type SupplierCard } from '@zelo/shared';
import { siteUrl } from '@/components/info/site-url';
import { LEGAL_DOCS } from '@/components/info/legal-docs';

// Drawn when it is asked for, because the API is not there while the site is built. The lists behind it are kept for an hour.
export const dynamic = 'force-dynamic';
const KEEP_MS = 60 * 60 * 1000;

const PAGES = ['', '/market', '/suppliers', '/about', '/help', '/protection', '/plans', ...LEGAL_DOCS.map((d) => `/legal/${d}`)];
const MAX_PAGES = 100;

/** Every page of a public list, as visitors see it, and whether the list was read to its end. */
async function read(path: string, pageSize: number): Promise<{ found: string[]; whole: boolean }> {
  const found: string[] = [];
  try {
    for (let page = 1; page <= MAX_PAGES; page++) {
      const res = await fetch(`${process.env.API_INTERNAL_URL ?? 'http://localhost:4000'}/api${path}?page=${page}&pageSize=${pageSize}`, { cache: 'no-store' });
      if (!res.ok) return { found, whole: false };
      const list = (await res.json()) as ProductSearchResult | Page<SupplierCard>;
      found.push(...list.items.map((x) => x.slug));
      if (!list.items.length || page * list.pageSize >= list.total) break;
    }
  } catch { return { found, whole: false }; }
  return { found, whole: true };
}

const kept = new Map<string, { until: number; slugs: Promise<string[]> }>();
/** Many requests at once share one reading. Without the API the last list goes out, or none: the fixed pages always do. */
function slugs(path: string, pageSize: number): Promise<string[]> {
  const old = kept.get(path);
  if (old && old.until > Date.now()) return old.slugs;
  const entry = { until: Date.now() + KEEP_MS, slugs: read(path, pageSize).then(async ({ found, whole }) => {
    if (whole) return found;
    // Not worth keeping for an hour, but not asked for again by every visitor of the next minute either.
    entry.until = Date.now() + 60_000;
    return found.length ? found : ((await old?.slugs) ?? found);
  }) };
  kept.set(path, entry);
  return entry.slugs;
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
