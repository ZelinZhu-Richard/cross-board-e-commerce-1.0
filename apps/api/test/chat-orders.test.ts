import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CartView, ConversationDetail, ConversationRow, MessagePage, OrderDetail } from '@zelo/shared';
import { collect, startTestApp, until, type TestApp, type TestUser } from './harness.js';

let t: TestApp;
let buyer: TestUser;
let supplier: TestUser;
let mate: TestUser;
let otherSupplier: TestUser;
let categoryId: string;
let n = 0;
const cid = () => `order-chat-${++n}`;
const address = { recipient: 'Ana Diaz', phone: '+1 555 0100', line1: '1 Main St', city: 'Austin', region: 'TX', postalCode: '78701', country: 'US' };

async function product(isAi = false) {
  n += 1;
  return t.prisma.product.create({
    data: {
      slug: `p-${n}`, sku: `SKU-${n}`, orgId: supplier.me.org!.id, categoryId, status: 'PUBLISHED', currency: 'USD', retailPrice: 1000, readyToShip: true,
      translations: { create: [{ locale: 'en', title: `Cap ${n}`, description: '' }, { locale: 'zh', title: `帽子 ${n}`, description: '' }] },
      images: { create: { url: `https://img.example/${n}.jpg`, isAi } }, variants: { create: { sku: 'V', options: {}, stock: 50 } },
    },
    include: { variants: true },
  });
}
/** An order from the cart, which starts without a conversation. */
async function buy(u: TestUser, ...products: Awaited<ReturnType<typeof product>>[]): Promise<OrderDetail> {
  for (const p of products) await u.post('/cart', { variantId: p.variants[0]!.id, quantity: 1, isSample: false }).expect(201);
  const cart = (await u.get('/cart')).body as CartView;
  const res = await u.post('/checkout', { idempotencyKey: randomUUID(), address, expected: cart.groups.map((g) => ({ supplierOrgId: g.supplier.id, currency: g.currency, total: g.total })) });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return (await u.get(`/orders/${res.body.orderIds[0]}`)).body as OrderDetail;
}
const open = (u: TestUser, orderId: string, more: object = {}) => u.post('/conversations', { orderId, clientId: cid(), ...more });
const thread = async (u: TestUser, id: string) => ((await u.get(`/conversations/${id}/messages`)).body as MessagePage).items;
const expectCode = (res: { status: number; body: { code?: string } }, status: number, code: string) => expect([res.status, res.body.code]).toEqual([status, code]);

beforeAll(async () => {
  t = await startTestApp();
  buyer = await t.user('BUYER');
  supplier = await t.user('SUPPLIER');
  otherSupplier = await t.user('SUPPLIER');
  mate = await t.user('SUPPLIER', { inviteToken: (await supplier.post('/team/invites', { role: 'AGENT' })).body.token });
  categoryId = (await t.prisma.category.create({ data: { slug: 'test-caps', names: { en: 'Caps' } } })).id;
});
afterAll(() => t?.close());

describe('a conversation opened from an order', () => {
  it('lets the supplier write to a buyer who ordered, and shows both which order it is about', async () => {
    const p = await product(true);
    const o = await buy(buyer, p);
    expect(o.conversationId).toBeNull();
    const live = collect(await buyer.socket(), 'message:upsert');
    const res = await open(supplier, o.id, { text: '您好，这款帽子今天可以发货。' });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const c = res.body as ConversationDetail;
    expect(c).toMatchObject({ mySide: 'SUPPLIER', subject: o.number, buyer: { id: buyer.me.org!.id }, product: { id: p.id }, orders: [{ id: o.id }] });
    expect(((await buyer.get(`/orders/${o.id}`)).body as OrderDetail).conversationId).toBe(c.id);

    const [card, words] = await thread(buyer, c.id);
    expect(card).toMatchObject({ kind: 'ORDER', sender: { id: supplier.me.id }, senderOrgId: supplier.me.org!.id, card: { type: 'ORDER', order: { id: o.id, number: o.number, title: { en: `Cap ${p.slug.slice(2)}`, zh: `帽子 ${p.slug.slice(2)}` }, itemCount: 1 } } });
    expect(words).toMatchObject({ kind: 'TEXT', text: '您好，这款帽子今天可以发货。' });
    await until(() => live.length >= 2);
    const row = ((await buyer.get('/conversations')).body as ConversationRow[]).find((r) => r.id === c.id)!;
    expect(row).toMatchObject({ subject: o.number, stage: 'ORDERED', productImage: { isAi: true }, unread: 2 });

    // What happens to the order from now on is said in the conversation, and the list can say what it was.
    await buyer.post(`/orders/${o.id}/pay`, { paymentId: o.payments[0]!.id, idempotencyKey: randomUUID() }).expect(201);
    const last = await until(async () => { const r = ((await supplier.get('/conversations')).body as ConversationRow[]).find((x) => x.id === c.id)!; return r.lastMessage?.kind === 'SYSTEM' ? r.lastMessage : null; });
    expect(last).toMatchObject({ text: null, system: { event: 'PAYMENT_MADE', params: { number: o.number, amount: o.total, currency: 'USD' } } });
  });

  it('is one conversation however often and from whichever side it is opened', async () => {
    const o = await buy(buyer, await product());
    const all = await Promise.all([supplier, buyer, mate, supplier, buyer, mate].map((u) => open(u, o.id)));
    expect(all.map((r) => r.status)).toEqual(Array(6).fill(201));
    expect(new Set(all.map((r) => r.body.id)).size).toBe(1);
    expect((await thread(buyer, all[0]!.body.id)).map((m) => m.kind)).toEqual(['ORDER']);
  });

  it('continues the talk the two already had about that product', async () => {
    const p = await product();
    const talk = (await buyer.post('/conversations', { productId: p.id, clientId: cid() }).expect(201)).body as ConversationDetail;
    const [one, two] = [await buy(buyer, p), await buy(buyer, p)];
    expect((await open(supplier, one.id)).body.id).toBe(talk.id);
    expect((await open(buyer, two.id)).body.id).toBe(talk.id);
    expect((await thread(buyer, talk.id)).map((m) => [m.kind, m.sender?.id])).toEqual([['PRODUCT', buyer.me.id], ['ORDER', supplier.me.id], ['ORDER', buyer.me.id]]);
    // An order of several products is no reason to go into a talk about something else.
    const mixed = await buy(await t.user('BUYER'), await product(), await product());
    expect((await open(supplier, mixed.id)).body).toMatchObject({ product: null, subject: mixed.number });
  });

  it('is closed to everyone else, and is the only way a supplier can write first', async () => {
    const o = await buy(buyer, await product());
    const stranger = await t.user('BUYER');
    for (const u of [otherSupplier, stranger]) expectCode(await open(u, o.id), 404, 'NOT_FOUND');
    expectCode(await open(supplier, 'made-up'), 404, 'NOT_FOUND');
    expectCode(await t.guest.post('/conversations', { orderId: o.id, clientId: cid() }), 401, 'UNAUTHENTICATED');
    // An order cannot be used to reach another company.
    expectCode(await open(supplier, o.id, { supplierOrgId: otherSupplier.me.org!.id }), 400, 'VALIDATION');
    expectCode(await supplier.post('/conversations', { supplierOrgId: supplier.me.org!.id, clientId: cid() }), 403, 'FORBIDDEN');
    expect(await t.prisma.order.findUniqueOrThrow({ where: { id: o.id } })).toMatchObject({ conversationId: null });
  });

  it('is limited like any new conversation', async () => {
    const o = await buy(buyer, await product());
    const codes = [];
    for (let i = 0; i < 31; i++) codes.push((await open(otherSupplier, o.id)).status);
    expect(codes.at(-1)).toBe(429);
  });
});
