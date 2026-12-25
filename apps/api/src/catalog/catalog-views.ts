import type { ImageView, LocalizedText, ProductCard, SpecRow, VariantView } from '@zelo/shared';
import { asCurrency, imageView, supplierRef, supplierRefSelect, text, titleOf } from '../core/views.js';
import type { Prisma } from '../generated/prisma/client.js';

export const cardInclude = {
  translations: { select: { locale: true, title: true } },
  images: { orderBy: { sortOrder: 'asc' }, take: 1 },
  priceTiers: { orderBy: { minQty: 'asc' } },
  category: { select: { slug: true } },
  org: { select: supplierRefSelect },
} as const satisfies Prisma.ProductInclude;
export type CardRow = Prisma.ProductGetPayload<{ include: typeof cardInclude }>;

export function tierRange(tiers: { unitPrice: number }[]): { min: number; max: number } | null {
  const prices = tiers.map((t) => t.unitPrice);
  return prices.length ? { min: Math.min(...prices), max: Math.max(...prices) } : null;
}

export const productCard = (p: CardRow): ProductCard => ({
  id: p.id, slug: p.slug, title: titleOf(p.translations), image: imageView(p.images[0]), categorySlug: p.category.slug, currency: asCurrency(p.currency), retailPrice: p.retailPrice,
  tierRange: tierRange(p.priceTiers), moq: p.moq, readyToShip: p.readyToShip, customizable: p.customizable, leadTimeMaxDays: p.leadTimeMaxDays,
  ratingAvg: p.ratingAvg, ratingCount: p.ratingCount, supplier: supplierRef(p.org),
});

export const detailInclude = {
  ...cardInclude, translations: { orderBy: { locale: 'asc' } }, images: { orderBy: { sortOrder: 'asc' } }, variants: { orderBy: { sortOrder: 'asc' } },
} as const satisfies Prisma.ProductInclude;
export type DetailRow = Prisma.ProductGetPayload<{ include: typeof detailInclude }>;

export const variantView = (v: { id: string; sku: string; options: unknown; priceDelta: number; stock: number }): VariantView => ({ id: v.id, sku: v.sku, options: (v.options ?? {}) as VariantView['options'], priceDelta: v.priceDelta, stock: v.stock });
export const descriptionOf = (rows: { locale: string; description: string }[]): LocalizedText => Object.fromEntries(rows.filter((t) => t.description).map((t) => [t.locale, t.description]));
export const allImages = (rows: DetailRow['images']): ImageView[] => rows.map((i) => imageView(i)!);

/** Reads the contract's shape and the flat one described in the schema ({"en","zh","value_en","value_zh"}). */
export function specRows(json: unknown): SpecRow[] {
  if (!Array.isArray(json)) return [];
  return (json as Record<string, unknown>[]).filter((r) => r && typeof r === 'object').map((r) => ({
    key: String(r.key ?? ''),
    label: r.label ? text(r.label) : pickLocales(r, ''),
    value: r.value ? text(r.value) : pickLocales(r, 'value_'),
  }));
}
const pickLocales = (r: Record<string, unknown>, prefix: string): LocalizedText => Object.fromEntries((['en', 'zh'] as const).flatMap((l) => (typeof r[prefix + l] === 'string' ? [[l, r[prefix + l] as string]] : [])));
