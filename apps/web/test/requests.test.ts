import { describe, expect, it } from 'vitest';
import type { DesignRow, DesignVersionView, QuoteRevisionView, QuoteView } from '@zelo/shared';
import { emptyDraft, fieldOf, parseDraft, placeQuery, toRfqInput, type RfqDraft } from '../src/components/requests/draft';
import { compareOffers, offerOf, type Response } from '../src/components/requests/offers';
import { face, matches } from '../src/components/requests/designs';

const blank = emptyDraft('USD');
const supplier = { id: 's1', slug: 'a', name: 'A', names: {}, minOrderQty: null };
const good: RfqDraft = { ...blank, title: 'Canvas tote', details: 'Everyday tote for our bookshops', quantity: '1.5万', suppliers: [supplier] };
const send = (d: RfqDraft) => toRfqInput(d, 'en', '2026-12-25', (day) => `${day}T23:59:59.000Z`);

describe('request draft', () => {
  it('sends numbers as numbers and leaves out what is empty', () => {
    expect(send({ ...good, price: '4.5', currency: 'CNY', closesOn: '2026-12-25', logo: ' ' })).toEqual({ input: {
      title: 'Canvas tote', details: 'Everyday tote for our bookshops', locale: 'en', supplierOrgIds: ['s1'], productId: undefined, closesAt: '2026-12-25T23:59:59.000Z',
      fields: { product: 'Canvas tote', quantity: 15000, deliverBy: undefined, targetPrice: { amount: 450, currency: 'CNY' } },
    } });
  });
  it('takes the language from the words, not from the page', () => {
    expect(send({ ...good, title: '帆布托特包', details: '书店日常使用，装六本书不变形' })).toMatchObject({ input: { locale: 'zh' } });
  });
  it('names every field that needs another look', () => {
    const r = send({ ...good, title: 'ab', details: 'short', quantity: 'many', price: '0', deliverBy: '2026-12-24', closesOn: '2026-12-24', suppliers: [] });
    expect('wrong' in r && [...r.wrong].sort()).toEqual(['closesAt', 'deliverBy', 'details', 'quantity', 'supplierOrgIds', 'targetPrice', 'title']);
    expect(fieldOf('fields.targetPrice.amount')).toBe('targetPrice');
    expect(fieldOf('supplierOrgIds.2')).toBe('supplierOrgIds');
  });
  it('links a product only while its own supplier is asked', () => {
    const product = { id: 'p1', slug: 'p', title: {}, image: null, moq: 1, supplierId: 's1' };
    expect(send({ ...good, product })).toMatchObject({ input: { productId: 'p1' } });
    expect(send({ ...good, product: { ...product, supplierId: 's2' } })).toMatchObject({ input: { productId: undefined } });
  });
  it('puts a few words in the name and a longer search in the description', () => {
    expect(placeQuery(' canvas totes ')).toEqual({ title: 'canvas totes', details: '' });
    expect(placeQuery('x'.repeat(61))).toEqual({ title: '', details: 'x'.repeat(61) });
  });
  it('restores a draft only on the page it was written for, or on a plain one', () => {
    const raw = JSON.stringify({ origin: '?q=tote', draft: good });
    expect(parseDraft(raw, '?q=tote', blank)).toEqual(good);
    expect(parseDraft(raw, '', blank)).toEqual(good);
    expect(parseDraft(raw, '?q=cap', blank)).toBeNull();
    for (const bad of [null, '{', '{}', '{"origin":"","draft":{"title":1}}']) expect(parseDraft(bad, '', blank)).toBeNull();
  });
});

const rev = (version: number, total: number, over: Partial<QuoteRevisionView> = {}) => ({ id: `r${version}`, version, total, currency: 'USD', proposedBy: 'SUPPLIER', ...over }) as QuoteRevisionView;
const quote = (revisions: QuoteRevisionView[], over: Partial<QuoteView> = {}) => ({ id: 'q', status: 'OPEN', acceptedVersion: null, revisions, ...over }) as QuoteView;
const answer = (conversationId: string, q: QuoteView | null, replied = q !== null) => ({ conversationId, quote: q, replied }) as Response;

describe('comparing offers', () => {
  it('never shows a buyer counteroffer as the supplier price', () => {
    const o = offerOf(quote([rev(2, 80, { proposedBy: 'BUYER' }), rev(1, 100)]))!;
    expect([o.asked.total, o.counter?.total]).toEqual([100, 80]);
    const done = offerOf(quote([rev(2, 80, { proposedBy: 'BUYER' }), rev(1, 100)], { status: 'ACCEPTED', acceptedVersion: 2 }))!;
    expect([done.asked.total, done.counter]).toEqual([80, null]);
  });
  it('names the lowest open total and ignores closed offers', () => {
    const { rows, offers } = compareOffers([answer('none', null), answer('high', quote([rev(1, 300)])), answer('gone', quote([rev(1, 50)], { status: 'EXPIRED' })), answer('low', quote([rev(1, 200)])), answer('talk', null, true)]);
    expect(rows.map((r) => [r.response.conversationId, r.lowest])).toEqual([['low', true], ['high', false], ['gone', false], ['talk', false], ['none', false]]);
    expect(offers).toBe(2);
  });
  it('names none when currencies differ, when there is one offer, or when all are equal', () => {
    const none = (...qs: QuoteView[]) => compareOffers(qs.map((q, i) => answer(String(i), q))).rows.every((r) => !r.lowest);
    expect(none(quote([rev(1, 300)]), quote([rev(1, 200, { currency: 'CNY' })]))).toBe(true);
    expect(none(quote([rev(1, 300)]))).toBe(true);
    expect(none(quote([rev(1, 300)]), quote([rev(1, 300)]))).toBe(true);
  });
});

describe('designs', () => {
  const v = (version: number, over: Partial<DesignVersionView> = {}) => ({ id: `v${version}`, version, status: 'READY', approvedBy: [], ...over }) as DesignVersionView;
  const d = (versions: DesignVersionView[], agreedVersionId: string | null = null) => ({ versions, agreedVersionId }) as DesignRow;
  it('shows the agreed version, then the newest finished one', () => {
    expect(face(d([v(3), v(1)], 'v1'))).toMatchObject({ version: { version: 1 }, newer: { version: 3 } });
    expect(face(d([v(3, { status: 'GENERATING' }), v(2)]))).toMatchObject({ version: { version: 2 }, newer: { version: 3 } });
    expect(face(d([v(3, { status: 'FAILED' }), v(2)])).newer).toBeNull();
    expect(face(d([v(1, { status: 'GENERATING' })]))).toMatchObject({ version: { version: 1 }, newer: null });
  });
  it('knows what waits for each side', () => {
    const one = d([v(1, { approvedBy: ['SUPPLIER'] })]);
    expect([matches(one, 'BUYER', 'mine'), matches(one, 'SUPPLIER', 'mine')]).toEqual([true, false]);
    expect(matches(d([v(1)], 'v1'), 'BUYER', 'mine')).toBe(false);
  });
});
