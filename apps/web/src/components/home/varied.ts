import { pickText, type Locale, type ProductCard } from '@zelo/shared';

/** One photograph, whatever size it is shown at. */
export const photoOf = (url: string | null | undefined): string => (url ?? '').split('?')[0]!;

/**
 * A row that shows the range of the marketplace, in the order the server ranked it. Never the same photograph
 * or name twice. While there is a choice: at most two products from one supplier, and nothing from `shown`,
 * the photographs already on the page.
 */
export function varied(products: ProductCard[], locale: Locale, count: number, shown: ReadonlySet<string> = new Set()): ProductCard[] {
  const picked = new Set<ProductCard>();
  const seen = new Set<string>();
  const from = new Map<string, number>();
  for (const [perSupplier, fresh] of [[2, true], [Infinity, true], [Infinity, false]] as const) {
    for (const p of products) {
      if (picked.size === count) break;
      const photo = photoOf(p.image?.url);
      const marks = [photo, `name:${pickText(p.title, locale)}`].filter(Boolean);
      if (picked.has(p) || marks.some((m) => seen.has(m)) || (from.get(p.supplier.id) ?? 0) >= perSupplier || (fresh && shown.has(photo))) continue;
      picked.add(p);
      for (const m of marks) seen.add(m);
      from.set(p.supplier.id, (from.get(p.supplier.id) ?? 0) + 1);
    }
  }
  // The ones the page has not shown lead.
  const row = products.filter((p) => picked.has(p));
  const old = (p: ProductCard) => shown.has(photoOf(p.image?.url));
  return [...row.filter((p) => !old(p)), ...row.filter(old)];
}
