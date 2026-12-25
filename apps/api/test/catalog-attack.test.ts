import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { HomeFeed, ProductCard, ProductSearchResult, Storefront, SupplierCard } from '@zelo/shared';
import { seedDemo } from '../prisma/seed.js';
import { startTestApp, until, type TestApp, type TestUser } from './harness.js';

let t: TestApp;
let buyer: TestUser;
let supplier: TestUser;
let rival: TestUser;
let admin: TestUser;
let categoryId: string;
let n = 0;

async function product(title: string, who = supplier) {
  n += 1;
  const body = {
    categoryId, sku: `CA-${n}`, title: { en: title }, description: { en: 'Plain words' }, currency: 'USD', retailPrice: 1000, samplePrice: 500, moq: 1, priceTiers: [{ minQty: 10, unitPrice: 800 }], leadTimeMinDays: 1, leadTimeMaxDays: 9, readyToShip: true, customizable: true,
    weightGrams: null, retailShipping: 0, specs: [], tags: [], images: [{ url: `https://images.unsplash.com/${n}.jpg` }], variants: [{ sku: 'A', options: {}, priceDelta: 0, stock: 10 }],
  };
  const made = await who.post('/manage/products', body);
  expect(made.status, JSON.stringify(made.body)).toBe(201);
  await who.post(`/manage/products/${made.body.id}/status`, { status: 'PUBLISHED' }).expect(201);
  return { id: made.body.id as string, slug: made.body.slug as string, variantId: made.body.variants[0].id as string, body };
}
const get = async <T>(path: string, who: Pick<TestUser, 'get'> = t.guest) => { const r = await who.get(path); expect(r.status, `${path} ${JSON.stringify(r.body)}`).toBe(200); return r.body as T; };
const search = (q: string) => get<ProductSearchResult>(`/products?pageSize=60&q=${encodeURIComponent(q)}`);

/** Counts the statements the app sends while `work` runs. */
async function queries(work: () => Promise<unknown>) {
  const original = pg.Client.prototype.query;
  let sent = 0;
  pg.Client.prototype.query = function (this: pg.Client, ...args: unknown[]) { sent += 1; return (original as (...a: unknown[]) => unknown).apply(this, args); } as typeof original;
  try { await work(); } finally { pg.Client.prototype.query = original; }
  return sent;
}

beforeAll(async () => {
  t = await startTestApp();
  await seedDemo(t.prisma);
  buyer = await t.user('BUYER');
  supplier = await t.user('SUPPLIER', { name: 'Real Factory' });
  rival = await t.user('SUPPLIER');
  admin = await t.user('BUYER', { name: 'Root' });
  await t.prisma.user.update({ where: { id: admin.me.id }, data: { platformRole: 'ADMIN' } });
  categoryId = (await t.prisma.category.findUniqueOrThrow({ where: { slug: 'tote-bags' } })).id;
}, 60_000);
afterAll(() => t?.close());

describe('a product that is not published', () => {
  for (const how of ['BLOCKED', 'DRAFT', 'ARCHIVED'] as const) {
    it(`is nowhere to be found once ${how}`, async () => {
      const p = await product(`Zanzibar satchel ${how}`);
      const fan = await t.user('BUYER');
      await fan.put(`/saved/products/${p.id}`).expect(200);
      await fan.get(`/products/${p.slug}`).expect(200);
      await supplier.put('/manage/storefront', { ...(await get<object>('/manage/storefront', supplier)), featuredProductIds: [p.id] }).expect(200);
      expect((await search(`zanzibar ${how}`)).total).toBe(1);

      if (how === 'BLOCKED') await admin.post(`/admin/products/${p.id}/block`, { blocked: true, reason: 'Fake' }).expect(201);
      else await supplier.post(`/manage/products/${p.id}/status`, { status: how }).expect(201);

      const store = await get<Storefront>(`/suppliers/${supplier.me.org!.slug}`);
      const home = await get<HomeFeed>('/home', fan);
      const everywhere = JSON.stringify([
        await search(`zanzibar ${how}`), await get('/products?sort=newest&pageSize=60'), await get(`/products/compare?ids=${p.id}`, fan), await get('/products/white-cotton-tote/similar'), await get('/saved', fan), await get('/recent', fan), home, store, await get('/suppliers?q=real'),
      ]);
      expect(everywhere).not.toContain(p.id);
      expect(everywhere).not.toContain(p.body.images[0]!.url);
      // The supplier sees it no more than anyone else on the public side.
      for (const who of [t.guest, fan, supplier, admin]) for (const path of [`/products/${p.slug}`, `/products/${p.slug}/similar`, `/products/${p.slug}/reviews`]) expect((await who.get(path)).status, path).toBe(404);
      const refused = await Promise.all([
        fan.put(`/saved/products/${p.id}`), fan.post('/cart', { variantId: p.variantId, quantity: 1 }), fan.post('/conversations', { productId: p.id, clientId: randomUUID(), text: 'Hello' }), fan.post('/reports', { targetType: 'PRODUCT', targetId: p.id, reason: 'FRAUD' }),
      ]);
      expect(refused.map((r) => r.status)).toEqual([404, 404, 404, 404]);
      const chat = await fan.post('/conversations', { supplierOrgId: supplier.me.org!.id, clientId: randomUUID(), text: 'Hello' });
      expect((await fan.post(`/conversations/${chat.body.id}/messages`, { clientId: randomUUID(), productId: p.id })).status).toBe(400);
    });
  }

  it('can be corrected by its supplier while blocked, without lifting the block', async () => {
    const p = await product('Blocked but fixable');
    await admin.post(`/admin/products/${p.id}/block`, { blocked: true }).expect(201);
    const race = await Promise.all([supplier.put(`/manage/products/${p.id}`, { ...p.body, title: { en: 'Fixed' } }), ...['PUBLISHED', 'DRAFT', 'ARCHIVED'].map((status) => supplier.post(`/manage/products/${p.id}/status`, { status }))]);
    expect(race.map((r) => r.status)).toEqual([200, 403, 403, 403]);
    expect((await get<{ status: string }>(`/manage/products/${p.id}`, supplier)).status).toBe('BLOCKED');
    expect((await search('fixed')).items.some((x) => x.id === p.id)).toBe(false);
  });

  it('stays blocked when the block and a publish arrive together', async () => {
    const p = await product('Raced');
    await Promise.all([admin.post(`/admin/products/${p.id}/block`, { blocked: true }), ...Array.from({ length: 5 }, (_, i) => supplier.post(`/manage/products/${p.id}/status`, { status: i % 2 ? 'PUBLISHED' : 'DRAFT' }))]);
    expect((await t.prisma.product.findUniqueOrThrow({ where: { id: p.id } })).status).toBe('BLOCKED');
  });
});

describe('another company', () => {
  it('cannot read or change a product, its stock, its pictures or its storefront', async () => {
    const p = await product('Private edits');
    const before = await get(`/manage/products/${p.id}`, supplier);
    for (const [who, status] of [[rival, 404], [buyer, 403], [admin, 403], [t.guest, 401]] as const) {
      const res = await Promise.all([who.get(`/manage/products/${p.id}`), who.put(`/manage/products/${p.id}`, p.body), who.post(`/manage/products/${p.id}/status`, { status: 'ARCHIVED' }), who.patch(`/manage/variants/${p.variantId}`, { stock: 0, stockBefore: 5 })]);
      expect(res.map((r) => r.status)).toEqual([status, status, status, status]);
    }
    const picture = await (await import('sharp')).default({ create: { width: 8, height: 8, channels: 3, background: '#224466' } }).png().toBuffer();
    const file = (await supplier.upload('/files?purpose=PRODUCT', picture, 'a.png')).body as { url: string };
    expect((await rival.post('/manage/products', { ...p.body, sku: 'STOLEN', images: [{ url: file.url }] })).status).toBe(400);
    expect((await rival.put('/manage/storefront', { ...(await get<object>('/manage/storefront', rival)), featuredProductIds: [p.id] })).status).toBe(400);
    expect((await rival.put('/manage/storefront', { ...(await get<object>('/manage/storefront', rival)), logoUrl: file.url })).status).toBe(400);
    expect(await get(`/manage/products/${p.id}`, supplier)).toEqual(before);
  });

  it('cannot review what it did not buy, even with a borrowed order id', async () => {
    const order = await t.prisma.order.findFirstOrThrow({ where: { status: 'DELIVERED', items: { some: { productId: { not: null } } } }, include: { items: true } });
    const target = order.items[0]!.productId!;
    const before = await t.prisma.review.count();
    for (const who of [buyer, supplier, rival]) expect((await who.post(`/products/${target}/reviews`, { orderId: order.id, rating: 1, body: 'Never bought this' })).status).toBe(404);
    expect(await t.prisma.review.count()).toBe(before);
  });
});

describe('hostile input', () => {
  it('gives no way to inject SQL or patterns', async () => {
    for (const q of ["' OR 1=1 --", '"; DROP TABLE "Order"; --', '(((((', '[a-z]+', '.*', 'a{1000000}', '\\y\\m', '%', '_', '$1', 'tote|hat', '(?i)TOTE']) {
      const r = await t.guest.get(`/products?q=${encodeURIComponent(q)}`);
      expect(r.status, q).toBe(200);
      expect((await t.guest.get(`/suppliers?q=${encodeURIComponent(q)}`)).status, q).toBe(200);
      expect((await supplier.get(`/manage/products?q=${encodeURIComponent(q)}`)).status, q).toBe(200);
      for (const list of ['products', 'users']) expect((await admin.get(`/admin/${list}?q=${encodeURIComponent(q)}`)).status, q).toBe(200);
    }
    for (const q of ['.*', '_', '[a-z]+']) expect((await search(q)).total, q).toBe(0);
    // One real listing has a percent sign in its material; as a wildcard this would return everything.
    expect((await search('%')).total).toBe(1);
    for (const q of ['%', '_', '\\']) expect((await get<unknown[]>(`/admin/products?q=${encodeURIComponent(q)}`, admin)), q).toEqual([]);
    for (const extra of ['category=bags%27%20OR%201=1', 'country=%27%27']) expect((await get<ProductSearchResult>(`/products?${extra}`)).total).toBe(0);
    expect((await t.guest.get('/products?sort=id;DROP')).status).toBe(400);
  });

  it('answers unstorable characters and absurd nesting with a refusal', async () => {
    const p = await product('Storable');
    for (const bad of ['Nul \u0000 byte', 'Half \ud83d emoji']) {
      const res = await Promise.all([
        supplier.post('/manage/products', { ...p.body, sku: bad }), supplier.put(`/manage/products/${p.id}`, { ...p.body, tags: [bad] }), supplier.post('/manage/verification', { licenseNumber: bad }),
        buyer.post('/reports', { targetType: 'PRODUCT', targetId: p.id, reason: 'OTHER', detail: bad }), buyer.post('/reports', { targetType: 'PRODUCT', targetId: bad, reason: 'OTHER' }),
        admin.post(`/admin/products/${p.id}/block`, { blocked: true, reason: bad }), admin.post(`/admin/suppliers/${rival.me.org!.id}/decision`, { status: 'REJECTED', note: bad, seen: { name: 'x', names: {}, licenseNumber: null } }),
      ]);
      expect(res.map((r) => r.status), bad).toEqual(Array(7).fill(400));
    }
    const paths = await Promise.all([admin.post('/admin/products/%00/block', { blocked: true }), admin.post('/admin/users/%00/disable', { disabled: true }), admin.post('/admin/reports/%00/resolve'), admin.post('/admin/suppliers/%00/decision', { status: 'VERIFIED', seen: { name: 'x', names: {}, licenseNumber: null } })]);
    expect(paths.map((r) => r.status)).toEqual([404, 404, 404, 404]);
    for (const list of ['products', 'users']) expect((await admin.get(`/admin/${list}?q=%00`)).status).toBe(400);
    // Sent by hand, because the test client cannot write anything this deep either.
    const deep = await fetch(`${t.url}/api/search/interpret`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: `{"locale":"en","text":${'['.repeat(20_000)}${']'.repeat(20_000)}}` });
    expect(deep.status).toBe(400);
  });
});

describe('administration', () => {
  it('cuts off a disabled person at once: requests, live connection and new connections', async () => {
    const target = await t.user('BUYER');
    const live = await target.socket();
    const ticket = (await target.post('/realtime/ticket')).body.ticket as string;
    const gone = new Promise<void>((resolve) => live.once('disconnect', () => resolve()));
    await admin.post(`/admin/users/${target.me.id}/disable`, { disabled: true }).expect(201);
    await gone;
    expect((await target.get('/cart')).status).toBe(401);
    expect((await target.post('/realtime/ticket')).status).toBe(401);
    const { io } = await import('socket.io-client');
    const late = io(t.url, { transports: ['websocket'], forceNew: true, reconnection: false, auth: { ticket } });
    await new Promise<void>((resolve, reject) => { late.once('connect_error', () => resolve()); late.once('connect', () => reject(new Error('A disabled person connected'))); });
    late.disconnect();
  });

  it('blocks once and audits once when several administrators act together', async () => {
    const p = await product('Blocked by many');
    await Promise.all(Array.from({ length: 6 }, () => admin.post(`/admin/products/${p.id}/block`, { blocked: true })));
    expect(await t.prisma.auditLog.count({ where: { action: 'product.block', target: p.id } })).toBe(1);
    const told = await until(async () => { const list = await get<{ type: string; params: { title?: string } }[]>('/notifications', supplier); const mine = list.filter((x) => x.type === 'PRODUCT_BLOCKED' && x.params.title === 'Blocked by many'); return mine.length ? mine : null; });
    expect(told).toHaveLength(1);
  });
});

describe('reports', () => {
  it('open once however often the button is pressed at the same moment', async () => {
    const p = await product('Reported');
    const res = await Promise.all(Array.from({ length: 8 }, () => buyer.post('/reports', { targetType: 'PRODUCT', targetId: p.id, reason: 'FRAUD' })));
    expect(res.map((r) => r.status)).toEqual(Array(8).fill(201));
    expect(await t.prisma.report.count({ where: { targetId: p.id } })).toBe(1);
  });
});

describe('running the seed again', () => {
  it('brings back a missing order even after its variant was removed', async () => {
    const item = await t.prisma.orderItem.findFirstOrThrow({ where: { variantId: { not: null }, order: { isDemo: true, conversationId: null, reviews: { none: {} } } } });
    await t.prisma.order.delete({ where: { id: item.orderId } });
    await t.prisma.productVariant.delete({ where: { id: item.variantId! } });
    expect(await seedDemo(t.prisma)).toMatchObject({ orders: 1, products: 0 });
    expect(await t.prisma.orderItem.findUnique({ where: { id: item.id } })).toMatchObject({ variantId: null, quantity: item.quantity });
  });
});

/** Judged against the real demo catalogue: what must lead, and what must never appear. */
describe('search on the demo catalogue', () => {
  const kinds = (r: ProductSearchResult) => r.items.map((p) => p.categorySlug);
  const HATS = ['baseball-caps', 'trucker-caps', 'beanies', 'bucket-hats', 'straw-hats'];
  const BAGS = ['backpacks', 'tote-bags', 'duffel-bags', 'crossbody-bags', 'briefcases'];
  const SHIRTS = ['t-shirts', 'polo-shirts', 'linen-shirts', 'dress-shirts', 'overshirts'];
  const cases: [string, string[], string[]?][] = [
    ['canvas tote bag', ['tote-bags']], ['mens leather backpack', ['backpacks'], ['backpacks']], ['baseball cap', ['baseball-caps'], ['baseball-caps']], ['bucket hats', ['bucket-hats'], ['bucket-hats']], ["women's straw hat", ['straw-hats'], ['straw-hats']],
    ['linen shirt', ['linen-shirts'], ['linen-shirts']], ['white t shirt', ['t-shirts'], SHIRTS], ['tshirts', ['t-shirts'], SHIRTS], ['leather boots', ['boots'], ['boots']], ['trainers', ['sneakers'], ['sneakers']], ['laptop bag', ['backpacks'], BAGS],
    ['custom logo caps', ['baseball-caps'], HATS], ['hat', HATS, HATS], ['womens sandals', ['sandals'], ['sandals']], ['wholesale logo tote bags', ['tote-bags'], BAGS],
    ['帆布包', BAGS, BAGS], ['帆布托特包', ['tote-bags']], ['双肩包', ['backpacks'], ['backpacks']], ['书包', ['backpacks'], ['backpacks']], ['真皮女包', BAGS, BAGS], ['电脑包', ['backpacks'], BAGS], ['帽子', HATS, HATS], ['定制帽子', HATS, HATS], ['冬天的帽子', ['beanies'], HATS],
    ['渔夫帽', ['bucket-hats'], ['bucket-hats']], ['白衬衫', ['dress-shirts'], SHIRTS], ['衬衣', ['dress-shirts', 'overshirts'], SHIRTS], ['纯棉T恤', ['t-shirts'], ['t-shirts']], ['运动鞋', ['sneakers'], ['sneakers']], ['男士皮鞋', ['dress-shoes'], ['dress-shoes']], ['女士凉鞋', ['sandals'], ['sandals']],
  ];
  it.each(cases)('%s', async (q, first, only) => {
    const r = await search(q);
    expect(r.total).toBeGreaterThan(0);
    expect(first).toContain(kinds(r)[0]);
    if (only) expect([...new Set(kinds(r))].filter((k) => !only.includes(k))).toEqual([]);
  });

  it('finds every hat for "hat", and stays honest about what nobody sells', async () => {
    const hats = await t.prisma.product.count({ where: { status: 'PUBLISHED', category: { slug: { in: HATS } } } });
    expect((await search('hats')).total).toBe(hats);
    expect((await search('帽子')).total).toBe(hats);
    for (const q of ['submarine', '潜水艇', 'organic cotton tee', '手表']) expect((await search(q)).total, q).toBe(0);
  });

  it('puts products that say who they are for first, and still shows the rest', async () => {
    const p = await product("Ladies' canvas tote");
    const r = await search('canvas tote for women');
    expect(r.items[0]!.id).toBe(p.id);
    expect(r.total).toBeGreaterThan(1);
  });

  it('finds suppliers by what they make', async () => {
    const names = async (q: string) => (await get<{ items: SupplierCard[] }>(`/suppliers?q=${encodeURIComponent(q)}`)).items;
    for (const q of ['帽子', 'hat factory', '帽子工厂']) {
      const found = await names(q);
      expect(found.length, q).toBeGreaterThan(0);
      expect(found[0]!.categories.some((c) => HATS.includes(c)), q).toBe(true);
    }
  });
});

describe('query counts', () => {
  it('do not grow with the number of rows', async () => {
    const many = await Promise.all(Array.from({ length: 12 }, (_, i) => product(`Counted ${i}`)));
    for (const p of many) await buyer.put(`/saved/products/${p.id}`).expect(200);
    for (const p of many) await buyer.post('/cart', { variantId: p.variantId, quantity: 1 }).expect(201);
    const row = (i: number) => ({ number: `O-C${i}`, kind: 'RETAIL' as const, buyerOrgId: buyer.me.org!.id, supplierOrgId: supplier.me.org!.id, placedById: buyer.me.id, currency: 'USD', subtotal: 1, total: 1, items: { create: { title: { en: 'x' }, quantity: 1, unitPrice: 1, lineTotal: 1 } }, events: { create: { stage: 'PLACED' as const } } });
    for (let i = 0; i < 20; i++) await t.prisma.order.create({ data: row(i) });
    const light = await t.user('BUYER');
    await light.put(`/saved/products/${many[0]!.id}`); await light.post('/cart', { variantId: many[0]!.variantId, quantity: 1 }); await light.get('/orders');

    const cost = (path: string, who: Pick<TestUser, 'get'>) => queries(() => who.get(path).expect(200));
    const pairs: [string, () => Promise<number>, () => Promise<number>][] = [
      ['products', () => cost('/products?pageSize=2', t.guest), () => cost('/products?pageSize=60', t.guest)],
      ['suppliers', () => cost('/suppliers?pageSize=1', t.guest), () => cost('/suppliers?pageSize=60', t.guest)],
      ['saved', () => cost('/saved', light), () => cost('/saved', buyer)],
      ['cart', () => cost('/cart', light), () => cost('/cart', buyer)],
      ['manage', () => cost('/manage/products?q=counted%201', supplier), () => cost('/manage/products', supplier)],
      ['orders', () => cost('/orders?status=SHIPPED', buyer), () => cost('/orders', buyer)],
    ];
    const seen: Record<string, [number, number]> = {};
    for (const [name, few, lots] of pairs) { await few(); seen[name] = [await few(), await lots()]; }
    if (process.env.TEST_LOG) process.stderr.write(`${JSON.stringify(seen)}\n`);
    // An empty page skips loading its relations, so a few statements more is not growth per row.
    for (const [name, [few, lots]] of Object.entries(seen)) expect(lots - few, `${name} ${few} -> ${lots}`).toBeLessThanOrEqual(6);
    for (const path of ['/admin/products', '/admin/users', '/admin/suppliers', '/admin/audit']) expect(await cost(path, admin), path).toBeLessThanOrEqual(9);
    // Each kind of reported thing is one lookup, however many reports there are.
    const reports = (n: number) => Promise.all(many.slice(0, n).map((p) => light.post('/reports', { targetType: 'PRODUCT', targetId: p.id, reason: 'SPAM' }).expect(201)));
    await reports(1);
    const one = await cost('/admin/reports', admin);
    await reports(many.length);
    expect(await cost('/admin/reports', admin)).toBeLessThanOrEqual(one);
    expect(await cost('/home', buyer)).toBeLessThanOrEqual(75);
  });
});
