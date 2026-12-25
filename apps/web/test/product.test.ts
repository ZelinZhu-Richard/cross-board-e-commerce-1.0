import { describe, expect, it } from 'vitest';
import type { ProductDetail, VariantView } from '@zelo/shared';
import { bulkFrom, choicesOf, firstVariant, offerFor, pick, stockFor } from '../src/components/product/buying';
import { imageAt, srcSetOf } from '../src/components/product/images';
import { safeJson } from '../src/components/product/structured-data';
import { contrastOnWhite, readableAccent } from '../src/components/storefront/accent';

const tiers = [{ minQty: 200, unitPrice: 1320 }, { minQty: 500, unitPrice: 1180 }, { minQty: 1000, unitPrice: 1180 }, { minQty: 3000, unitPrice: 960 }];
const p = { retailPrice: 3400, moq: 200, priceTiers: tiers, readyToShip: true };
const v = (id: string, color: string | null, size: string | undefined, stock = 5): VariantView => ({ id, sku: id, priceDelta: 0, stock, options: { ...(color ? { color: { en: color } } : {}), ...(size ? { size } : {}) } });

describe('price for a quantity', () => {
  it('moves from retail to the tier that is reached, exactly on the boundary', () => {
    expect(offerFor(p, 0, 199)).toMatchObject({ kind: 'RETAIL', unitPrice: 3400, tier: null });
    expect(offerFor(p, 0, 200)).toMatchObject({ kind: 'WHOLESALE', unitPrice: 1320, tier: tiers[0] });
    expect(offerFor(p, 0, 999_999)).toMatchObject({ unitPrice: 960, next: null });
  });
  it('names the next tier that saves money, skipping one that does not', () => {
    expect(offerFor(p, 0, 300).next).toEqual({ minQty: 500, unitPrice: 1180, more: 200, saves: 140 });
    expect(offerFor(p, 0, 500).next).toEqual({ minQty: 3000, unitPrice: 960, more: 2500, saves: 220 });
  });
  it('adds the variant difference to every price but not to the saving', () => {
    expect(offerFor(p, 50, 200)).toMatchObject({ unitPrice: 1370, next: { unitPrice: 1230, saves: 140 } });
  });
  it('below the minimum of a wholesale-only product shows the first tier and says so', () => {
    expect(offerFor({ ...p, retailPrice: null }, 0, 10)).toMatchObject({ kind: 'BELOW_MINIMUM', unitPrice: 1320, next: null });
  });
  it('waits for the first tier even when the minimum order is lower, like the cart does', () => {
    const q = { ...p, moq: 50 };
    expect(offerFor(q, 0, 60).kind).toBe('RETAIL');
    expect(bulkFrom(q)).toBe(200);
  });
  it('has no price when nothing is listed', () => expect(offerFor({ ...p, retailPrice: null, priceTiers: [] }, 0, 1)).toMatchObject({ unitPrice: null, next: null }));
});

describe('stock', () => {
  it('counts only goods on the shelf', () => {
    expect(stockFor(p, 3, 3)).toBe('IN_STOCK');
    expect(stockFor(p, 3, 4)).toBe('SHORT');
    expect(stockFor(p, 0, 1)).toBe('SOLD_OUT');
    expect(stockFor({ ...p, readyToShip: false }, 0, 500)).toBe('TO_ORDER');
  });
  it('starts on a variant that can be bought', () => {
    const list = [v('a', 'Black', 'S', 0), v('b', 'Black', 'M', 2)];
    expect(firstVariant({ variants: list, readyToShip: true } as ProductDetail)!.id).toBe('b');
    expect(firstVariant({ variants: list, readyToShip: false } as ProductDetail)!.id).toBe('a');
  });
});

describe('choosing a variant', () => {
  const list = [v('bs', 'Black', 'S'), v('bm', 'Black', 'M'), v('nm', 'Navy', 'M'), v('nl', 'Navy', 'L')];
  it('keeps the size when the new color has it, and otherwise takes one that exists', () => {
    expect(pick(list, list[1]!, { color: 'Navy' }).id).toBe('nm');
    expect(pick(list, list[0]!, { color: 'Navy' }).id).toBe('nm');
    expect(pick(list, list[1]!, { size: 'L' }).id).toBe('nl');
  });
  it('lists variants one by one when color and size cannot tell them apart', () => {
    expect(choicesOf(list)).toMatchObject({ listed: false, sizes: ['S', 'M', 'L'] });
    expect(choicesOf([v('a', null, undefined), v('b', null, undefined)]).listed).toBe(true);
  });
});

it('keeps supplier text inside the script element', () => {
  const out = safeJson({ name: '</script><script>alert(1)</script>\u2028&' });
  expect(out).not.toMatch(/[<>&\u2028]/);
  expect(JSON.parse(out)).toEqual({ name: '</script><script>alert(1)</script>\u2028&' });
});
it('asks the image service for a size and leaves uploads alone', () => {
  expect(imageAt('https://x.test/a?fit=crop&w=1200&h=900&q=80', 600, 450)).toBe('https://x.test/a?fit=crop&w=600&h=450&q=80');
  expect(srcSetOf('/api/files/abc', [400])).toBeUndefined();
});
it('uses the factory color only when white text on it is readable', () => {
  expect(contrastOnWhite('#000000')).toBeCloseTo(21);
  expect(readableAccent('#6B4226')).toBe('#6B4226');
  expect(readableAccent('#FFD84D')).toBeNull();
  expect(readableAccent('red')).toBeNull();
});
