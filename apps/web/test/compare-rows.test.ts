import type { ProductDetail } from '@zelo/shared';
import { expect, it } from 'vitest';
import { compareRows } from '../src/components/market/compare-rows';

const cap = {
  currency: 'USD', retailPrice: 1600, retailShipping: 500, priceTiers: [{ minQty: 100, unitPrice: 460 }], moq: 100, samplePrice: null, leadTimeMinDays: 10, leadTimeMaxDays: 20,
  readyToShip: true, customizable: true, weightGrams: null, ratingAvg: 0, ratingCount: 0, specs: [{ key: 'material', label: { en: 'Material' }, value: { en: 'Cotton' } }], supplier: { country: 'CN', city: 'Qingdao' },
} as unknown as ProductDetail;
const ids = (rows: { id: string }[]) => rows.map((r) => r.id);

it('separates differences from what is shared', () => {
  const { differ, same } = compareRows([cap, { ...cap, moq: 200 }], 'en');
  expect(ids(differ)).toEqual(['moq']);
  expect(ids(same)).toContain('spec:material');
});
it('treats the same number in another currency as a difference, and a gap too', () => {
  expect(ids(compareRows([cap, { ...cap, currency: 'CNY' }], 'en').differ)).toEqual(['retail', 'shipping', 'tiers']);
  expect(ids(compareRows([cap, { ...cap, specs: [] }], 'en').differ)).toEqual(['spec:material']);
});
it('leaves out what nobody stated', () => {
  const { differ, same } = compareRows([cap, cap], 'en');
  expect([...ids(differ), ...ids(same)]).not.toContain('sample');
});
