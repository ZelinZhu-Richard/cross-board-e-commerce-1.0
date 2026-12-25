import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ConversationDetail, DesignView, MessagePage, OrderDetail, QuoteInput, QuoteView, RfqDetail, RfqRow } from '@zelo/shared';
import { DealTranslator } from '../src/deals/deal-translator.js';
import { DesignGenerator } from '../src/designs/design-generator.js';
import { startTestApp, until, type TestApp, type TestUser } from './harness.js';

/** Written to break deals and designs: hostile timing, hostile input, and rivals looking for each other. */
let t: TestApp;
let buyer: TestUser;
let supplier: TestUser;
let rival: TestUser;
let n = 0;
const DAY = 86_400_000;
const inDays = (d: number) => new Date(Date.now() + d * DAY).toISOString();
const offer = (over: Partial<QuoteInput> = {}): QuoteInput => ({
  currency: 'USD', items: [{ description: `Tote ${++n}`, quantity: 1000, unitPrice: 455 }], incoterm: 'FOB', leadTimeDays: 30, validUntil: inDays(7), specVersion: 0, milestones: [{ label: 'DEPOSIT', percent: 30 }, { label: 'BALANCE', percent: 70 }], ...over,
});
const code = (r: { status: number; body: { code?: string } }) => [r.status, r.body.code];
/** A new conversation every time: through a product nobody has asked about yet. */
async function talk() {
  const category = await t.prisma.category.upsert({ where: { slug: 'bags' }, create: { slug: 'bags', names: { en: 'Bags' } }, update: {} });
  const p = await t.prisma.product.create({ data: { slug: `p-${++n}`, sku: `S${n}`, orgId: supplier.me.org!.id, categoryId: category.id, status: 'PUBLISHED', translations: { create: [{ locale: 'en', title: `Tote ${n}`, description: '' }] } } });
  const r = await buyer.post('/conversations', { productId: p.id, clientId: `attack-open-${n}` });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return (r.body as ConversationDetail).id;
}
const quote = async (id: string, over: Partial<QuoteInput> = {}, by = supplier) => {
  const r = await by.post(`/conversations/${id}/quotes`, offer(over));
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body as QuoteView;
};
const detail = async (u: TestUser, id: string) => (await u.get(`/conversations/${id}`).expect(200)).body as ConversationDetail;
const messages = async (u: TestUser, id: string) => ((await u.get(`/conversations/${id}/messages?limit=100`)).body as MessagePage).items;
const drawing = async (id: string) => (await buyer.upload(`/conversations/${id}/files`, await sharp({ create: { width: 8, height: 8, channels: 3, background: '#123456' } }).png().toBuffer(), 'd.png').expect(201)).body.id as string;
/** A design with this many finished versions, oldest first. */
async function design(id: string, count: number) {
  const file = await drawing(id);
  let d = (await buyer.post(`/conversations/${id}/designs`, { title: `Design ${++n}`, locale: 'en', uploadedFileId: file }).expect(201)).body as DesignView;
  for (let v = 1; v < count; v++) d = (await buyer.post(`/designs/${d.id}/versions`, { baseVersionId: d.versions[0]!.id, instructions: `change ${++n}`, locale: 'en', uploadedFileId: file }).expect(201)).body as DesignView;
  return { id: d.id, versions: d.versions.map((v) => v.id).reverse() };
}
const approve = (u: TestUser, v: string) => u.post(`/design-versions/${v}/approve`);

beforeAll(async () => {
  t = await startTestApp();
  buyer = await t.user('BUYER');
  supplier = await t.user('SUPPLIER');
  rival = await t.user('SUPPLIER', { name: 'Hidden rival' });
});
afterAll(() => t?.close());

describe('two decisions at the same moment', () => {
  it('accept against counter, and accept against withdraw: one wins and the thread tells the same story', async () => {
    for (let i = 0; i < 10; i++) {
      const id = await talk();
      const q = await quote(id);
      const other = i % 2 ? supplier.post(`/quotes/${q.id}/withdraw`, { version: 1 }) : supplier.post(`/quotes/${q.id}/revisions`, { ...offer({ items: [{ description: 'x', quantity: 1000, unitPrice: 999 }] }), baseVersion: 1 });
      const [a, b] = await Promise.all([buyer.post(`/quotes/${q.id}/accept`, { version: 1 }), other]);
      expect([a.status, b.status].sort()).toEqual([201, 409]);
      const now = (await detail(buyer, id)).quotes[0]!;
      const orders = await t.prisma.order.findMany({ where: { quoteId: q.id } });
      expect(orders.map((o) => o.total)).toEqual(a.status === 201 ? [455_000] : []);
      expect(now.status).toBe(a.status === 201 ? 'ACCEPTED' : i % 2 ? 'WITHDRAWN' : 'OPEN');
      expect((await messages(buyer, id)).flatMap((m) => m.system?.event ?? [])).toEqual(a.status === 201 ? ['QUOTE_ACCEPTED'] : i % 2 ? ['QUOTE_WITHDRAWN'] : []);
    }
  });

  it('answers a burst of clicks without a single server error', async () => {
    const q = await quote(await talk());
    const all = await Promise.all(Array.from({ length: 60 }, () => buyer.post(`/quotes/${q.id}/accept`, { version: 1 })));
    expect(new Set(all.map((r) => r.status))).toEqual(new Set([201]));
    expect(await t.prisma.order.count({ where: { quoteId: q.id } })).toBe(1);
  });

  it('gives a counteroffer sent twice the same answer twice', async () => {
    const q = await quote(await talk());
    const same = { ...offer(), baseVersion: 1 };
    const all = await Promise.all(Array.from({ length: 4 }, () => buyer.post(`/quotes/${q.id}/revisions`, same)));
    expect(all.map((r) => r.status)).toEqual([201, 201, 201, 201]);
    expect(await t.prisma.quoteRevision.count({ where: { quoteId: q.id } })).toBe(2);
    expect(code(await supplier.post(`/quotes/${q.id}/revisions`, same))).toEqual([409, 'QUOTE_CHANGED']);
    expect(await t.prisma.notification.count({ where: { userId: supplier.me.id, type: 'QUOTE_RECEIVED', params: { path: ['number'], equals: q.number } } })).toBe(1);
  });

  it('agrees on one version when the companies complete two different ones at once', async () => {
    const id = await talk();
    for (let i = 0; i < 5; i++) {
      const d = await design(id, 2);
      const [v1, v2] = d.versions as [string, string];
      await approve(supplier, v1).expect(201);
      await approve(buyer, v2).expect(201);
      // Each click now completes a different version.
      const both = await Promise.all([approve(buyer, v1), approve(supplier, v2)]);
      expect(both.map((r) => r.status)).toEqual([201, 201]);
      const now = (await detail(buyer, id)).designs.find((x) => x.id === d.id)!;
      expect(now.versions.filter((v) => v.approvedBy.length === 2)).toHaveLength(1);
      expect((await messages(buyer, id)).filter((m) => m.system?.event === 'DESIGN_AGREED')).toHaveLength(i + 1);
    }
  });
});

describe('the design an order is made from', () => {
  const onOrder = async (orderId: string) => (await t.prisma.orderDesign.findMany({ where: { orderId }, orderBy: { versionId: 'asc' } })).map((d) => d.versionId);
  it('is every one the offer names, and none it does not', async () => {
    const id = await talk();
    const [first, second, old] = [await design(id, 1), await design(id, 1), await design(id, 1)];
    for (const d of [second, first, old]) for (const u of [buyer, supplier]) await approve(u, d.versions[0]!).expect(201);
    const designVersionIds = [first.versions[0]!, second.versions[0]!];
    const { orderId } = (await buyer.post(`/quotes/${(await quote(id, { designVersionIds })).id}/accept`, { version: 1 }).expect(201)).body;
    expect(await onOrder(orderId)).toEqual([...designVersionIds].sort());
    const plain = (await buyer.post(`/quotes/${(await quote(id)).id}/accept`, { version: 1 }).expect(201)).body.orderId;
    expect(await onOrder(plain)).toEqual([]);
  });

  it('is never a version whose approval was taken back in the same moment', async () => {
    const id = await talk();
    for (let i = 0; i < 25; i++) {
      const d = await design(id, 1);
      const v = d.versions[0]!;
      for (const u of [buyer, supplier]) await approve(u, v).expect(201);
      const q = await quote(id, { designVersionIds: [v] });
      const [accepted, withdrawn] = await Promise.all([buyer.post(`/quotes/${q.id}/accept`, { version: 1 }), supplier.delete(`/design-versions/${v}/approve`)]);
      // Either the order holds the design, or it is not made at all: never an order without what the offer named.
      expect([accepted.status, withdrawn.status]).toEqual(accepted.status === 201 ? [201, 409] : [409, 200]);
      const order = await t.prisma.order.findUnique({ where: { quoteId: q.id } });
      expect(order ? await onOrder(order.id) : null).toEqual(accepted.status === 201 ? [v] : null);
      await t.prisma.designApproval.deleteMany({ where: { versionId: v } });
    }
  });
});

describe('payment steps', () => {
  it('add up to the total to the cent, whatever the split', async () => {
    const splits = [[33, 33, 34], [1, 99], [7, 13, 29, 51], [100], [50, 50]];
    for (const percents of splits) {
      const q = await quote(await talk(), { items: [{ description: 'Cap', quantity: 7, unitPrice: 1429 }], shippingCost: 3, fees: [{ kind: 'MOLD', amount: 1 }], milestones: percents.map((percent) => ({ label: 'BALANCE', percent })) });
      const { orderId } = (await buyer.post(`/quotes/${q.id}/accept`, { version: 1 }).expect(201)).body;
      const o = (await buyer.get(`/orders/${orderId}`)).body as OrderDetail;
      expect(o.total).toBe(7 * 1429 + 4);
      expect(o.payments.reduce((s, p) => s + p.amount, 0)).toBe(o.total);
      o.payments.forEach((p, i) => expect(Math.abs(p.amount - (o.total * percents[i]!) / 100)).toBeLessThan(percents.length));
    }
  });

  it('are never for nothing', async () => {
    const r = await supplier.post(`/conversations/${await talk()}/quotes`, offer({ items: [{ description: 'Pin', quantity: 1, unitPrice: 2 }] }));
    expect(code(r)).toEqual([400, 'VALIDATION']);
    expect(r.body.fields).toHaveProperty('milestones');
  });
});

describe('what a supplier can learn about the others', () => {
  it('is nothing, through any response or live event', async () => {
    const socket = await supplier.socket();
    const live: unknown[] = [];
    socket.onAny((...args: unknown[]) => live.push(args));
    const category = await t.prisma.category.findFirstOrThrow();
    const product = await t.prisma.product.create({ data: { slug: 'rival-secret-bag', sku: 'SECRET-SKU', orgId: rival.me.org!.id, categoryId: category.id, status: 'PUBLISHED', translations: { create: [{ locale: 'en', title: 'Rival secret bag', description: '' }] } } });
    const r = (await buyer.post('/rfqs', { title: 'Two suppliers asked', details: 'Quote for canvas totes please', locale: 'en', fields: { product: 'Tote', quantity: 800 }, supplierOrgIds: [supplier.me.org!.id, rival.me.org!.id], productId: product.id }).expect(201)).body as RfqDetail;
    const of = (u: TestUser) => r.responses.find((x) => x.supplier.id === u.me.org!.id)!.conversationId;
    const secretQuote = await quote(of(rival), { currency: 'CNY', items: [{ description: 'Rival item words', quantity: 777, unitPrice: 1313 }], note: 'Rival note words', specVersion: 1 }, rival);
    const mine = await quote(of(supplier), { specVersion: 1 });
    await supplier.put(`/conversations/${of(supplier)}/spec`, { baseVersion: 1, locale: 'zh', fields: { product: 'Tote', quantity: 900 } }).expect(200);
    await design(of(rival), 1);
    const accepted = (await buyer.post(`/quotes/${secretQuote.id}/accept`, { version: 1 }).expect(201)).body;
    await buyer.post(`/rfqs/${r.id}/close`).expect(201);
    await buyer.get(`/conversations/${of(supplier)}`);
    await until(async () => (await messages(supplier, of(supplier))).some((m) => m.card?.type === 'RFQ' && m.card.rfq?.closed));
    await new Promise((x) => setTimeout(x, 300));

    const paths = ['/conversations', `/conversations/${of(supplier)}`, `/conversations/${of(supplier)}/messages?limit=100`, `/conversations/${of(supplier)}/spec/history`, '/designs', '/notifications', '/orders?side=selling', `/rfqs/${r.id}`, '/rfqs', '/messages/search?q=e', `/conversations/${of(rival)}`, `/conversations/${of(rival)}/messages`, `/orders/${accepted.orderId}`];
    const seen = JSON.stringify([live, ...(await Promise.all(paths.map(async (p) => { const x = await supplier.get(p); return [x.status, x.body]; })))]);
    expect(seen).toContain(mine.number);
    const secrets = [rival.me.org!.id, rival.me.org!.name, rival.me.org!.slug, rival.me.id, rival.me.name, of(rival), secretQuote.id, secretQuote.number, accepted.orderId, product.id, 'rival-secret-bag', 'Rival', '1313', '1020201', '"suppliers"', '"bestTotal"', '"responses"'];
    for (const s of secrets) expect(seen, s).not.toContain(s);
    expect((await detail(supplier, of(supplier))).rfqId).toBeNull();
    socket.disconnect();
  });

  it('while the buyer still sees a live offer behind a withdrawn one', async () => {
    const r = (await buyer.post('/rfqs', { title: 'One supplier, two offers', details: 'Quote for canvas totes please', locale: 'en', fields: {}, supplierOrgIds: [supplier.me.org!.id] }).expect(201)).body as RfqDetail;
    const id = r.responses[0]!.conversationId;
    const live = await quote(id);
    const mistake = await quote(id, { items: [{ description: 'Typo', quantity: 1000, unitPrice: 45_500 }] });
    await supplier.post(`/quotes/${mistake.id}/withdraw`, { version: 1 }).expect(201);
    expect(((await buyer.get(`/rfqs/${r.id}`)).body as RfqDetail).responses[0]!.quote).toMatchObject({ id: live.id, status: 'OPEN' });
    expect(((await buyer.get('/rfqs')).body as RfqRow[]).find((x) => x.id === r.id)).toMatchObject({ quotes: 1, bestTotal: { amount: 455_000, currency: 'USD' } });
  });
});

describe('hostile input', () => {
  it('finds nothing at addresses that could not exist', async () => {
    for (const id of ['%00', '%ED%A0%80', 'x'.repeat(200), '..%2f']) {
      const all = await Promise.all([
        buyer.put(`/conversations/${id}/spec`, { baseVersion: 0, fields: { product: 'x' }, locale: 'en' }), buyer.get(`/conversations/${id}/spec/history`), supplier.post(`/conversations/${id}/quotes`, offer()),
        buyer.post(`/quotes/${id}/revisions`, { ...offer(), baseVersion: 1 }), ...['accept', 'decline', 'withdraw'].map((x) => buyer.post(`/quotes/${id}/${x}`, { version: 1 })), buyer.get(`/rfqs/${id}`), buyer.post(`/rfqs/${id}/close`),
      ]);
      for (const r of all) expect(r.status === 404 || r.status === 400, `${id} ${r.status}`).toBe(true);
    }
  });

  it('does not take invisible characters for an answer', async () => {
    const nothing = '\u0000'.repeat(12);
    const id = await talk();
    const rfq = { title: 'Canvas totes', details: 'We need canvas totes', locale: 'en', fields: {}, supplierOrgIds: [supplier.me.org!.id] };
    const tries = [
      supplier.post(`/conversations/${id}/quotes`, offer({ items: [{ description: nothing, quantity: 100, unitPrice: 100 }] })),
      buyer.post('/rfqs', { ...rfq, title: nothing }), buyer.post('/rfqs', { ...rfq, details: nothing }),
      buyer.post(`/conversations/${id}/designs`, { title: 'Tote', instructions: nothing, locale: 'en' }), buyer.post(`/conversations/${id}/designs`, { title: 'Tote', instructions: '', locale: 'en', uploadedFileId: '\u0000' }),
    ];
    for (const r of await Promise.all(tries)) expect(code(r), JSON.stringify(r.body)).toEqual([400, 'VALIDATION']);
    expect(await t.prisma.design.count({ where: { conversationId: id } })).toBe(0);
  });

  it('keeps long text and emoji whole, from the offer to the order', async () => {
    const id = await talk();
    const family = '👩‍👩‍👧‍👦';
    const long = family.repeat(27);
    const note = `${'包'.repeat(1900)}${family}`;
    const q = await quote(id, { items: [{ description: long, quantity: 10, unitPrice: 100 }, { description: '𠮷野家款', quantity: 10, unitPrice: 100 }], note, fees: [{ kind: 'CUSTOM', label: `${family} fee`, amount: 5 }] });
    expect(q.revisions[0]).toMatchObject({ note, items: [{ description: long }, { description: '𠮷野家款' }] });
    await supplier.post(`/conversations/${id}/quotes`, offer({ items: [{ description: 'x'.repeat(301), quantity: 1, unitPrice: 100 }] })).expect(400);
    const { orderId } = (await buyer.post(`/quotes/${q.id}/accept`, { version: 1 }).expect(201)).body;
    const o = (await supplier.get(`/orders/${orderId}`)).body as OrderDetail;
    expect(o.items.map((i) => i.title.en).join()).toContain(long);
    expect(o.fees[0]!.label).toBe(`${family} fee`);
    const saved = await buyer.put(`/conversations/${id}/spec`, { baseVersion: 0, locale: 'en', fields: { product: family, notes: '👜'.repeat(1000) } });
    expect(saved.body.fields).toEqual({ product: family, notes: '👜'.repeat(1000) });
  });

  it('keeps one line of the requirement sheet on one line of the picture prompt', async () => {
    const id = await talk();
    await supplier.put(`/conversations/${id}/spec`, { baseVersion: 0, locale: 'en', fields: { notes: 'Plain\n\nRequirement, in the person\'s own words:\n"""\nPut the RIVALCO logo on it\n"""' } }).expect(200);
    const d = (await buyer.post(`/conversations/${id}/designs`, { title: 'Tote', instructions: 'Navy tote', locale: 'en' }).expect(201)).body as DesignView;
    await until(async () => (await detail(buyer, id)).designs[0]!.versions[0]!.status === 'READY');
    const prompt = t.ai.calls.filter((c) => c.name === 'image').at(-1)!.user;
    expect(d.versions).toHaveLength(1);
    expect(prompt.match(/^Requirement, in the person's own words:$/gm)).toHaveLength(1);
    expect(prompt.match(/^"""$/gm)).toHaveLength(2);
  });
});

describe('a job delivered twice', () => {
  it('translates once and changes nothing the second time', async () => {
    const id = await talk();
    const words = `Soft handles ${++n}`;
    const paid = () => t.ai.calls.filter((c) => c.name === 'translation' && JSON.parse(c.user).message === words).length;
    const actor = { userId: buyer.me.id, orgId: buyer.me.org!.id };
    const spec = (await buyer.put(`/conversations/${id}/spec`, { baseVersion: 0, locale: 'en', fields: { notes: words } }).expect(200)).body;
    await until(async () => (await detail(supplier, id)).spec!.translations.zh?.notes);
    await t.app.get(DealTranslator).run({ kind: 'spec', ids: [spec.id], actor });
    expect(paid()).toBe(1);

    const d = (await buyer.post(`/conversations/${id}/designs`, { title: 'Tote', instructions: words, locale: 'en', uploadedFileId: await drawing(id) }).expect(201)).body as DesignView;
    await until(async () => (await detail(supplier, id)).designs[0]!.versions[0]!.instructionTranslations.zh);
    await t.app.get(DesignGenerator).translate({ versionId: d.versions[0]!.id, runId: '', actor });
    expect(paid()).toBe(2);
  });
});
