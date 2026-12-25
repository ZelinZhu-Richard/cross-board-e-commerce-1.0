import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { BuyerOverview, CartView, ManagedProduct, NotificationView, OrderDetail, OrderRow, Page } from '@zelo/shared';
import { RedisService } from '../src/core/redis.js';
import { OrderTranslator } from '../src/orders/order-translator.js';
import { OrdersService } from '../src/orders/orders.service.js';
import { stageFlow } from '../src/orders/stages.js';
import { collect, startTestApp, until, type TestApp, type TestUser } from './harness.js';

let t: TestApp;
let supplier: TestUser;
let supplier2: TestUser;
let categoryId: string;
let n = 0;

const address = { recipient: 'Ana Diaz', phone: '+1 555 0100', line1: '1 Main St', city: 'Austin', region: 'TX', postalCode: '78701', country: 'US' };
const key = () => randomUUID();

type ProductOptions = { owner?: TestUser; retailPrice?: number | null; samplePrice?: number | null; readyToShip?: boolean; retailShipping?: number; currency?: string; tiers?: [number, number][]; variants?: { stock: number; priceDelta?: number }[] };
async function product(o: ProductOptions = {}) {
  n += 1;
  const p = await t.prisma.product.create({
    data: {
      slug: `p-${n}`, sku: `SKU-${n}`, orgId: (o.owner ?? supplier).me.org!.id, categoryId, status: 'PUBLISHED', currency: o.currency ?? 'USD',
      retailPrice: o.retailPrice === undefined ? 1000 : o.retailPrice, samplePrice: o.samplePrice === undefined ? 1500 : o.samplePrice, readyToShip: o.readyToShip ?? true, retailShipping: o.retailShipping ?? 500,
      translations: { create: [{ locale: 'en', title: `Tote ${n}`, description: '' }, { locale: 'zh', title: `手袋 ${n}`, description: '' }] },
      images: { create: { url: `https://images.unsplash.com/${n}.jpg` } },
      priceTiers: { create: (o.tiers ?? []).map(([minQty, unitPrice]) => ({ minQty, unitPrice })) },
      variants: { create: (o.variants ?? [{ stock: 10 }]).map((v, i) => ({ sku: `V${i}`, options: { size: `S${i}`, color: { en: 'Navy' } }, stock: v.stock, priceDelta: v.priceDelta ?? 0, sortOrder: i })) },
    },
    include: { variants: { orderBy: { sortOrder: 'asc' } } },
  });
  return { ...p, v: p.variants.map((x) => x.id) };
}
const stockOf = async (id: string) => (await t.prisma.productVariant.findUniqueOrThrow({ where: { id } })).stock;
/** Each test uses fresh companies. This file needs more than the hourly sign-up limit allows, so its own counter is reset. */
async function buyer() {
  const redis = t.app.get(RedisService);
  const counters = await redis.client.keys(redis.key('limit', 'register', '*'));
  if (counters.length) await redis.client.del(...counters);
  return t.user('BUYER');
}
async function add(u: TestUser, variantId: string, quantity = 1, isSample = false): Promise<CartView> {
  const res = await u.post('/cart', { variantId, quantity, isSample });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as CartView;
}
const cartOf = async (u: TestUser) => (await u.get('/cart')).body as CartView;
const expectedOf = (c: CartView) => c.groups.map((g) => ({ supplierOrgId: g.supplier.id, currency: g.currency, total: g.total }));
const checkout = async (u: TestUser, more: object = {}) => u.post('/checkout', { idempotencyKey: key(), address, expected: expectedOf(await cartOf(u)), ...more });
/** Buys what is given and returns the orders. */
async function buy(u: TestUser, ...lines: [string, number?, boolean?][]): Promise<OrderDetail[]> {
  for (const [v, q, s] of lines) await add(u, v, q, s);
  const res = await checkout(u);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return Promise.all((res.body.orderIds as string[]).map(async (id) => (await u.get(`/orders/${id}`)).body as OrderDetail));
}
const pay = (u: TestUser, o: OrderDetail, i = 0, idempotencyKey = key()) => u.post(`/orders/${o.id}/pay`, { paymentId: o.payments[i]!.id, idempotencyKey });
const stage = (u: TestUser, id: string, s: string, more: object = {}) => u.post(`/orders/${id}/stage`, { stage: s, ...more });
const ship = { carrier: 'DHL', trackingNumber: 'JD014600' };
const view = async (u: TestUser, id: string) => (await u.get(`/orders/${id}`)).body as OrderDetail;

/** A custom order, as accepting a quote leaves it: conversation, quote, milestones, no address yet. */
async function customOrder(b: TestUser, o: { design?: boolean; milestones?: [string, number][] } = {}) {
  n += 1;
  const conversation = await t.prisma.conversation.create({ data: { buyerOrgId: b.me.org!.id, supplierOrgId: supplier.me.org!.id, subject: `Deal ${n}` } });
  const quote = await t.prisma.quote.create({ data: { number: `Q-T${n}`, conversationId: conversation.id, status: 'ACCEPTED' } });
  const design = o.design ? await t.prisma.design.create({ data: { conversationId: conversation.id, title: 'Logo', createdById: b.me.id, versions: { create: { version: 1, instructions: 'x', locale: 'en', status: 'READY', createdById: b.me.id } } }, include: { versions: true } }) : null;
  const steps = o.milestones ?? [['DEPOSIT', 30_000], ['BEFORE_SHIPMENT', 70_000]];
  const total = steps.reduce((s, [, a]) => s + a, 0);
  const order = await t.prisma.order.create({
    data: {
      number: `O-T${n}`, kind: 'WHOLESALE', buyerOrgId: b.me.org!.id, supplierOrgId: supplier.me.org!.id, placedById: b.me.id, conversationId: conversation.id, quoteId: quote.id, designs: { create: (design?.versions ?? []).map((v) => ({ versionId: v.id })) },
      specSnapshot: { product: 'Tote' }, currency: 'USD', subtotal: total, total, items: { create: { title: { en: 'Custom tote' }, quantity: 100, unitPrice: total / 100, lineTotal: total } },
      events: { create: { stage: 'PLACED', actorId: b.me.id } }, payments: { create: steps.map(([label, amount], i) => ({ sequence: i + 1, label, amount, currency: 'USD' })) },
    },
  });
  return { order: await view(b, order.id), conversationId: conversation.id };
}
const systemLines = (conversationId: string) => t.prisma.message.findMany({ where: { conversationId, kind: 'SYSTEM' }, orderBy: { seq: 'asc' } }).then((rows) => rows.map((r) => (r.payload as { event: string; params: Record<string, unknown> })));

beforeAll(async () => {
  t = await startTestApp();
  supplier = await t.user('SUPPLIER');
  supplier2 = await t.user('SUPPLIER');
  categoryId = (await t.prisma.category.create({ data: { slug: 'bags', names: { en: 'Bags' } } })).id;
});
afterAll(() => t?.close());

describe('cart', () => {
  it('prices retail, tiers across variants, samples and variant extras', async () => {
    const b = await buyer();
    const p = await product({ tiers: [[10, 800], [50, 600]], variants: [{ stock: 100 }, { stock: 100, priceDelta: 25 }] });
    let c = await add(b, p.v[0]!, 4);
    expect(c.groups[0]!.lines[0]).toMatchObject({ unitPrice: 1000, lineTotal: 4000, priceKind: 'RETAIL', issue: null, product: { title: { en: expect.any(String), zh: expect.any(String) } } });
    expect(c.groups[0]).toMatchObject({ subtotal: 4000, shipping: 500, total: 4500, currency: 'USD', supplier: { id: supplier.me.org!.id } });
    c = await add(b, p.v[1]!, 6);
    expect(c.groups[0]!.lines.map((l) => [l.unitPrice, l.priceKind])).toEqual([[800, 'WHOLESALE'], [825, 'WHOLESALE']]);
    expect(c.groups[0]!.shipping).toBe(0);
    // A sample never counts towards a tier, and pays for its own parcel once.
    c = await add(b, p.v[1]!, 2, true);
    expect(c.groups[0]!.lines[2]).toMatchObject({ unitPrice: 1525, priceKind: 'SAMPLE', isSample: true });
    expect(c.groups[0]).toMatchObject({ subtotal: 3200 + 4950 + 3050, shipping: 500, total: 11_700 });
    expect(c.count).toBe(3);
  });

  it('charges retail shipping once per product, however many variants', async () => {
    const b = await buyer();
    const p = await product({ variants: [{ stock: 5 }, { stock: 5 }] });
    const q = await product({ retailShipping: 300 });
    await add(b, p.v[0]!); await add(b, p.v[1]!);
    expect((await add(b, q.v[0]!)).groups[0]!.shipping).toBe(800);
  });

  it('flags lines that cannot be bought', async () => {
    const b = await buyer();
    const wholesaleOnly = await product({ retailPrice: null, tiers: [[20, 700]], variants: [{ stock: 100 }] });
    const scarce = await product({ variants: [{ stock: 2 }] });
    const madeToOrder = await product({ readyToShip: false, variants: [{ stock: 0 }] });
    const gone = await product();
    await add(b, wholesaleOnly.v[0]!, 5); await add(b, scarce.v[0]!, 3); await add(b, madeToOrder.v[0]!, 3); await add(b, gone.v[0]!);
    await t.prisma.product.update({ where: { id: gone.id }, data: { status: 'BLOCKED' } });
    const lines = (await cartOf(b)).groups[0]!.lines;
    expect(lines.map((l) => l.issue)).toEqual(['BELOW_MOQ', 'OUT_OF_STOCK', null, 'UNAVAILABLE']);
    expect(lines[0]!.unitPrice).toBe(700);
  });

  it('adds up simultaneous clicks on one line', async () => {
    const b = await buyer();
    const p = await product();
    const all = await Promise.all(Array.from({ length: 5 }, () => b.post('/cart', { variantId: p.v[0], quantity: 1 })));
    expect(all.map((r) => r.status)).toEqual([201, 201, 201, 201, 201]);
    const c = await cartOf(b);
    expect(c.groups[0]!.lines).toHaveLength(1);
    expect(c.groups[0]!.lines[0]!.quantity).toBe(5);
  });

  it('changes and removes lines, only your own', async () => {
    const [b, other] = [await buyer(), await buyer()];
    const p = await product();
    const line = (await add(b, p.v[0]!)).groups[0]!.lines[0]!.id;
    expect((await b.patch(`/cart/${line}`, { quantity: 3 })).body.groups[0].lines[0].quantity).toBe(3);
    expect((await other.patch(`/cart/${line}`, { quantity: 9 })).status).toBe(404);
    await other.delete(`/cart/${line}`).expect(200);
    expect((await cartOf(b)).count).toBe(1);
    expect((await b.delete(`/cart/${line}`)).body).toEqual({ groups: [], count: 0 });
    await b.delete(`/cart/${line}`).expect(200);
  });

  it('refuses bad input, suppliers and guests', async () => {
    const b = await buyer();
    const p = await product();
    const noSample = await product({ samplePrice: null });
    const draft = await product();
    await t.prisma.product.update({ where: { id: draft.id }, data: { status: 'DRAFT' } });
    for (const quantity of [0, -1, 1.5, 10_000_001, '3', null]) expect((await b.post('/cart', { variantId: p.v[0], quantity })).status).toBe(400);
    expect((await b.post('/cart', { variantId: p.v[0], quantity: 6, isSample: true })).body.code).toBe('VALIDATION');
    await add(b, p.v[0]!, 5, true);
    expect((await b.post('/cart', { variantId: p.v[0], quantity: 1, isSample: true })).status).toBe(400);
    expect((await b.post('/cart', { variantId: noSample.v[0], quantity: 1, isSample: true })).status).toBe(400);
    expect((await b.post('/cart', { variantId: draft.v[0], quantity: 1 })).status).toBe(404);
    expect((await b.post('/cart', { variantId: 'nope', quantity: 1 })).status).toBe(404);
    expect((await supplier.post('/cart', { variantId: p.v[0], quantity: 1 })).status).toBe(403);
    expect((await supplier.get('/cart')).status).toBe(403);
    expect((await t.guest.get('/cart')).status).toBe(401);
  });
});

describe('checkout', () => {
  it('makes one order per supplier and currency, samples apart, and takes stock', async () => {
    const b = await buyer();
    const p = await product({ variants: [{ stock: 10 }] });
    const bulk = await product({ owner: supplier2, retailPrice: null, tiers: [[20, 700]], variants: [{ stock: 30 }] });
    const yuan = await product({ currency: 'CNY', readyToShip: false, variants: [{ stock: 0 }] });
    await add(b, p.v[0]!, 2); await add(b, p.v[0]!, 1, true); await add(b, bulk.v[0]!, 20); await add(b, yuan.v[0]!, 1);
    const cart = await cartOf(b);
    const res = await checkout(b, { saveAddress: true });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const orders = await Promise.all((res.body.orderIds as string[]).map((id) => view(b, id)));
    expect(orders.map((o) => [o.kind, o.currency, o.total]).sort()).toEqual([['RETAIL', 'CNY', 1500], ['RETAIL', 'USD', 2500], ['SAMPLE', 'USD', 2000], ['WHOLESALE', 'USD', 14_000]]);
    expect(orders.reduce((s, o) => s + o.total, 0)).toBe(cart.groups.reduce((s, g) => s + g.total, 0));
    for (const o of orders) {
      expect(o).toMatchObject({ status: 'AWAITING_PAYMENT', stage: 'PLACED', mySide: 'BUYER', canCancel: true, nextStage: null, shippingAddress: address, conversationId: null });
      expect(o.payments).toMatchObject([{ sequence: 1, label: 'FULL', amount: o.total, status: 'DUE', provider: 'SIMULATED' }]);
      expect(Object.keys(o.items[0]!.options).sort()).toEqual(['color', 'size']);
    }
    expect([await stockOf(p.v[0]!), await stockOf(bulk.v[0]!), await stockOf(yuan.v[0]!)]).toEqual([7, 10, 0]);
    expect((await cartOf(b)).count).toBe(0);
    expect((await b.get('/addresses')).body).toMatchObject([address]);
    const seen = (await supplier2.get('/notifications')).body as NotificationView[];
    expect(seen.find((x) => x.type === 'ORDER_PLACED')).toMatchObject({ params: { from: b.me.org!.name }, href: `/orders/${orders.find((o) => o.kind === 'WHOLESALE')!.id}` });
  });

  it('keeps the bought details when the product changes later', async () => {
    const b = await buyer();
    const p = await product();
    const [o] = await buy(b, [p.v[0]!, 1]);
    await t.prisma.product.update({ where: { id: p.id }, data: { retailPrice: 9999, translations: { updateMany: { where: {}, data: { title: 'Changed' } } } } });
    expect((await view(b, o!.id)).items[0]).toMatchObject({ unitPrice: 1000, title: { en: expect.stringMatching(/^Tote/) } });
  });

  it('returns the same orders for the same key, also when both requests race', async () => {
    const b = await buyer();
    const p = await product({ variants: [{ stock: 10 }] });
    await add(b, p.v[0]!, 2);
    const body = { idempotencyKey: key(), address, expected: expectedOf(await cartOf(b)) };
    const all = await Promise.all(Array.from({ length: 4 }, () => b.post('/checkout', body)));
    expect(all.map((r) => r.status)).toEqual([201, 201, 201, 201]);
    expect(new Set(all.map((r) => JSON.stringify(r.body.orderIds))).size).toBe(1);
    expect((await b.post('/checkout', body)).body).toEqual(all[0]!.body);
    expect(await stockOf(p.v[0]!)).toBe(8);
    expect((await b.get('/orders')).body.total).toBe(1);
    // A different key is a new purchase, and the cart is empty by now.
    expect((await b.post('/checkout', { ...body, idempotencyKey: key() })).body.code).toBe('CART_EMPTY');
  });

  it('never sells the same goods twice', async () => {
    const p = await product({ variants: [{ stock: 3 }, { stock: 3 }] });
    const buyers = await Promise.all(Array.from({ length: 6 }, buyer));
    // Half add the variants in the other order, which would deadlock without a fixed lock order.
    await Promise.all(buyers.map(async (b, i) => { for (const v of i % 2 ? [...p.v].reverse() : p.v) await add(b, v); }));
    const results = await Promise.all(buyers.map((b) => checkout(b)));
    expect(results.map((r) => r.status).sort()).toEqual([201, 201, 201, 409, 409, 409]);
    for (const r of results.filter((x) => x.status === 409)) expect(r.body.code).toBe('OUT_OF_STOCK');
    expect([await stockOf(p.v[0]!), await stockOf(p.v[1]!)]).toEqual([0, 0]);
  });

  it('rolls everything back when one line fails', async () => {
    const b = await buyer();
    const [ok, scarce] = [await product({ variants: [{ stock: 5 }] }), await product({ owner: supplier2, variants: [{ stock: 1 }] })];
    await add(b, ok.v[0]!, 2); await add(b, scarce.v[0]!, 1);
    const body = { idempotencyKey: key(), address, expected: expectedOf(await cartOf(b)) };
    await t.prisma.productVariant.update({ where: { id: scarce.v[0] }, data: { stock: 0 } });
    expect((await b.post('/checkout', body)).body.code).toBe('OUT_OF_STOCK');
    expect(await stockOf(ok.v[0]!)).toBe(5);
    expect((await cartOf(b)).count).toBe(2);
    expect((await b.get('/orders')).body.total).toBe(0);
    // The failed key was rolled back too, so the same click can be tried again.
    await t.prisma.productVariant.update({ where: { id: scarce.v[0] }, data: { stock: 1 } });
    expect((await b.post('/checkout', body)).body.orderIds).toHaveLength(2);
  });

  it('stops when a price moved, and buys only the groups agreed to', async () => {
    const b = await buyer();
    const [p, q] = [await product(), await product({ owner: supplier2 })];
    await add(b, p.v[0]!); await add(b, q.v[0]!);
    const seen = expectedOf(await cartOf(b));
    await t.prisma.product.update({ where: { id: p.id }, data: { retailPrice: 1100 } });
    expect((await checkout(b, { expected: seen })).body.code).toBe('PRICE_CHANGED');
    expect((await checkout(b, { expected: [{ ...seen[0]!, currency: 'EUR' }] })).body.code).toBe('PRICE_CHANGED');
    expect((await checkout(b, { expected: [seen[1]!] })).body.orderIds).toHaveLength(1);
    expect((await cartOf(b)).groups.map((g) => g.supplier.id)).toEqual([supplier.me.org!.id]);
  });

  it('refuses below-minimum lines, oversized totals, bad input, suppliers and guests', async () => {
    const b = await buyer();
    const low = await product({ retailPrice: null, tiers: [[20, 700]] });
    await add(b, low.v[0]!, 5);
    expect((await checkout(b)).body.code).toBe('BELOW_MOQ');
    await b.delete(`/cart/${(await cartOf(b)).groups[0]!.lines[0]!.id}`);
    const huge = await product({ readyToShip: false, retailPrice: 1_000_000 });
    await add(b, huge.v[0]!, 9_000_000);
    expect((await checkout(b)).body.code).toBe('VALIDATION');
    const expected = expectedOf(await cartOf(b));
    for (const bad of [{ expected: [] }, { address: { ...address, phone: '1' } }, { idempotencyKey: 'short' }, { expected: [{ ...expected[0], total: 1.5 }] }]) expect((await checkout(b, bad)).status).toBe(400);
    const body = { idempotencyKey: key(), address, expected };
    expect((await supplier.post('/checkout', body)).status).toBe(403);
    expect((await t.guest.post('/checkout', body)).status).toBe(401);
  });
});

describe('pictures on orders', () => {
  it('keep the AI label of the picture that was bought, whatever the product shows later', async () => {
    const b = await buyer();
    const p = await product();
    const plain = await product();
    await t.prisma.productImage.updateMany({ where: { productId: p.id }, data: { isAi: true } });
    const [o] = await buy(b, [p.v[0]!, 1]);
    const [other] = await buy(b, [plain.v[0]!, 1]);
    const url = o!.image!.url;
    expect([o!.image, o!.items[0]!.image, other!.image]).toEqual([{ url, isAi: true }, { url, isAi: true }, { url: expect.any(String), isAi: false }]);
    await t.prisma.productImage.updateMany({ where: { productId: p.id }, data: { isAi: false, url: 'https://img.example/photo.jpg' } });
    expect((await view(b, o!.id)).image).toEqual({ url, isAi: true });
    // The supplier labels the same picture afterwards: the order shows it too.
    const { id: _i, slug: _s, status: _t, updatedAt: _u, ...form } = (await supplier.get(`/manage/products/${plain.id}`)).body as ManagedProduct;
    await supplier.put(`/manage/products/${plain.id}`, { ...form, title: { en: 'Tote' }, description: { en: 'Plain' }, images: [{ url: other!.image!.url, isAi: true }] }).expect(200);
    expect((await view(b, other!.id)).image!.isAi).toBe(true);
  });

  it('label an AI design, for the two companies only', async () => {
    const b = await buyer();
    const { order: o } = await customOrder(b, { design: true });
    const file = await t.prisma.fileAsset.create({ data: { purpose: 'DESIGN', storageKey: `k-${o.id}`, name: 'v1.webp', mime: 'image/webp', size: 1, isAi: true, uploaderId: b.me.id, orgId: b.me.org!.id } });
    await t.prisma.designVersion.updateMany({ where: { orders: { some: { orderId: o.id } } }, data: { fileId: file.id } });
    expect((await view(b, o.id)).designs).toMatchObject([{ title: 'Logo', version: 1, image: { url: `/api/files/${file.id}`, isAi: true } }]);
  });
});

describe('payment', () => {
  it('pays once, whatever the clicks and keys, and starts the order', async () => {
    const b = await buyer();
    const [o] = await buy(b, [(await product()).v[0]!, 1]);
    const same = key();
    const all = await Promise.all([pay(b, o!, 0, same), pay(b, o!, 0, same), pay(b, o!), pay(b, o!)]);
    expect(all.map((r) => r.status)).toEqual([201, 201, 201, 201]);
    const done = await view(b, o!.id);
    expect(done).toMatchObject({ status: 'IN_PROGRESS', stage: 'PAID', payments: [{ status: 'PAID', provider: 'SIMULATED', paidAt: expect.any(String) }] });
    expect(done.events.map((e) => e.stage)).toEqual(['PLACED', 'PAID']);
    expect(done.events[1]!.actorName).toBe(b.me.name);
    const told = ((await supplier.get('/notifications')).body as NotificationView[]).filter((x) => x.type === 'PAYMENT_MADE' && x.href === `/orders/${o!.id}`);
    expect(told).toHaveLength(1);
    expect((await view(supplier, o!.id)).nextStage).toBe('PACKING');
  });

  it('is for the buyer company only, and the payment must belong to the order', async () => {
    const [b, stranger] = [await buyer(), await buyer()];
    const p = await product();
    const [one] = await buy(b, [p.v[0]!, 1]);
    const [two] = await buy(b, [p.v[0]!, 1]);
    expect((await pay(supplier, one!)).status).toBe(403);
    expect((await pay(stranger, one!)).status).toBe(404);
    expect((await pay(supplier2, one!)).status).toBe(404);
    expect((await b.post(`/orders/${one!.id}/pay`, { paymentId: two!.payments[0]!.id, idempotencyKey: key() })).status).toBe(404);
    expect((await b.post(`/orders/${one!.id}/pay`, { paymentId: one!.payments[0]!.id })).status).toBe(400);
    expect((await t.guest.post(`/orders/${one!.id}/pay`, {})).status).toBe(401);
    // The same key on two orders is fine: each order keeps its own.
    const shared = key();
    expect((await pay(b, one!, 0, shared)).status).toBe(201);
    expect((await pay(b, two!, 0, shared)).status).toBe(201);
  });

  it('takes milestones in turn and tells the conversation', async () => {
    const b = await buyer();
    const { order, conversationId } = await customOrder(b);
    const s = await supplier.socket();
    const changes = collect(s, 'conversation:changed');
    expect((await pay(b, order, 1)).body.code).toBe('ORDER_STATE');
    const k = key();
    await pay(b, order, 0, k).expect(201);
    expect((await pay(b, order, 1, k)).body.code).toBe('CONFLICT');
    await pay(b, order, 1).expect(201);
    await until(() => changes.some((c) => c.conversationId === conversationId));
    const done = await view(b, order.id);
    expect(done.payments.map((p) => p.status)).toEqual(['PAID', 'PAID']);
    expect(done.events.map((e) => e.stage)).toEqual(['PLACED', 'PAID']);
    expect(await systemLines(conversationId)).toMatchObject([{ event: 'PAYMENT_MADE', params: { number: order.number, label: 'DEPOSIT', amount: 30_000, currency: 'USD' } }, { event: 'PAYMENT_MADE', params: { label: 'BEFORE_SHIPMENT' } }]);
    s.disconnect();
  });
});

describe('stages', () => {
  it('uses the short path for wholesale bought from the cart', async () => {
    expect(stageFlow({ kind: 'WHOLESALE', quoteId: null })).toEqual(['PLACED', 'PAID', 'PACKING', 'SHIPPED', 'DELIVERED']);
    expect(stageFlow({ kind: 'WHOLESALE', quoteId: 'q' })).toContain('SAMPLE_APPROVED');
    const b = await buyer();
    const p = await product({ tiers: [[10, 800]], variants: [{ stock: 20 }] });
    const [o] = await buy(b, [p.v[0]!, 12]);
    expect((await stage(supplier, o!.id, 'PACKING')).body.code).toBe('ORDER_STATE');
    await pay(b, o!).expect(201);
    expect((await stage(b, o!.id, 'PACKING')).status).toBe(403);
    expect((await stage(supplier, o!.id, 'SHIPPED', ship)).body.code).toBe('ORDER_STATE');
    await stage(supplier, o!.id, 'PACKING').expect(201);
    expect((await stage(supplier, o!.id, 'SHIPPED', { carrier: 'DHL' })).body).toMatchObject({ code: 'VALIDATION', fields: { trackingNumber: 'Required' } });
    expect((await stage(supplier, o!.id, 'SHIPPED', ship)).body).toMatchObject({ status: 'SHIPPED', stage: 'SHIPPED', ...ship, canCancel: false });
    expect((await view(b, o!.id)).nextStage).toBe('DELIVERED');
    expect((await stage(supplier, o!.id, 'DELIVERED')).status).toBe(403);
    // Two clicks: one delivery, counted once.
    expect((await Promise.all([stage(b, o!.id, 'DELIVERED'), stage(b, o!.id, 'DELIVERED')])).map((r) => r.status).sort()).toEqual([201, 409]);
    expect((await t.prisma.product.findUniqueOrThrow({ where: { id: p.id } })).soldCount).toBe(12);
    expect(await view(b, o!.id)).toMatchObject({ status: 'DELIVERED', nextStage: null });
  });

  it('walks a custom order through every step, with each side doing its own', async () => {
    const b = await buyer();
    const { order: o, conversationId } = await customOrder(b, { design: true });
    await pay(b, o).expect(201);
    // A design is attached, so it cannot be skipped, with or without a note.
    expect((await stage(supplier, o.id, 'PRODUCTION', { note: 'No sample needed' })).body.code).toBe('ORDER_STATE');
    expect((await stage(supplier, o.id, 'DESIGN_APPROVED')).status).toBe(403);
    expect((await stage(b, o.id, 'DESIGN_APPROVED')).body.stage).toBe('DESIGN_APPROVED');
    await stage(supplier, o.id, 'SAMPLE_PRODUCTION').expect(201);
    // Once a sample exists, only the buyer's approval leads to production.
    expect((await stage(supplier, o.id, 'PRODUCTION', { note: 'Skip it' })).body.code).toBe('ORDER_STATE');
    expect((await view(b, o.id)).nextStage).toBe('SAMPLE_APPROVED');
    await stage(b, o.id, 'SAMPLE_APPROVED', { note: 'Good stitching' }).expect(201);
    const twice = await Promise.all([stage(supplier, o.id, 'PRODUCTION'), stage(supplier, o.id, 'PRODUCTION')]);
    expect(twice.map((r) => r.status).sort()).toEqual([201, 409]);
    await stage(supplier, o.id, 'INSPECTION').expect(201);
    await stage(supplier, o.id, 'PACKING').expect(201);
    expect((await stage(supplier, o.id, 'SHIPPED', ship)).body).toMatchObject({ code: 'ORDER_STATE', message: expect.stringContaining('payment') });
    await pay(b, o, 1).expect(201);
    expect((await stage(supplier, o.id, 'SHIPPED', ship)).body).toMatchObject({ code: 'ORDER_STATE', message: expect.stringContaining('address') });
    expect((await supplier.post(`/orders/${o.id}/address`, { address })).status).toBe(403);
    expect((await b.post(`/orders/${o.id}/address`, { address: { ...address, isDefault: true, label: 'Home' } })).body.shippingAddress).toEqual(address);
    await stage(supplier, o.id, 'SHIPPED', ship).expect(201);
    expect((await b.post(`/orders/${o.id}/address`, { address })).body.code).toBe('ORDER_STATE');
    await stage(b, o.id, 'DELIVERED').expect(201);
    const lines = await systemLines(conversationId);
    expect(lines.filter((l) => l.event === 'ORDER_STAGE').map((l) => l.params.stage)).toEqual(['DESIGN_APPROVED', 'SAMPLE_PRODUCTION', 'SAMPLE_APPROVED', 'PRODUCTION', 'INSPECTION', 'PACKING', 'SHIPPED', 'DELIVERED']);
    expect(await view(b, o.id)).toMatchObject({ conversationId, quoteNumber: expect.any(String), spec: { product: 'Tote' }, events: expect.arrayContaining([expect.objectContaining({ stage: 'SAMPLE_APPROVED', note: 'Good stitching' })]) });
  });

  it('lets the supplier skip the sample with a note when there is no design', async () => {
    const b = await buyer();
    const { order: o } = await customOrder(b);
    await pay(b, o).expect(201);
    expect((await view(supplier, o.id)).nextStage).toBe('SAMPLE_PRODUCTION');
    expect((await stage(supplier, o.id, 'PRODUCTION')).body.code).toBe('ORDER_STATE');
    expect((await stage(supplier, o.id, 'PRODUCTION', { note: 'Repeat of last year, no sample' })).body.stage).toBe('PRODUCTION');
  });

  it('refuses stages nobody sets by hand, made-up ones, and outsiders', async () => {
    const b = await buyer();
    const [o] = await buy(b, [(await product()).v[0]!, 1]);
    for (const s of ['PAID', 'CANCELLED', 'REFUNDED', 'PLACED']) expect((await stage(b, o!.id, s)).body.code).toBe('ORDER_STATE');
    expect((await stage(b, o!.id, 'TELEPORTED')).status).toBe(400);
    expect((await stage(supplier2, o!.id, 'PACKING')).status).toBe(404);
    expect((await stage(b, 'missing', 'DELIVERED')).status).toBe(404);
    expect((await t.guest.post(`/orders/${o!.id}/stage`, { stage: 'PACKING' })).status).toBe(401);
  });
});

describe('whose turn it is', () => {
  const next = async (u: TestUser, id: string) => (((await u.get(`/orders?side=${u === supplier ? 'selling' : 'buying'}`)).body as Page<OrderRow>).items.find((x) => x.id === id))!;

  it('is in the list, the same as in the order, for both sides', async () => {
    const b = await buyer();
    const { order: o } = await customOrder(b, { milestones: [['DEPOSIT', 300], ['BEFORE_SHIPMENT', 700]] });
    const see = async (expected: object | null) => {
      for (const u of [b, supplier]) {
        const row = await next(u, o.id);
        expect(row.next).toEqual(expected && expect.objectContaining(expected));
        expect(row).toMatchObject((({ next: n, steps }) => ({ next: n, steps }))(await view(u, o.id)));
      }
    };
    await see({ kind: 'PAY', when: 'FIRST', payment: expect.objectContaining({ label: 'DEPOSIT', amount: 300 }) });
    await pay(b, o).expect(201);
    await see({ kind: 'STAGE', side: 'SUPPLIER', stage: 'SAMPLE_PRODUCTION' });
    await stage(supplier, o.id, 'SAMPLE_PRODUCTION').expect(201);
    await see({ kind: 'STAGE', side: 'BUYER', stage: 'SAMPLE_APPROVED' });
    await stage(b, o.id, 'SAMPLE_APPROVED').expect(201);
    for (const s of ['PRODUCTION', 'INSPECTION', 'PACKING']) await stage(supplier, o.id, s).expect(201);
    await see({ kind: 'PAY', when: 'BEFORE_SHIPPING', payment: expect.objectContaining({ amount: 700 }) });
    await pay(b, o, 1).expect(201);
    await see({ kind: 'ADDRESS', side: 'BUYER' });
    await b.post(`/orders/${o.id}/address`, { address }).expect(201);
    await see({ kind: 'STAGE', side: 'SUPPLIER', stage: 'SHIPPED' });
    expect((await next(b, o.id)).steps).toEqual({ done: 7, total: 9 });
    expect((await b.get('/buying/overview')).body.activeOrders[0]).toMatchObject({ id: o.id, next: { stage: 'SHIPPED' } });
    await stage(supplier, o.id, 'SHIPPED', ship).expect(201);
    await stage(b, o.id, 'DELIVERED').expect(201);
    await see(null);
  });
});

describe('live updates', () => {
  it('reach colleagues without a notification, and the other company with one', async () => {
    const b = await buyer();
    const mate = await t.user('BUYER', { inviteToken: (await b.post('/team/invites', { role: 'AGENT' })).body.token });
    const outsider = await buyer();
    const [mine, theirs, none] = await Promise.all([mate, supplier, outsider].map(async (u) => collect(await u.socket(), 'order:changed')));
    // Bought from the cart, so there is no conversation to carry the news.
    const [o] = await buy(b, [(await product()).v[0]!, 1]);
    await until(() => mine!.length === 1 && theirs!.length === 1);
    await pay(b, o!).expect(201);
    await until(() => mine!.length === 2 && theirs!.length === 2);
    expect(mine![1]).toEqual({ orderId: o!.id });
    const notices = async (u: TestUser) => ((await u.get('/notifications')).body as NotificationView[]).filter((x) => x.href === `/orders/${o!.id}`).map((x) => x.type);
    expect(await notices(mate)).toEqual([]);
    expect(await notices(supplier)).toContain('PAYMENT_MADE');
    expect(none).toEqual([]);
  });
});

describe('notes in the other language', () => {
  const eventOf = async (u: TestUser, id: string, s: string) => (await view(u, id)).events.find((e) => e.stage === s)!;
  const paid = async () => { const b = await buyer(); const [o] = await buy(b, [(await product()).v[0]!, 1]); await pay(b, o!).expect(201); return { b, o: o! }; };

  it('are translated beside the original, at the writer’s cost', async () => {
    const { b, o } = await paid();
    const live = collect(await b.socket(), 'order:changed');
    await stage(supplier, o.id, 'PACKING', { note: '已装 3 箱，周五发货' }).expect(201);
    const e = await until(async () => { const x = await eventOf(b, o.id, 'PACKING'); return x.noteTranslations.en && x; });
    expect(e).toMatchObject({ note: '已装 3 箱，周五发货', noteLocale: 'zh', noteTranslations: { en: { text: '[translated] 已装 3 箱，周五发货', issues: null } } });
    // Once for the step, once for the translation.
    await until(() => live.length >= 2);
    expect(await t.prisma.aiUsage.count({ where: { orgId: b.me.org!.id } })).toBe(0);
    expect(await t.prisma.aiUsage.count({ where: { orgId: supplier.me.org!.id } })).toBeGreaterThan(0);
  });

  it('cover the reason of a cancellation, and show a figure that does not match', async () => {
    const { b, o } = await paid();
    await b.post(`/orders/${o.id}/cancel`, { reason: 'AI-WRONG-NUMBER we only need 12 pieces' }).expect(201);
    const e = await until(async () => { const x = await eventOf(supplier, o.id, 'CANCELLED'); return x.noteTranslations.zh && x; });
    expect(e.note).toBe('AI-WRONG-NUMBER we only need 12 pieces');
    expect(e.noteTranslations.zh!.issues!.missing.map((f) => f.raw)).toEqual(['12']);
    expect((await view(supplier, o.id)).cancelReason).toBe(e.note);
  });

  it('are not sent to AI when there is nothing to translate, and keep the original when AI is down', async () => {
    const { b, o } = await paid();
    await stage(supplier, o.id, 'PACKING', { note: '#4471' }).expect(201);
    await stage(supplier, o.id, 'SHIPPED', { ...ship, note: 'AI-DOWN 已发货' }).expect(201);
    await until(() => t.ai.calls.some((c) => c.user.includes('AI-DOWN 已发货')));
    expect(await eventOf(b, o.id, 'PACKING')).toMatchObject({ note: '#4471', noteLocale: null, noteTranslations: {} });
    expect(await eventOf(b, o.id, 'SHIPPED')).toMatchObject({ note: 'AI-DOWN 已发货', noteTranslations: {} });
    expect(t.ai.calls.some((c) => c.user.includes('#4471'))).toBe(false);
  });

  it('are picked up after a restart, once', async () => {
    const { b, o } = await paid();
    const add = (s: 'PACKING' | 'SHIPPED', note: string, createdAt = new Date()) => t.prisma.orderEvent.create({ data: { orderId: o.id, stage: s, note, noteLocale: 'zh', noteOrgId: supplier.me.org!.id, actorId: supplier.me.id, createdAt } });
    await add('PACKING', '重启前写的备注'); await add('SHIPPED', '很久以前的备注', new Date(Date.now() - 3 * 86_400_000));
    const translator = t.app.get(OrderTranslator);
    await translator.onApplicationBootstrap();
    await until(async () => (await eventOf(b, o.id, 'PACKING')).noteTranslations.en);
    await translator.run({ orderId: o.id, stage: 'PACKING' });
    expect(t.ai.calls.filter((c) => c.user.includes('重启前写的备注'))).toHaveLength(1);
    expect((await eventOf(b, o.id, 'SHIPPED')).noteTranslations).toEqual({});
  });
});

describe('cancelling', () => {
  const cancel = (u: TestUser, id: string, reason = 'Changed plans') => u.post(`/orders/${id}/cancel`, { reason });

  it('gives back stock once and refunds what was paid', async () => {
    const b = await buyer();
    const p = await product({ variants: [{ stock: 10 }] });
    const [o] = await buy(b, [p.v[0]!, 4]);
    await pay(b, o!).expect(201);
    // The listing changed since; what was taken still comes back.
    await t.prisma.product.update({ where: { id: p.id }, data: { readyToShip: false } });
    expect((await Promise.all([cancel(b, o!.id), cancel(supplier, o!.id)])).map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await stockOf(p.v[0]!)).toBe(10);
    expect(await view(b, o!.id)).toMatchObject({ status: 'CANCELLED', stage: 'REFUNDED', cancelReason: 'Changed plans', canCancel: false, payments: [{ status: 'REFUNDED' }], events: [{ stage: 'PLACED' }, { stage: 'PAID' }, { stage: 'CANCELLED', note: 'Changed plans' }, { stage: 'REFUNDED' }] });
    expect((await pay(b, o!)).body.code).toBe('ORDER_STATE');
  });

  it('closes a cart order nobody paid in time, once, and puts the goods back on sale', async () => {
    const b = await buyer();
    const p = await product({ variants: [{ stock: 10 }] });
    const [late] = await buy(b, [p.v[0]!, 4]);
    const [paid] = await buy(b, [p.v[0]!, 1]);
    const [fresh] = await buy(b, [p.v[0]!, 2]);
    const { order: quoted } = await customOrder(b);
    await pay(b, paid!).expect(201);
    // A few pieces are held for two hours.
    expect(Date.parse(late!.payBy!) - Date.parse(late!.createdAt)).toBeLessThan(2 * 3_600_000 + 1000);
    expect(Date.parse(late!.payBy!) - Date.parse(late!.createdAt)).toBeGreaterThan(2 * 3_600_000 - 5000);
    expect((await view(b, paid!.id)).payBy).toBeNull();
    await t.prisma.order.updateMany({ where: { id: { in: [late!.id, paid!.id] } }, data: { payBy: new Date(Date.now() - 1000) } });
    const orders = t.app.get(OrdersService);
    // Two servers sweep at the same time, and the buyer tries to pay in that moment.
    const [x, y] = await Promise.all([orders.releaseUnpaid(), orders.releaseUnpaid()]);
    expect(x + y).toBe(1);
    expect(await view(b, late!.id)).toMatchObject({ status: 'CANCELLED', cancelReason: null, cancelledUnpaid: true, payBy: null, payments: [{ status: 'VOID' }] });
    expect((await pay(b, late!)).body.code).toBe('ORDER_STATE');
    expect(await stockOf(p.v[0]!)).toBe(7);
    expect([(await view(b, paid!.id)).status, (await view(b, fresh!.id)).status, (await view(b, quoted.id)).status]).toEqual(['IN_PROGRESS', 'AWAITING_PAYMENT', 'AWAITING_PAYMENT']);
    for (const who of [b, supplier]) expect(((await who.get('/notifications')).body as NotificationView[]).some((m) => m.type === 'ORDER_UPDATED' && m.href === `/orders/${late!.id}` && m.params.stage === 'CANCELLED')).toBe(true);
  });

  it('never shows a person\'s cancellation as one by the platform, whatever they write', async () => {
    const b = await buyer();
    const [o] = await buy(b, [(await product()).v[0]!, 1]);
    await cancel(supplier, o!.id, 'UNPAID').expect(201);
    expect(await view(b, o!.id)).toMatchObject({ cancelReason: 'UNPAID', cancelledUnpaid: false });
  });

  it('leaves made-to-order stock alone', async () => {
    const b = await buyer();
    const p = await product({ readyToShip: false, variants: [{ stock: 3 }] });
    const [o] = await buy(b, [p.v[0]!, 2]);
    expect((await cancel(b, o!.id)).body).toMatchObject({ stage: 'CANCELLED', payments: [{ status: 'VOID' }] });
    expect(await stockOf(p.v[0]!)).toBe(3);
  });

  it('settles a race between paying and cancelling one way or the other', async () => {
    const b = await buyer();
    const [o] = await buy(b, [(await product()).v[0]!, 1]);
    await Promise.all([pay(b, o!), cancel(supplier, o!.id)]);
    const end = await view(b, o!.id);
    expect(end.status).toBe('CANCELLED');
    expect(['REFUNDED', 'VOID']).toContain(end.payments[0]!.status);
  });

  it('closes once work has started, and tells the conversation when it happens', async () => {
    const b = await buyer();
    const [o] = await buy(b, [(await product()).v[0]!, 1]);
    await pay(b, o!); await stage(supplier, o!.id, 'PACKING').expect(201);
    expect((await cancel(b, o!.id)).body.code).toBe('ORDER_STATE');
    const { order, conversationId } = await customOrder(b);
    await pay(b, order).expect(201);
    expect((await cancel(supplier, order.id, 'No fabric')).body.payments.map((p: { status: string }) => p.status)).toEqual(['REFUNDED', 'VOID']);
    expect((await systemLines(conversationId)).at(-1)).toMatchObject({ event: 'ORDER_CANCELLED', params: { reason: 'No fabric' } });
    expect((await cancel(await buyer(), o!.id)).status).toBe(404);
    expect((await cancel(b, o!.id, 'x')).status).toBe(400);
    expect((await t.guest.post(`/orders/${o!.id}/cancel`, { reason: 'because' })).status).toBe(401);
  });
});

describe('reading and reordering', () => {
  it('lists by side and status, in pages, to the right companies only', async () => {
    const [b, stranger] = [await buyer(), await buyer()];
    const p = await product({ variants: [{ stock: 500 }] });
    const org = { buyerOrgId: b.me.org!.id, supplierOrgId: supplier.me.org!.id, placedById: b.me.id, currency: 'USD', subtotal: 1, total: 1 };
    await t.prisma.order.createMany({ data: Array.from({ length: 22 }, (_, i) => ({ ...org, number: `O-L${i}`, kind: 'RETAIL' as const, status: 'DELIVERED' as const })) });
    const [o] = await buy(b, [p.v[0]!, 1]);
    const page1 = (await b.get('/orders')).body as Page<OrderRow>;
    expect(page1).toMatchObject({ total: 23, page: 1, pageSize: 20 });
    expect(page1.items).toHaveLength(20);
    expect(page1.items[0]).toMatchObject({ id: o!.id, itemCount: 1, image: { url: expect.stringContaining('https://'), isAi: false }, buyer: { id: b.me.org!.id, isDemo: false }, next: { kind: 'PAY', side: 'BUYER', when: 'FIRST', payment: { status: 'DUE', amount: o!.total } }, steps: { done: 1, total: 5 } });
    expect((await b.get('/orders?page=2')).body.items).toHaveLength(3);
    expect((await b.get('/orders?status=AWAITING_PAYMENT')).body.items.map((x: OrderRow) => x.id)).toEqual([o!.id]);
    expect((await b.get('/orders?side=selling')).body.total).toBe(0);
    expect(((await supplier.get('/orders?side=selling')).body as Page<OrderRow>).items.some((x) => x.id === o!.id)).toBe(true);
    expect((await stranger.get('/orders')).body.total).toBe(0);
    expect((await stranger.get(`/orders/${o!.id}`)).status).toBe(404);
    expect((await supplier.get(`/orders/${o!.id}`)).body.mySide).toBe('SUPPLIER');
    expect((await b.get('/orders?status=LOST')).status).toBe(400);
    expect((await b.get('/orders?page=0')).status).toBe(400);
    expect((await t.guest.get('/orders')).status).toBe(401);
  });

  it('lets an administrator read any order but change none', async () => {
    const b = await buyer();
    const { order } = await customOrder(b);
    const admin = await buyer();
    await t.prisma.user.update({ where: { id: admin.me.id }, data: { platformRole: 'ADMIN' } });
    expect(await view(admin, order.id)).toMatchObject({ mySide: 'ADMIN', nextStage: null, canCancel: false, conversationId: null, spec: null });
    expect((await pay(admin, order)).status).toBe(403);
    expect((await admin.post(`/orders/${order.id}/cancel`, { reason: 'because' })).status).toBe(403);
  });

  it('puts an earlier order back in the cart once, skipping what is gone', async () => {
    const [b, stranger] = [await buyer(), await buyer()];
    const [p, gone] = [await product(), await product()];
    const [o] = await buy(b, [p.v[0]!, 2], [gone.v[0]!, 1]);
    await t.prisma.product.update({ where: { id: gone.id }, data: { status: 'ARCHIVED' } });
    const both = await Promise.all([b.post(`/orders/${o!.id}/reorder`), b.post(`/orders/${o!.id}/reorder`)]);
    expect(both.map((r) => r.status)).toEqual([201, 201]);
    expect((await cartOf(b)).groups[0]!.lines.map((l) => [l.variant.id, l.quantity])).toEqual([[p.v[0], 2]]);
    expect((await supplier.post(`/orders/${o!.id}/reorder`)).status).toBe(403);
    expect((await stranger.post(`/orders/${o!.id}/reorder`)).status).toBe(404);
    expect((await b.post(`/orders/${(await customOrder(b)).order.id}/reorder`)).body.code).toBe('ORDER_STATE');
    await t.prisma.product.update({ where: { id: p.id }, data: { status: 'ARCHIVED' } });
    expect((await b.post(`/orders/${o!.id}/reorder`)).body.code).toBe('OUT_OF_STOCK');
  });

  it('sums up buying: spend without refunds, open quotes, counts', async () => {
    const b = await buyer();
    const [o] = await buy(b, [(await product()).v[0]!, 1]);
    await pay(b, o!).expect(201);
    const [yuan] = await buy(b, [(await product({ currency: 'CNY', retailPrice: 7100, retailShipping: 0 })).v[0]!, 1]);
    await pay(b, yuan!).expect(201);
    const [refunded] = await buy(b, [(await product()).v[0]!, 1]);
    await pay(b, refunded!); await b.post(`/orders/${refunded!.id}/cancel`, { reason: 'Changed plans' }).expect(201);
    const c = await t.prisma.conversation.create({ data: { buyerOrgId: b.me.org!.id, supplierOrgId: supplier.me.org!.id, subject: 'Quote' } });
    const revision = (validUntil: Date) => ({ create: { version: 1, proposedByOrgId: supplier.me.org!.id, createdById: supplier.me.id, currency: 'USD', items: [], leadTimeDays: 10, validUntil, milestones: [], subtotal: 500, total: 500 } });
    await t.prisma.quote.create({ data: { number: 'Q-OPEN', conversationId: c.id, revisions: revision(new Date(Date.now() + 86_400_000)) } });
    await t.prisma.quote.create({ data: { number: 'Q-OLD', conversationId: c.id, revisions: revision(new Date(Date.now() - 86_400_000)) } });
    const res = (await b.get('/buying/overview')).body as BuyerOverview;
    expect(res).toMatchObject({ currency: 'USD', spend30d: 1500 + 1000, conversations: 1, openRfqs: 0, designs: 0 });
    expect(res.monthly).toHaveLength(6);
    expect(res.monthly.at(-1)).toEqual({ month: new Date().toISOString().slice(0, 7), spend: 2500 });
    expect(res.activeOrders.map((x) => x.id).sort()).toEqual([o!.id, yuan!.id].sort());
    expect(res.openQuotes).toMatchObject([{ number: 'Q-OPEN', total: 500, waitingFor: 'BUYER', supplierName: supplier.me.org!.name }]);
    expect((await supplier.get('/buying/overview')).status).toBe(403);
    expect((await t.guest.get('/buying/overview')).status).toBe(401);
  });
});
