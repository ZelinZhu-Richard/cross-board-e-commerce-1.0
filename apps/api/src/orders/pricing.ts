import { tierPrice, type CartGroup, type CartLine, type CartView, type VariantView } from '@zelo/shared';
import { asCurrency, imageView, supplierRef, supplierRefSelect, titleOf } from '../core/views.js';
import type { Prisma } from '../generated/prisma/client.js';

export const MAX_SAMPLES = 5;
export const MAX_QUANTITY = 10_000_000;
/** Amounts are stored in 32-bit columns. */
export const MAX_TOTAL = 2_000_000_000;

export const cartInclude = {
  variant: true,
  product: {
    include: {
      translations: { select: { locale: true, title: true } }, images: { orderBy: { sortOrder: 'asc' }, take: 1 }, priceTiers: { orderBy: { minQty: 'asc' } }, org: { select: { ...supplierRefSelect, suspendedAt: true } },
    },
  },
} as const satisfies Prisma.CartItemInclude;
export type CartRow = Prisma.CartItemGetPayload<{ include: typeof cartInclude }>;

export interface PricedLine { row: CartRow; unitPrice: number; lineTotal: number; priceKind: CartLine['priceKind']; issue: CartLine['issue'] }
export interface PricedGroup { supplierOrgId: string; currency: string; lines: PricedLine[]; subtotal: number; shipping: number; total: number }

/** Goods on the shelf are counted; goods made to order are not. The same rule holds for samples. */
export const usesStock = (row: CartRow) => row.product.readyToShip;

/**
 * Shipping: the product's retail shipping price, once per product however many variants or pieces.
 * Samples travel in their own parcel, so a sample and a retail purchase of one product each pay it.
 * Wholesale lines pay nothing here: freight for bulk goods is agreed with the supplier.
 */
export function shippingFor(lines: PricedLine[]): number {
  const parcels = new Map(lines.filter((l) => l.priceKind !== 'WHOLESALE').map((l) => [`${l.row.productId}|${l.row.isSample}`, l.row.product.retailShipping]));
  return [...parcels.values()].reduce((a, b) => a + b, 0);
}

function priceLine(row: CartRow, productQty: number, variantQty: number): PricedLine {
  const { product, variant } = row;
  const tiers = product.priceTiers;
  const tier = row.isSample || productQty < product.moq ? null : tierPrice(tiers, productQty);
  // Below the first tier the first tier's price is shown, so the buyer sees what reaching it would cost.
  const base = row.isSample ? product.samplePrice : (tier ?? product.retailPrice ?? tiers[0]?.unitPrice ?? null);
  const belowMoq = !row.isSample && tier === null && product.retailPrice === null;
  const price = base === null ? 0 : Math.max(0, base + variant.priceDelta);
  // Only a sample may be free. Any other price of zero is a mistake in the listing.
  const issue: PricedLine['issue'] =
    product.status !== 'PUBLISHED' || product.org.suspendedAt || base === null || (price === 0 && !row.isSample) ? 'UNAVAILABLE' : belowMoq ? 'BELOW_MOQ' : usesStock(row) && variant.stock < variantQty ? 'OUT_OF_STOCK' : null;
  return { row, unitPrice: price, lineTotal: price * row.quantity, priceKind: row.isSample ? 'SAMPLE' : tier !== null || belowMoq ? 'WHOLESALE' : 'RETAIL', issue };
}

export function totalsOf(lines: PricedLine[]) {
  const subtotal = lines.reduce((s, l) => s + l.lineTotal, 0);
  const shipping = shippingFor(lines);
  return { subtotal, shipping, total: subtotal + shipping };
}

/** The one place cart prices are worked out: the cart page and the checkout both use it. */
export function priceCart(rows: CartRow[]): PricedGroup[] {
  const sum = (keep: (r: CartRow) => boolean) => rows.filter(keep).reduce((s, r) => s + r.quantity, 0);
  const groups = new Map<string, PricedLine[]>();
  for (const row of rows) {
    // Variants of a product count together towards a tier. Samples never do.
    const line = priceLine(row, sum((r) => r.productId === row.productId && !r.isSample), sum((r) => r.variantId === row.variantId));
    const key = groupKey(row.product.orgId, row.product.currency);
    groups.set(key, [...(groups.get(key) ?? []), line]);
  }
  return [...groups.values()].map((lines) => ({ supplierOrgId: lines[0]!.row.product.orgId, currency: lines[0]!.row.product.currency, lines, ...totalsOf(lines) }));
}
export const groupKey = (supplierOrgId: string, currency: string) => `${supplierOrgId}|${currency}`;

/** Wholesale starts at the minimum order, or later when the first wholesale price does. */
const wholesaleFrom = (p: CartRow['product']) => Math.max(p.moq, p.priceTiers[0]?.minQty ?? 0);

const lineView = (l: PricedLine): CartLine => {
  const { product: p, variant: v } = l.row;
  return {
    id: l.row.id, product: { id: p.id, slug: p.slug, title: titleOf(p.translations), image: imageView(p.images[0]), moq: wholesaleFrom(p) },
    variant: { id: v.id, sku: v.sku, options: v.options as VariantView['options'], priceDelta: v.priceDelta, stock: v.stock },
    quantity: l.row.quantity, isSample: l.row.isSample, unitPrice: l.unitPrice, lineTotal: l.lineTotal, priceKind: l.priceKind, issue: l.issue,
  };
};
export function cartView(rows: CartRow[]): CartView {
  const groups = priceCart(rows).map((g): CartGroup => ({
    supplier: supplierRef(g.lines[0]!.row.product.org), supplierOpen: !g.lines[0]!.row.product.org.suspendedAt, currency: asCurrency(g.currency), lines: g.lines.map(lineView), subtotal: g.subtotal, shipping: g.shipping, total: g.total,
  }));
  return { groups, count: rows.length };
}
