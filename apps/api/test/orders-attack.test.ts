import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CartView, ManagedProduct, OrderDetail, ProductInput } from '@zelo/shared';
import { RedisService } from '../src/core/redis.js';
import { startTestApp, type TestApp, type TestUser } from './harness.js';

let t: TestApp;
let supplier: TestUser;
let rival: TestUser;
let categoryId: string;
let n = 0;
const address = { recipient: 'Ana Diaz', phone: '+1 555 0100', line1: '1 Main St', city: 'Austin', region: 'TX', postalCode: '78701', country: 'US' };
const ship = { stage: 'SHIPPED', carrier: 'DHL', trackingNumber: 'JD014600' };

const input = (over: Partial<ProductInput> = {}): ProductInput => ({
  categoryId, sku: `X-${++n}`, title: { en: 'Canvas tote' }, description: { en: 'Strong' }, currency: 'USD', retailPrice: 1000, samplePrice: null, moq: 1, priceTiers: [], leadTimeMinDays: 1, leadTimeMaxDays: 9, readyToShip: true, customizable: false,
  weightGrams: null, retailShipping: 0, specs: [], tags: [], images: [{ url: 'https://images.unsplash.com/a.jpg' }], variants: [{ sku: 'A', options: {}, priceDelta: 0, stock: 10 }], ...over,
});
/** Made and published through the API, so every product here is one a supplier can really have. */
async function product(over: Partial<ProductInput> = {}, who = supplier): Promise<ManagedProduct & { v: string[] }> {
  const made = await who.post('/manage/products', input(over));
  expect(made.status, JSON.stringify(made.body)).toBe(201);
  const p = (await who.post(`/manage/products/${made.body.id}/status`, { status: 'PUBLISHED' })).body as ManagedProduct;
  return { ...p, v: p.variants.map((v) => v.id!) };
}
const form = ({ id: _i, slug: _s, status: _t, updatedAt: _u, ...rest }: ManagedProduct): ProductInput => { const { v: _v, ...f } = rest as typeof rest & { v?: string[] }; return f; };
async function buyer(type: 'BUYER' | 'SUPPLIER' = 'BUYER') {
  const redis = t.app.get(RedisService);
  const counters = await redis.client.keys(redis.key('limit', 'register', '*'));
  if (counters.length) await redis.client.del(...counters);
  return t.user(type);
}
const buyers = async (count: number) => { const list: TestUser[] = []; for (let i = 0; i < count; i++) list.push(await buyer()); return list; };
const stockOf = async (id: string) => (await t.prisma.productVariant.findUniqueOrThrow({ where: { id } })).stock;
const cartOf = async (u: TestUser) => (await u.get('/cart')).body as CartView;
const bodyFor = async (u: TestUser) => ({ idempotencyKey: randomUUID(), address, expected: (await cartOf(u)).groups.map((g) => ({ supplierOrgId: g.supplier.id, currency: g.currency, total: g.total })) });
const add = (u: TestUser, variantId: string, quantity = 1, isSample = false) => u.post('/cart', { variantId, quantity, isSample }).expect(201);
async function buy(u: TestUser, ...lines: [string, number][]): Promise<OrderDetail> {
  for (const [v, q] of lines) await add(u, v, q);
  const res = await u.post('/checkout', await bodyFor(u));
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return (await u.get(`/orders/${res.body.orderIds[0]}`)).body as OrderDetail;
}
const pay = (u: TestUser, o: OrderDetail) => u.post(`/orders/${o.id}/pay`, { paymentId: o.payments[0]!.id, idempotencyKey: randomUUID() });
const cancel = (u: TestUser, id: string) => u.post(`/orders/${id}/cancel`, { reason: 'Changed plans' });
const count = (list: { status: number }[]) => list.reduce<Record<number, number>>((m, r) => ({ ...m, [r.status]: (m[r.status] ?? 0) + 1 }), {});

beforeAll(async () => {
  t = await startTestApp();
  supplier = await t.user('SUPPLIER');
  rival = await t.user('SUPPLIER');
  categoryId = (await t.prisma.category.create({ data: { slug: 'bags', names: { en: 'Bags', zh: '箱包' } } })).id;
});
afterAll(() => t?.close());

describe('overselling', () => {
  it('sells the last unit once to twenty buyers at the same moment', async () => {
    const p = await product({ variants: [{ sku: 'A', options: {}, priceDelta: 0, stock: 1 }] });
    const crowd = await buyers(20);
    const bodies = await Promise.all(crowd.map(async (b) => { await add(b, p.v[0]!); return bodyFor(b); }));
    const res = await Promise.all(crowd.map((b, i) => b.post('/checkout', bodies[i])));
    expect(count(res)).toEqual({ 201: 1, 409: 19 });
    expect(res.filter((r) => r.status === 409).every((r) => r.body.code === 'OUT_OF_STOCK')).toBe(true);
    expect(await stockOf(p.v[0]!)).toBe(0);
    expect(await t.prisma.orderItem.count({ where: { variantId: p.v[0] } })).toBe(1);
  }, 60_000);

  it('buys one cart once, whatever the keys', async () => {
    const p = await product();
    const b = await buyer();
    await add(b, p.v[0]!, 3);
    const body = await bodyFor(b);
    const res = await Promise.all(Array.from({ length: 10 }, (_, i) => b.post('/checkout', { ...body, idempotencyKey: i % 2 ? body.idempotencyKey : randomUUID() })));
    expect(res.every((r) => r.status === 201 || r.body.code === 'CART_EMPTY'), JSON.stringify(res.map((r) => r.body))).toBe(true);
    expect((await b.get('/orders')).body.total).toBe(1);
    expect(await stockOf(p.v[0]!)).toBe(7);
  });

  it('never fails with a server error while the supplier saves the product being bought', async () => {
    const p = await product({ variants: [{ sku: 'A', options: {}, priceDelta: 0, stock: 100 }, { sku: 'B', options: {}, priceDelta: 0, stock: 100 }] });
    const crowd = await buyers(8);
    const bodies = await Promise.all(crowd.map(async (b) => { await add(b, p.v[1]!, 1); await add(b, p.v[0]!, 1); return bodyFor(b); }));
    const saves = Array.from({ length: 8 }, () => supplier.put(`/manage/products/${p.id}`, form(p)));
    const res = await Promise.all([...crowd.map((b, i) => b.post('/checkout', bodies[i])), ...saves]);
    expect(count(res), JSON.stringify(res.map((r) => r.body.code))).toEqual({ 200: 8, 201: 8 });
  }, 60_000);

  it('keeps sales made while the supplier had the form open', async () => {
    const p = await product();
    const opened = form((await supplier.get(`/manage/products/${p.id}`)).body);
    await buy(await buyer(), [p.v[0]!, 4]);
    // Only the title was edited. Writing back the old stock would sell the same four again.
    const saved = await supplier.put(`/manage/products/${p.id}`, { ...opened, title: { en: 'New name' }, variants: opened.variants.map((v) => ({ ...v, stockBefore: v.stock })) });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect(await stockOf(p.v[0]!)).toBe(6);
    // A new count made without knowing of those four sales is refused, and nothing of the form is saved with it.
    const count = (stock: number, stockBefore: number) => supplier.put(`/manage/products/${p.id}`, { ...opened, title: { en: 'Counted' }, variants: [{ ...opened.variants[0]!, stock, stockBefore }] });
    const stale = await count(15, 10);
    expect([stale.status, stale.body.code]).toEqual([409, 'CONFLICT']);
    expect(await stockOf(p.v[0]!)).toBe(6);
    expect((await supplier.get(`/manage/products/${p.id}`)).body.title.en).toBe('New name');
    // Knowing them, the number typed is a count of the shelf and stands, also when it is sent twice.
    await count(15, 6).expect(200);
    await count(15, 6).expect(200);
    expect(await stockOf(p.v[0]!)).toBe(15);
  });
});

describe('prices', () => {
  it('changes price exactly at each tier, counting variants together', async () => {
    const p = await product({ moq: 10, priceTiers: [{ minQty: 10, unitPrice: 800 }, { minQty: 50, unitPrice: 600 }], variants: [{ sku: 'A', options: {}, priceDelta: 0, stock: 500 }, { sku: 'B', options: {}, priceDelta: -100, stock: 500 }] });
    const b = await buyer();
    const line = (await add(b, p.v[0]!, 1)).body.groups[0].lines[0].id as string;
    for (const [quantity, price] of [[9, 1000], [10, 800], [49, 800], [50, 600], [51, 600]]) {
      expect((await b.patch(`/cart/${line}`, { quantity })).body.groups[0].lines[0], String(quantity)).toMatchObject({ unitPrice: price, lineTotal: price! * quantity! });
    }
    await b.patch(`/cart/${line}`, { quantity: 49 });
    expect((await add(b, p.v[1]!, 1)).body.groups[0].lines.map((l: { unitPrice: number }) => l.unitPrice)).toEqual([600, 500]);
  });

  it('gives no wholesale price below the minimum order', async () => {
    const refused = await supplier.post('/manage/products', input({ moq: 100, priceTiers: [{ minQty: 10, unitPrice: 500 }] }));
    expect(refused.status).toBe(400);
    expect(refused.body.fields).toHaveProperty('priceTiers');
    // A row from before that rule.
    const p = await product({ moq: 10, retailPrice: null, priceTiers: [{ minQty: 10, unitPrice: 500 }] });
    await t.prisma.product.update({ where: { id: p.id }, data: { moq: 100 } });
    const b = await buyer();
    expect((await add(b, p.v[0]!, 10)).body.groups[0].lines[0].issue).toBe('BELOW_MOQ');
    expect((await b.post('/checkout', await bodyFor(b))).body.code).toBe('BELOW_MOQ');
  });

  it('never lets a negative extra make goods free', async () => {
    const variants = [{ sku: 'A', options: {}, priceDelta: -500, stock: 5 }];
    expect((await supplier.post('/manage/products', input({ retailPrice: 500, variants }))).body.fields).toHaveProperty(['variants.0.priceDelta']);
    expect((await supplier.post('/manage/products', input({ priceTiers: [{ minQty: 10, unitPrice: 800 }, { minQty: 100, unitPrice: 400 }], variants }))).body.fields).toHaveProperty(['variants.0.priceDelta']);
    expect((await supplier.post('/manage/products', input({ retailPrice: 0 }))).body.fields).toHaveProperty('retailPrice');
    const p = await product({ retailPrice: 501, variants });
    await t.prisma.product.update({ where: { id: p.id }, data: { retailPrice: 400 } });
    const b = await buyer();
    expect((await add(b, p.v[0]!)).body.groups[0].lines[0].issue).toBe('UNAVAILABLE');
    expect((await b.post('/checkout', await bodyFor(b))).status).toBe(409);
  });

  it('stops when price or currency moved, and keeps currencies in separate orders', async () => {
    const [p, yuan] = [await product(), await product({ currency: 'CNY' })];
    const b = await buyer();
    await add(b, p.v[0]!); await add(b, yuan.v[0]!);
    const seen = await bodyFor(b);
    expect(seen.expected.map((e) => e.currency).sort()).toEqual(['CNY', 'USD']);
    await supplier.put(`/manage/products/${p.id}`, { ...form(p), currency: 'EUR' }).expect(200);
    expect((await b.post('/checkout', seen)).body.code).toBe('PRICE_CHANGED');
    await supplier.put(`/manage/products/${p.id}`, { ...form(p), retailPrice: 1001 }).expect(200);
    expect((await b.post('/checkout', seen)).body.code).toBe('PRICE_CHANGED');
    expect((await b.get('/orders')).body.total).toBe(0);
    const res = await b.post('/checkout', await bodyFor(b));
    expect(res.body.orderIds).toHaveLength(2);
  });

  it('refuses impossible quantities everywhere', async () => {
    const p = await product({ readyToShip: false });
    const b = await buyer();
    const line = (await add(b, p.v[0]!, 9_999_999)).body.groups[0].lines[0].id as string;
    for (const quantity of [0, -5, 1e10, 2.5, '7', null, Number.MAX_SAFE_INTEGER]) {
      expect((await b.patch(`/cart/${line}`, { quantity })).status, String(quantity)).toBe(400);
      expect((await b.post('/cart', { variantId: p.v[0], quantity })).status, String(quantity)).toBe(400);
    }
    expect((await b.post('/cart', { variantId: p.v[0], quantity: 2 })).status).toBe(400);
    expect((await b.post('/checkout', await bodyFor(b))).body.code).toBe('VALIDATION');
  });
});

describe('order races', () => {
  it('gives stock back once to ten cancels, and leaves payment and status consistent', async () => {
    const p = await product();
    const b = await buyer();
    const o = await buy(b, [p.v[0]!, 4]);
    const res = await Promise.all([...Array.from({ length: 10 }, (_, i) => cancel(i % 2 ? b : supplier, o.id)), pay(b, o), pay(b, o)]);
    expect(res.every((r) => r.status === 201 || r.body.code === 'ORDER_STATE'), JSON.stringify(count(res))).toBe(true);
    expect(res.slice(0, 10).filter((r) => r.status === 201)).toHaveLength(1);
    expect(await stockOf(p.v[0]!)).toBe(10);
    const end = (await b.get(`/orders/${o.id}`)).body as OrderDetail;
    expect(end.status).toBe('CANCELLED');
    expect(['VOID', 'REFUNDED']).toContain(end.payments[0]!.status);
  });

  it('ends either cancelled or shipped when both happen together, never both', async () => {
    const p = await product({ variants: [{ sku: 'A', options: {}, priceDelta: 0, stock: 100 }] });
    const b = await buyer();
    for (let i = 0; i < 5; i++) {
      const before = await stockOf(p.v[0]!);
      const o = await buy(b, [p.v[0]!, 2]);
      await pay(b, o).expect(201);
      const [a, c] = await Promise.all([cancel(b, o.id), supplier.post(`/orders/${o.id}/stage`, { stage: 'PACKING' }), supplier.post(`/orders/${o.id}/stage`, ship)]);
      expect([a.status, c.status].sort()).toEqual([201, 409]);
      const end = (await b.get(`/orders/${o.id}`)).body as OrderDetail;
      expect(await stockOf(p.v[0]!)).toBe(end.status === 'CANCELLED' ? before : before - 2);
      expect(end.payments[0]!.status).toBe(end.status === 'CANCELLED' ? 'REFUNDED' : 'PAID');
    }
  });

  it('cancels while the supplier saves the same product, and after a variant is gone', async () => {
    const p = await product({ variants: [{ sku: 'A', options: {}, priceDelta: 0, stock: 100 }, { sku: 'B', options: {}, priceDelta: 0, stock: 100 }] });
    const b = await buyer();
    const orders = [];
    for (let i = 0; i < 5; i++) orders.push(await buy(b, [p.v[0]!, 1], [p.v[1]!, 1]));
    const reversed = { ...form(p), variants: [...form(p).variants].reverse() };
    const last = orders.pop()!;
    const res = await Promise.all([...orders.map((o) => cancel(b, o.id)), ...Array.from({ length: 6 }, () => supplier.put(`/manage/products/${p.id}`, reversed))]);
    expect(count(res), JSON.stringify(res.map((r) => r.body.code))).toEqual({ 200: 6, 201: 4 });
    const results = await Promise.all([cancel(b, last.id), supplier.put(`/manage/products/${p.id}`, { ...form(p), variants: [form(p).variants[0]!] })]);
    expect(results.map((r) => r.status)).toEqual([201, 200]);
  });
});

describe('other people’s orders and carts', () => {
  it('answers "not found" to every outsider on every route', async () => {
    const p = await product();
    const b = await buyer();
    const o = await buy(b, [p.v[0]!, 1]);
    const line = (await add(b, p.v[0]!)).body.groups[0].lines[0].id as string;
    const stranger = await buyer();
    for (const who of [stranger, rival]) {
      const res = await Promise.all([who.get(`/orders/${o.id}`), pay(who, o), who.post(`/orders/${o.id}/stage`, ship), cancel(who, o.id), who.post(`/orders/${o.id}/address`, { address }), who.post(`/orders/${o.id}/reorder`)]);
      expect(res.map((r) => r.status)).toEqual([404, 404, 404, 404, 404, 404]);
      expect((await who.get('/orders?side=buying')).body.total + (await who.get('/orders?side=selling')).body.total).toBe(0);
    }
    expect((await stranger.patch(`/cart/${line}`, { quantity: 2 })).status).toBe(404);
    expect((await b.get(`/orders/${o.id}`)).body.status).toBe('AWAITING_PAYMENT');
  });

  it('does not sell or reorder a product that was taken down', async () => {
    const p = await product();
    const b = await buyer();
    const o = await buy(b, [p.v[0]!, 1]);
    await add(b, p.v[0]!);
    const body = await bodyFor(b);
    for (const status of ['BLOCKED', 'DRAFT', 'ARCHIVED'] as const) {
      await t.prisma.product.update({ where: { id: p.id }, data: { status } });
      expect((await b.post('/cart', { variantId: p.v[0], quantity: 1 })).status).toBe(404);
      expect((await b.post('/checkout', body)).body.code).toBe('OUT_OF_STOCK');
      expect((await b.post(`/orders/${o.id}/reorder`)).body.code).toBe('OUT_OF_STOCK');
    }
    expect(await stockOf(p.v[0]!)).toBe(9);
  });

  it('refuses unstorable characters instead of failing', async () => {
    const p = await product();
    const b = await buyer();
    const o = await buy(b, [p.v[0]!, 1]);
    await add(b, p.v[0]!);
    const body = await bodyFor(b);
    for (const bad of ['a\u0000bcdefgh', 'abcdefgh\ud800']) {
      const res = await Promise.all([
        b.post('/checkout', { ...body, address: { ...address, city: bad } }), b.post('/checkout', { ...body, idempotencyKey: bad }), b.post('/checkout', { ...body, saveAddress: true, address: { ...address, line2: bad } }),
        b.post(`/orders/${o.id}/address`, { address: { ...address, city: bad } }), b.post(`/orders/${o.id}/cancel`, { reason: bad }), b.post(`/orders/${o.id}/pay`, { paymentId: o.payments[0]!.id, idempotencyKey: bad }),
        supplier.post(`/orders/${o.id}/stage`, { stage: 'PACKING', note: bad }), b.post('/cart', { variantId: bad, quantity: 1 }),
      ]);
      expect(res.map((r) => r.status), JSON.stringify(bad)).toEqual([400, 400, 400, 400, 400, 400, 400, 400]);
    }
    const paths = await Promise.all([b.get('/orders/%00'), b.post('/orders/%00/reorder'), b.post('/orders/%00/cancel', { reason: 'because' }), b.patch('/cart/%00', { quantity: 1 })]);
    expect(paths.map((r) => r.status)).toEqual([404, 404, 404, 404]);
    expect((await b.delete('/cart/%00')).status).toBeLessThan(500);
  });
});
