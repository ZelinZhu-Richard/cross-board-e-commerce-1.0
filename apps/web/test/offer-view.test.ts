import { createElement, type ReactElement } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { quoteTotals, type AssistQuote, type AssistQuoteField, type ConversationDetail, type DesignView, type Locale, type PublicConfig, type QuoteRevisionView } from '@zelo/shared';
import { OfferDetail } from '../src/components/deals/offer-detail';
import { QuoteForm } from '../src/components/deals/quote-form';
import { PreferencesProvider } from '../src/components/shell/preferences';
import { ToastProvider } from '../src/components/ui/feedback';
import { loadMessages } from '../src/i18n/messages';

const words = { en: await loadMessages('en'), zh: await loadMessages('zh') };
const html = (locale: Locale, el: ReactElement) => renderToStaticMarkup(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(NextIntlClientProvider, { locale, messages: words[locale], timeZone: 'UTC', children: createElement(ToastProvider, null, createElement(PreferencesProvider, { me: null, config: { ai: { text: true, images: true } } as PublicConfig, initialCurrency: 'USD', initialMode: 'custom', children: el })) })));
/** The words on screen, without the markup. */
const read = (locale: Locale, el: ReactElement) => html(locale, el).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

const design = (n: number, version: number, approvedBy: ('BUYER' | 'SUPPLIER')[] = ['BUYER', 'SUPPLIER'], agreedInOrder = false): DesignView => ({
  id: `d${n}`, conversationId: 'c', title: `Logo ${n}`, agreedVersionId: approvedBy.length === 2 ? `v${n}` : null, agreedInOrder,
  versions: [{ id: `v${n}`, designId: `d${n}`, version, approvedBy, file: { id: 'f', url: '/api/files/f', name: 'f.png', mime: 'image/png', size: 1, isAi: true }, source: 'AI' } as unknown as DesignView['versions'][number]],
});
const context = { designs: [design(1, 3), design(2, 1)], product: { id: 'p', title: { en: 'Harbor tote', zh: '港湾托特包' } } as unknown as ConversationDetail['product'] };
const base: QuoteRevisionView = {
  id: 'r1', version: 1, specVersion: 2, proposedBy: 'SUPPLIER', createdBy: { id: 'u', name: 'Lin' }, translations: {}, subtotal: 450_000, total: 480_000, createdAt: '2026-01-01T00:00:00.000Z',
  currency: 'USD', items: [{ description: 'Tote, natural', quantity: 1000, unitPrice: 450 }], fees: [{ kind: 'MOLD', label: 'Logo plate', amount: 12_000 }], shippingCost: 18_000, incoterm: 'FOB', incotermPlace: 'Ningbo',
  leadTimeDays: 30, leadTimeFrom: 'FIRST_PAYMENT', validUntil: '2026-02-01T15:59:59.000Z', milestones: [{ label: 'DEPOSIT', percent: 30 }, { label: 'BEFORE_SHIPMENT', percent: 70 }], note: 'Price includes the logo', noteLocale: 'en', designVersionIds: ['v1'],
};
const next = (change: Partial<QuoteRevisionView>): QuoteRevisionView => { const r = { ...base, id: 'r2', version: 2, ...change }; const { subtotal, total } = quoteTotals(r); return { ...r, subtotal, total }; };
const show = (r: QuoteRevisionView, before?: QuoteRevisionView, locale: Locale = 'en') => read(locale, createElement(OfferDetail, { r, before, context }));
/** What stands on the page now and did not before the other offer was put beside it: only marks can be that. */
const marks = (change: Partial<QuoteRevisionView>) => { const r = next(change); return { with: show(r, base), without: show(r) }; };
const MARK = /was |New in this offer|Removed|no longer|No longer|Now the listed|earlier note|changed/;

describe('an offer beside the one before it', () => {
  // Every field an offer can carry. A new field does not compile until it says here how a change to it is shown.
  type Field = Exclude<keyof QuoteRevisionView, 'id' | 'version' | 'proposedBy' | 'createdBy' | 'createdAt' | 'translations' | 'subtotal' | 'total' | 'noteLocale'>;
  const cases: Record<Field, [Partial<QuoteRevisionView>, string[]][]> = {
    currency: [[{ currency: 'CNY' }, ['The currency changed from USD to CNY', 'was 1,000 × $4.50', 'was $120.00', 'was $180.00', 'was $4,800.00']]],
    items: [
      [{ items: [{ description: 'Tote, black', quantity: 1000, unitPrice: 450 }] }, ['Tote, black', 'was Tote, natural']],
      [{ items: [{ ...base.items[0]!, quantity: 900 }] }, ['was 1,000 × $4.50']],
      [{ items: [{ ...base.items[0]!, unitPrice: 421 }] }, ['1,000 × $4.21', 'was 1,000 × $4.50']],
      [{ items: [{ description: 'Pouch', quantity: 10, unitPrice: 5 }, base.items[0]!] }, ['Pouch New in this offer']],
      [{ items: [{ ...base.items[0]!, productId: 'p' }] }, ['Listed product: Harbor tote', 'Now the listed product']],
    ],
    fees: [
      [{ fees: [] }, ['Mold Logo plate Removed was $120.00']],
      [{ fees: [{ ...base.fees[0]!, amount: 13_000 }] }, ['$130.00 was $120.00']],
      [{ fees: [{ ...base.fees[0]!, label: 'Brass plate' }] }, ['was Mold Logo plate']],
      [{ fees: [...base.fees, { kind: 'SAMPLE', label: '', amount: 5000 }] }, ['Sample $50.00 New in this offer']],
    ],
    shippingCost: [[{ shippingCost: 0 }, ['Shipping Not included was $180.00']]],
    incoterm: [[{ incoterm: 'EXW' }, ['was FOB Ningbo']]],
    incotermPlace: [[{ incotermPlace: 'Shanghai' }, ['FOB Shanghai', 'was FOB Ningbo']], [{ incotermPlace: undefined }, ['was FOB Ningbo']]],
    leadTimeDays: [[{ leadTimeDays: 45 }, ['45 days from the first payment was 30 days from the first payment']]],
    leadTimeFrom: [[{ leadTimeFrom: 'SAMPLE_APPROVAL' }, ['30 days from sample approval was 30 days from the first payment']]],
    validUntil: [[{ validUntil: '2026-01-20T15:59:59.000Z' }, ['Jan 20, 2026, 3:59 PM was Feb 1, 2026, 3:59 PM']]],
    milestones: [[{ milestones: [{ label: 'FULL', percent: 100 }] }, ['Payment steps changed was Deposit 30% and Before shipping 70%']]],
    note: [[{ note: undefined }, ['This note is no longer part of the offer Price includes the logo']], [{ note: 'Logo costs extra' }, ['Logo costs extra', 'The earlier note was Price includes the logo']]],
    specVersion: [[{ specVersion: 3 }, ['Version 3 was Version 2']], [{ specVersion: 0 }, ['None was Version 2']]],
    designVersionIds: [[{ designVersionIds: ['v2'] }, ['Logo 2, version 1 New in this offer', 'Removed: Logo 1, version 3']], [{ designVersionIds: [] }, ['Removed: Logo 1, version 3']]],
  };
  for (const [field, list] of Object.entries(cases)) it(`marks a change of ${field}`, () => {
    for (const [change, expected] of list) {
      const seen = marks(change);
      for (const text of expected) expect(seen.with).toContain(text);
      expect(seen.without).not.toMatch(MARK);
    }
  });
  it('marks a line that was taken out, whichever it was', () => {
    const two = { ...base, items: [base.items[0]!, { description: 'Pouch', quantity: 10, unitPrice: 5 }] };
    for (const gone of [0, 1]) {
      const seen = show(next({ items: two.items.filter((_, i) => i !== gone) }), two);
      expect(seen).toContain(`Removed: ${two.items[gone]!.description}`);
      expect(seen).not.toMatch(/was (Tote|Pouch|1,000|10 )/);
    }
  });
  it('says "not included" for shipping that was not there before, never a price of zero', () => {
    const seen = show(base, { ...base, shippingCost: 0, total: 462_000 });
    expect(seen).toContain('$180.00 was Not included');
    expect(seen).not.toContain('$0.00');
  });
  it('marks nothing when nothing changed, and nothing on a first offer', () => {
    expect(show(base, { ...base, id: 'r0' })).toBe(show(base));
    expect(show(base)).not.toMatch(MARK);
  });
  it('says so when a design on it lost an approval', () => {
    const seen = read('en', createElement(OfferDetail, { r: base, context: { ...context, designs: [design(1, 3, ['BUYER'])] } }));
    expect(seen).toContain('Not approved by both sides now');
  });
});

describe('the words of an offer', () => {
  const figure = { raw: '1500' } as never;
  const r = { ...base, items: [{ description: '帆布袋，1500 克', quantity: 1, unitPrice: 5 }], fees: [{ kind: 'CUSTOM' as const, label: '网版费', amount: 100 }], incotermPlace: '宁波', note: '含吊牌', noteLocale: 'zh' as const,
    translations: { en: { '帆布袋，1500 克': { text: 'Canvas bag, 150 g', issues: { missing: [figure], unexpected: [] } }, 网版费: { text: 'Screen fee', issues: null }, 含吊牌: { text: 'Hang tags included', issues: null } } } };
  it('are read in the language of the page, with the original beside them and wrong figures named', () => {
    const seen = show(r);
    for (const [lead, original] of [['Canvas bag, 150 g', '帆布袋，1500 克'], ['Screen fee', '网版费'], ['Hang tags included', '含吊牌']]) { expect(seen).toContain(lead); expect(seen).toContain(original); }
    expect(seen).toContain('FOB Ningbo (宁波)');
    expect(seen).toMatch(/do not match the original.*Original says: 1500/);
  });
  it('are left alone for a reader of the original', () => {
    const seen = show(r, undefined, 'zh');
    expect(seen).toContain('帆布袋，1500 克');
    expect(seen).not.toContain('Canvas bag');
  });
  it('stay in the original, and say why, until a translation is there', () => {
    expect(show({ ...r, translations: {} })).toMatch(/帆布袋，1500 克 No translation right now/);
  });
});

describe('the quote form', () => {
  const conversation = { id: 'c', spec: null, designs: [design(1, 3), design(2, 1, ['BUYER']), design(3, 1, undefined, true)], product: context.product } as unknown as ConversationDetail;
  const form = (start: AssistQuote, notInChat?: AssistQuoteField[], target: { conversationId: string } | { quoteId: string; baseVersion: number } = { conversationId: 'c' }) =>
    html('en', createElement(QuoteForm, { start, notInChat, conversation, target, onDone: () => {}, onCancel: () => {}, onStale: () => {}, onMoved: () => {} }));
  const field = (page: string, name: string) => /<input[^>]*>/g[Symbol.match](page)!.find((x) => x.includes(`name="${name}"`))!;

  it('starts without a production time and without a total', () => {
    const page = form({ currency: 'USD', items: [{ description: 'Harbor tote', quantity: 10, unitPrice: 0 }] });
    expect(field(page, 'lead')).not.toMatch(/value="\d/);
    expect(field(page, 'lead')).toContain('required');
    expect(page).toContain('after you enter every price');
    expect(page).not.toContain('$0.00');
    expect(form({ currency: 'USD', items: [{ description: 'Harbor tote', quantity: 10, unitPrice: 500 }] })).toContain('$50.00');
  });
  it('shows the name of every fee and the real payment steps before they are sent', () => {
    const page = form({ ...base, validUntil: undefined, milestones: [{ label: 'DEPOSIT', percent: 40 }, { label: 'BALANCE', percent: 60 }] });
    expect(page).toMatch(/<input[^>]*value="Logo plate"/);
    expect(page).toContain('Deposit 40% and Balance 60%');
  });
  it('names on top what the chat did not say, and puts the agreed day in as it was said', () => {
    const page = form({ validUntil: '2199-03-05' }, ['incoterm', 'leadTimeDays']);
    expect(page.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')).toMatch(/^\s*Not found in the chat.*: Delivery terms Production time/);
    expect(field(page, 'valid')).toContain('value="2199-03-05"');
  });
  it('offers the designs both sides approved, and picks those no order has yet', () => {
    const page = form({});
    const box = (title: string) => /<label[^>]*><input type="checkbox"[^>]*\/?><span>[^<]*<\/span><\/label>/g[Symbol.match](page)!.find((x) => x.includes(title));
    expect(box('Logo 1, version 3')).toContain('checked');
    expect(box('Logo 2')).toBeUndefined();
    expect(box('Logo 3, version 1')).not.toContain('checked');
  });
  it('keeps the listed product on the lines that had it, and shows the earlier note that would be lost', () => {
    const counter = form({ ...base, validUntil: undefined, items: [{ ...base.items[0]!, productId: 'p' }, { description: 'Harbor tote', quantity: 1, unitPrice: 5 }] }, undefined, { quoteId: 'q', baseVersion: 1 });
    const ticks = /<input type="checkbox"[^>]*><span>This is the listed product/g[Symbol.match](counter)!;
    expect(ticks.map((x) => x.includes('checked'))).toEqual([true, false]);
    expect(counter).toMatch(/It is left out unless you keep it.*Price includes the logo.*Keep this note/s);
  });
});
