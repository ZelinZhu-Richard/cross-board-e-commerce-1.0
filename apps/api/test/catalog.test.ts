import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { HomeFeed, ProductCard, ProductDetail, ProductSearchResult, SupplierCard } from '@zelo/shared';
import { startTestApp, until, type TestApp, type TestUser } from './harness.js';

let t: TestApp;
let buyer: TestUser;
let supplier: TestUser;
let german: TestUser;
const cat: Record<string, string> = {};
let n = 0;

interface Seed {
  en?: string; zh?: string; description?: string; category?: string; tags?: string[]; sku?: string; currency?: string; retail?: number | null; tiers?: [number, number][]; moq?: number; lead?: number;
  ready?: boolean; custom?: boolean; status?: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED' | 'BLOCKED'; rating?: number; sold?: number; org?: TestUser; stock?: number;
}
async function product(s: Seed) {
  n += 1;
  const translations = [...(s.en ? [{ locale: 'en', title: s.en, description: s.description ?? 'Plain words' }] : []), ...(s.zh ? [{ locale: 'zh', title: s.zh, description: '普通说明' }] : [])];
  return t.prisma.product.create({
    data: {
      slug: `p-${n}`, orgId: (s.org ?? supplier).me.org!.id, categoryId: cat[s.category ?? 'totes']!, sku: s.sku ?? `SKU-${n}`, status: s.status ?? 'PUBLISHED', currency: s.currency ?? 'USD', retailPrice: s.retail === undefined ? 2000 : s.retail, moq: s.moq ?? 1,
      leadTimeMaxDays: s.lead ?? 30, readyToShip: s.ready ?? false, customizable: s.custom ?? false, tags: s.tags ?? [], ratingAvg: s.rating ?? 0, ratingCount: s.rating ? 10 : 0, soldCount: s.sold ?? 0, publishedAt: new Date(Date.now() + n * 1000),
      translations: { create: translations }, images: { create: { url: `https://example.test/${n}.jpg` } }, priceTiers: { create: (s.tiers ?? []).map(([minQty, unitPrice]) => ({ minQty, unitPrice })) }, variants: { create: { sku: 'V1', options: {}, stock: s.stock ?? 5 } },
    },
  });
}
const find = async (query: Record<string, string | number>) => {
  const res = await t.guest.get(`/products?${new URLSearchParams(Object.entries(query).map(([k, v]): [string, string] => [k, String(v)]))}`);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body as ProductSearchResult;
};
const titles = (r: { items: ProductCard[] }) => r.items.map((p) => p.title.en ?? p.title.zh);

beforeAll(async () => {
  t = await startTestApp();
  buyer = await t.user('BUYER', { name: 'Maria Lopez' });
  supplier = await t.user('SUPPLIER', { name: 'Guangzhou Star' });
  german = await t.user('SUPPLIER', { name: 'Berlin Werk', locale: 'en' });
  await t.prisma.organization.update({ where: { id: german.me.org!.id }, data: { country: 'DE' } });
  await t.prisma.supplierProfile.update({ where: { orgId: german.me.org!.id }, data: { status: 'VERIFIED', capabilities: ['OEM'], minOrderQty: 200, tagline: { en: 'Hats since 1990' } } });
  const add = async (slug: string, zh: string, parent?: string) => { cat[slug] = (await t.prisma.category.create({ data: { slug, names: { en: slug, zh }, parentId: parent ? cat[parent] : null } })).id; };
  await add('bags', '包'); await add('totes', '托特包', 'bags'); await add('backpacks', '双肩包', 'bags'); await add('hats', '帽子'); await add('empty', '空');
  await product({ en: 'Canvas tote', zh: '帆布 托特包', tags: ['eco'], sku: 'CT-100', retail: 2000, tiers: [[100, 500], [1000, 300]], moq: 100, rating: 4.5, custom: true });
  await product({ en: 'Large canvas tote with pocket', zh: '大号 单肩包', retail: 3000, sold: 500 });
  await product({ en: 'Leather backpack', zh: '真皮双肩包', category: 'backpacks', currency: 'CNY', retail: 7100, lead: 10, ready: true, rating: 4.9 });
  await product({ en: 'Wool cap', zh: '羊毛帽', category: 'hats', org: german, retail: null, tiers: [[50, 1000], [500, 800]], moq: 50, description: 'Goes well with a canvas tote' });
  await product({ zh: '帆布鞋', category: 'hats', retail: 900 });
  await product({ en: '100% cotton_cap', category: 'hats', org: german, retail: 1500 });
  for (const status of ['DRAFT', 'ARCHIVED', 'BLOCKED'] as const) await product({ en: `Canvas tote ${status}`, status });
});
afterAll(() => t?.close());

describe('search', () => {
  it('needs every word somewhere and puts an exact title first', async () => {
    const r = await find({ q: 'canvas TOTE' });
    expect(titles(r)).toEqual(['Canvas tote', 'Large canvas tote with pocket', 'Wool cap']);
    expect(r.total).toBe(3);
    expect(titles(await find({ q: 'totes pocket' }))).toEqual(['Large canvas tote with pocket']);
    expect((await find({ q: 'canvas submarine' })).total).toBe(0);
  });

  it('finds tags, codes and supplier names', async () => {
    expect(titles(await find({ q: 'eco' }))).toEqual(['Canvas tote']);
    expect(titles(await find({ q: 'ct-100' }))).toEqual(['Canvas tote']);
    expect((await find({ q: 'berlin' })).total).toBe(2);
  });

  it('cuts Chinese words into pieces without becoming careless', async () => {
    const zh = async (q: string) => (await find({ q })).items.map((p) => p.title.zh);
    expect(await zh('帆布托特包')).toEqual(['帆布 托特包']);
    expect(await zh('托特包帆布')).toEqual(['帆布 托特包']);
    expect(await zh('帆布包')).toEqual(['帆布 托特包']);
    expect(await zh('帆布')).toHaveLength(2);
    expect(await zh('真皮双肩包')).toEqual(['真皮双肩包']);
    expect(await zh('塑料双肩包')).toEqual([]);
  });

  it('treats % and _ as ordinary characters', async () => {
    expect(titles(await find({ q: '%' }))).toEqual(['100% cotton_cap']);
    expect(titles(await find({ q: 'cotton_c' }))).toEqual(['100% cotton_cap']);
    expect((await find({ q: 'cotto__c' })).total).toBe(0);
    expect((await find({ q: '100%cap' })).total).toBe(0);
  });

  it('never shows a product that is not published', async () => {
    const all = await find({ pageSize: 60 });
    expect(all.total).toBe(6);
    expect(titles(all).join()).not.toMatch(/DRAFT|ARCHIVED|BLOCKED/);
    expect((await t.guest.get('/products/p-7')).status).toBe(404);
    expect((await supplier.get('/products/p-7')).status).toBe(404);
  });

  it('filters by how the product is sold', async () => {
    expect((await find({ mode: 'retail' })).total).toBe(5);
    expect(titles(await find({ mode: 'wholesale' })).sort()).toEqual(['Canvas tote', 'Wool cap']);
    expect(titles(await find({ mode: 'custom' }))).toEqual(['Canvas tote']);
    expect(titles(await find({ readyToShip: 'true' }))).toEqual(['Leather backpack']);
    expect((await find({ readyToShip: 'false' })).total).toBe(6);
    expect(titles(await find({ maxLeadDays: 10 }))).toEqual(['Leather backpack']);
    expect((await find({ quantity: 60 })).items.map((p) => p.moq)).not.toContain(100);
  });

  it('compares prices across currencies, at the quantity asked for', async () => {
    // 71 yuan is 10 dollars at the reference rate.
    expect(titles(await find({ minPrice: 9.99, maxPrice: 10.01 }))).toEqual(['Leather backpack']);
    expect(titles(await find({ minPrice: 71, maxPrice: 71, currency: 'CNY' }))).toEqual(['Leather backpack']);
    expect(titles(await find({ quantity: 100, maxPrice: 5, mode: 'wholesale' }))).toEqual(['Canvas tote']);
    expect((await find({ quantity: 100, maxPrice: 3 })).total).toBe(0);
    expect(titles(await find({ quantity: 1000, maxPrice: 3 }))).toEqual(['Canvas tote']);
    const prices = titles(await find({ sort: 'price_asc', mode: 'retail' }));
    expect(prices).toEqual(['帆布鞋', 'Leather backpack', '100% cotton_cap', 'Canvas tote', 'Large canvas tote with pocket']);
    expect(titles(await find({ sort: 'price_desc', mode: 'retail' }))).toEqual([...prices].reverse());
  });

  it('includes everything below a category, and facets honour the other filters only', async () => {
    const bags = await find({ category: 'bags' });
    expect(bags.total).toBe(3);
    expect(Object.fromEntries(bags.facets.categories.map((c) => [c.slug, c.count]))).toEqual({ bags: 3, totes: 2, backpacks: 1, hats: 3 });
    expect(bags.facets.countries).toEqual([{ country: 'CN', count: 3 }]);
    const de = await find({ country: 'de' });
    expect(de.total).toBe(2);
    expect(de.facets.categories).toEqual([{ slug: 'hats', names: { en: 'hats', zh: '帽子' }, count: 2 }]);
    expect(de.facets.countries).toHaveLength(2);
    expect((await find({ verified: 'true' })).total).toBe(2);
    expect((await find({ category: 'no-such-thing' })).total).toBe(0);
    // Choosing a facet returns exactly the number it promised.
    for (const f of (await find({})).facets.categories) expect((await find({ category: f.slug })).total).toBe(f.count);
  });

  it('pages without gaps or repeats', async () => {
    const pages = await Promise.all([1, 2, 3].map((page) => find({ page, pageSize: 2 })));
    expect(new Set(pages.flatMap((p) => p.items.map((i) => i.id))).size).toBe(6);
    expect((await find({ page: 400 })).items).toEqual([]);
  });

  it('answers hostile input with a result or a clear refusal, never a crash', async () => {
    for (const q of [encodeURIComponent("'; DROP TABLE \"Product\"; --"), encodeURIComponent('\\'), encodeURIComponent('!!!'), encodeURIComponent('包'.repeat(200)), encodeURIComponent('a '.repeat(100)), encodeURIComponent('💼👜')]) {
      expect((await t.guest.get(`/products?q=${q}`)).status, q).toBe(200);
      expect((await t.guest.get(`/suppliers?q=${q}`)).status, q).toBe(200);
    }
    for (const q of ['q=%00', 'country=%00%00', 'pageSize=5000', 'page=0', 'mode=steal', 'minPrice=-1', 'currency=BTC', 'q=a&q=b', `q=${'x'.repeat(300)}`]) expect((await t.guest.get(`/products?${q}`)).status, q).toBe(400);
    for (const q of ['minPrice=1e300', 'maxPrice=1e308', 'quantity=9007199254740991', 'maxLeadDays=9007199254740991']) expect((await t.guest.get(`/products?${q}`)).status, q).toBe(200);
    for (const p of ['/products/%00', '/products/..%2F..%2Fetc', '/suppliers/%27%20OR%201=1']) expect((await t.guest.get(p)).status, p).toBe(404);
  });
});

describe('product pages', () => {
  it('shows the whole product with its supplier and category path', async () => {
    const res = await t.guest.get('/products/p-1');
    const p = res.body as ProductDetail;
    expect(p).toMatchObject({ title: { en: 'Canvas tote', zh: '帆布 托特包' }, tierRange: { min: 300, max: 500 }, priceTiers: [{ minQty: 100, unitPrice: 500 }, { minQty: 1000, unitPrice: 300 }], saved: false, categoryPath: [{ slug: 'bags' }, { slug: 'totes' }] });
    expect(p.supplierCard).toMatchObject({ id: supplier.me.org!.id, productCount: 4, responseMinutes: null, verified: false });
    expect(p.variants).toHaveLength(1);
  });

  it('reads both ways of storing specifications', async () => {
    const id = (await t.prisma.product.findUniqueOrThrow({ where: { slug: 'p-1' } })).id;
    await t.prisma.product.update({ where: { id }, data: { specs: [{ key: 'material', en: 'Material', zh: '材质', value_en: 'Canvas', value_zh: '帆布' }, { key: 'size', label: { en: 'Size' }, value: { en: '40 cm' } }] } });
    expect((await t.guest.get('/products/p-1')).body.specs).toEqual([{ key: 'material', label: { en: 'Material', zh: '材质' }, value: { en: 'Canvas', zh: '帆布' } }, { key: 'size', label: { en: 'Size' }, value: { en: '40 cm' } }]);
  });

  it('compares up to four products in the order asked for', async () => {
    const ids = (await find({ sort: 'newest' })).items.map((p) => p.id);
    const res = await t.guest.get(`/products/compare?ids=${ids[2]},${ids[0]},missing,${ids[2]}`);
    expect(res.body.map((p: ProductDetail) => p.id)).toEqual([ids[2], ids[0]]);
    expect((await t.guest.get(`/products/compare?ids=${ids.slice(0, 5).join()}`)).status).toBe(400);
    expect((await t.guest.get('/products/compare')).body).toEqual([]);
  });

  it('suggests similar products, nearest category first', async () => {
    const similar = (await t.guest.get('/products/p-1/similar')).body as ProductCard[];
    expect(similar.map((p) => p.slug)).toEqual(['p-2', 'p-3']);
    expect((await t.guest.get('/products/none/similar')).status).toBe(404);
  });
});

describe('recent, saved and home', () => {
  it('remembers the last 50 products a signed-in person opened, once each', async () => {
    const reader = await t.user('BUYER');
    const views = await Promise.all(Array.from({ length: 5 }, () => reader.get('/products/p-1')));
    expect(views.every((r) => r.status === 200)).toBe(true);
    await reader.get('/products/p-3');
    expect((await reader.get('/recent')).body.map((p: ProductCard) => p.slug)).toEqual(['p-3', 'p-1']);
    const old = await Promise.all(Array.from({ length: 55 }, () => product({ en: 'Old', status: 'ARCHIVED' })));
    await t.prisma.recentView.createMany({ data: old.map((p, i) => ({ userId: reader.me.id, productId: p.id, viewedAt: new Date(Date.now() - (i + 1) * 60_000) })) });
    await reader.get('/products/p-2');
    expect(await t.prisma.recentView.count({ where: { userId: reader.me.id } })).toBe(50);
    expect((await reader.get('/recent')).body.map((p: ProductCard) => p.slug)).toEqual(['p-2', 'p-3', 'p-1']);
    expect((await t.guest.get('/recent')).status).toBe(401);
  });

  it('saves and unsaves safely however often it is clicked', async () => {
    const id = (await t.prisma.product.findUniqueOrThrow({ where: { slug: 'p-1' } })).id;
    const org = german.me.org!.id;
    const clicks = await Promise.all([1, 2, 3, 4].flatMap(() => [buyer.put(`/saved/products/${id}`), buyer.put(`/saved/suppliers/${org}`)]));
    expect(clicks.map((r) => r.status)).toEqual(Array(8).fill(200));
    const saved = (await buyer.get('/saved')).body as { products: ProductCard[]; suppliers: SupplierCard[] };
    expect(saved.products.map((p) => p.slug)).toEqual(['p-1']);
    expect(saved.suppliers.map((s) => s.id)).toEqual([org]);
    expect((await buyer.get('/products/p-1')).body.saved).toBe(true);
    expect((await supplier.get('/products/p-1')).body.saved).toBe(false);
    expect((await buyer.get(`/suppliers/${german.me.org!.slug}`)).body.saved).toBe(true);
    await buyer.delete(`/saved/products/${id}`).expect(200);
    await buyer.delete(`/saved/products/${id}`).expect(200);
    expect((await buyer.get('/saved')).body.products).toEqual([]);
    const draft = await t.prisma.product.findFirstOrThrow({ where: { status: 'DRAFT' } });
    expect((await buyer.put(`/saved/products/${draft.id}`)).status).toBe(404);
    expect((await buyer.put(`/saved/suppliers/${buyer.me.org!.id}`)).status).toBe(404);
    expect((await t.guest.put(`/saved/products/${id}`)).status).toBe(401);
  });

  it('builds the home page from real data and recommends what fits', async () => {
    const guest = (await t.guest.get('/home')).body as HomeFeed;
    expect(guest.categories.find((c) => c.slug === 'bags')).toMatchObject({ productCount: 3, children: [{ slug: 'backpacks', productCount: 1 }, { slug: 'totes', productCount: 2 }] });
    expect(guest.newest[0]!.slug).toBe('p-6');
    expect(guest.readyToShip.map((p) => p.slug)).toEqual(['p-3']);
    expect(guest.customizable.map((p) => p.slug)).toEqual(['p-1']);
    expect(guest.bulk.map((p) => p.slug)).toEqual(['p-1', 'p-4']);
    expect(guest.suppliers.map((s) => s.verified)).toEqual([true, false]);
    expect(guest.recent).toEqual([]);
    expect(guest.recommended[0]!.slug).toBe('p-3');

    const fan = await t.user('BUYER');
    await fan.get('/products/p-4');
    const mine = (await fan.get('/home')).body as HomeFeed;
    expect(mine.recent.map((p) => p.slug)).toEqual(['p-4']);
    const slugs = mine.recommended.map((p) => p.slug);
    expect(slugs).not.toContain('p-4');
    expect(new Set(slugs.slice(0, 2))).toEqual(new Set(['p-5', 'p-6']));
    expect(slugs[2]).toBe('p-3');
  });
});

describe('suppliers', () => {
  it('lists companies that have something to show, verified first, with filters', async () => {
    const empty = await t.user('SUPPLIER');
    const all = (await t.guest.get('/suppliers')).body;
    expect(all.items.map((s: SupplierCard) => s.id)).toEqual([german.me.org!.id, supplier.me.org!.id]);
    expect(all.items[0]).toMatchObject({ categories: ['hats'], productCount: 2, previewImages: [{ url: expect.any(String), isAi: false }, { url: expect.any(String), isAi: false }] });
    // The label comes with the picture, also when only one of two products sharing it says so.
    const hats = await t.prisma.product.findMany({ where: { orgId: german.me.org!.id }, orderBy: { slug: 'asc' } });
    await t.prisma.productImage.updateMany({ where: { productId: hats[0]!.id }, data: { isAi: true } });
    const previews = async () => ((await t.guest.get(`/suppliers/${german.me.org!.slug}`)).body as SupplierCard).previewImages.map((i) => i.isAi).sort();
    expect(await previews()).toEqual([false, true]);
    const [ai] = await t.prisma.productImage.findMany({ where: { productId: hats[0]!.id } });
    await t.prisma.productImage.updateMany({ where: { productId: hats[1]!.id }, data: { url: ai!.url } });
    expect(await previews()).toEqual([true]);
    const ids = async (q: string) => (await t.guest.get(`/suppliers?${q}`)).body.items.map((s: SupplierCard) => s.id);
    expect(await ids('q=hats since')).toEqual([german.me.org!.id]);
    expect(await ids('category=bags')).toEqual([supplier.me.org!.id]);
    expect(await ids('capability=OEM')).toEqual([german.me.org!.id]);
    expect(await ids('quantity=100')).toEqual([supplier.me.org!.id]);
    expect(await ids('country=DE&verified=true')).toEqual([german.me.org!.id]);
    expect((await t.guest.get(`/suppliers/${empty.me.org!.slug}`)).status).toBe(200);
    expect((await t.guest.get(`/suppliers/${buyer.me.org!.slug}`)).status).toBe(404);
  });

  it('measures response time from real replies, only with enough of them', async () => {
    const fast = await t.user('SUPPLIER', { name: 'Fast Factory' });
    await product({ en: 'Fast hat', category: 'hats', org: fast });
    const card = async () => (await t.guest.get(`/suppliers/${fast.me.org!.slug}`)).body.responseMinutes;
    const c = await t.prisma.conversation.create({ data: { buyerOrgId: buyer.me.org!.id, supplierOrgId: fast.me.org!.id, subject: 'x' } });
    let seq = 0;
    const base = Date.now() - 86_400_000;
    const say = (who: TestUser, minute: number, kind: 'TEXT' | 'SYSTEM' = 'TEXT', from = base) => t.prisma.message.create({ data: { conversationId: c.id, seq: ++seq, clientId: `m-${seq}`, kind, senderId: who.me.id, senderOrgId: who.me.org!.id, text: 'hi', createdAt: new Date(from + minute * 60_000) } });
    // Older than 90 days: ignored.
    await say(buyer, 0, 'TEXT', base - 100 * 86_400_000); await say(fast, 5000, 'TEXT', base - 100 * 86_400_000);
    // Two buyer messages in a row wait from the first; a system line is not an answer.
    await say(buyer, 0); await say(buyer, 8); await say(fast, 9, 'SYSTEM'); await say(fast, 10); await say(fast, 11);
    await say(buyer, 100); await say(fast, 120);
    expect(await card()).toBeNull();
    await say(buyer, 200); await say(fast, 290);
    await say(buyer, 400);
    // The answer is kept for ten minutes.
    expect(await card()).toBeNull();
    const { RedisService } = await import('../src/core/redis.js');
    const redis = t.app.get(RedisService);
    const key = redis.key('response-minutes', fast.me.org!.id);
    expect(await redis.client.ttl(key)).toBeGreaterThan(500);
    await redis.client.del(key);
    expect(await card()).toBe(20);
  });
});

describe('reviews', () => {
  const order = async (status: 'DELIVERED' | 'SHIPPED', productId: string, who = buyer) => t.prisma.order.create({
    data: { number: `O-${randomBytes(4).toString('hex')}`, kind: 'RETAIL', status, buyerOrgId: who.me.org!.id, supplierOrgId: supplier.me.org!.id, placedById: who.me.id, currency: 'USD', subtotal: 2000, total: 2000, items: { create: { productId, title: { en: 'x' }, quantity: 1, unitPrice: 2000, lineTotal: 2000 } } },
  });

  it('takes one review per delivered order and keeps the average right under pressure', async () => {
    const p = await product({ en: 'Reviewed tote' });
    const before = (await t.prisma.product.findUniqueOrThrow({ where: { id: p.id } })).updatedAt;
    const mate = await t.user('BUYER', { name: '张伟', inviteToken: (await buyer.post('/team/invites', { role: 'AGENT' })).body.token });
    const orders = await Promise.all([1, 2, 3, 4].map(() => order('DELIVERED', p.id)));
    const res = await Promise.all(orders.flatMap((o, i) => [buyer, mate].map((who) => who.post(`/products/${p.id}/reviews`, { orderId: o.id, rating: i + 2, body: 'Good stitching, arrived in 12 days' }))));
    expect(res.filter((r) => r.status === 201)).toHaveLength(4);
    expect(res.filter((r) => r.body.code === 'CONFLICT')).toHaveLength(4);
    const saved = await t.prisma.product.findUniqueOrThrow({ where: { id: p.id } });
    expect(saved).toMatchObject({ ratingAvg: 3.5, ratingCount: 4 });
    expect(saved.updatedAt).toEqual(before);
    // Whoever wrote it, nobody at the company is offered a second one.
    for (const who of [buyer, mate]) expect((await who.get(`/orders/${orders[0]!.id}`)).body.items[0].reviewed).toBe(true);
    const page = await until(async () => { const r = (await t.guest.get(`/products/${p.slug}/reviews`)).body; return r.items.every((x: { translations: object }) => 'zh' in x.translations) ? r : null; });
    expect(page).toMatchObject({ total: 4, page: 1 });
    expect(['Maria L.', '张**']).toContain(page.items[0].author);
    expect(page.items[0]).toMatchObject({ locale: 'en', translations: { zh: '[translated] Good stitching, arrived in 12 days' } });
    expect(JSON.stringify(page)).not.toContain('Lopez');
  });

  it('refuses everyone else', async () => {
    const p = await product({ en: 'Guarded tote' });
    const other = await t.user('BUYER');
    const done = await order('DELIVERED', p.id);
    const moving = await order('SHIPPED', p.id);
    const unrelated = await order('DELIVERED', (await product({ en: 'Another' })).id);
    const body = { orderId: done.id, rating: 5, body: 'Great product' };
    expect((await other.post(`/products/${p.id}/reviews`, body)).status).toBe(404);
    expect((await supplier.post(`/products/${p.id}/reviews`, body)).status).toBe(404);
    expect((await t.guest.post(`/products/${p.id}/reviews`, body)).status).toBe(401);
    expect((await buyer.post(`/products/${p.id}/reviews`, { ...body, orderId: moving.id })).body.code).toBe('ORDER_STATE');
    expect((await buyer.post(`/products/${p.id}/reviews`, { ...body, orderId: unrelated.id })).status).toBe(404);
    expect((await buyer.post(`/products/${p.id}/reviews`, { ...body, rating: 6 })).status).toBe(400);
    expect((await buyer.post(`/products/${p.id}/reviews`, { ...body, body: 'bad\u0000text' })).status).toBe(400);
    expect(await t.prisma.review.count({ where: { productId: p.id } })).toBe(0);
  });

  it('keeps the review when a translation gets a number wrong', async () => {
    const p = await product({ en: 'Numbered tote' });
    const o = await order('DELIVERED', p.id);
    const res = await buyer.post(`/products/${p.id}/reviews`, { orderId: o.id, rating: 4, body: 'AI-WRONG-NUMBER it took 12 days' });
    expect(res.status).toBe(201);
    await until(() => t.ai.calls.filter((c) => c.user.includes('it took 12 days')).length >= 2);
    await new Promise((r) => setTimeout(r, 150));
    expect((await t.guest.get(`/products/${p.slug}/reviews`)).body.items[0]).toMatchObject({ body: 'AI-WRONG-NUMBER it took 12 days', translations: {} });
  });
});

describe('sentence search', () => {
  const blank = { target: 'products' as const, capability: null, keywords: '', category: null, mode: null, minPrice: null, maxPrice: null, quantity: null, maxLeadDays: null, country: null, readyToShip: false, verified: false, sort: null };
  const ask = (text: string, locale: 'en' | 'zh' = 'en', who: Pick<TestUser, 'post'> = buyer) => who.post('/search/interpret', { text, locale });

  it('turns a sentence into filters the search accepts', async () => {
    t.ai.next('search_filters', { ...blank, keywords: 'canvas', category: 'totes', quantity: 500, maxPrice: 4, maxLeadDays: 14, verified: true });
    const res = await ask('500 canvas totes under $4 within 2 weeks from verified suppliers');
    expect(res.body).toEqual({ usedAi: true, query: { q: 'canvas', category: 'totes', quantity: 500, maxPrice: 4, currency: 'USD', maxLeadDays: 14, verified: 'true' } });
    await find(res.body.query);
    t.ai.next('search_filters', { ...blank, keywords: '帆布袋', maxPrice: 30, quantity: 500 });
    expect((await ask('我要500个帆布袋，单价不超过30元', 'zh')).body.query).toEqual({ q: '帆布袋', quantity: 500, maxPrice: 30, currency: 'CNY' });
  });

  it('drops numbers and places the sentence does not contain', async () => {
    t.ai.next('search_filters', { ...blank, keywords: 'hats', category: 'spaceships', quantity: 1000, maxPrice: 12, maxLeadDays: 30, country: 'China' });
    expect((await ask('cheap hats, about 200 of them')).body).toEqual({ usedAi: true, query: { q: 'hats' } });
    t.ai.next('search_filters', { ...blank, keywords: 'hats', maxPrice: 4 });
    expect((await ask('hats under £4')).body.query).toEqual({ q: 'hats' });
  });

  it('falls back to the words when AI fails, and works for guests', async () => {
    expect((await ask('red hats', 'en', t.guest)).body).toEqual({ query: { q: 'red hats' }, usedAi: false });
    const long = (await ask('hats '.repeat(70))).body;
    expect(long.usedAi).toBe(false);
    expect((await t.guest.get(`/products?q=${encodeURIComponent(long.query.q)}`)).status).toBe(200);
    expect((await ask('x')).status).toBe(400);
  });

  it('works on a server without an AI key', async () => {
    const bare = await startTestApp({ AI_PROVIDER: 'openai' });
    try {
      expect((await bare.guest.post('/search/interpret', { text: 'red hats', locale: 'en' })).body).toEqual({ query: { q: 'red hats' }, usedAi: false });
    } finally { await bare.close(); }
  });
});

describe('size', () => {
  it('stays quick with 10,000 products', async () => {
    const orgId = german.me.org!.id;
    const body = 'Strong stitching and a soft lining, made for daily use and long trips. '.repeat(12);
    const rows = Array.from({ length: 10_000 }, (_, i) => ({ id: `bulk-${i}`, slug: `bulk-${i}`, orgId, categoryId: cat[i % 2 ? 'totes' : 'hats']!, sku: `B-${i}`, status: 'PUBLISHED' as const, retailPrice: 1000 + i, publishedAt: new Date(), tags: ['bulk'] }));
    await t.prisma.product.createMany({ data: rows });
    await t.prisma.productTranslation.createMany({ data: rows.flatMap((r, i) => [{ productId: r.id, locale: 'en', title: `Nylon bag ${i}`, description: body }, { productId: r.id, locale: 'zh', title: `尼龙 旅行包 ${i}`, description: '结实的缝线，柔软的里布，适合日常使用。'.repeat(12) }]) });
    await t.prisma.priceTier.createMany({ data: rows.flatMap((r) => [{ productId: r.id, minQty: 10, unitPrice: 900 }, { productId: r.id, minQty: 100, unitPrice: 700 }]) });
    await t.prisma.$executeRaw`ANALYZE`;
    const slowest: Record<string, number> = {};
    for (const path of ['/products', '/products?q=nylon%20bag%20lining', `/products?q=${encodeURIComponent('尼龙旅行包')}`, '/products?quantity=100&maxPrice=8&category=bags&sort=price_asc', '/home', '/suppliers', '/products/p-1/similar']) {
      const start = performance.now();
      expect((await t.guest.get(path)).status).toBe(200);
      slowest[path] = Math.round(performance.now() - start);
    }
    if (process.env.TEST_LOG) process.stderr.write(`${JSON.stringify(slowest)}\n`);
    expect(Math.max(...Object.values(slowest)), JSON.stringify(slowest)).toBeLessThan(2500);
  }, 60_000);
});
