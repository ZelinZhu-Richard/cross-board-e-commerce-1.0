import { checkFigures, extractFigures, quoteTotals, SPEC_FIELDS, tierPrice, type ConversationDetail, type ConversationRow, type Locale, type MessagePage, type QuoteBody, type SpecFields } from '@zelo/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildDemo } from '../prisma/seed-data/build.js';
import { PHOTOS } from '../prisma/seed-data/build-catalog.js';
import { seedDemo } from '../prisma/seed.js';
import { currentStage, stageFlow } from '../src/orders/stages.js';
import { startTestApp, type TestApp, type TestUser } from './harness.js';

let t: TestApp;
let stranger: TestUser;
let firstRun: Awaited<ReturnType<typeof seedDemo>>[];
let tookMs = 0;

type Client = { get: (p: string) => request.Test; post: (p: string, body?: object) => request.Test };
async function demo(as: 'buyer' | 'supplier' | 'admin'): Promise<Client> {
  const res = await t.guest.post('/auth/demo', { as });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  const cookie = String(res.headers['set-cookie']).split(';')[0]!;
  return {
    get: (p) => request(t.url).get(`/api${p}`).set('Cookie', cookie),
    post: (p, body = {}) => request(t.url).post(`/api${p}`).set('Cookie', cookie).set('Origin', 'http://localhost:3000').send(body),
  };
}
const TABLES = ['User', 'Organization', 'SupplierProfile', 'Membership', 'Category', 'Product', 'ProductTranslation', 'ProductImage', 'ProductVariant', 'PriceTier', 'Rfq', 'Conversation', 'Message', 'MessageTranslation', 'ReadState', 'SpecRevision', 'Quote', 'QuoteRevision', 'Order', 'OrderItem', 'OrderEvent', 'Payment', 'Review', 'Notification'];
/** Row count and a fingerprint of every value, so an update is noticed as well as an insert. */
const snapshot = async () => Object.fromEntries(await Promise.all(TABLES.map(async (name) => {
  const [r] = await t.prisma.$queryRawUnsafe<{ n: number; hash: string }[]>(`SELECT count(*)::int AS n, coalesce(md5(string_agg(x::text, '|' ORDER BY x::text)), '') AS hash FROM "${name}" x`);
  return [name, r!] as const;
})));

beforeAll(async () => {
  t = await startTestApp();
  stranger = await t.user('BUYER');
  // Someone already made a "bags" category: it must be used, and not renamed.
  await t.prisma.category.create({ data: { id: 'own-bags', slug: 'bags', names: { en: 'My bags' }, sortOrder: 7 } });
  const start = Date.now();
  firstRun = await Promise.all([seedDemo(t.prisma), seedDemo(t.prisma)]);
  tookMs = Date.now() - start;
}, 60_000);
afterAll(() => t?.close());

describe('running the seed', () => {
  it('adds everything once, even when two runs start together', async () => {
    const total = (r: object) => Object.values(r).reduce((a: number, b: number) => a + b, 0);
    expect(firstRun.map(total).sort((a, b) => a - b)[0]).toBe(0);
    expect(firstRun.find((r) => total(r) > 0)).toMatchObject({ products: 46, conversations: 7, companies: 10, users: 13, requests: 1 });
    expect(tookMs).toBeLessThan(30_000);
  });

  it('changes nothing the second time', async () => {
    const before = await snapshot();
    const added = await seedDemo(t.prisma, new Date(Date.now() + 86_400_000));
    expect(Object.values(added).every((n) => n === 0)).toBe(true);
    expect(await snapshot()).toEqual(before);
  });

  it('leaves other people and their categories alone', async () => {
    expect(await t.prisma.category.findUnique({ where: { slug: 'bags' } })).toMatchObject({ id: 'own-bags', names: { en: 'My bags' }, sortOrder: 7 });
    expect(await t.prisma.category.count({ where: { parentId: 'own-bags' } })).toBe(5);
    expect(await t.prisma.organization.findUnique({ where: { id: stranger.me.org!.id } })).toMatchObject({ isDemo: false, name: stranger.me.org!.name });
    expect(await t.prisma.product.count({ where: { isDemo: false } })).toBe(0);
  });

  it('refuses to run over a real account that uses a demo email', async () => {
    // Everything happens in one transaction, so the failed run leaves nothing behind.
    await t.prisma.user.update({ where: { email: 'leo.huang@demo.zelo.test' }, data: { email: 'moved@demo.zelo.test' } });
    await t.prisma.user.create({ data: { id: 'real-person', email: 'leo.huang@demo.zelo.test', name: 'Real' } });
    await t.prisma.membership.deleteMany({ where: { userId: 'demo_user_leo' } });
    await t.prisma.readState.deleteMany({ where: { userId: 'demo_user_leo' } });
    await t.prisma.user.delete({ where: { id: 'demo_user_leo' } });
    const before = await snapshot();
    await expect(seedDemo(t.prisma)).rejects.toThrow();
    expect(await snapshot()).toEqual(before);
    await t.prisma.user.delete({ where: { id: 'real-person' } });
    expect(await seedDemo(t.prisma)).toMatchObject({ users: 1, conversations: 0 });
  });
});

describe('the dataset', () => {
  it('is valid at any time of day', () => {
    for (const time of ['00:00:20', '01:30:00', '09:15:00', '17:59:59', '23:59:40']) expect(() => buildDemo(new Date(`2027-03-01T${time}Z`))).not.toThrow();
  });

  it('shows each product photo on one product, with its photographer', async () => {
    const images = await t.prisma.productImage.findMany();
    const shots = PHOTOS.filter((p) => ['bags', 'hats', 'shirts', 'shoes'].includes(p.category));
    expect(images).toHaveLength(46);
    for (const p of shots) expect(images.filter((i) => i.url.startsWith(`${p.url}?`))).toMatchObject([{ credit: p.credit, alt: { en: p.alt_en, zh: p.alt_zh }, isAi: false }]);
    expect(images.find((i) => i.productId.endsWith('mustard-yellow-baseball-cap'))!.url).toContain('&crop=focalpoint&fp-x=0.72&fp-y=0.65&fp-z=1.8');
  });

  it('has complete listings with prices that fall as the quantity grows', async () => {
    const products = await t.prisma.product.findMany({ include: { translations: true, variants: true, priceTiers: { orderBy: { minQty: 'asc' } }, reviews: true, category: true } });
    for (const p of products) {
      expect(p.translations.map((x) => x.locale).sort(), p.slug).toEqual(['en', 'zh']);
      expect(p.variants.length, p.slug).toBeGreaterThan(0);
      expect(p.priceTiers.length, p.slug).toBeGreaterThanOrEqual(3);
      expect(p.moq, p.slug).toBe(p.priceTiers[0]!.minQty);
      expect(p.priceTiers.every((x, i) => i === 0 || x.unitPrice < p.priceTiers[i - 1]!.unitPrice), p.slug).toBe(true);
      expect(p.category.parentId, p.slug).not.toBeNull();
      const mean = p.reviews.length ? p.reviews.reduce((s, r) => s + r.rating, 0) / p.reviews.length : 0;
      expect([p.ratingAvg, p.ratingCount], p.slug).toEqual([mean, p.reviews.length]);
    }
    const share = (keep: (p: (typeof products)[number]) => boolean) => products.filter(keep).length / products.length;
    expect(share((p) => p.customizable)).toBeGreaterThan(0.4);
    expect(products.some((p) => p.retailPrice === null) && products.some((p) => p.retailPrice !== null)).toBe(true);
    const sizes = products.flatMap((p) => p.variants.map((v) => (v.options as { size?: string }).size)).filter((s) => s?.startsWith('EU'));
    expect(sizes.map((s) => Number(s!.slice(3))).every((n) => n >= 36 && n <= 45)).toBe(true);
  });

  it('never says a stock photo is the company\'s own workshop', async () => {
    const profiles = await t.prisma.supplierProfile.findMany();
    expect(profiles.map((p) => p.status).sort()).toEqual(['PENDING', 'UNVERIFIED', ...Array<string>(6).fill('VERIFIED')]);
    for (const p of profiles) {
      expect(p.galleryUrls.length).toBeGreaterThan(0);
      expect((p.about as { en: string }).en).toContain('stock photos');
      expect((p.about as { zh: string }).zh).toContain('示意图');
    }
  });

  it('numbers messages without gaps and stores what the live code would', async () => {
    const conversations = await t.prisma.conversation.findMany({ where: { isDemo: true }, include: { messages: { orderBy: { seq: 'asc' }, include: { translations: true, senderOrg: true } }, readStates: true } });
    expect(conversations).toHaveLength(7);
    for (const c of conversations) {
      expect(c.messages.map((m) => m.seq)).toEqual(c.messages.map((_, i) => i + 1));
      expect([c.lastSeq, c.lastMessageAt]).toEqual([c.messages.length, c.messages.at(-1)!.createdAt]);
      expect(c.messages.every((m, i) => m.createdAt <= new Date() && (i === 0 || m.createdAt >= c.messages[i - 1]!.createdAt))).toBe(true);
      const typed = c.messages.filter((m) => m.text);
      expect(typed.length, c.subject).toBeGreaterThanOrEqual(5);
      expect(typed.length, c.subject).toBeLessThanOrEqual(24);
      for (const m of typed) {
        const from = m.locale as Locale;
        expect(m.figures).toEqual(JSON.parse(JSON.stringify(extractFigures(m.text!, from))));
        for (const x of m.translations) {
          expect(x).toMatchObject({ status: 'DONE', model: 'demo', figureIssues: null });
          for (const said of [x.text, x.correctedText]) if (said) expect(checkFigures(m.text!, from, said, x.locale as Locale).ok, said).toBe(true);
        }
      }
      for (const r of c.readStates) {
        const own = c.messages.filter((m) => m.senderId === r.userId).at(-1)?.seq ?? 0;
        expect(r.lastReadSeq).toBeGreaterThanOrEqual(own);
        expect(r.lastReadSeq).toBeLessThanOrEqual(c.lastSeq);
      }
    }
    expect(await t.prisma.messageTranslation.count({ where: { correctedText: { not: null }, correctedBy: { not: null } } })).toBe(1);
  });

  it('keeps every quote and order total consistent', async () => {
    const revisions = await t.prisma.quoteRevision.findMany();
    for (const r of revisions) {
      const { subtotal, total } = quoteTotals({ items: r.items as unknown as QuoteBody['items'], fees: r.fees as unknown as QuoteBody['fees'], shippingCost: r.shippingCost });
      expect([r.subtotal, r.total]).toEqual([subtotal, total]);
    }
    const orders = await t.prisma.order.findMany({ include: { items: true, payments: true, events: { orderBy: { createdAt: 'asc' } }, reviews: true, quote: { include: { revisions: true } } } });
    expect(new Set(orders.map((o) => o.status))).toEqual(new Set(['AWAITING_PAYMENT', 'IN_PROGRESS', 'SHIPPED', 'DELIVERED', 'CANCELLED']));
    for (const o of orders) {
      const fees = (o.fees as { amount: number }[]).reduce((s, f) => s + f.amount, 0);
      expect(o.items.reduce((s, i) => s + i.lineTotal, 0), o.id).toBe(o.subtotal);
      expect(o.items.every((i) => i.lineTotal === i.quantity * i.unitPrice), o.id).toBe(true);
      expect(o.subtotal + fees + o.shippingCost, o.id).toBe(o.total);
      expect(o.payments.reduce((s, p) => s + p.amount, 0), o.id).toBe(o.total);
      expect(o.payments.every((p) => p.provider === 'SIMULATED' && (p.status === 'PAID') === (p.paidAt !== null)), o.id).toBe(true);
      if (o.quote) expect(o.quote.revisions.find((r) => r.id === o.quote!.acceptedRevisionId)?.total).toBe(o.total);
      const stages = o.events.map((e) => e.stage);
      if (o.status !== 'CANCELLED') {
        const flow = stageFlow(o).filter((s) => s !== 'DESIGN_APPROVED');
        expect(stages, o.id).toEqual(flow.slice(0, stages.length));
        expect(currentStage(o.events) === 'DELIVERED', o.id).toBe(o.status === 'DELIVERED');
      }
      if (o.reviews.length) expect(o.status).toBe('DELIVERED');
      expect(o.events.every((e) => e.createdAt <= new Date())).toBe(true);
    }
    expect(orders.find((o) => o.quoteId)).toMatchObject({ status: 'IN_PROGRESS' });
    expect(currentStage(orders.find((o) => o.quoteId)!.events)).toBe('PRODUCTION');
    expect(new Set((await t.prisma.review.findMany()).map((r) => r.locale))).toEqual(new Set(['en', 'zh']));
  });

  it('charges cart orders what the catalogue says', async () => {
    const items = await t.prisma.orderItem.findMany({ where: { order: { quoteId: null } }, include: { order: true, product: { include: { priceTiers: true } } } });
    for (const i of items) {
      const p = i.product!;
      const want = i.order.kind === 'SAMPLE' ? p.samplePrice : i.order.kind === 'WHOLESALE' ? tierPrice(p.priceTiers, i.quantity) : p.retailPrice;
      expect(i.unitPrice, i.id).toBe(want);
    }
  });
});

describe('through the live API', () => {
  const threadBy = (rows: ConversationRow[], subject: string) => rows.find((r) => r.subject === subject)!;

  it('opens every conversation for the demo buyer without asking the AI for anything', async () => {
    const buyer = await demo('buyer');
    const rows = (await buyer.get('/conversations')).body as ConversationRow[];
    expect(rows).toHaveLength(6);
    expect(threadBy(rows, 'Trucker caps with 3D logo')).toMatchObject({ unread: 2, stage: 'QUOTED' });
    expect(threadBy(rows, 'Canvas tote with logo, 1,500 pcs')).toMatchObject({ unread: 0, stage: 'ORDERED' });
    for (const row of rows) {
      const detail = await buyer.get(`/conversations/${row.id}`);
      expect(detail.status).toBe(200);
      expect(detail.body).toMatchObject({ isDemo: true, mySide: 'BUYER' });
      const page = (await buyer.get(`/conversations/${row.id}/messages?limit=100`)).body as MessagePage;
      expect(page.items).toHaveLength(detail.body.lastSeq);
      // Every card finds its record.
      for (const m of page.items.filter((x) => !['TEXT', 'SYSTEM'].includes(x.kind))) expect(Object.values(m.card!).every((v) => v !== null), `${row.subject} #${m.seq}`).toBe(true);
    }
    expect(t.ai.calls).toHaveLength(0);
  });

  it('tells the whole tote story: spec version 3, three offers, order in production, a corrected translation', async () => {
    const buyer = await demo('buyer');
    const { id } = threadBy((await buyer.get('/conversations')).body, 'Canvas tote with logo, 1,500 pcs');
    const d = (await buyer.get(`/conversations/${id}`)).body as ConversationDetail;
    expect(d.spec!.version).toBe(3);
    expect(d.quotes).toMatchObject([{ status: 'ACCEPTED', acceptedVersion: 3, waitingFor: null, revisions: [{ version: 3, proposedBy: 'SUPPLIER' }, { version: 2, proposedBy: 'BUYER' }, { version: 1, proposedBy: 'SUPPLIER' }] }]);
    expect(d.orders).toMatchObject([{ id: d.quotes[0]!.orderId, status: 'IN_PROGRESS', total: 447_000 }]);
    // Each field can be read in both languages, whoever wrote it.
    for (const f of SPEC_FIELDS) if (typeof d.spec!.fields[f as keyof SpecFields] === 'string' && f !== 'deliverBy') expect(d.spec!.translations.en?.[f as 'product'] ?? d.spec!.translations.zh?.[f as 'product'], f).toBeTruthy();
    const page = (await buyer.get(`/conversations/${id}/messages?limit=100`)).body as MessagePage;
    const fixed = page.items.find((m) => m.translations.en?.correctedBy)!;
    expect(fixed.translations.en).toMatchObject({ correctedBy: '黄立豪 Leo Huang' });
    expect(fixed.translations.en!.machineText).toContain('big goods');
    expect(fixed.translations.en!.text).toContain('Bulk production');
  });

  it('gives the buyer two quotes to compare on the shoe request', async () => {
    const buyer = await demo('buyer');
    const [rfq] = (await buyer.get('/rfqs')).body;
    expect(rfq).toMatchObject({ suppliers: 3, quotes: 2, closed: false });
    const detail = (await buyer.get(`/rfqs/${rfq.id}`)).body;
    expect(detail.responses.filter((r: { quote: { waitingFor: string } | null }) => r.quote?.waitingFor === 'BUYER')).toHaveLength(2);
    expect(detail.responses.every((r: { replied: boolean }) => r.replied)).toBe(true);
  });

  it('shows the demo supplier only their own conversations', async () => {
    const [supplier, buyer] = [await demo('supplier'), await demo('buyer')];
    const rows = (await supplier.get('/conversations')).body as ConversationRow[];
    expect(rows.map((r) => [r.subject, r.unread]).sort()).toEqual([['Canvas tote with logo, 1,500 pcs', 1], ['Round daypack, 500 pcs', 1]]);
    for (const r of rows) {
      expect((await supplier.get(`/conversations/${r.id}`)).body.mySide).toBe('SUPPLIER');
      expect((await supplier.get(`/conversations/${r.id}/messages`)).status).toBe(200);
    }
    const caps = threadBy((await buyer.get('/conversations')).body, 'Trucker caps with 3D logo');
    for (const path of [`/conversations/${caps.id}`, `/conversations/${caps.id}/messages`]) {
      expect((await supplier.get(path)).status).toBe(404);
      expect((await stranger.get(path)).status).toBe(404);
      expect((await t.guest.get(path)).status).toBe(401);
    }
    expect((await demo('admin')).get).toBeTypeOf('function');
  });

  it('writes the same rows as a real deal does', async () => {
    const [b, s] = [await t.user('BUYER'), await t.user('SUPPLIER')];
    const product = await t.prisma.product.create({ data: { slug: 'real-tote', orgId: s.me.org!.id, categoryId: 'own-bags', status: 'PUBLISHED', sku: 'R1', moq: 100, translations: { create: { locale: 'en', title: 'Real tote', description: 'A tote' } } } });
    let n = 0;
    const cid = () => `real-deal-${++n}`;
    const ok = async (r: request.Test) => { const res = await r; expect(res.status, JSON.stringify(res.body)).toBeLessThan(300); return res.body; };
    const { id } = await ok(b.post('/conversations', { productId: product.id, clientId: cid() }));
    await ok(b.post(`/conversations/${id}/messages`, { clientId: cid(), sampleRequest: { productId: product.id, quantity: 2, note: 'Please send 2 samples' } }));
    await ok(s.put(`/conversations/${id}/spec`, { baseVersion: 0, fields: { product: '帆布袋', quantity: 100 }, locale: 'zh' }));
    const offer = { currency: 'USD', items: [{ description: 'Tote', quantity: 100, unitPrice: 300 }], incoterm: 'FOB', leadTimeDays: 20, validUntil: new Date(Date.now() + 86_400_000).toISOString(), milestones: [{ label: 'DEPOSIT', percent: 30 }, { label: 'BALANCE', percent: 70 }], note: '含印花', specVersion: 1 };
    const quote = await ok(s.post(`/conversations/${id}/quotes`, offer));
    const { orderId } = await ok(b.post(`/quotes/${quote.id}/accept`, { version: 1 }));
    const order = await ok(b.get(`/orders/${orderId}`));
    await ok(b.post(`/orders/${orderId}/pay`, { paymentId: order.payments[0].id, idempotencyKey: 'real-deal-pay' }));
    await ok(s.post(`/orders/${orderId}/stage`, { stage: 'SAMPLE_PRODUCTION' }));

    /** Which columns are filled, what the payload holds and how the client id looks, with record ids taken out. */
    const shapes = async (conversationId: string) => {
      const rows = await t.prisma.message.findMany({ where: { conversationId }, orderBy: { seq: 'asc' } });
      return new Map(rows.map((m) => {
        const payload = m.payload as { event?: string; params?: object };
        const mask = (v: string) => v.replace(/demo_[A-Za-z0-9_-]+|c[a-z0-9]{24}/g, 'ID');
        return [`${m.kind} ${payload.event ?? ''}`.trim(), {
          sender: !!m.senderId, org: !!m.senderOrgId, text: !!m.text, ref: !!m.refId, payload: Object.keys(payload).sort(), params: Object.keys(payload.params ?? {}).sort(), key: m.clientId.startsWith('srv:') ? mask(m.clientId).replace(/stage:.*/, 'stage').replace(/:v\d+$/, ':v') : 'typed',
        }];
      }));
    };
    const live = await shapes(id);
    const seeded = await shapes('demo_conversation_tote');
    expect([...live.keys()].sort()).toEqual([...seeded.keys()].filter((k) => k !== 'TEXT').sort());
    for (const [kind, shape] of live) expect(seeded.get(kind), kind).toEqual(shape);
    const keys = (o: object) => Object.entries(o).filter(([, v]) => v !== null).map(([k]) => k).filter((k) => !['shippingAddress', 'updatedAt'].includes(k)).sort();
    const orderRow = (where: object) => t.prisma.order.findFirstOrThrow({ where });
    expect(keys(await orderRow({ conversationId: 'demo_conversation_tote' }))).toEqual(keys(await orderRow({ id: orderId })));
  });

  it('lets demo people keep working, and the next seed respects what they did', async () => {
    const buyer = await demo('buyer');
    const { id, unread } = threadBy((await buyer.get('/conversations')).body, 'Trucker caps with 3D logo');
    expect(unread).toBe(2);
    const sent = await buyer.post(`/conversations/${id}/messages`, { clientId: 'after-seed-1', text: 'Looks good, thank you' });
    expect(sent.status, JSON.stringify(sent.body)).toBe(201);
    const { quotes, lastSeq } = (await buyer.get(`/conversations/${id}`)).body as ConversationDetail;
    expect(sent.body.seq).toBe(lastSeq);
    expect((await buyer.post(`/quotes/${quotes[0]!.id}/accept`, { version: 1 })).status).toBeLessThan(300);
    await seedDemo(t.prisma);
    const after = (await buyer.get(`/conversations/${id}`)).body as ConversationDetail;
    expect(after.quotes[0]!.status).toBe('ACCEPTED');
    expect(after.orders).toHaveLength(1);
    expect(after.lastSeq).toBeGreaterThan(lastSeq);
  });
});
