import { describe, expect, it } from 'vitest';
import type { ConversationDetail, SpecView } from '@zelo/shared';
import { isListed, priceHints, quoteStart, validMoment } from '../src/components/deals/quote-start';

type Known = Pick<ConversationDetail, 'spec' | 'product'>;
const product = { id: 'p', slug: 'p', title: { en: 'Blank structured flat-brim cap', zh: '光板平檐定型帽' }, image: null, moq: 200, currency: 'CNY', priceTiers: [{ minQty: 200, unitPrice: 2100 }, { minQty: 1000, unitPrice: 1800 }], samplePrice: null, customizable: true } as NonNullable<Known['product']>;
const sheet = (fields: SpecView['fields'], translations: SpecView['translations'] = {}) => ({ id: 's', version: 1, fields, locale: 'en', translations }) as SpecView;

describe('what a new quote starts with', () => {
  it('names the goods in the words of its author, and leaves price and production time to them', () => {
    expect(quoteStart({ spec: null, product }, 'zh')).toEqual({ currency: 'CNY', items: [{ description: '光板平檐定型帽', quantity: 200, unitPrice: 0 }] });
    const asked = sheet({ product: 'Canvas tote', quantity: 1500, targetPrice: { amount: 450, currency: 'USD' } }, { zh: { product: '帆布托特包' } });
    expect(quoteStart({ spec: asked, product: null }, 'zh')).toMatchObject({ currency: 'USD', items: [{ description: '帆布托特包', quantity: 1500, unitPrice: 0 }] });
    expect(quoteStart({ spec: asked, product }, 'en').items![0]!.description).toBe('Canvas tote');
    // The sheet names the listed product in the other language: its own title is used.
    expect(quoteStart({ spec: sheet({ product: '光板平檐定型帽' }), product }, 'en').items![0]!.description).toBe('Blank structured flat-brim cap');
    expect(quoteStart({ spec: null, product: null }, 'en').items).toBeUndefined();
  });
  it('takes a line for the listed product only when it carries its name', () => {
    expect(isListed(' 光板平檐定型帽', product)).toBe(true);
    expect(isListed('Canvas tote', product)).toBe(false);
    expect(isListed('Canvas tote', null)).toBe(false);
  });
});

it('does not move the end of an offer because the other side lives in another time zone', () => {
  const before = { validUntil: '2027-01-21', validMoment: '2027-01-21T07:59:59.000Z' };
  expect(validMoment('2027-01-21', before)).toBe(before.validMoment);
  expect(validMoment('2027-01-22', before)).toBe(new Date('2027-01-22T23:59:59').toISOString());
  expect(validMoment('2027-01-21', {})).toBe(new Date('2027-01-21T23:59:59').toISOString());
});

describe('prices to look at while deciding', () => {
  it('follows the quantity and keeps each price in its own currency', () => {
    const spec = sheet({ targetPrice: { amount: 250, currency: 'USD' } });
    const target = { kind: 'TARGET', amount: 250, currency: 'USD' };
    expect(priceHints({ spec, product }, 200)).toEqual([target, { kind: 'LIST', amount: 2100, currency: 'CNY' }]);
    expect(priceHints({ spec, product }, 1000)[1]).toMatchObject({ amount: 1800 });
    // Below the first tier, or before a quantity is typed, there is no list price to show.
    expect(priceHints({ spec, product }, 199)).toEqual([target]);
    expect(priceHints({ spec: null, product }, null)).toEqual([]);
    expect(priceHints({ spec: sheet({ targetPrice: { amount: 0, currency: 'USD' } }), product: null }, 500)).toEqual([]);
  });
});
