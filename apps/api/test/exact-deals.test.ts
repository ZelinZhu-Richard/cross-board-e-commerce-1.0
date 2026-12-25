import sharp from 'sharp';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { BuyerOverview, CartView, ConversationDetail, DesignView, OrderDetail, QuoteInput, QuoteView } from '@zelo/shared';
import { DealTranslator } from '../src/deals/deal-translator.js';
import { OrdersService } from '../src/orders/orders.service.js';
import { collect, startTestApp, until, type TestApp, type TestUser } from './harness.js';

/** The order holds exactly what both sides read on the offer, each in their own language. */
let t: TestApp;
let buyer: TestUser;
let supplier: TestUser;
let n = 0;
const DAY = 86_400_000;
const inDays = (d: number) => new Date(Date.now() + d * DAY).toISOString();
const address = { recipient: 'Ana Diaz', phone: '+1 555 0100', line1: '1 Main St', city: 'Austin', region: 'TX', postalCode: '78701', country: 'US' };

async function product(owner = supplier, over: object = {}, stock = 10) {
  const category = await t.prisma.category.upsert({ where: { slug: 'bags' }, create: { slug: 'bags', names: { en: 'Bags' } }, update: {} });
  const p = await t.prisma.product.create({
    data: {
      slug: `p-${++n}`, sku: `S${n}`, orgId: owner.me.org!.id, categoryId: category.id, status: 'PUBLISHED', retailPrice: 1000, readyToShip: true, ...over,
      translations: { create: [{ locale: 'en', title: `Harbor tote ${n}`, description: '' }, { locale: 'zh', title: `港湾托特包 ${n}`, description: '' }] }, images: { create: { url: `/p/${n}.webp` } },
      variants: { create: { sku: 'V', options: {}, stock } },
    },
    include: { variants: true },
  });
  return { id: p.id, variant: p.variants[0]!.id };
}
async function talk() {
  const p = await product();
  const r = await buyer.post('/conversations', { productId: p.id, clientId: `exact-open-${n}` });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return { id: (r.body as ConversationDetail).id, productId: p.id };
}
const offer = (over: Partial<QuoteInput> = {}): QuoteInput => ({
  currency: 'USD', items: [{ description: `帆布托特包，丝印 ${++n} 号图案`, quantity: 1000, unitPrice: 455 }], incoterm: 'FOB', leadTimeDays: 30, validUntil: inDays(7), specVersion: 0, milestones: [{ label: 'DEPOSIT', percent: 30 }, { label: 'BALANCE', percent: 70 }], ...over,
});
async function quote(id: string, over: Partial<QuoteInput> = {}) {
  const r = await supplier.post(`/conversations/${id}/quotes`, offer(over));
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body as QuoteView;
}
const accept = async (q: QuoteView) => (await buyer.post(`/quotes/${q.id}/accept`, { version: q.revisions[0]!.version }).expect(201)).body.orderId as string;
const order = async (u: TestUser, id: string) => (await u.get(`/orders/${id}`).expect(200)).body as OrderDetail;
const latest = async (u: TestUser, id: string) => ((await u.get(`/conversations/${id}`).expect(200)).body as ConversationDetail).quotes[0]!.revisions[0]!;
/** A design with this many versions, the given one approved by both. */
async function agreed(id: string) {
  const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#123456' } }).png().toBuffer();
  const file = (await buyer.upload(`/conversations/${id}/files`, png, 'd.png').expect(201)).body.id as string;
  const d = (await buyer.post(`/conversations/${id}/designs`, { title: `Logo ${++n}`, locale: 'en', uploadedFileId: file }).expect(201)).body as DesignView;
  const v = d.versions[0]!.id;
  for (const u of [buyer, supplier]) await u.post(`/design-versions/${v}/approve`).expect(201);
  return { designId: d.id, v, file };
}
async function cart(u: TestUser, variantId: string, quantity = 1) {
  const added = await u.post('/cart', { variantId, quantity });
  expect(added.status, JSON.stringify(added.body)).toBe(201);
  const groups = (added.body as CartView).groups;
  return u.post('/checkout', { idempotencyKey: randomUUID(), address, expected: groups.map((g) => ({ supplierOrgId: g.supplier.id, currency: g.currency, total: g.total })) });
}
const stockOf = async (id: string) => (await t.prisma.productVariant.findUniqueOrThrow({ where: { id } })).stock;

beforeAll(async () => {
  t = await startTestApp();
  buyer = await t.user('BUYER');
  supplier = await t.user('SUPPLIER');
});
afterAll(() => t?.close());

describe('the words of an offer', () => {
  it('reach the other side in its own language, with a warning where a figure does not match, and stay on the order', async () => {
    const { id } = await talk();
    const [line, fee, place, note] = ['帆布托特包，丝印', '丝印网版费', '宁波', 'AI-WRONG-NUMBER 含 12 个吊牌'];
    const q = await quote(id, { items: [{ description: line, quantity: 10, unitPrice: 455 }, { description: 'Cap / 帽子', quantity: 10, unitPrice: 5 }], fees: [{ kind: 'CUSTOM', label: fee, amount: 100 }], incotermPlace: place, note });
    const words = await until(async () => { const w = (await latest(buyer, id)).translations.en; return w && Object.keys(w).length === 4 && w; });
    expect(words[line]).toEqual({ text: `[translated] ${line}`, issues: null });
    expect(words[fee]!.text).toBe(`[translated] ${fee}`);
    // A known port needs no AI.
    expect(words[place]).toEqual({ text: 'Ningbo', issues: null });
    expect(words[note]!.issues!.missing.map((f) => f.raw).join()).toContain('12');
    // Already in both languages: nobody needs a translation of it.
    expect(words['Cap / 帽子']).toBeUndefined();
    const o = await order(buyer, await accept(q));
    expect(o.terms).toMatchObject({ incoterm: 'FOB', place, note, translations: { en: { [line]: { text: `[translated] ${line}` }, [place]: { text: 'Ningbo' } } } });
    expect(o.items.map((i) => i.description)).toEqual([line, 'Cap / 帽子']);
  });

  it('keep their translation in a counteroffer that does not change them', async () => {
    const { id } = await talk();
    const q = await quote(id);
    const line = q.revisions[0]!.items[0]!.description;
    await until(async () => (await latest(buyer, id)).translations.en?.[line]);
    const calls = t.ai.calls.length;
    const counter = (await buyer.post(`/quotes/${q.id}/revisions`, { ...offer({ items: [{ description: line, quantity: 900, unitPrice: 455 }] }), baseVersion: 1 }).expect(201)).body as QuoteView;
    expect(counter.revisions[0]!.translations.en![line]!.text).toBe(`[translated] ${line}`);
    expect(t.ai.calls.length).toBe(calls);
  });

  it('can be any words, also ones that are names in JavaScript', async () => {
    const { id } = await talk();
    const q = await quote(id);
    const words = { items: [{ description: 'constructor', quantity: 10, unitPrice: 455 }, { description: '__proto__', quantity: 5, unitPrice: 100 }], incotermPlace: 'toString', note: 'constructor' };
    const counter = await buyer.post(`/quotes/${q.id}/revisions`, { ...offer(words), baseVersion: 1 });
    expect(counter.status, JSON.stringify(counter.body)).toBe(201);
    const orderId = (await supplier.post(`/quotes/${q.id}/accept`, { version: 2 }).expect(201)).body.orderId as string;
    const o = await order(buyer, orderId);
    expect([o.items.map((i) => i.description), o.terms!.place, o.terms!.note]).toEqual([['constructor', '__proto__'], 'toString', 'constructor']);
  });

  it('get the translation a counteroffer still misses when its job was lost', async () => {
    const { id } = await talk();
    const q = await quote(id);
    const line = q.revisions[0]!.items[0]!.description;
    await until(async () => (await latest(buyer, id)).translations.en?.[line]);
    const translator = t.app.get(DealTranslator);
    const lost = vi.spyOn(translator, 'enqueue').mockImplementation(() => undefined);
    try { await supplier.post(`/quotes/${q.id}/revisions`, { ...offer({ items: [{ description: line, quantity: 900, unitPrice: 455 }], note: '价格已含税' }), baseVersion: 1 }).expect(201); } finally { lost.mockRestore(); }
    expect(Object.keys((await latest(buyer, id)).translations.en!)).toEqual([line]);
    await translator.sweep(DAY, 0);
    await until(async () => (await latest(buyer, id)).translations.en?.['价格已含税']);
  });

  it('are shown to an administrator without the note between the two companies', async () => {
    const { id } = await talk();
    const q = await quote(id, { note: '只告诉您一家' });
    await until(async () => (await latest(buyer, id)).translations.en?.['只告诉您一家']);
    const orderId = await accept(q);
    const admin = await t.user('BUYER');
    await t.prisma.user.update({ where: { id: admin.me.id }, data: { platformRole: 'ADMIN' } });
    const o = await order(admin, orderId);
    expect(o).toMatchObject({ mySide: 'ADMIN', terms: { incoterm: 'FOB', note: null }, designs: [], designsToAdd: [] });
    expect(JSON.stringify(o)).not.toContain('只告诉您一家');
  });
});

describe('the goods on the order', () => {
  it('are the listed product only when the line says so, and always carry the agreed words', async () => {
    const { id, productId } = await talk();
    const [plain, listed] = ['12 oz canvas pouch, no print', 'With a zip pocket and a green logo'];
    const own = await order(buyer, await accept(await quote(id, { items: [{ description: plain, quantity: 10, unitPrice: 5 }] })));
    expect(own.items).toMatchObject([{ title: { en: plain }, description: plain, productId: null, image: null }]);
    const same = await order(buyer, await accept(await quote(id, { items: [{ description: listed, quantity: 10, unitPrice: 5, productId }] })));
    expect(same.items).toMatchObject([{ title: { en: expect.stringContaining('Harbor tote'), zh: expect.stringContaining('港湾托特包') }, description: listed, productId, image: { url: expect.stringContaining('/p/') } }]);
  });
  it('count production days from what the offer says', async () => {
    const { id } = await talk();
    expect((await order(buyer, await accept(await quote(id)))).leadTimeFrom).toBe('FIRST_PAYMENT');
    const q = await quote(id, { leadTimeFrom: 'SAMPLE_APPROVAL' });
    expect(q.revisions[0]!.leadTimeFrom).toBe('SAMPLE_APPROVAL');
    expect((await order(buyer, await accept(q))).leadTimeFrom).toBe('SAMPLE_APPROVAL');
  });
});

describe('designs of an order', () => {
  it('stop the acceptance when one of them is no longer approved', async () => {
    const { id } = await talk();
    const d = await agreed(id);
    const q = await quote(id, { designVersionIds: [d.v] });
    await supplier.delete(`/design-versions/${d.v}/approve`).expect(200);
    const r = await buyer.post(`/quotes/${q.id}/accept`, { version: 1 });
    expect([r.status, r.body.code]).toEqual([409, 'CONFLICT']);
    expect(await t.prisma.order.count({ where: { quoteId: q.id } })).toBe(0);
  });

  it('can be agreed later and added by either side until the sample is made', async () => {
    const { id } = await talk();
    const orderId = await accept(await quote(id));
    const d = await agreed(id);
    expect(await order(supplier, orderId)).toMatchObject({ designs: [], designsToAdd: [{ versionId: d.v, version: 1, image: { url: `/api/files/${d.file}`, isAi: false } }] });
    const s = await supplier.socket();
    const live = collect(s, 'order:changed');
    const add = (u: TestUser, versionId: string) => u.post(`/orders/${orderId}/designs`, { versionId });
    const all = await Promise.all([add(buyer, d.v), add(supplier, d.v)]);
    expect(all.map((r) => r.status)).toEqual([201, 201]);
    const withDesign = await order(buyer, orderId);
    expect(withDesign).toMatchObject({ designs: [{ versionId: d.v, addedAt: expect.any(String) }], designsToAdd: [] });
    await until(() => live.some((x) => x.orderId === orderId));
    // The approval cannot be taken back under the order.
    expect((await buyer.delete(`/design-versions/${d.v}/approve`)).status).toBe(409);
    expect(((await buyer.get(`/conversations/${id}`)).body as ConversationDetail).designs[0]).toMatchObject({ agreedInOrder: true });

    // A newer version that both approve takes the place of the first.
    const next = ((await buyer.post(`/designs/${d.designId}/versions`, { baseVersionId: d.v, instructions: 'smaller', locale: 'en', uploadedFileId: d.file }).expect(201)).body as DesignView).versions[0]!.id;
    expect((await add(buyer, next)).body.code).toBe('CONFLICT');
    for (const u of [buyer, supplier]) await u.post(`/design-versions/${next}/approve`).expect(201);
    expect((await add(supplier, next)).body.designs.map((x: { versionId: string }) => x.versionId)).toEqual([next]);

    // With a design on it, the buyer signs it off before the sample. After that nothing is added.
    const due = (await order(buyer, orderId)).payments[0]!;
    await buyer.post(`/orders/${orderId}/pay`, { paymentId: due.id, idempotencyKey: randomUUID() }).expect(201);
    expect((await order(buyer, orderId)).nextStage).toBe('DESIGN_APPROVED');
    await buyer.post(`/orders/${orderId}/stage`, { stage: 'DESIGN_APPROVED' }).expect(201);
    await supplier.post(`/orders/${orderId}/stage`, { stage: 'SAMPLE_PRODUCTION' }).expect(201);
    const late = await agreed(id);
    expect((await add(buyer, late.v)).body.code).toBe('ORDER_STATE');
    expect((await order(buyer, orderId)).designsToAdd).toEqual([]);
    s.disconnect();
  });

  it('come from the order\'s own conversation, and only its two companies add them', async () => {
    const [a, b] = [await talk(), await talk()];
    const orderId = await accept(await quote(a.id));
    const elsewhere = await agreed(b.id);
    expect((await buyer.post(`/orders/${orderId}/designs`, { versionId: elsewhere.v })).status).toBe(404);
    const outsider = await t.user('SUPPLIER');
    expect((await outsider.post(`/orders/${orderId}/designs`, { versionId: elsewhere.v })).status).toBe(404);
    expect((await supplier.post(`/conversations/${a.id}/quotes`, offer({ designVersionIds: [elsewhere.v] }))).body.code).toBe('CONFLICT');
  });
});

it('tells every open screen of both companies when an offer becomes an order', async () => {
  const { id } = await talk();
  const q = await quote(id);
  const sockets = [await buyer.socket(), await supplier.socket()];
  const seen = sockets.map((s) => collect(s, 'order:changed'));
  const orderId = await accept(q);
  await until(() => seen.every((list) => list.some((x) => x.orderId === orderId)));
  for (const s of sockets) s.disconnect();
});

describe('goods held by unpaid orders', () => {
  it('are held two hours for a few pieces and two days for a first wholesale order, less after one was left unpaid', async () => {
    const b = await t.user('BUYER');
    const hours = async (r: { body: { orderIds: string[] } }) => { const o = await order(b, r.body.orderIds[0]!); return Math.round((Date.parse(o.payBy!) - Date.parse(o.createdAt)) / 3_600_000); };
    const p = await product(supplier, { moq: 5, priceTiers: { create: { minQty: 5, unitPrice: 800 } } }, 100);
    expect(await hours(await cart(b, p.variant, 10))).toBe(48);
    expect(await hours(await cart(b, p.variant, 10))).toBe(2);
    const c = await t.user('BUYER');
    const single = await cart(c, p.variant, 1);
    expect(Date.parse((await order(c, single.body.orderIds[0])).payBy!)).toBeLessThan(Date.now() + 2 * 3_600_000 + 1000);
  });

  it('stop at five unpaid orders a week, whoever in the company places them, and whether they lapse or are cancelled', async () => {
    const b = await t.user('BUYER');
    const mate = await t.user('BUYER', { inviteToken: (await b.post('/team/invites', { role: 'AGENT' })).body.token });
    const p = await product(supplier, {}, 100);
    const ids: string[] = [];
    for (const u of [b, mate, b, mate]) ids.push((await cart(u, p.variant)).body.orderIds[0]);
    // Four are open. Two colleagues order at the same moment: only one more order fits.
    const both = await Promise.all([cart(b, p.variant), cart(mate, p.variant)]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(both.find((r) => r.status === 409)!.body.code).toBe('UNPAID_LIMIT');
    expect(await stockOf(p.variant)).toBe(95);
    await b.post(`/orders/${ids[0]}/cancel`, { reason: 'Changed plans' }).expect(201);
    await t.prisma.order.update({ where: { id: ids[1]! }, data: { payBy: new Date(Date.now() - 1000) } });
    expect(await t.app.get(OrdersService).releaseUnpaid()).toBe(1);
    expect((await cart(b, p.variant)).body.code).toBe('UNPAID_LIMIT');
    // The supplier's own cancellation is not held against the buyer.
    await supplier.post(`/orders/${ids[2]}/cancel`, { reason: 'Out of fabric' }).expect(201);
    const cartNow = (await b.get('/cart')).body as CartView;
    const again = await b.post('/checkout', { idempotencyKey: randomUUID(), address, expected: cartNow.groups.map((g) => ({ supplierOrgId: g.supplier.id, currency: g.currency, total: g.total })) });
    expect(again.status, JSON.stringify(again.body)).toBe(201);
    // Paying one makes room for another.
    expect((await cart(b, p.variant)).body.code).toBe('UNPAID_LIMIT');
    const open = await order(b, ids[3]!);
    await b.post(`/orders/${open.id}/pay`, { paymentId: open.payments[0]!.id, idempotencyKey: randomUUID() }).expect(201);
    await b.delete(`/cart/${((await b.get('/cart')).body as CartView).groups[0]!.lines[0]!.id}`).expect(200);
    expect((await cart(b, p.variant)).status).toBe(201);
  });

  it('let one large cart through, and keep only five of its orders for two days', async () => {
    const b = await t.user('BUYER');
    for (let n = 0; n < 7; n++) {
      const p = await product(await t.user('SUPPLIER'), { moq: 5, priceTiers: { create: { minQty: 5, unitPrice: 800 } } }, 100);
      await b.post('/cart', { variantId: p.variant, quantity: 10 }).expect(201);
    }
    const groups = ((await b.get('/cart')).body as CartView).groups;
    const r = await b.post('/checkout', { idempotencyKey: randomUUID(), address, expected: groups.map((g) => ({ supplierOrgId: g.supplier.id, currency: g.currency, total: g.total })) });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const hours = await Promise.all((r.body.orderIds as string[]).map(async (id) => { const o = await order(b, id); return Math.round((Date.parse(o.payBy!) - Date.parse(o.createdAt)) / 3_600_000); }));
    expect(hours.sort((x, y) => x - y)).toEqual([2, 2, 48, 48, 48, 48, 48]);
  });

  it('are never a real supplier\'s when the buyer is a demo company', async () => {
    const demo = await t.user('BUYER');
    await t.prisma.organization.update({ where: { id: demo.me.org!.id }, data: { isDemo: true } });
    await t.prisma.user.update({ where: { id: demo.me.id }, data: { isDemo: true } });
    const real = await product();
    const o = await order(demo, (await cart(demo, real.variant, 4)).body.orderIds[0]);
    expect(await stockOf(real.variant)).toBe(10);
    expect(o.payBy).not.toBeNull();
    await t.prisma.order.update({ where: { id: o.id }, data: { payBy: new Date(Date.now() - 1000) } });
    await t.app.get(OrdersService).releaseUnpaid();
    expect(await order(demo, o.id)).toMatchObject({ status: 'CANCELLED', cancelledUnpaid: true });
    // Nothing was taken, so nothing comes back.
    expect(await stockOf(real.variant)).toBe(10);
    const show = await t.user('SUPPLIER');
    await t.prisma.organization.update({ where: { id: show.me.org!.id }, data: { isDemo: true } });
    const staged = await product(show);
    expect((await order(demo, (await cart(demo, staged.variant, 4)).body.orderIds[0])).payBy).toBeNull();
    expect(await stockOf(staged.variant)).toBe(6);
    // Every visitor shares this company, so what others left unpaid does not stop the next one.
    for (let i = 0; i < 6; i++) expect((await cart(demo, real.variant)).status).toBe(201);
  });

  it('do not count against the buyer while the supplier is suspended, and are not asked for', async () => {
    const b = await t.user('BUYER');
    const closed = await t.user('SUPPLIER');
    const [theirs, other] = [await product(closed, {}, 100), await product()];
    for (let i = 0; i < 5; i++) await cart(b, theirs.variant);
    const waiting = async () => ((await b.get('/buying/overview')).body as BuyerOverview).waitingOrders.length;
    expect(await waiting()).toBe(5);
    await t.prisma.organization.update({ where: { id: closed.me.org!.id }, data: { suspendedAt: new Date() } });
    expect(await waiting()).toBe(0);
    expect((await cart(b, other.variant)).status).toBe(201);
  });
});

it('gives both sides and the order the same terms when every step changes all of them', async () => {
  const { id, productId } = await talk();
  const [one, two] = [await agreed(id), await agreed(id)];
  const steps: { by: TestUser; body: QuoteInput }[] = [
    { by: supplier, body: offer({ items: [{ description: '帆布托特包', quantity: 1000, unitPrice: 455, productId }], designVersionIds: [one.v], note: '含单色丝印' }) },
    { by: buyer, body: offer({ currency: 'CNY', items: [{ description: 'Canvas tote', quantity: 700, unitPrice: 3001 }, { description: 'Display stand', quantity: 3, unitPrice: 9999, productId }], fees: [{ kind: 'CUSTOM', label: 'Screen fee', amount: 777 }], shippingCost: 1234, incoterm: 'CIF', incotermPlace: 'Hamburg', leadTimeDays: 21, leadTimeFrom: 'SAMPLE_APPROVAL', validUntil: inDays(3), milestones: [{ label: 'FULL', percent: 100 }], designVersionIds: [two.v] }) },
    { by: supplier, body: offer({ currency: 'EUR', items: [{ description: 'Display stand', quantity: 7, unitPrice: 333 }, { description: '帆布托特包', quantity: 701, unitPrice: 419, productId }], fees: [{ kind: 'MOLD', label: '', amount: 1 }], incoterm: 'DAP', incotermPlace: '宁波', leadTimeDays: 45, leadTimeFrom: 'FIRST_PAYMENT', validUntil: inDays(9), milestones: [{ label: 'DEPOSIT', percent: 33 }, { label: 'BEFORE_SHIPMENT', percent: 33 }, { label: 'BALANCE', percent: 34 }], designVersionIds: [two.v, one.v], note: '第二版' }) },
  ];
  let sheet = (await buyer.get(`/conversations/${id}`)).body.spec?.version ?? 0;
  let quoteId = '';
  for (const [i, s] of steps.entries()) {
    await s.by.put(`/conversations/${id}/spec`, { baseVersion: sheet++, locale: 'en', fields: { product: 'Tote', quantity: 100 + i } }).expect(200);
    s.body.specVersion = sheet;
    const r = i ? await s.by.post(`/quotes/${quoteId}/revisions`, { ...s.body, baseVersion: i }) : await s.by.post(`/conversations/${id}/quotes`, s.body);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    quoteId = r.body.id;
    const [mine, theirs] = [await latest(buyer, id), await latest(supplier, id)];
    expect({ ...mine, translations: null }).toEqual({ ...theirs, translations: null });
    expect(mine).toMatchObject(s.body);
    expect([mine.incotermPlace, mine.note]).toEqual([s.body.incotermPlace, s.body.note]);
  }
  for (const version of [1, 2]) expect((await buyer.post(`/quotes/${quoteId}/accept`, { version })).status).toBe(409);
  const orderId = (await buyer.post(`/quotes/${quoteId}/accept`, { version: 3 }).expect(201)).body.orderId as string;
  const last = steps[2]!.body;
  const total = 7 * 333 + 701 * 419 + 1;
  for (const u of [buyer, supplier]) {
    const o = await order(u, orderId);
    expect(o).toMatchObject({ currency: 'EUR', total, fees: last.fees, shippingCost: 0, leadTimeDays: 45, leadTimeFrom: 'FIRST_PAYMENT', terms: { incoterm: 'DAP', place: '宁波', note: '第二版' }, spec: { quantity: 102 } });
    expect(o.items.map((i) => [i.description, i.quantity, i.unitPrice, i.productId])).toEqual([['Display stand', 7, 333, null], ['帆布托特包', 701, 419, productId]]);
    expect(o.payments.map((p) => p.label)).toEqual(['DEPOSIT', 'BEFORE_SHIPMENT', 'BALANCE']);
    expect(o.payments.reduce((sum, p) => sum + p.amount, 0)).toBe(total);
    expect(o.designs.map((d) => d.versionId).sort()).toEqual([one.v, two.v].sort());
  }
});

describe('what waits for the buyer', () => {
  it('is found behind any number of newer things', async () => {
    const b = await t.user('BUYER');
    const row = { buyerOrgId: b.me.org!.id, supplierOrgId: supplier.me.org!.id, placedById: b.me.id, currency: 'USD', subtotal: 100, total: 100 };
    const make = (number: string, daysAgo: number, paid: boolean) => t.prisma.order.create({
      data: { ...row, number, kind: 'RETAIL', status: paid ? 'IN_PROGRESS' : 'AWAITING_PAYMENT', createdAt: new Date(Date.now() - daysAgo * DAY), events: { create: [{ stage: 'PLACED' }, ...(paid ? [{ stage: 'PAID' as const }] : [])] }, payments: { create: { sequence: 1, label: 'FULL', amount: 100, currency: 'USD', status: paid ? 'PAID' : 'DUE' } } },
    });
    await make('OLD-UNPAID', 30, false);
    for (let i = 0; i < 12; i++) await make(`NEW-${i}`, 1, true);
    const c = await t.prisma.conversation.create({ data: { buyerOrgId: b.me.org!.id, supplierOrgId: supplier.me.org!.id, subject: 'Quotes' } });
    const revision = (validUntil: string) => ({ create: { version: 1, proposedByOrgId: supplier.me.org!.id, createdById: supplier.me.id, currency: 'USD', items: [], leadTimeDays: 10, validUntil, milestones: [], subtotal: 500, total: 500 } });
    await t.prisma.quote.create({ data: { number: 'Q-WAITS', conversationId: c.id, revisions: revision(inDays(1)) } });
    for (let i = 0; i < 25; i++) await t.prisma.quote.create({ data: { number: `Q-LATE-${i}`, conversationId: c.id, revisions: revision(inDays(-1)) } });
    const o = (await b.get('/buying/overview')).body as BuyerOverview;
    expect(o.activeOrders).toHaveLength(10);
    expect(o.waitingOrders.map((x) => x.number)).toEqual(['OLD-UNPAID']);
    expect(o.openQuotes.map((x) => x.number)).toEqual(['Q-WAITS']);
  });

  it('does not count a request that already led to an order as open', async () => {
    const b = await t.user('BUYER');
    const rfq = (title: string) => t.prisma.rfq.create({ data: { number: `R-${title}`, buyerOrgId: b.me.org!.id, createdById: b.me.id, title, details: 'x', locale: 'en', fields: {} } });
    const [done] = [await rfq('done'), await rfq('open')];
    const c = await t.prisma.conversation.create({ data: { buyerOrgId: b.me.org!.id, supplierOrgId: supplier.me.org!.id, subject: 'x', rfqId: done.id } });
    const count = async () => ((await b.get('/buying/overview')).body as BuyerOverview).openRfqs;
    expect(await count()).toBe(2);
    const o = await t.prisma.order.create({ data: { number: `O-RFQ`, kind: 'WHOLESALE', buyerOrgId: b.me.org!.id, supplierOrgId: supplier.me.org!.id, placedById: b.me.id, conversationId: c.id, currency: 'USD', subtotal: 1, total: 1 } });
    expect(await count()).toBe(1);
    await t.prisma.order.update({ where: { id: o.id }, data: { status: 'CANCELLED' } });
    expect(await count()).toBe(2);
  });
});

it('finds the orders of a conversation, a product and a design without reading whole tables', async () => {
  const rows = await t.prisma.$queryRaw<{ indexdef: string }[]>`SELECT indexdef FROM pg_indexes WHERE tablename IN ('Order', 'OrderItem', 'OrderDesign')`;
  for (const [table, column] of [['Order', 'conversationId'], ['OrderItem', 'productId'], ['OrderItem', 'variantId'], ['OrderDesign', 'versionId']]) expect(rows.some((r) => r.indexdef.includes(`"${table}" USING btree ("${column}"`)), `${table}.${column}`).toBe(true);
});
