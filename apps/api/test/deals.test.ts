import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { ConversationDetail, MessagePage, QuoteInput, QuoteView, RfqDetail, RfqRow, SpecView } from '@zelo/shared';
import { ChatService } from '../src/chat/chat.service.js';
import { collect, startTestApp, until, type TestApp, type TestUser } from './harness.js';
import { DealTranslator } from '../src/deals/deal-translator.js';

let t: TestApp;
let buyer: TestUser;
let supplier: TestUser;
let stranger: TestUser;
let n = 0;
const cid = () => `deal-client-${++n}`;
const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();
const body = (over: Partial<QuoteInput> = {}): QuoteInput => ({
  currency: 'USD', items: [{ description: `Canvas tote ${++n}`, quantity: 1500, unitPrice: 450 }], fees: [{ kind: 'MOLD', label: 'Logo mold', amount: 12_001 }], shippingCost: 30_000,
  incoterm: 'FOB', incotermPlace: 'Ningbo', leadTimeDays: 30, specVersion: 0, validUntil: inDays(7), milestones: [{ label: 'DEPOSIT', percent: 30 }, { label: 'BALANCE', percent: 70 }], ...over,
});
const TOTAL = 1500 * 450 + 12_001 + 30_000;

async function talk(b = buyer, s = supplier, extra: object = {}): Promise<string> {
  // A fresh thread each time, through a product nobody has asked about yet. An open one about the same thing would be reused.
  const category = await t.prisma.category.upsert({ where: { slug: 'things' }, create: { slug: 'things', names: { en: 'Things' } }, update: {} });
  const about = await t.prisma.product.create({ data: { slug: `thing-${++n}`, sku: `X${n}`, orgId: s.me.org!.id, categoryId: category.id, status: 'PUBLISHED', translations: { create: [{ locale: 'en', title: `Thing ${n}`, description: '' }] } } });
  const res = await b.post('/conversations', { productId: about.id, clientId: cid(), ...extra });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return (res.body as ConversationDetail).id;
}
async function quoted(conversationId: string, over: Partial<QuoteInput> = {}): Promise<QuoteView> {
  const res = await supplier.post(`/conversations/${conversationId}/quotes`, body(over));
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as QuoteView;
}
const messages = async (u: TestUser, id: string) => ((await u.get(`/conversations/${id}/messages?limit=100`)).body as MessagePage).items;
const expectCode = (res: { status: number; body: { code?: string } }, status: number, code: string) => expect([res.status, res.body.code]).toEqual([status, code]);
const expire = (quoteId: string) => t.prisma.quoteRevision.updateMany({ where: { quoteId }, data: { validUntil: new Date(Date.now() - 1000) } });
const notified = (u: TestUser, type: string, href: string) => t.prisma.notification.count({ where: { userId: u.me.id, type, href } });

beforeAll(async () => {
  t = await startTestApp();
  buyer = await t.user('BUYER');
  supplier = await t.user('SUPPLIER');
  stranger = await t.user('BUYER');
});
afterAll(() => t?.close());

describe('spec', () => {
  const save = (u: TestUser, id: string, baseVersion: number, fields: object, locale = 'en') => u.put(`/conversations/${id}/spec`, { baseVersion, fields, locale });

  it('saves versions, lists what changed and translates in the background', async () => {
    const id = await talk();
    const s = await supplier.socket();
    const changes = collect(s, 'conversation:changed');
    const v1 = await save(buyer, id, 0, { product: 'Canvas tote bag', quantity: 1500, certifications: '' });
    expect(v1.status, JSON.stringify(v1.body)).toBe(200);
    expect(v1.body).toMatchObject({ version: 1, fields: { product: 'Canvas tote bag', quantity: 1500 }, source: 'HUMAN', createdBy: { id: buyer.me.id, name: buyer.me.name, orgId: buyer.me.org!.id } });
    expect(v1.body.fields).not.toHaveProperty('certifications');
    const latest = async () => ((await supplier.get(`/conversations/${id}`)).body as ConversationDetail).spec!;
    await until(async () => (await latest()).translations.zh?.product === '[translated] Canvas tote bag');
    await until(() => changes.some((c) => c.conversationId === id));

    // The supplier writes in Chinese on the same sheet: only that field needs English.
    const v2 = await save(supplier, id, 1, { product: 'Canvas tote bag', quantity: 2000, materials: '十二安帆布' }, 'zh');
    expect(v2.body.version).toBe(2);
    expect(v2.body.translations.zh.product).toBe('[translated] Canvas tote bag');
    await until(async () => (await latest()).translations.en?.materials === '[translated] 十二安帆布');
    const cards = (await messages(buyer, id)).filter((m) => m.kind === 'SPEC');
    expect(cards.map((m) => (m.card as { changed: string[] }).changed)).toEqual([['product', 'quantity'], ['quantity', 'materials']]);
    const history = (await buyer.get(`/conversations/${id}/spec/history`)).body as SpecView[];
    expect(history.map((h) => [h.version, h.fields.quantity])).toEqual([[2, 2000], [1, 1500]]);
    s.disconnect();
  });

  it('refuses a stale save, and an unchanged or repeated one makes no version', async () => {
    const id = await talk();
    await save(buyer, id, 0, { product: 'Cap', targetPrice: { amount: 300, currency: 'USD' } }).expect(200);
    expectCode(await save(supplier, id, 0, { product: 'Hat' }), 409, 'CONFLICT');
    expectCode(await save(supplier, id, 7, { product: 'Hat' }), 409, 'CONFLICT');
    for (const base of [1, 0]) expect((await save(buyer, id, base, { targetPrice: { currency: 'USD', amount: 300 }, product: ' Cap ' })).body.version).toBe(1);
    expect(await t.prisma.specRevision.count({ where: { conversationId: id } })).toBe(1);
    expect((await messages(buyer, id)).filter((m) => m.kind === 'SPEC')).toHaveLength(1);
  });

  it('lets exactly one of several simultaneous editors win', async () => {
    const id = await talk();
    const all = await Promise.all(Array.from({ length: 6 }, (_, i) => save(i % 2 ? buyer : supplier, id, 0, { quantity: 100 + i })));
    expect(all.map((r) => r.status).sort()).toEqual([200, 409, 409, 409, 409, 409]);
    expect(await t.prisma.specRevision.count({ where: { conversationId: id } })).toBe(1);
  });

  it('survives an AI outage and keeps a wrong number away from the reader', async () => {
    const id = await talk();
    await save(buyer, id, 0, { notes: 'AI-WRONG-NUMBER needs 20 cm straps', packaging: 'Plain carton box', logo: 'AI-DOWN printed logo' }).expect(200);
    const spec = await until(async () => { const s = (await t.prisma.specRevision.findFirst({ where: { conversationId: id } }))!; return (s.translations as SpecView['translations']).zh?.packaging ? s : null; });
    expect((spec.translations as SpecView['translations']).zh).toEqual({ packaging: '[translated] Plain carton box' });
  });

  it('rejects bad input and other companies', async () => {
    const id = await talk();
    expectCode(await save(buyer, id, 0, {}), 400, 'VALIDATION');
    expectCode(await save(buyer, id, 0, { quantity: 1.5 }), 400, 'VALIDATION');
    expectCode(await save(buyer, id, -1, { product: 'x' }), 400, 'VALIDATION');
    expectCode(await save(buyer, id, 0, { product: 'nul\u0000 and half \ud83d' }), 400, 'VALIDATION');
    expectCode(await save(stranger, id, 1, { product: 'x' }), 404, 'NOT_FOUND');
    expectCode(await stranger.get(`/conversations/${id}/spec/history`), 404, 'NOT_FOUND');
    expectCode(await t.guest.put(`/conversations/${id}/spec`, { baseVersion: 0, fields: {}, locale: 'en' }), 401, 'UNAUTHENTICATED');
  });
});

describe('quotes', () => {
  it('goes from offer to counteroffer to exactly one order', async () => {
    const id = await talk();
    await buyer.put(`/conversations/${id}/spec`, { baseVersion: 0, locale: 'en', fields: { product: 'Tote', quantity: 1500 } }).expect(200);
    const q = await quoted(id, { note: '价格含税，起订量 1500 件', specVersion: 1 });
    expect(q).toMatchObject({ status: 'OPEN', waitingFor: 'BUYER', conversationId: id, orderId: null, revisions: [{ version: 1, proposedBy: 'SUPPLIER', subtotal: 675_000, total: TOTAL, noteLocale: 'zh' }] });
    expect(q.number).toMatch(/^Q-[2-9A-Z]{8}$/);
    await until(async () => ((await buyer.get(`/conversations/${id}`)).body as ConversationDetail).quotes[0]!.revisions[0]!.translations.en?.['价格含税，起订量 1500 件']?.text.startsWith('[translated]'));
    expect(await notified(buyer, 'QUOTE_RECEIVED', `/messages/${id}`)).toBe(1);

    const counter = await buyer.post(`/quotes/${q.id}/revisions`, {
      ...body({ specVersion: 1 }), baseVersion: 1, items: [{ description: 'Canvas tote', quantity: 2000, unitPrice: 401 }], fees: [], shippingCost: 25_000, leadTimeDays: 25,
      milestones: [{ label: 'DEPOSIT', percent: 33 }, { label: 'BEFORE_SHIPMENT', percent: 33 }, { label: 'BALANCE', percent: 34 }], note: 'Can you do this price?',
    });
    expect(counter.status, JSON.stringify(counter.body)).toBe(201);
    expect(counter.body).toMatchObject({ waitingFor: 'SUPPLIER', revisions: [{ version: 2, proposedBy: 'BUYER', total: 827_000, leadTimeDays: 25, note: 'Can you do this price?' }, { version: 1, total: TOTAL }] });

    const accepted = await supplier.post(`/quotes/${q.id}/accept`, { version: 2 });
    expect(accepted.status, JSON.stringify(accepted.body)).toBe(201);
    expect(accepted.body.quote).toMatchObject({ status: 'ACCEPTED', acceptedVersion: 2, waitingFor: null, orderId: accepted.body.orderId });
    const order = await t.prisma.order.findUniqueOrThrow({ where: { id: accepted.body.orderId }, include: { items: true, events: true, payments: { orderBy: { sequence: 'asc' } } } });
    expect(order).toMatchObject({
      kind: 'WHOLESALE', status: 'AWAITING_PAYMENT', buyerOrgId: buyer.me.org!.id, supplierOrgId: supplier.me.org!.id, placedById: buyer.me.id, conversationId: id, quoteId: q.id, currency: 'USD',
      subtotal: 802_000, shippingCost: 25_000, total: 827_000, leadTimeDays: 25, fees: [], specSnapshot: { product: 'Tote', quantity: 1500 },
      items: [{ title: { en: 'Canvas tote' }, quantity: 2000, unitPrice: 401, lineTotal: 802_000, productId: null }], events: [{ stage: 'PLACED', actorId: supplier.me.id }],
    });
    expect(order.payments.map((p) => [p.sequence, p.label, p.amount, p.currency, p.status, p.provider])).toEqual([
      [1, 'DEPOSIT', 272_910, 'USD', 'DUE', 'SIMULATED'], [2, 'BEFORE_SHIPMENT', 272_910, 'USD', 'DUE', 'SIMULATED'], [3, 'BALANCE', 281_180, 'USD', 'DUE', 'SIMULATED'],
    ]);
    const thread = (await messages(buyer, id)).filter((m) => m.kind !== 'PRODUCT');
    expect(thread.map((m) => m.kind)).toEqual(['SPEC', 'QUOTE', 'QUOTE', 'SYSTEM', 'ORDER']);
    expect(thread[3]!.system).toEqual({ event: 'QUOTE_ACCEPTED', params: { number: q.number, version: 2 } });
    expect(thread[4]!.card).toMatchObject({ type: 'ORDER', order: { id: order.id, total: 827_000, title: { en: expect.any(String) }, itemCount: 1 } });
    // The order comes from the person whose click made it, in their company's name.
    expect(thread[4]).toMatchObject({ sender: { id: supplier.me.id, name: supplier.me.name }, senderOrgId: supplier.me.org!.id });
    expect(await notified(buyer, 'QUOTE_ACCEPTED', `/messages/${id}`)).toBe(1);
    expect(await notified(buyer, 'QUOTE_ACCEPTED', `/messages/${id}`)).toBe(1);
    // A second quote in the same conversation is a new deal.
    expect((await quoted(id, { specVersion: 1 })).status).toBe('OPEN');
  });

  it('makes one order when both people of a company accept at once', async () => {
    const id = await talk();
    const q = await quoted(id);
    const mate = await t.user('BUYER', { inviteToken: (await buyer.post('/team/invites', { role: 'AGENT' })).body.token });
    const all = await Promise.all(Array.from({ length: 8 }, (_, i) => (i % 2 ? buyer : mate).post(`/quotes/${q.id}/accept`, { version: 1 })));
    expect(all.map((r) => r.status)).toEqual(Array(8).fill(201));
    expect(new Set(all.map((r) => r.body.orderId)).size).toBe(1);
    expect(await t.prisma.order.count({ where: { quoteId: q.id } })).toBe(1);
    const thread = await messages(buyer, id);
    expect(thread.filter((m) => m.kind === 'ORDER')).toHaveLength(1);
    expect(thread.filter((m) => m.kind === 'SYSTEM')).toHaveLength(1);
    expect(await notified(supplier, 'QUOTE_ACCEPTED', `/messages/${id}`)).toBe(1);
  });

  it('lets one of accept, counter, decline and withdraw win a race', async () => {
    for (let i = 0; i < 4; i++) {
      const id = await talk();
      const q = await quoted(id);
      const all = await Promise.all([
        buyer.post(`/quotes/${q.id}/accept`, { version: 1 }), supplier.post(`/quotes/${q.id}/revisions`, { ...body(), baseVersion: 1 }),
        buyer.post(`/quotes/${q.id}/decline`, { version: 1 }), supplier.post(`/quotes/${q.id}/withdraw`, { version: 1 }),
      ]);
      expect(all.filter((r) => r.status === 201)).toHaveLength(1);
      for (const r of all.filter((x) => x.status !== 201)) expect(['QUOTE_CLOSED', 'QUOTE_CHANGED']).toContain(r.body.code);
      expect(await t.prisma.order.count({ where: { quoteId: q.id } })).toBe(all[0]!.status === 201 ? 1 : 0);
    }
  });

  it('allows one of two simultaneous counteroffers', async () => {
    const q = await quoted(await talk());
    const all = await Promise.all([buyer, supplier, buyer, supplier].map((u) => u.post(`/quotes/${q.id}/revisions`, { ...body(), baseVersion: 1 })));
    expect(all.map((r) => r.status).sort()).toEqual([201, 409, 409, 409]);
    expect(await t.prisma.quoteRevision.count({ where: { quoteId: q.id } })).toBe(2);
  });

  it('holds each side to its turn and to the version it saw', async () => {
    const q = await quoted(await talk());
    const act = (u: TestUser, what: string, version: number) => u.post(`/quotes/${q.id}/${what}`, { version });
    expectCode(await act(supplier, 'accept', 1), 409, 'NOT_YOUR_TURN');
    expectCode(await act(supplier, 'decline', 1), 409, 'NOT_YOUR_TURN');
    expectCode(await act(buyer, 'withdraw', 1), 409, 'NOT_YOUR_TURN');
    await supplier.post(`/quotes/${q.id}/revisions`, { ...body(), baseVersion: 1 }).expect(201);
    for (const what of ['accept', 'decline']) expectCode(await act(buyer, what, 1), 409, 'QUOTE_CHANGED');
    expectCode(await act(supplier, 'withdraw', 1), 409, 'QUOTE_CHANGED');
    expectCode(await buyer.post(`/quotes/${q.id}/revisions`, { ...body(), baseVersion: 1 }), 409, 'QUOTE_CHANGED');
    expect(await t.prisma.order.count({ where: { quoteId: q.id } })).toBe(0);
  });

  it('puts the details sheet the offer was made on into the order, whoever edits it later', async () => {
    const id = await talk();
    const sheet = (u: TestUser, baseVersion: number, quantity: number) => u.put(`/conversations/${id}/spec`, { baseVersion, fields: { quantity }, locale: 'en' }).expect(200);
    await sheet(buyer, 0, 1500);
    // An offer on a sheet its author has not read is refused, and so is one without the sheet's version.
    expectCode(await supplier.post(`/conversations/${id}/quotes`, body({ specVersion: 0 })), 409, 'CONFLICT');
    expectCode(await supplier.post(`/conversations/${id}/quotes`, body({ specVersion: undefined })), 400, 'VALIDATION');
    const q = await quoted(id, { specVersion: 1 });
    expect(q.revisions[0]!.specVersion).toBe(1);
    // The accepting side rewrites the details and accepts the old price for them.
    await sheet(buyer, 1, 900_000);
    expectCode(await buyer.post(`/quotes/${q.id}/revisions`, { ...body({ specVersion: 1 }), baseVersion: 1 }), 409, 'CONFLICT');
    const ok = await buyer.post(`/quotes/${q.id}/accept`, { version: 1 }).expect(201);
    expect((await t.prisma.order.findUniqueOrThrow({ where: { id: ok.body.orderId } })).specSnapshot).toEqual({ quantity: 1500 });
  });

  it('declines and withdraws, repeats safely, and stays closed', async () => {
    const id = await talk();
    const declined = await quoted(id);
    for (let i = 0; i < 2; i++) expect((await buyer.post(`/quotes/${declined.id}/decline`, { version: 1 })).body.status).toBe('DECLINED');
    const withdrawn = await quoted(id);
    for (let i = 0; i < 2; i++) expect((await supplier.post(`/quotes/${withdrawn.id}/withdraw`, { version: 1 })).body.status).toBe('WITHDRAWN');
    for (const q of [declined, withdrawn]) {
      expectCode(await buyer.post(`/quotes/${q.id}/accept`, { version: 1 }), 409, 'QUOTE_CLOSED');
      expectCode(await buyer.post(`/quotes/${q.id}/revisions`, { ...body(), baseVersion: 1 }), 409, 'QUOTE_CLOSED');
    }
    expect((await messages(buyer, id)).filter((m) => m.kind === 'SYSTEM').map((m) => m.system!.event)).toEqual(['QUOTE_DECLINED', 'QUOTE_WITHDRAWN']);
    expect(await notified(supplier, 'QUOTE_DECLINED', `/messages/${id}`)).toBe(1);
  });

  it('refuses anything on an expired offer', async () => {
    const q = await quoted(await talk());
    await expire(q.id);
    for (const what of ['accept', 'decline']) expectCode(await buyer.post(`/quotes/${q.id}/${what}`, { version: 1 }), 409, 'QUOTE_EXPIRED');
    expectCode(await buyer.post(`/quotes/${q.id}/revisions`, { ...body(), baseVersion: 1 }), 409, 'QUOTE_EXPIRED');
    expect(await t.prisma.order.count({ where: { quoteId: q.id } })).toBe(0);
  });

  it('does not save the same offer twice on a double click', async () => {
    const id = await talk();
    const same = body();
    const all = await Promise.all(Array.from({ length: 4 }, () => supplier.post(`/conversations/${id}/quotes`, same)));
    expect(new Set(all.map((r) => r.body.id)).size).toBe(1);
    expect((await messages(buyer, id)).filter((m) => m.kind === 'QUOTE')).toHaveLength(1);
  });

  it('snapshots the listed product a line names, and the design the offer names', async () => {
    const category = await t.prisma.category.create({ data: { slug: `bags-${++n}`, names: { en: 'Bags' } } });
    const product = await t.prisma.product.create({
      data: {
        slug: `tote-${n}`, orgId: supplier.me.org!.id, categoryId: category.id, status: 'PUBLISHED', sku: `T${n}`,
        translations: { create: [{ locale: 'en', title: 'Harbor tote', description: '' }, { locale: 'zh', title: '港湾托特包', description: '' }] }, images: { create: [{ url: '/p/2.webp', sortOrder: 2 }, { url: '/p/1.webp', sortOrder: 1 }] },
      },
    });
    const id = await talk(buyer, supplier, { productId: product.id });
    const both = [{ orgId: buyer.me.org!.id, userId: buyer.me.id }, { orgId: supplier.me.org!.id, userId: supplier.me.id }];
    const version = (v: number, approvals: typeof both) => ({ version: v, instructions: 'x', locale: 'en', status: 'READY' as const, createdById: buyer.me.id, approvals: { create: approvals } });
    const design = await t.prisma.design.create({ data: { conversationId: id, title: 'Logo', createdById: buyer.me.id, versions: { create: [version(1, both), version(2, both.slice(0, 1))] } }, include: { versions: { orderBy: { version: 'asc' } } } });
    const accept = async (q: QuoteView) => t.prisma.order.findUniqueOrThrow({ where: { id: (await buyer.post(`/quotes/${q.id}/accept`, { version: 1 }).expect(201)).body.orderId }, include: { items: { orderBy: { unitPrice: 'asc' } } } });
    const approved = design.versions[0]!.id;
    const one = await accept(await quoted(id, { items: [{ description: 'Tote', quantity: 10, unitPrice: 5, productId: product.id }], designVersionIds: [approved] }));
    expect((await t.prisma.orderDesign.findMany({ where: { orderId: one.id } })).map((d) => d.versionId)).toEqual([approved]);
    // The other version has one approval only.
    expectCode(await supplier.post(`/conversations/${id}/quotes`, body({ designVersionIds: [design.versions[1]!.id] })), 409, 'CONFLICT');
    expectCode(await supplier.post(`/conversations/${id}/quotes`, body({ items: [{ description: 'x', quantity: 1, unitPrice: 5, productId: 'another' }] })), 400, 'VALIDATION');
    expect(one.placedById).toBe(buyer.me.id);
    expect(one.items).toMatchObject([{ productId: product.id, imageUrl: '/p/1.webp', title: { en: 'Harbor tote', zh: '港湾托特包' } }]);
    const two = await accept(await quoted(id, { items: [{ description: 'Navy', quantity: 10, unitPrice: 5, productId: product.id }, { description: 'Wool scarf', quantity: 10, unitPrice: 6 }] }));
    // A line about something else keeps its own words, and never borrows the product's name or picture.
    expect(two.items.map((i) => [i.title, i.productId, i.imageUrl])).toEqual([[{ en: 'Harbor tote', zh: '港湾托特包' }, product.id, '/p/1.webp'], [expect.objectContaining({ en: 'Wool scarf' }), null, null]]);
  });

  it('rejects bad offers', async () => {
    const id = await talk();
    const bad: Partial<QuoteInput>[] = [
      { validUntil: inDays(-1) }, { items: [] }, { items: [{ description: 'x', quantity: 10_000_000, unitPrice: 2_000_000_000 }] }, { items: [{ description: 'x', quantity: 1, unitPrice: 2_000_000_000 }], shippingCost: 1 },
      { items: [{ description: 'x', quantity: 1, unitPrice: -5 }] }, { milestones: [{ label: 'DEPOSIT', percent: 30 }] }, { currency: 'GBP' as never }, { leadTimeDays: 0 },
    ];
    for (const over of bad) expectCode(await supplier.post(`/conversations/${id}/quotes`, body(over)), 400, 'VALIDATION');
    // Totals sent by a client are ignored.
    expect((await supplier.post(`/conversations/${id}/quotes`, { ...body(), total: 1, subtotal: 1 })).body.revisions[0].total).toBe(TOTAL);
    const q = await quoted(id);
    expectCode(await buyer.post(`/quotes/${q.id}/accept`, {}), 400, 'VALIDATION');
    expectCode(await buyer.post('/quotes/nope/accept', { version: 1 }), 404, 'NOT_FOUND');
  });

  it('is closed to other companies, guests and the wrong side', async () => {
    const id = await talk();
    const q = await quoted(id);
    expectCode(await buyer.post(`/conversations/${id}/quotes`, body()), 403, 'FORBIDDEN');
    const rival = await t.user('SUPPLIER');
    for (const u of [stranger, rival]) {
      expectCode(await u.post(`/conversations/${id}/quotes`, body()), 404, 'NOT_FOUND');
      expectCode(await u.post(`/quotes/${q.id}/revisions`, { ...body(), baseVersion: 1 }), 404, 'NOT_FOUND');
      for (const what of ['accept', 'decline', 'withdraw']) expectCode(await u.post(`/quotes/${q.id}/${what}`, { version: 1 }), 404, 'NOT_FOUND');
    }
    expectCode(await t.guest.post(`/quotes/${q.id}/accept`, { version: 1 }), 401, 'UNAUTHENTICATED');
  });
});

describe('rfqs', () => {
  const rfq = (suppliers: TestUser[], over: object = {}) => ({
    title: `Canvas totes ${++n}`, details: 'We need 1500 canvas totes with a printed logo', locale: 'en', fields: { product: 'Canvas tote', quantity: 1500 }, supplierOrgIds: suppliers.map((s) => s.me.org!.id), ...over,
  });
  let second: TestUser;
  let english: TestUser;
  beforeAll(async () => { second = await t.user('SUPPLIER'); english = await t.user('SUPPLIER', { locale: 'en' }); });
  const send = async (suppliers: TestUser[], over: object = {}) => {
    const res = await buyer.post('/rfqs', rfq(suppliers, over));
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return res.body as RfqDetail;
  };
  const threadOf = (r: RfqDetail, s: TestUser) => r.responses.find((x) => x.supplier.id === s.me.org!.id)!.conversationId;

  it('opens a separate thread with each supplier', async () => {
    const r = await send([supplier, second, english, second]);
    expect(r.responses).toHaveLength(3);
    expect(r.responses.every((x) => x.quote === null && !x.replied)).toBe(true);
    const id = threadOf(r, supplier);
    const thread = await messages(supplier, id);
    // One message with everything in it: nothing is said twice.
    expect(thread.map((m) => m.kind)).toEqual(['RFQ']);
    expect(thread[0]!.card).toMatchObject({ type: 'RFQ', rfq: { number: r.number, title: r.title, closed: false } });
    const words = `${r.title}\n\nWe need 1500 canvas totes with a printed logo`;
    expect(thread[0]!.text).toBe(words);
    await until(async () => (await messages(supplier, id))[0]!.translations.zh?.status === 'DONE');
    // Both the title and the details can be found again, in the words of either side.
    for (const q of ['with a printed logo', `[translated] ${r.title}`]) expect(((await supplier.get(`/messages/search?conversationId=${id}&q=${encodeURIComponent(q)}`)).body as { seq: number }[]).map((h) => h.seq), q).toEqual([1]);
    const detail = await until(async () => { const d = (await supplier.get(`/conversations/${id}`)).body as ConversationDetail; return d.spec?.translations.zh?.product ? d : null; });
    expect(detail.spec).toMatchObject({ version: 1, fields: { product: 'Canvas tote', quantity: 1500 } });
    // The form part is readable too: its fields arrive in the supplier's language.
    const asked = await until(async () => { const m = (await messages(supplier, id))[0]!; return m.translations.zh?.status === 'DONE' && m.card?.type === 'RFQ' && m.card.fieldTranslations.zh?.product ? m : null; });
    expect(asked.translations.zh!.text).toBe(`[translated] ${words}`);
    expect(await notified(supplier, 'RFQ_RECEIVED', `/messages/${id}`)).toBe(1);

    // Nothing a supplier can read names another recipient, not even a language only the other one uses.
    const theirs = threadOf(r, english);
    const seen = JSON.stringify([(await english.get(`/conversations/${theirs}`)).body, await messages(english, theirs), (await english.get('/conversations')).body, (await english.get('/notifications')).body]);
    for (const other of [supplier, second]) for (const secret of [other.me.org!.id, other.me.org!.name, threadOf(r, other)]) expect(seen).not.toContain(secret);
    expect((await messages(english, theirs))[0]!.translations).toEqual({});
    expect(((await english.get(`/conversations/${theirs}`)).body as ConversationDetail).rfqId).toBeNull();
    expectCode(await english.get(`/conversations/${id}`), 404, 'NOT_FOUND');
  });

  it('translates after a restart what was saved but never queued', async () => {
    const r = await send([supplier], { details: 'Restarted server', fields: { product: 'Canvas pouch', quantity: 300 } });
    const id = threadOf(r, supplier);
    const sheet = async () => (await t.prisma.specRevision.findFirstOrThrow({ where: { conversationId: id } }));
    await until(async () => (await sheet()).translations && Object.keys((await sheet()).translations as object).length);
    // As a crash between saving and queueing leaves it.
    await t.prisma.specRevision.updateMany({ where: { conversationId: id }, data: { translations: {} } });
    await t.app.get(DealTranslator).onApplicationBootstrap();
    await until(async () => ((await sheet()).translations as { zh?: { product?: string } }).zh?.product);
  });

  it('compares quotes across currencies and shows the original', async () => {
    const r = await send([supplier, second]);
    const offer = (over: Partial<QuoteInput>) => body({ fees: [], shippingCost: 0, specVersion: 1, ...over });
    await supplier.post(`/conversations/${threadOf(r, supplier)}/quotes`, offer({ currency: 'USD', items: [{ description: 'a', quantity: 100, unitPrice: 200 }] })).expect(201);
    const row = async () => ((await buyer.get('/rfqs')).body as RfqRow[]).find((x) => x.id === r.id)!;
    expect(await row()).toMatchObject({ suppliers: 2, quotes: 1, bestTotal: { amount: 20_000, currency: 'USD' } });
    // 100,000 fen is more digits but less money than 20,000 cents.
    const cheap = await second.post(`/conversations/${threadOf(r, second)}/quotes`, offer({ currency: 'CNY', items: [{ description: 'b', quantity: 100, unitPrice: 1000 }] }));
    expect(await row()).toMatchObject({ quotes: 2, bestTotal: { amount: 100_000, currency: 'CNY' } });
    // The buyer's own low counteroffer is not a price anyone offered.
    await buyer.post(`/quotes/${cheap.body.id}/revisions`, { ...offer({ currency: 'CNY', items: [{ description: 'b', quantity: 1, unitPrice: 10 }] }), baseVersion: 1 }).expect(201);
    expect((await row()).bestTotal).toEqual({ amount: 100_000, currency: 'CNY' });
    const detail = (await buyer.get(`/rfqs/${r.id}`)).body as RfqDetail;
    expect(detail.responses.map((x) => [x.replied, x.quote!.revisions.length]).sort()).toEqual([[true, 1], [true, 2]]);
    await second.post(`/quotes/${cheap.body.id}/decline`, { version: 2 }).expect(201);
    expect((await row()).bestTotal).toEqual({ amount: 20_000, currency: 'USD' });
  });

  it('stops new quotes once closed, and closing twice is fine', async () => {
    const r = await send([supplier]);
    const id = threadOf(r, supplier);
    const open = await quoted(id, { specVersion: 1 });
    for (let i = 0; i < 2; i++) expect((await buyer.post(`/rfqs/${r.id}/close`)).body.closed).toBe(true);
    expectCode(await supplier.post(`/conversations/${id}/quotes`, body()), 409, 'QUOTE_CLOSED');
    // An offer already made can still be agreed.
    await buyer.post(`/quotes/${open.id}/accept`, { version: 1 }).expect(201);
    const past = await send([supplier], { closesAt: inDays(1) });
    await t.prisma.rfq.update({ where: { id: past.id }, data: { closesAt: new Date(Date.now() - 1000) } });
    expectCode(await supplier.post(`/conversations/${threadOf(past, supplier)}/quotes`, body()), 409, 'QUOTE_CLOSED');
  });

  it('shows the buyer what came of a request, and never tells the suppliers who lost', async () => {
    const r = await send([supplier, second]);
    const state = async () => {
      const row = ((await buyer.get('/rfqs')).body as RfqRow[]).find((x) => x.id === r.id)!;
      const one = (await buyer.get(`/rfqs/${r.id}`)).body as RfqDetail;
      expect([one.state, one.orders]).toEqual([row.state, row.orders]);
      return row;
    };
    expect(await state()).toMatchObject({ state: 'OPEN', orders: [], closed: false });
    const q = await quoted(threadOf(r, supplier), { specVersion: 1 });
    expect((await state()).state).toBe('OPEN');
    const { orderId } = (await buyer.post(`/quotes/${q.id}/accept`, { version: 1 }).expect(201)).body as { orderId: string };
    // Ordered, and still taking quotes until the buyer closes it: a request can be split between suppliers.
    expect(await state()).toMatchObject({ state: 'ORDERED', closed: false, orders: [{ id: orderId, number: expect.stringMatching(/^O-/), status: 'AWAITING_PAYMENT', conversationId: threadOf(r, supplier), supplier: { id: supplier.me.org!.id, name: supplier.me.org!.name } }] });
    const lost = JSON.stringify([await messages(second, threadOf(r, second)), (await second.get(`/conversations/${threadOf(r, second)}`)).body, (await second.get('/conversations')).body]);
    for (const secret of [orderId, 'ORDERED', supplier.me.org!.name, '"state"', '"orders":[{']) expect(lost).not.toContain(secret);

    const other = (await second.post(`/conversations/${threadOf(r, second)}/quotes`, body({ specVersion: 1 })).expect(201)).body as QuoteView;
    const next = (await buyer.post(`/quotes/${other.id}/accept`, { version: 1 }).expect(201)).body as { orderId: string };
    const set = (id: string, status: 'DELIVERED' | 'CANCELLED') => t.prisma.order.update({ where: { id }, data: { status } });
    await set(orderId, 'DELIVERED');
    expect((await state()).state, 'one of two arrived').toBe('ORDERED');
    await set(next.orderId, 'CANCELLED');
    expect(await state()).toMatchObject({ state: 'DELIVERED', orders: [{ status: 'DELIVERED' }, { status: 'CANCELLED' }] });
    // Every order fell through: the request is what it was before.
    await set(orderId, 'CANCELLED');
    expect((await state()).state).toBe('OPEN');
    await buyer.post(`/rfqs/${r.id}/close`).expect(201);
    expect((await state()).state).toBe('CLOSED');
  });

  it('sends once on a double click', async () => {
    const same = rfq([supplier, second]);
    const all = await Promise.all(Array.from({ length: 4 }, () => buyer.post('/rfqs', same)));
    expect(all.map((r) => r.status)).toEqual([201, 201, 201, 201]);
    expect(new Set(all.map((r) => r.body.id)).size).toBe(1);
    expect(await t.prisma.conversation.count({ where: { rfqId: all[0]!.body.id } })).toBe(2);
  });

  it('attaches a product only to the supplier who sells it', async () => {
    const product = await t.prisma.product.findFirstOrThrow({ where: { orgId: supplier.me.org!.id } });
    const r = await send([supplier, second], { productId: product.id });
    expect((await t.prisma.conversation.findMany({ where: { rfqId: r.id, productId: product.id } })).map((c) => c.supplierOrgId)).toEqual([supplier.me.org!.id]);
  });

  it('leaves nothing behind when a request is refused', async () => {
    const count = () => Promise.all([t.prisma.rfq.count(), t.prisma.conversation.count()]);
    const before = await count();
    const bad = [
      rfq([supplier, stranger]), rfq([], {}), rfq([supplier], { supplierOrgIds: [supplier.me.org!.id, 'made-up'] }), rfq([supplier], { supplierOrgIds: Array.from({ length: 11 }, (_, i) => `s${i}`) }),
      rfq([supplier], { closesAt: inDays(-1) }), rfq([supplier], { details: 'short' }), rfq([supplier], { productId: 'made-up' }),
    ];
    for (const b of bad) expectCode(await buyer.post('/rfqs', b), 400, 'VALIDATION');
    expect(await count()).toEqual(before);
  });

  it('leaves nothing behind when it fails halfway', async () => {
    const count = () => Promise.all([t.prisma.rfq.count(), t.prisma.conversation.count(), t.prisma.message.count(), t.prisma.specRevision.count()]);
    const before = await count();
    const chat = t.app.get(ChatService);
    const append = chat.append.bind(chat);
    let calls = 0;
    const spy = vi.spyOn(chat, 'append').mockImplementation((...args) => (++calls === 2 ? Promise.reject(new Error('lost connection')) : append(...args)));
    const input = rfq([supplier, second]);
    try { expectCode(await buyer.post('/rfqs', input), 500, 'INTERNAL'); } finally { spy.mockRestore(); }
    expect(calls).toBe(2);
    expect(await count()).toEqual(before);
    expect((await buyer.post('/rfqs', input)).status).toBe(201);
  });

  it('belongs to the buyer who sent it', async () => {
    const r = await send([supplier]);
    expectCode(await stranger.get(`/rfqs/${r.id}`), 404, 'NOT_FOUND');
    expectCode(await stranger.post(`/rfqs/${r.id}/close`), 404, 'NOT_FOUND');
    expect((await stranger.get('/rfqs')).body).toEqual([]);
    for (const res of [await supplier.get('/rfqs'), await supplier.get(`/rfqs/${r.id}`), await supplier.post('/rfqs', rfq([second]))]) expectCode(res, 403, 'FORBIDDEN');
    expectCode(await t.guest.get('/rfqs'), 401, 'UNAUTHENTICATED');
    expect((await t.prisma.rfq.findUniqueOrThrow({ where: { id: r.id } })).closedAt).toBeNull();
  });
});
