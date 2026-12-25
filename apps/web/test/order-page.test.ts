import { createElement, type ReactElement } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { expect, it, vi } from 'vitest';
import type { BuyerOverview, Locale, OrderDetail, OrderRow, PublicConfig } from '@zelo/shared';
import { BuyerDashboard } from '../src/components/buying/dashboard-view';
import { OrderScreen } from '../src/components/orders/order-view';
import { PreferencesProvider } from '../src/components/shell/preferences';
import { ToastProvider } from '../src/components/ui/feedback';
import { loadMessages } from '../src/i18n/messages';

const at = '2026-01-02T00:00:00.000Z';
const words = '12安帆布托特包，单色丝印';
const party = { id: 'x', slug: 's', name: 'Morning Sail', names: {}, country: 'CN', verified: true, isDemo: false };
const order = {
  id: 'o', number: 'O-1', kind: 'WHOLESALE', status: 'IN_PROGRESS', stage: 'SAMPLE_APPROVED', currency: 'USD', total: 480_000, subtotal: 450_000, createdAt: at, title: { zh: words, en: '12 oz canvas tote' }, image: null, mySide: 'BUYER', buyer: party, supplier: party,
  steps: { done: 4, total: 10 }, next: null, nextStage: null, canCancel: false, payBy: null, cancelReason: null, cancelledUnpaid: false, carrier: null, trackingNumber: null, conversationId: 'c', quoteNumber: 'Q-1', spec: null, shippingAddress: null,
  items: [{ id: 'i', productId: null, productSlug: null, title: { zh: words, en: '12 oz canvas tote' }, description: words, options: {}, image: null, quantity: 1000, unitPrice: 450, lineTotal: 450_000, reviewed: false }],
  fees: [{ kind: 'CUSTOM', label: '网版费', amount: 12_000 }], shippingCost: 18_000, leadTimeDays: 25, leadTimeFrom: 'SAMPLE_APPROVAL', payments: [],
  terms: { incoterm: 'FOB', place: '宁波', note: '含吊牌', translations: { en: { [words]: { text: '12 oz canvas tote, one-color print', issues: null }, 网版费: { text: 'Screen fee', issues: null }, 含吊牌: { text: 'Hang tags included', issues: null } } } },
  events: (['PLACED', 'PAID', 'SAMPLE_APPROVED'] as const).map((stage, i) => ({ stage, at: `2026-01-0${i + 1}T00:00:00.000Z`, note: null, noteLocale: null, noteTranslations: {}, actorName: null })),
  designs: [{ versionId: 'v', title: 'Logo', version: 2, image: { url: '/api/files/f', isAi: true }, addedAt: null }], designsToAdd: [{ versionId: 'w', title: 'Hang tag', version: 1, image: { url: '/api/files/g', isAi: false }, addedAt: null }],
} as unknown as OrderDetail;

vi.mock('../src/components/orders/use-order', () => ({ orderKey: (id: string) => ['order', id], useOrder: () => ({ isPending: false, data: order }) }));
vi.mock('../src/i18n/routing', () => ({ Link: ({ href, children, ...p }: { href: string; children: never }) => createElement('a', { href, ...p }, children), useRouter: () => ({ push: () => {} }), usePathname: () => '/' }));

async function read(locale: Locale, el: ReactElement) {
  const page = createElement(PreferencesProvider, { me: null, config: { ai: { text: true, images: true } } as PublicConfig, initialCurrency: 'USD', initialMode: 'custom', children: el });
  return renderToStaticMarkup(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(NextIntlClientProvider, { locale, messages: await loadMessages(locale), timeZone: 'UTC', children: createElement(ToastProvider, null, page) }))).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
}

it('shows everything the offer said on the order, in the language of the reader', async () => {
  const seen = await read('en', createElement(OrderScreen, { id: 'o', extras: { specTranslations: {} } }));
  for (const text of ['12 oz canvas tote, one-color print', words, 'Screen fee', '网版费', 'FOB, supplier delivers to the port', 'Ningbo (宁波)', 'Hang tags included', '含吊牌', 'Logo, version 2', 'Approved, but not on this order', 'Hang tag, version 1', 'Jan 28, 2026, 25 days after the sample was approved']) expect(seen).toContain(text);
  const zh = await read('zh', createElement(OrderScreen, { id: 'o', extras: { specTranslations: {} } }));
  for (const text of [words, 'FOB 装运港船上交货', '宁波', '含吊牌', '样品确认起 25 天', '已确认但未附入本订单']) expect(zh).toContain(text);
});

it('never says that nothing waits while an old payment does, and says that the money is simulated', async () => {
  const row = { ...order, status: 'AWAITING_PAYMENT', next: { kind: 'PAY', side: 'BUYER', when: 'FIRST', payment: { amount: 1000, currency: 'USD' } } } as unknown as OrderRow;
  const overview = { activeOrders: [], waitingOrders: [row], openQuotes: [], openRfqs: 0, monthly: [{ month: '2026-01', spend: 1000 }], spend30d: 1000, currency: 'USD' } as unknown as BuyerOverview;
  const seen = await read('en', createElement(BuyerDashboard, { overview, chats: [], rfqs: [], designs: [] }));
  expect(seen).toContain('1 thing needs you');
  expect(seen).not.toContain('Nothing needs you');
  expect(seen).toContain('$10.00 in the last 30 days (simulated)');
  expect(seen).toContain('Payments are simulated in this version.');
});
