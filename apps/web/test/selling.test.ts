import { describe, expect, it } from 'vitest';
import { productInputSchema, type ManagedProduct } from '@zelo/shared';
import { axisTicks } from '../src/components/selling/chart-scale';
import { stepFromDetail, stepFromRow } from '../src/components/selling/order-step';
import {
  blankForm, changedBeyondStock, codesOf, dropGoneIds, fillGrid, findProblems, fingerprint, fromProduct, fromServer, mergeTags, prune, readSizes, settleStock, stockMoves, takeSpec, tierRangeOf, tierWarning, toDelta, toInput, type ProductForm,
} from '../src/components/selling/product-form';
import { fromShop, renamed, shopProblems, toShop } from '../src/components/selling/storefront-form';

const product = (over: Partial<ManagedProduct> = {}): ManagedProduct => ({
  id: 'p1', slug: 'tote', status: 'PUBLISHED', updatedAt: '2026-12-25T00:00:00Z', blockReason: null, categoryId: 'c1', sku: 'HS-1', title: { en: 'Canvas tote' }, description: { en: 'Plain.' }, aiTranslated: ['en'], currency: 'USD', retailPrice: 1250, samplePrice: null, moq: 100,
  priceTiers: [{ minQty: 100, unitPrice: 600 }, { minQty: 500, unitPrice: 550 }], leadTimeMinDays: 5, leadTimeMaxDays: 9, readyToShip: true, customizable: false, weightGrams: 320, retailShipping: 0,
  specs: [{ key: 'material', label: { en: 'Material' }, value: { en: 'Canvas' } }], tags: ['tote'], images: [{ url: '/api/files/a', alt: {}, isAi: true, credit: null }],
  variants: [
    { id: 'v1', sku: 'HS-1-01', options: { color: { en: 'Navy', zh: '藏青', hex: '#1B2A4A' }, size: 'S' }, priceDelta: 0, stock: 40, stockBefore: 40 },
    { id: 'v2', sku: 'HS-1-02', options: { color: { en: 'Navy', zh: '藏青', hex: '#1B2A4A' }, size: 'M' }, priceDelta: -150, stock: 12, stockBefore: 12 },
  ], ...over,
});
const withStock = (p: ManagedProduct, ...n: number[]) => ({ ...p, variants: p.variants.map((v, i) => ({ ...v, stock: n[i]!, stockBefore: n[i]! })) });
const input = (p: ManagedProduct) => { const { id: _i, slug: _s, status: _t, updatedAt: _u, blockReason: _b, ...rest } = p; return rest; };

describe('product form', () => {
  it('gives back what it was given', () => {
    expect(productInputSchema.parse(toInput(fromProduct(product())))).toEqual(productInputSchema.parse(input(product())));
    expect(findProblems(fromProduct(product()), true)).toEqual({});
  });
  it('edits a color once for all its sizes', () => {
    const f = fromProduct(product());
    expect(f.colors).toHaveLength(1);
    f.colors[0]!.en = 'Midnight';
    expect(toInput(f).variants.map((v) => v.options.color?.en)).toEqual(['Midnight', 'Midnight']);
  });
  it('is the same product when only row keys differ', () => {
    expect(fingerprint(fromProduct(product()))).toBe(fingerprint(fromProduct(product())));
  });
  it('asks for more before publishing than for a draft', () => {
    const f: ProductForm = { ...blankForm('USD'), categoryId: 'c', sku: 'A', title: { en: 'Cap', zh: '' }, retailPrice: '3' };
    expect(findProblems(f, false)).toEqual({});
    expect(findProblems(f, true)).toEqual({ images: 'photoNeeded', description: 'descriptionNeeded' });
  });
  it('points at the exact price line', () => {
    const f = fromProduct(product());
    f.tiers = [{ key: 'a', minQty: '50', price: '6' }, { key: 'b', minQty: '500', price: 'six' }, { key: 'c', minQty: '500', price: '0' }];
    expect(findProblems(f, false)).toMatchObject({ 'priceTiers.0.minQty': 'tierLow', 'priceTiers.1.unitPrice': 'priceBad', 'priceTiers.2.minQty': 'tierTwice', 'priceTiers.2.unitPrice': 'priceZero' });
  });
  it('refuses a difference that makes any price free', () => {
    const f = fromProduct(product());
    f.variants[0]!.delta = '-5.50';
    expect(findProblems(f, false)).toEqual({ 'variants.0.priceDelta': 'deltaLow' });
    f.variants[0]!.delta = '-5.49';
    expect(findProblems(f, false)).toEqual({});
  });
  it('does not lose colors and sizes that never became lines', () => {
    const f = fromProduct(product());
    f.colors.push({ key: 'x', en: 'Red', zh: '', hex: '#ff0000' });
    f.sizes = 'S, M, L';
    expect(findProblems(f, false)).toEqual({ 'colors.1': 'colorUnused', sizes: 'sizeUnused' });
  });
  it('drops empty rows so line numbers match the server', () => {
    const f = fromProduct(product());
    f.tiers.unshift({ key: 'e', minQty: ' ', price: '' });
    expect(prune(f).tiers).toHaveLength(2);
  });
  it('reads signed amounts', () => {
    expect([toDelta(''), toDelta('1.5'), toDelta('+2'), toDelta('-0.80'), toDelta('－1'), toDelta('--1'), toDelta('x')]).toEqual([0, 150, 200, -80, -100, null, null]);
  });
});

describe('codes', () => {
  it('fills in empty codes without repeating a typed one', () => {
    const f = { ...blankForm('USD'), sku: 'T1', colors: [{ key: 'k', en: 'Navy', zh: '', hex: '' }] };
    const v = (sku: string, size: string) => ({ key: size, colorKey: 'k', size, sku, delta: '', stock: '0' });
    expect(codesOf({ ...f, variants: [v('T1-01-M', 'S'), v('', 'M'), v('', 'S')] })).toEqual(['T1-01-M', 'T1-01-M-2', 'T1-01-S']);
  });
});

describe('color by size grid', () => {
  const colors = ['a', 'b'].map((key) => ({ key, en: key, zh: '', hex: '' }));
  const cells = (g: ReturnType<typeof fillGrid>) => g.variants.map((v) => `${v.colorKey}${v.size}`);
  it('starts from the single blank line and keeps its id and stock', () => {
    const g = fillGrid({ colors, sizes: 'S M', variants: [{ key: 'one', id: 'v1', colorKey: null, size: '', sku: 'OLD', delta: '', stock: '7' }] });
    expect(cells(g)).toEqual(['aS', 'aM', 'bS', 'bM']);
    expect(g.added).toBe(4);
    expect(g.variants[0]).toMatchObject({ id: 'v1', sku: 'OLD', stock: '7' });
  });
  it('gives sizes to colors that had none, then adds the rest', () => {
    const rows = colors.map((c, i) => ({ key: c.key, id: `v${i}`, colorKey: c.key, size: '', sku: '', delta: '', stock: '5' }));
    const g = fillGrid({ colors, sizes: 'S,M', variants: rows });
    expect(cells(g)).toEqual(['aS', 'aM', 'bS', 'bM']);
    expect(g.variants.filter((v) => v.id).map((v) => `${v.id}${v.size}`)).toEqual(['v0S', 'v1S']);
  });
  it('uses the sizes already there for a new color and is done when nothing is missing', () => {
    const f = fromProduct(product());
    f.colors.push({ key: 'n', en: 'Red', zh: '', hex: '' });
    const g = fillGrid({ ...f, sizes: '' });
    expect(g.added).toBe(2);
    expect(fillGrid({ ...f, sizes: '', variants: g.variants }).added).toBe(0);
  });
  it('reads sizes however they are separated', () => expect(readSizes('S，M、 L\nXL S/M  S')).toEqual(['S', 'M', 'L', 'XL', 'S/M']));
});

describe('wholesale prices', () => {
  const tiers = (...t: [string, string][]) => t.map(([minQty, price], i) => ({ key: String(i), minQty, price }));
  it('warns without blocking', () => {
    const f = { retailPrice: '7', tiers: tiers(['100', '6'], ['500', '6'], ['300', '5'], ['50', '8']) };
    expect([0, 1, 2, 3].map((i) => tierWarning(f, i))).toEqual([null, 'notLower', 'order', 'order']);
    expect(tierWarning({ retailPrice: '5', tiers: tiers(['100', '6']) }, 0)).toBe('aboveRetail');
  });
  it('says which quantities a line covers, in any order', () => {
    const t = tiers(['500', '5'], ['100', '6'], ['', '']);
    expect([0, 1, 2].map((i) => tierRangeOf(t, i))).toEqual([{ from: 500, to: null }, { from: 100, to: 499 }, null]);
  });
});

describe('stock that moved while editing', () => {
  it('keeps sales made meanwhile and only asks about typed numbers', () => {
    const f = fromProduct(product());
    f.variants[1]!.stock = '100';
    const moves = stockMoves(f, withStock(product(), 37, 10));
    expect(moves.map((m) => [m.id, m.was, m.now, m.touched])).toEqual([['v1', 40, 37, false], ['v2', 12, 10, true]]);
    expect(toInput(settleStock(f, moves, true)).variants.map((v) => [v.stock, v.stockBefore])).toEqual([[37, 37], [100, 10]]);
    expect(toInput(settleStock(f, moves, false)).variants.map((v) => [v.stock, v.stockBefore])).toEqual([[37, 37], [10, 10]]);
  });
  it('tells a sale from a colleague\'s edit', () => {
    expect(changedBeyondStock(product(), withStock(product({ updatedAt: 'later', blockReason: null }), 1, 2))).toBe(false);
    expect(changedBeyondStock(product(), product({ moq: 5 }))).toBe(true);
  });
  it('saves a line a colleague removed as a new one', () => {
    const now = product({ variants: [product().variants[0]!] });
    expect(dropGoneIds(fromProduct(product()), now).variants.map((v) => v.id)).toEqual(['v1', undefined]);
  });
});

it('puts server complaints on their fields', () => {
  expect(fromServer({ sku: 'Another product already uses this code', 'images.2.url': 'Upload this picture first', 'variants.3.priceDelta': 'Makes the price zero or less', weightGrams: 'Too big' })).toEqual({ sku: 'codeTaken', 'images.2': 'photoBad', 'variants.3.priceDelta': 'deltaLow', weightGrams: 'check' });
});
it('replaces a detail with the same name and never doubles a search word', () => {
  const f = fromProduct(product());
  expect(takeSpec(f.specs, { key: '', label: { en: 'material' }, value: { en: 'Linen' } }).map((s) => s.value.en)).toEqual(['Linen']);
  expect(mergeTags(['Tote'], ['tote', ' canvas '])).toEqual(['Tote', 'canvas']);
});

describe('whose step an order waits for', () => {
  const row = (kind: 'RETAIL' | 'SAMPLE' | 'WHOLESALE', stage: 'PAID' | 'PRODUCTION' | 'SAMPLE_PRODUCTION' | 'PACKING') => stepFromRow({ kind, status: 'IN_PROGRESS', stage });
  it('reads clear cases from the list and looks up the rest', () => {
    expect([row('RETAIL', 'PAID'), row('SAMPLE', 'PAID'), row('WHOLESALE', 'PRODUCTION'), row('WHOLESALE', 'SAMPLE_PRODUCTION'), row('WHOLESALE', 'PAID'), row('WHOLESALE', 'PACKING')]).toEqual(['PACKING', 'SAMPLE_PRODUCTION', 'INSPECTION', null, 'check', 'check']);
    expect(stepFromRow({ kind: 'RETAIL', status: 'SHIPPED', stage: 'SHIPPED' })).toBeNull();
  });
  it('does not ask to ship before the buyer has paid', () => {
    const pay = (status: 'DUE' | 'PAID') => [{ id: '1', sequence: 2, label: 'BEFORE_SHIPMENT', amount: 1, currency: 'USD' as const, status, provider: 'SIMULATED' as const, paidAt: null }];
    const shippingAddress = { recipient: 'A', phone: '12345', line1: 'x', city: 'y', postalCode: '11', country: 'US' };
    expect(stepFromDetail({ nextStage: 'SHIPPED', payments: pay('DUE'), shippingAddress })).toBeNull();
    expect(stepFromDetail({ nextStage: 'SHIPPED', payments: pay('PAID'), shippingAddress })).toBe('SHIPPED');
    expect(stepFromDetail({ nextStage: 'SHIPPED', payments: [], shippingAddress: null })).toBeNull();
  });
});

it('draws a money axis with round steps above the largest value', () => {
  expect(axisTicks(1_164_400)).toEqual([0, 500_000, 1_000_000, 1_500_000]);
  expect(axisTicks(300)).toEqual([0, 100, 200, 300]);
  expect(axisTicks(0)).toEqual([0]);
});

describe('storefront form', () => {
  const shop = {
    slug: 's', status: 'VERIFIED' as const, statusNote: null, licenseNumber: null as string | null, names: { en: 'Harbor' }, city: null, country: 'CN', tagline: {}, about: {}, shippingPolicy: {}, returnPolicy: {}, foundedYear: null, employees: 12, monthlyCapacity: null, leadTimeMinDays: null, leadTimeMaxDays: null, minOrderQty: null,
    capabilities: [], certifications: [], exportMarkets: [], bannerUrl: null, logoUrl: null, galleryUrls: [], accentColor: '#12254A', featuredProductIds: [],
  };
  it('gives back what it was given and notices a new name', () => {
    const { slug: _s, status: _t, statusNote: _n, licenseNumber: _l, ...rest } = shop;
    const f = fromShop(shop);
    expect(toShop(f)).toEqual(rest);
    expect(renamed(shop, f)).toBe(false);
    expect(renamed(shop, { ...f, names: { en: 'Harbor', zh: '海港' } })).toBe(true);
  });
  it('checks numbers and days', () => {
    expect(shopProblems({ ...fromShop(shop), names: { en: ' ', zh: '' }, foundedYear: '1500', leadTimeMinDays: '20', leadTimeMaxDays: '10' })).toEqual({ names: 'nameNeeded', foundedYear: 'yearBad', leadTimeMaxDays: 'daysOrder' });
  });
});
