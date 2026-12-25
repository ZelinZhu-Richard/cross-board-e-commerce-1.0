import { describe, expect, it } from 'vitest';
import type { ConversationDetail, SpecView } from '@zelo/shared';
import { inBothLanguages, priceHints, quoteStart } from '../src/components/deals/quote-start';

type Known = Pick<ConversationDetail, 'spec' | 'product'>;
const product = { id: 'p', slug: 'p', title: { en: 'Blank structured flat-brim cap', zh: '光板平檐定型帽' }, image: null, moq: 200, currency: 'CNY', priceTiers: [{ minQty: 200, unitPrice: 2100 }, { minQty: 1000, unitPrice: 1800 }], samplePrice: null, customizable: true } as NonNullable<Known['product']>;
const sheet = (fields: SpecView['fields'], translations: SpecView['translations'] = {}) => ({ id: 's', version: 1, fields, locale: 'en', translations }) as SpecView;

describe('what a new quote starts with', () => {
  it('names the goods in both languages and never states a price', () => {
    expect(quoteStart({ spec: null, product })).toEqual({ currency: 'CNY', leadTimeDays: 30, items: [{ description: 'Blank structured flat-brim cap / 光板平檐定型帽', quantity: 200, unitPrice: 0 }] });
    const asked = sheet({ product: 'Canvas tote', quantity: 1500, targetPrice: { amount: 450, currency: 'USD' } }, { zh: { product: '帆布托特包' } });
    expect(quoteStart({ spec: asked, product: null })).toMatchObject({ currency: 'USD', items: [{ description: 'Canvas tote / 帆布托特包', quantity: 1500, unitPrice: 0 }] });
    // The sheet names the listed product in one language: both titles are known, so both are used.
    expect(quoteStart({ spec: sheet({ product: '光板平檐定型帽' }), product }).items![0]!.description).toBe('Blank structured flat-brim cap / 光板平檐定型帽');
    expect(quoteStart({ spec: null, product: null }).items).toBeUndefined();
  });
  it('stays inside the length a line takes', () => {
    expect(inBothLanguages({ en: 'Cap', zh: 'Cap' })).toBe('Cap');
    expect(inBothLanguages({ en: 'x'.repeat(200), zh: '帽'.repeat(200) })).toBe('x'.repeat(200));
    expect(inBothLanguages({ zh: '帽子' })).toBe('帽子');
  });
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
