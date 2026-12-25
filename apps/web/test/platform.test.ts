import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ManagedProduct } from '@zelo/shared';
import sitemap from '../src/app/sitemap';
import { labelledDays, labelWidth } from '../src/components/selling/chart-scale';
import { findProblems, fromProduct } from '../src/components/selling/product-form';
import { emptyDraft, forgetDraft, keepDraft, loadDraft } from '../src/components/requests/draft';
import { forgetDrafts, readDraft, writeDraft } from '../src/lib/drafts';
import { toCount, toMinor } from '../src/lib/parse';
import { uploadTo } from '../src/lib/upload';

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('numbers people type', () => {
  it.each([
    ['4.50', 450], ['1,250.5', 125050], ['1,250', 125000], ['1，250，000', 125000000], ['¥1,250', 125000], ['$ 4.5', 450], ['1 250', 125000], ['4,500', 450000],
    // A decimal comma: asked about, never read as a hundred times as much.
    ['4,50', null], ['4,5', null], ['12,99', null], ['0,500', null], ['1.250,50', null], ['1,25', null], ['1,2500', null], ['1,250,5', null], ['4，50', null],
  ])('%s is %s', (typed, minor) => expect(toMinor(typed)).toBe(minor));
  it.each([['1,500', 1500], ['1.5万', 15000], ['1，500', 1500], ['1500', 1500], ['1,5', null], ['0,500', null]])('%s pieces is %s', (typed, n) => expect(toCount(typed)).toBe(n));
});

describe('a paid sample', () => {
  const p = (samplePrice: number | null, priceDelta: number): ManagedProduct => ({
    id: 'p', slug: 'p', status: 'DRAFT', updatedAt: '', blockReason: null, categoryId: 'c', sku: 'S', title: { en: 'Tote' }, description: { en: 'Plain' }, aiTranslated: [], currency: 'USD', retailPrice: 1000, samplePrice, moq: 1, priceTiers: [], leadTimeMinDays: 1, leadTimeMaxDays: 2,
    readyToShip: true, customizable: false, weightGrams: null, retailShipping: 0, specs: [], tags: [], images: [{ url: '/api/files/a', alt: {}, isAi: false, credit: null }], variants: [{ id: 'v', sku: 'S-1', options: {}, priceDelta, stock: 1, stockBefore: 1 }],
  });
  it('cannot be made free by a variant', () => {
    expect(Object.keys(findProblems(fromProduct(p(200, -200)), true))).not.toEqual([]);
    expect(findProblems(fromProduct(p(200, -199)), true)).toEqual({});
    expect(findProblems(fromProduct(p(0, -500)), true)).toEqual({});
  });
});

describe('unfinished work in the browser', () => {
  const blank = emptyDraft('USD');
  const draft = { ...blank, title: 'Secret tote' };
  beforeEach(() => {
    const kept = new Map<string, string>();
    vi.stubGlobal('sessionStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k), clear: () => kept.clear() });
  });
  it('belongs to the person who wrote it', () => {
    keepDraft('ann', '', draft);
    expect(loadDraft('ann', '', blank)?.title).toBe('Secret tote');
    expect(loadDraft('ben', '', blank)).toBeNull();
    expect(loadDraft(null, '', blank)).toBeNull();
    forgetDraft('ann');
    expect(loadDraft('ann', '', blank)).toBeNull();
  });
  it('goes with a visitor through sign-in, once', () => {
    keepDraft(null, '', draft);
    expect(loadDraft('ann', '', blank)?.title).toBe('Secret tote');
    expect(loadDraft('ben', '', blank)).toBeNull();
  });
  it('is gone after sign-out', () => {
    writeDraft('ann', 'product:o:new', '{}');
    keepDraft('ann', '', draft);
    forgetDrafts();
    expect([readDraft('ann', 'product:o:new'), loadDraft('ann', '', blank)]).toEqual([null, null]);
  });
});

it('leaves room between all dates under the chart, in both languages and at every width', () => {
  for (const widest of [labelWidth('12月25日'), labelWidth('Dec 25')]) {
    for (let plot = 180; plot <= 1100; plot += 7) {
      const slot = plot / 30;
      const spans = labelledDays(30, slot, widest).map((i, n, all) => (n === all.length - 1 ? [plot - widest, plot] : [slot * (i + 0.5) - widest / 2, slot * (i + 0.5) + widest / 2]));
      expect(spans.length).toBeGreaterThan(1);
      for (let n = 1; n < spans.length; n++) expect(spans[n]![0]! - spans[n - 1]![1]!, `${plot} px`).toBeGreaterThanOrEqual(11.9);
    }
  }
  expect(labelledDays(1, 300, 54)).toEqual([0]);
});

it('reads the lists behind the sitemap once an hour, not for every request', async () => {
  vi.useFakeTimers({ now: new Date('2026-12-25T08:00:00Z') });
  const lists = { '/api/products': ['tote'], '/api/suppliers': ['harbor'] } as Record<string, string[]>;
  let up = false;
  const asked = vi.fn(async (url: string) => (up ? Response.json({ items: lists[new URL(url).pathname]!.map((slug) => ({ slug })), total: 1, page: 1, pageSize: 60 }) : new Response('', { status: 502 })));
  vi.stubGlobal('fetch', asked);
  const has = async (path: string) => (await sitemap()).some((x) => x.url.endsWith(path));
  // Without the API the fixed pages go out, and it is asked again soon.
  expect([await has('/market'), await has('/product/tote')]).toEqual([true, false]);
  up = true;
  vi.advanceTimersByTime(61_000);
  asked.mockClear();
  await Promise.all(Array.from({ length: 20 }, () => sitemap()));
  expect(asked).toHaveBeenCalledTimes(2);
  lists['/api/products']!.push('cap');
  vi.advanceTimersByTime(59 * 60_000);
  expect([await has('/product/tote'), await has('/product/cap')]).toEqual([true, false]);
  vi.advanceTimersByTime(2 * 60_000);
  expect(await has('/product/cap')).toBe(true);
  // Away again: the last list stays.
  up = false;
  vi.advanceTimersByTime(61 * 60_000);
  expect(await has('/product/cap')).toBe(true);
});

it('sends three files at a time, as many as the server takes from one person', async () => {
  let now = 0;
  let most = 0;
  vi.stubGlobal('fetch', async () => { most = Math.max(most, ++now); await new Promise((r) => setTimeout(r, 5)); now--; return Response.json({ id: 'f', url: '/api/files/f', name: 'a', mime: 'image/webp', size: 1, width: 1, height: 1 }, { status: 201 }); });
  const all = await Promise.all(Array.from({ length: 10 }, (_, i) => uploadTo('/files', new File(['x'], `${i}.png`))));
  expect([all.length, most]).toEqual([10, 3]);
});
