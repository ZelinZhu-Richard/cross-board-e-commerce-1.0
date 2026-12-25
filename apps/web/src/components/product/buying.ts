import type { ProductDetail, VariantView } from '@zelo/shared';

/** Limits the cart enforces (apps/api/src/orders/pricing.ts). */
export const MAX_QUANTITY = 10_000_000;
export const MAX_SAMPLES = 5;

type Listing = Pick<ProductDetail, 'retailPrice' | 'priceTiers' | 'moq' | 'readyToShip'>;
export type Tier = ProductDetail['priceTiers'][number];

export interface Offer {
  kind: 'RETAIL' | 'WHOLESALE' | 'BELOW_MINIMUM';
  /** Price of one piece. Null when nothing is listed for sale. */
  unitPrice: number | null;
  tier: Tier | null;
  /** The next tier that is really cheaper, how many more pieces reach it, and what each piece then saves. */
  next: { minQty: number; unitPrice: number; more: number; saves: number } | null;
}

/**
 * What one piece costs at a quantity, before anything is in the cart. The cart works the price out
 * again with the same rule and its answer is the one that counts.
 */
export function offerFor(p: Listing, priceDelta: number, quantity: number): Offer {
  const tiers = [...p.priceTiers].sort((a, b) => a.minQty - b.minQty);
  const tier = quantity >= p.moq ? (tiers.findLast((t) => t.minQty <= quantity) ?? null) : null;
  const base = tier?.unitPrice ?? p.retailPrice ?? tiers[0]?.unitPrice ?? null;
  const kind = tier ? 'WHOLESALE' : p.retailPrice !== null ? 'RETAIL' : 'BELOW_MINIMUM';
  const better = kind === 'BELOW_MINIMUM' || base === null ? undefined : tiers.find((t) => t.minQty > quantity && t.unitPrice < base);
  return {
    kind, tier, unitPrice: base === null ? null : Math.max(0, base + priceDelta),
    next: better ? { minQty: better.minQty, unitPrice: Math.max(0, better.unitPrice + priceDelta), more: better.minQty - quantity, saves: base! - better.unitPrice } : null,
  };
}

/** Where wholesale prices really start. */
export const bulkFrom = (p: Listing) => Math.max(p.moq, p.priceTiers.length ? Math.min(...p.priceTiers.map((t) => t.minQty)) : 0);

/** Goods on the shelf are counted; goods made to order are not. */
export function stockFor(p: Listing, stock: number, quantity: number): 'TO_ORDER' | 'SOLD_OUT' | 'SHORT' | 'IN_STOCK' {
  if (!p.readyToShip) return 'TO_ORDER';
  if (stock <= 0) return 'SOLD_OUT';
  return stock < quantity ? 'SHORT' : 'IN_STOCK';
}

const colorKey = (v: VariantView) => { const c = v.options.color; return c ? [c.en, c.zh, c.hex].filter(Boolean).join('|') : ''; };

/** The choices a buyer makes. When color and size do not tell two variants apart, they are listed one by one instead. */
export function choicesOf(variants: VariantView[]) {
  const key = (v: VariantView) => `${colorKey(v)}\n${v.options.size ?? ''}`;
  if (new Set(variants.map(key)).size !== variants.length) return { listed: true as const, colors: [], sizes: [] };
  const colors = [...new Map(variants.filter((v) => colorKey(v)).map((v) => [colorKey(v), { key: colorKey(v), color: v.options.color! }])).values()];
  const sizes = [...new Set(variants.flatMap((v) => v.options.size || []))];
  return { listed: false as const, colors, sizes };
}

/** Changing one option keeps the other where that combination exists, and otherwise takes the first that does. */
export function pick(variants: VariantView[], current: VariantView, change: { color?: string; size?: string }): VariantView {
  const color = change.color ?? colorKey(current);
  const size = change.size ?? current.options.size;
  const exact = variants.find((v) => colorKey(v) === color && v.options.size === size);
  return exact ?? variants.find((v) => (change.color !== undefined ? colorKey(v) === color : v.options.size === size)) ?? current;
}
export const sameColor = (v: VariantView, key: string) => colorKey(v) === key;

/** Start on something that can be bought now. */
export const firstVariant = (p: Pick<ProductDetail, 'variants' | 'readyToShip'>) => (p.readyToShip ? p.variants.find((v) => v.stock > 0) : undefined) ?? p.variants[0];
