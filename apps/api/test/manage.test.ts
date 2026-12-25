import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ListingAssistResult, ManagedProduct, ManagedStorefront, ProductInput, Storefront, StorefrontInput, SupplierOverview } from '@zelo/shared';
import { startTestApp, type TestApp, type TestUser } from './harness.js';

let t: TestApp;
let owner: TestUser;
let agent: TestUser;
let rival: TestUser;
let buyer: TestUser;
let categoryId: string;
let n = 0;
const picture = async () => (await import('sharp')).default({ create: { width: 8, height: 8, channels: 3, background: '#224466' } }).png().toBuffer();

const input = (over: Partial<ProductInput> = {}): ProductInput => ({
  categoryId, sku: `M-${++n}`, title: { en: 'Canvas tote', zh: '帆布托特包' }, description: { en: 'Strong and light', zh: '结实轻便' }, currency: 'USD', retailPrice: 2500, samplePrice: 3000, moq: 100,
  priceTiers: [{ minQty: 100, unitPrice: 900 }, { minQty: 500, unitPrice: 700 }], leadTimeMinDays: 7, leadTimeMaxDays: 20, readyToShip: true, customizable: true, weightGrams: 300, retailShipping: 500,
  specs: [{ key: 'material', label: { en: 'Material', zh: '材质' }, value: { en: 'Canvas', zh: '帆布' } }], tags: ['tote'], images: [{ url: 'https://images.unsplash.com/a.jpg' }],
  variants: [{ sku: 'NAVY', options: { color: { en: 'Navy', zh: '藏青', hex: '#1B2A4A' } }, priceDelta: 0, stock: 40 }, { sku: 'RED', options: { color: { en: 'Red' } }, priceDelta: 100, stock: 3 }], ...over,
});
const make = async (over: Partial<ProductInput> = {}, who = owner) => {
  const res = await who.post('/manage/products', input(over));
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as ManagedProduct;
};
/** What the form sends back: the saved product without the fields the server owns. */
const form = ({ id: _i, slug: _s, status: _t, updatedAt: _u, ...rest }: ManagedProduct): ProductInput => rest;
const publish = (id: string, who = owner) => who.post(`/manage/products/${id}/status`, { status: 'PUBLISHED' });

beforeAll(async () => {
  t = await startTestApp();
  owner = await t.user('SUPPLIER', { name: 'Star Bags', locale: 'en' });
  agent = await t.user('SUPPLIER', { name: 'Agent Li', inviteToken: (await owner.post('/team/invites', { role: 'AGENT' })).body.token });
  rival = await t.user('SUPPLIER');
  buyer = await t.user('BUYER');
  categoryId = (await t.prisma.category.create({ data: { slug: 'totes', names: { en: 'Totes', zh: '托特包' } } })).id;
});
afterAll(() => t?.close());

describe('products', () => {
  it('saves everything, publishes, and shows it to buyers', async () => {
    const p = await make({ aiTranslated: ['zh'] }, agent);
    expect(p).toMatchObject({ status: 'DRAFT', aiTranslated: ['zh'], title: { en: 'Canvas tote', zh: '帆布托特包' }, priceTiers: [{ minQty: 100 }, { minQty: 500 }], variants: [{ sku: 'NAVY' }, { sku: 'RED' }] });
    expect((await t.guest.get(`/products/${p.slug}`)).status).toBe(404);
    expect((await publish(p.id, agent)).body.status).toBe('PUBLISHED');
    expect((await t.guest.get(`/products/${p.slug}`)).body).toMatchObject({ aiTranslated: ['zh'], specs: [{ key: 'material', value: { en: 'Canvas' } }] });
    const saved = (await owner.get(`/manage/products/${p.id}`)).body as ManagedProduct;
    // Saving the form unchanged changes nothing.
    const again = await owner.put(`/manage/products/${p.id}`, form(saved));
    expect(again.status, JSON.stringify(again.body)).toBe(200);
    expect(form(again.body)).toEqual(form(saved));
  });

  it('needs a picture, a title and a description to publish, and to stay published', async () => {
    const bare = await make({ images: [], description: {} });
    const refused = await publish(bare.id);
    expect(refused.status).toBe(400);
    expect(Object.keys(refused.body.fields).sort()).toEqual(['description', 'images']);
    const p = await make();
    await publish(p.id).expect(201);
    expect((await owner.put(`/manage/products/${p.id}`, { ...form(p), images: [] })).body.fields).toHaveProperty('images');
    expect((await owner.put(`/manage/products/${p.id}`, { ...form(p), description: { en: '' } })).body.fields).toHaveProperty('description');
    expect((await owner.get(`/manage/products/${p.id}`)).body.images).toHaveLength(1);
  });

  it('keeps variant ids that are sent, removes the others, and leaves orders alone', async () => {
    const p = await make();
    const [navy, red] = p.variants as unknown as [{ id: string }, { id: string }];
    const order = await t.prisma.order.create({ data: { number: `O-${randomBytes(4).toString('hex')}`, kind: 'RETAIL', buyerOrgId: buyer.me.org!.id, supplierOrgId: owner.me.org!.id, placedById: buyer.me.id, currency: 'USD', subtotal: 2600, total: 2600, items: { create: { productId: p.id, variantId: red.id, title: { en: 'Canvas tote' }, options: { color: { en: 'Red' } }, quantity: 1, unitPrice: 2600, lineTotal: 2600 } } } });
    const f = form(p);
    const res = await owner.put(`/manage/products/${p.id}`, { ...f, priceTiers: [{ minQty: 500, unitPrice: 650 }, { minQty: 1000, unitPrice: 600 }], variants: [{ ...f.variants[0]!, stock: 41 }, { sku: 'GREEN', options: {}, priceDelta: 0, stock: 1 }] });
    expect(res.body.variants.map((v: { sku: string }) => v.sku)).toEqual(['NAVY', 'GREEN']);
    expect(res.body.variants[0]).toMatchObject({ id: navy.id, stock: 41 });
    expect(res.body.priceTiers).toEqual([{ minQty: 500, unitPrice: 650 }, { minQty: 1000, unitPrice: 600 }]);
    expect(await t.prisma.orderItem.findFirst({ where: { orderId: order.id } })).toMatchObject({ variantId: null, options: { color: { en: 'Red' } }, unitPrice: 2600 });
  });

  it('lets two variants swap codes', async () => {
    const p = await make();
    const [a, b] = form(p).variants as [ProductInput['variants'][number], ProductInput['variants'][number]];
    const res = await owner.put(`/manage/products/${p.id}`, { ...form(p), variants: [{ ...a, sku: b.sku }, { ...b, sku: a.sku }] });
    expect(res.body.variants).toMatchObject([{ id: a.id, sku: 'RED' }, { id: b.id, sku: 'NAVY' }]);
  });

  it('allows one product per code in a company, even when both arrive together', async () => {
    const same = input();
    const res = await Promise.all([1, 2, 3, 4].map(() => owner.post('/manage/products', same)));
    expect(res.filter((r) => r.status === 201)).toHaveLength(1);
    for (const r of res.filter((x) => x.status !== 201)) expect(r.body).toMatchObject({ code: 'VALIDATION', fields: { sku: expect.any(String) } });
    const other = await make();
    expect((await owner.put(`/manage/products/${other.id}`, { ...form(other), sku: same.sku })).body.fields).toHaveProperty('sku');
    // Codes are private to a company.
    expect((await rival.post('/manage/products', same)).status).toBe(201);
  });

  it('survives many saves of one product at once', async () => {
    const p = await make();
    const res = await Promise.all(Array.from({ length: 6 }, (_, i) => owner.put(`/manage/products/${p.id}`, { ...form(p), retailPrice: 1000 + i, variants: [{ sku: `S${i}`, options: {}, priceDelta: 0, stock: i }] })));
    expect(res.map((r) => r.status)).toEqual(Array(6).fill(200));
    const end = (await owner.get(`/manage/products/${p.id}`)).body as ManagedProduct;
    expect(end.variants).toHaveLength(1);
    // Price and variant come from the same save.
    expect(end.variants[0]!.stock).toBe(end.retailPrice! - 1000);
    expect(end.images).toHaveLength(1);
  });

  it('keeps an administrator’s block in place', async () => {
    const p = await make();
    await publish(p.id);
    await t.prisma.product.update({ where: { id: p.id }, data: { status: 'BLOCKED' } });
    for (const status of ['PUBLISHED', 'DRAFT', 'ARCHIVED']) expect((await owner.post(`/manage/products/${p.id}/status`, { status })).status).toBe(403);
    expect((await owner.put(`/manage/products/${p.id}`, form(p))).body.status).toBe('BLOCKED');
    expect((await owner.post(`/manage/products/${p.id}/status`, { status: 'BLOCKED' })).status).toBe(400);
  });

  it('keeps the first publication date', async () => {
    const p = await make();
    await publish(p.id);
    const first = (await t.prisma.product.findUniqueOrThrow({ where: { id: p.id } })).publishedAt;
    await owner.post(`/manage/products/${p.id}/status`, { status: 'ARCHIVED' });
    await publish(p.id);
    expect((await t.prisma.product.findUniqueOrThrow({ where: { id: p.id } })).publishedAt).toEqual(first);
  });

  it('accepts only its own product pictures and keeps AI pictures labelled', async () => {
    const up = async (who: TestUser, purpose: string) => { const r = await who.upload(`/files?purpose=${purpose}`, await picture(), 'a.png'); expect(r.status, JSON.stringify(r.body)).toBe(201); return r.body as { id: string; url: string }; };
    const [mine, banner, theirs] = [await up(owner, 'PRODUCT'), await up(owner, 'STOREFRONT'), await up(rival, 'PRODUCT')];
    for (const url of [banner.url, theirs.url, '/api/files/nope', '/api/files/../auth/me', `/api/files/${mine.id}?x=1`, 'https://']) {
      const res = await owner.post('/manage/products', input({ images: [{ url: mine.url }, { url }] }));
      expect(res.status, url).toBe(400);
      expect(Object.keys(res.body.fields), url).toEqual(['images.1.url']);
    }
    for (const url of ['javascript:alert(1)', 'http://plain.test/a.jpg', '//evil.test/a.jpg']) expect((await owner.post('/manage/products', input({ images: [{ url }] }))).status, url).toBe(400);
    await t.prisma.fileAsset.update({ where: { id: mine.id }, data: { isAi: true } });
    const p = await make({ images: [{ url: mine.url, isAi: false }, { url: 'https://images.unsplash.com/ai.jpg', isAi: true }] });
    expect(p.images.map((i) => i.isAi)).toEqual([true, true]);
    const saved = await owner.put(`/manage/products/${p.id}`, { ...form(p), images: p.images.map((i) => ({ ...i, isAi: false })) });
    expect(saved.body.images.map((i: { isAi: boolean }) => i.isAi)).toEqual([true, true]);
    expect((await owner.get(`/manage/products?q=${p.sku}`)).body.items[0].image).toEqual({ url: mine.url, isAi: true });
    // The storefront: what is known to be AI stays marked, what the supplier declares is added, and nothing unused is kept.
    const shop = (await owner.get('/manage/storefront')).body as ManagedStorefront;
    const { status: _a, statusNote: _b, slug: _c, ...fields } = shop;
    const dressed = await owner.put('/manage/storefront', { ...fields, bannerUrl: mine.url, logoUrl: 'https://images.unsplash.com/ai.jpg', galleryUrls: [banner.url, 'https://images.unsplash.com/real.jpg'], aiImageUrls: [banner.url, 'https://images.unsplash.com/elsewhere.jpg'] });
    expect(dressed.body.aiImageUrls).toEqual([mine.url, 'https://images.unsplash.com/ai.jpg', banner.url]);
    const seen = (await t.guest.get(`/suppliers/${shop.slug}`)).body as Storefront;
    expect(seen.aiImageUrls).toEqual(dressed.body.aiImageUrls);
    expect((await owner.put('/manage/storefront', { ...fields, galleryUrls: [banner.url] })).body.aiImageUrls).toEqual([]);
  });

  it('refuses bad input with the field named', async () => {
    const bad: [Partial<ProductInput>, string][] = [
      [{ categoryId: 'nope' }, 'categoryId'], [{ title: { en: 'ab' } }, 'title'], [{ retailPrice: null, priceTiers: [] }, 'retailPrice'], [{ retailPrice: 10.5 }, 'retailPrice'], [{ retailPrice: -1 }, 'retailPrice'],
      [{ leadTimeMinDays: 30, leadTimeMaxDays: 5 }, 'leadTimeMaxDays'], [{ priceTiers: [{ minQty: 5, unitPrice: 1 }, { minQty: 5, unitPrice: 2 }] }, 'priceTiers'], [{ variants: [] }, 'variants'],
      [{ variants: [{ id: 'made-up', sku: 'X', options: {}, priceDelta: 0, stock: 1 }] }, 'variants'], [{ title: { en: 'Null \u0000 byte' } }, 'title.en'],
    ];
    for (const [over, field] of bad) {
      const res = await owner.post('/manage/products', input(over));
      expect(res.status, field).toBe(400);
      expect(res.body.fields, field).toHaveProperty([field]);
    }
    const [a, b] = [await make(), await make()];
    const stolen = await owner.put(`/manage/products/${a.id}`, { ...form(a), variants: form(b).variants });
    expect(stolen.body.fields).toHaveProperty('variants');
    expect((await owner.get(`/manage/products/${b.id}`)).body.variants).toHaveLength(2);
    expect((await owner.put(`/manage/products/${a.id}`, { ...form(a), variants: [form(a).variants[0]!, { ...form(a).variants[0]!, sku: 'Z' }] })).status).toBe(400);
  });

  it('hides products from other companies, buyers and guests', async () => {
    const p = await make();
    const tries = (who: Pick<TestUser, 'get' | 'put' | 'post' | 'patch'>) => Promise.all([
      who.get(`/manage/products/${p.id}`), who.put(`/manage/products/${p.id}`, form(p)), who.post(`/manage/products/${p.id}/status`, { status: 'ARCHIVED' }), who.patch(`/manage/variants/${p.variants[0]!.id}`, { stock: 0, stockBefore: 40 }),
    ]);
    expect((await tries(rival)).map((r) => r.status)).toEqual([404, 404, 404, 404]);
    expect((await tries(buyer)).map((r) => r.status)).toEqual([403, 403, 403, 403]);
    expect((await tries(t.guest)).map((r) => r.status)).toEqual([401, 401, 401, 401]);
    expect((await owner.get(`/manage/products/${p.id}`)).body).toEqual(p);
  });

  it('does not undo a sale made while the stock window was open', async () => {
    const p = await make();
    const id = p.variants[0]!.id;
    const set = (stock: number, stockBefore: number) => agent.patch(`/manage/variants/${id}`, { stock, stockBefore });
    const now = async () => (await t.prisma.productVariant.findUniqueOrThrow({ where: { id } })).stock;
    // Someone saw 40 and types 50, but 4 were sold meanwhile.
    await t.prisma.productVariant.update({ where: { id }, data: { stock: { decrement: 4 } } });
    expect(await set(50, 40)).toMatchObject({ status: 409, body: { code: 'CONFLICT' } });
    expect(await now()).toBe(36);
    await set(50, 36).expect(200);
    // The same click again is not a conflict with itself.
    await set(50, 36).expect(200);
    expect(await now()).toBe(50);
    // Two people at once: one wins, the other is told.
    expect((await Promise.all([set(10, 50), set(20, 50)])).map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await agent.patch('/manage/variants/missing', { stock: 1, stockBefore: 0 })).status).toBe(404);
  });

  it('gives products written in Chinese a readable address that settles on first publication', async () => {
    const zh = await make({ title: { zh: '帆布托特包' }, description: { zh: '结实轻便' } });
    expect(zh.slug).toMatch(/^tote-[0-9a-f]{6}$/);
    expect((await publish(zh.id)).body.slug).toBe(zh.slug);
    // An English title that comes after publication leaves the address alone, also when it goes down and up again.
    await owner.put(`/manage/products/${zh.id}`, { ...form(zh), title: { zh: '帆布托特包', en: 'Harbor tote' } }).expect(200);
    await owner.post(`/manage/products/${zh.id}/status`, { status: 'DRAFT' });
    expect((await publish(zh.id)).body.slug).toBe(zh.slug);
    expect((await t.guest.get(`/products/${zh.slug}`)).status).toBe(200);

    const later = await make({ title: { zh: '帆布托特包' }, description: { zh: '结实轻便' } });
    await owner.put(`/manage/products/${later.id}`, { ...form(later), title: { zh: '帆布托特包', en: 'Harbor tote' } }).expect(200);
    expect((await publish(later.id)).body.slug).toBe(`harbor-tote-${later.slug.slice(-6)}`);
    // Drafts from before this rule start with "item".
    const old = await make({ title: { zh: '帆布托特包' }, description: { zh: '结实轻便' } });
    await t.prisma.product.update({ where: { id: old.id }, data: { slug: 'item-abc123' } });
    expect((await publish(old.id)).body.slug).toBe('tote-abc123');
    // One that had a name of its own keeps it, even if the title changed before publication.
    const named = await make({ title: { en: 'Canvas shopper' } });
    await owner.put(`/manage/products/${named.id}`, { ...form(named), title: { en: 'Market bag' } }).expect(200);
    expect((await publish(named.id)).body.slug).toBe(named.slug);
    expect((await t.user('SUPPLIER', { name: '广州星辰箱包' })).me.org!.slug).toMatch(/^factory-[0-9a-f]{6}$/);
  });

  it('sets stock and lists products with search and status', async () => {
    const p = await make({ sku: 'FIND_ME%1', title: { zh: '特别款渔夫帽' } });
    const id = p.variants[1]!.id;
    const set = (stock: unknown, stockBefore?: number) => agent.patch(`/manage/variants/${id}`, { stock, stockBefore });
    await set(60, 3).expect(200);
    for (const stock of [-1, 1.5, '5']) expect((await set(stock, 60)).status).toBe(400);
    expect((await set(70)).status).toBe(400);
    const rows = async (q: string) => (await owner.get(`/manage/products?${q}`)).body;
    expect(await rows(`q=${encodeURIComponent('渔夫帽')}`)).toMatchObject({ total: 1, items: [{ id: p.id, stock: 100, tierRange: { min: 700, max: 900 }, status: 'DRAFT' }] });
    expect((await rows(`q=${encodeURIComponent('find_me%')}`)).total).toBe(1);
    expect((await rows('q=%25')).total).toBe(1);
    expect((await rows('status=BLOCKED')).items.every((r: { status: string }) => r.status === 'BLOCKED')).toBe(true);
    expect((await rows('status=NOPE')).code).toBe('VALIDATION');
    expect((await rival.get('/manage/products')).body.items.every((r: { id: string }) => r.id !== p.id)).toBe(true);
  });
});

describe('storefront and verification', () => {
  const store = async (who = owner) => (await who.get('/manage/storefront')).body as ManagedStorefront;
  const fields = ({ status: _a, statusNote: _b, slug: _c, ...rest }: ManagedStorefront): StorefrontInput => rest;
  const setStatus = (status: 'VERIFIED' | 'REJECTED') => t.prisma.supplierProfile.update({ where: { orgId: owner.me.org!.id }, data: { status, statusNote: 'checked', verifiedAt: new Date() } });

  it('saves the storefront and shows only published featured products, in order', async () => {
    const [a, b, draft] = [await make(), await make(), await make()];
    await publish(a.id); await publish(b.id);
    const res = await owner.put('/manage/storefront', { ...fields(await store()), tagline: { en: 'Bags since 1998', zh: '1998 年起专注箱包' }, capabilities: ['OEM', 'LOGO'], certifications: ['BSCI'], featuredProductIds: [b.id, draft.id, a.id], leadTimeMinDays: 5, leadTimeMaxDays: 20 });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body).toMatchObject({ capabilities: ['OEM', 'LOGO'], featuredProductIds: [b.id, draft.id, a.id] });
    const page = (await t.guest.get(`/suppliers/${owner.me.org!.slug}`)).body;
    expect(page).toMatchObject({ tagline: { en: 'Bags since 1998' }, certifications: ['BSCI'] });
    expect(page.featured.map((p: { id: string }) => p.id)).toEqual([b.id, a.id]);
  });

  it('refuses other people’s products and pictures', async () => {
    const theirs = await make({}, rival);
    const now = fields(await store());
    const send = async (over: Partial<StorefrontInput>) => (await owner.put('/manage/storefront', { ...now, ...over })).body.fields;
    expect(await send({ featuredProductIds: [theirs.id] })).toHaveProperty('featuredProductIds');
    expect(await send({ bannerUrl: '/api/files/nope' })).toHaveProperty('bannerUrl');
    expect(await send({ galleryUrls: ['https://images.unsplash.com/a.jpg', '/api/files/nope'] })).toHaveProperty(['galleryUrls.1']);
    expect(await send({ names: { en: ' ' } })).toHaveProperty('names');
    expect(await send({ leadTimeMinDays: 9, leadTimeMaxDays: 3 })).toHaveProperty('leadTimeMaxDays');
    expect(await store()).toMatchObject(now);
  });

  it('is for the owner and managers only', async () => {
    expect((await agent.get('/manage/storefront')).status).toBe(200);
    expect((await agent.put('/manage/storefront', fields(await store()))).status).toBe(403);
    expect((await agent.post('/manage/verification', { licenseNumber: '91440101MA' })).status).toBe(403);
    expect((await buyer.get('/manage/storefront')).status).toBe(403);
    expect((await t.guest.get('/manage/storefront')).status).toBe(401);
  });

  it('asks for a new check when the licence or the name changes, and not otherwise', async () => {
    expect((await owner.post('/manage/verification', { licenseNumber: '91440101MA' })).body).toEqual({ status: 'PENDING' });
    await setStatus('VERIFIED');
    expect((await owner.post('/manage/verification', { licenseNumber: '91440101MA' })).body).toEqual({ status: 'VERIFIED' });
    await owner.put('/manage/storefront', { ...fields(await store()), city: 'Guangzhou' }).expect(200);
    expect((await store()).status).toBe('VERIFIED');
    expect((await owner.post('/manage/verification', { licenseNumber: '91440101MB' })).body).toEqual({ status: 'PENDING' });
    expect(await store()).toMatchObject({ status: 'PENDING', statusNote: null });
    await setStatus('VERIFIED');
    await owner.put('/manage/storefront', { ...fields(await store()), names: { en: 'Famous Brand Official' } }).expect(200);
    expect((await store()).status).toBe('PENDING');
    expect((await t.guest.get(`/suppliers/${owner.me.org!.slug}`)).body).toMatchObject({ verified: false, name: 'Famous Brand Official' });
    await setStatus('REJECTED');
    expect((await owner.post('/manage/verification', { licenseNumber: '91440101MB' })).body).toEqual({ status: 'PENDING' });
    expect((await owner.post('/manage/verification', { licenseNumber: 'x' })).status).toBe(400);
  });
});

describe('listing assistant', () => {
  const both = (en: string, zh = en) => ({ en, zh });
  const draft = (over: object = {}) => ({ title: both('Canvas tote', '帆布托特包'), description: both('Light and strong.', '轻便结实。'), tags: ['tote'], specs: [], warnings: [], ...over });
  const ask = async (notes: string, who = owner) => { const r = await who.post('/manage/products/assist', { notes, categoryId }); expect(r.status, JSON.stringify(r.body)).toBe(201); return r.body as ListingAssistResult; };

  it('keeps what the notes support and saves nothing', async () => {
    const before = await t.prisma.product.count();
    t.ai.next('listing', draft({
      title: both('16oz canvas tote', '16oz 帆布托特包'), description: both('Measures 30 x 40 cm. MOQ is 200 pieces.', '尺寸 30x40 厘米。起订量 200 件。'),
      specs: [{ key: 'size', label: both('Size', '尺寸'), value: both('30 × 40 cm', '30×40 厘米') }, { key: 'width', label: both('Width', '宽'), value: both('30 cm', '30 厘米') }, { key: 'weight', label: both('Fabric', '面料'), value: both('16 oz', '16 盎司') }],
    }));
    const r = await ask('帆布袋 16oz，尺寸30x40厘米，起订200个');
    expect(r).toMatchObject({ title: { en: '16oz canvas tote' }, description: { en: 'Measures 30 x 40 cm. MOQ is 200 pieces.' }, warnings: [] });
    expect(r.specs.map((s) => s.key)).toEqual(['size', 'width', 'weight']);
    expect(await t.prisma.product.count()).toBe(before);
    expect(t.ai.calls.at(-1)!.system).not.toContain('起订200个');
  });

  it('removes invented numbers and claims, and says so', async () => {
    t.ai.next('listing', draft({
      title: both('Canvas tote 45 cm', '帆布托特包 45厘米'), description: both('Light and strong. Holds 25 kg. GOTS certified.', '轻便结实。承重25公斤。通过GOTS认证。'), tags: ['tote', 'gots'],
      specs: [{ key: 'material', label: both('Material', '材质'), value: both('Canvas', '帆布') }, { key: 'weight', label: both('Weight', '重量'), value: both('500 g', '500克') }, { key: 'cert', label: both('Certificate', '认证'), value: both('ISO 9001', 'ISO 9001') }],
    }));
    const r = await ask('simple canvas tote, minimum order 500 pieces');
    expect(r.title).toEqual({ en: 'Canvas tote', zh: '帆布托特包' });
    expect(r.description).toEqual({ en: 'Light and strong.', zh: '轻便结实。' });
    expect(r.tags).toEqual(['tote']);
    expect(r.specs.map((s) => s.key)).toEqual(['material']);
    expect(r.warnings.join(' ')).toMatch(/45 cm.*25 kg/s);
    expect(r.warnings.join(' ')).toMatch(/GOTS/);
  });

  it('warns about claims that need proof, in the reader’s language', async () => {
    t.ai.next('listing', draft({ warnings: ['Add the bag size'] }));
    const en = await ask('Genuine leather tote, BSCI factory, ISO 9001');
    expect(en.warnings.join(' ')).toMatch(/BSCI/);
    expect(en.warnings.join(' ')).toMatch(/genuine leather/);
    expect(en.warnings).toContain('Add the bag size');
    t.ai.next('listing', draft());
    expect((await ask('真皮手提包，通过GOTS认证的里布', agent)).warnings.join(' ')).toMatch(/真皮.*证书/s);
  });

  it('leaves prices to the price fields, even when the notes give one', async () => {
    t.ai.next('listing', draft({
      description: both('Cotton shirt in white. The unit price is USD 6.5.', '白色棉衬衫。单价为6.5美元。'),
      specs: [{ key: 'price', label: both('Unit price', '单价'), value: both('USD 6.5', '6.5美元') }, { key: 'color', label: both('Color', '颜色'), value: both('White', '白色') }],
    }));
    const r = await ask('棉衬衫 白色 单价6.5美元');
    expect(r.description).toEqual({ en: 'Cotton shirt in white.', zh: '白色棉衬衫。' });
    expect(r.specs.map((s) => s.key)).toEqual(['color']);
    expect(r.warnings.join(' ')).toMatch(/price fields|价格栏/);
  });

  it('reports an AI failure and keeps buyers out', async () => {
    expect((await owner.post('/manage/products/assist', { notes: 'nothing queued for this one' })).body.code).toBe('AI_FAILED');
    expect((await owner.post('/manage/products/assist', { notes: 'long enough notes', categoryId: 'nope' })).status).toBe(400);
    expect((await owner.post('/manage/products/assist', { notes: 'short' })).status).toBe(400);
    expect((await buyer.post('/manage/products/assist', { notes: 'long enough notes' })).status).toBe(403);
    expect((await t.guest.post('/manage/products/assist', { notes: 'long enough notes' })).status).toBe(401);
  });
});

describe('overview', () => {
  it('adds up real orders and payments in the reader’s currency', async () => {
    const shop = await t.user('SUPPLIER', { name: 'Counted Co', locale: 'en' });
    const org = shop.me.org!.id;
    const empty = (await shop.get('/manage/overview')).body as SupplierOverview;
    expect(empty).toMatchObject({ currency: 'USD', revenue30d: 0, revenuePrev30d: 0, openOrders: 0, waitingReply: 0, openQuotes: 0, lowStock: [], topProducts: [], responseMinutes: null });
    expect(empty.daily).toHaveLength(30);

    const [tote, cap] = [await make({}, shop), await make({ title: { en: 'Cap' } }, shop)];
    await publish(tote.id, shop); await publish(cap.id, shop);
    const ago = (days: number) => new Date(Date.now() - days * 86_400_000);
    const order = (o: { status: 'AWAITING_PAYMENT' | 'IN_PROGRESS' | 'DELIVERED' | 'CANCELLED'; currency: string; paid: [number, 'PAID' | 'DUE' | 'REFUNDED', number][]; days: number; product: ManagedProduct; line: number }) => t.prisma.order.create({
      data: {
        number: `O-${randomBytes(4).toString('hex')}`, kind: 'WHOLESALE', status: o.status, buyerOrgId: buyer.me.org!.id, supplierOrgId: org, placedById: buyer.me.id, currency: o.currency, subtotal: o.line, total: o.line, createdAt: ago(o.days),
        items: { create: { productId: o.product.id, title: { en: 'x' }, quantity: 10, unitPrice: o.line / 10, lineTotal: o.line } },
        payments: { create: o.paid.map(([amount, status, days], i) => ({ sequence: i + 1, label: 'x', amount, currency: o.currency, status, paidAt: status === 'DUE' ? null : ago(days) })) },
      },
    });
    await order({ status: 'IN_PROGRESS', currency: 'USD', paid: [[3000, 'PAID', 0], [7000, 'DUE', 0]], days: 0, product: tote, line: 10_000 });
    await order({ status: 'DELIVERED', currency: 'CNY', paid: [[71_000, 'PAID', 5]], days: 5, product: cap, line: 142_000 });
    await order({ status: 'DELIVERED', currency: 'USD', paid: [[4000, 'PAID', 40], [9999, 'PAID', 80]], days: 40, product: tote, line: 4000 });
    await order({ status: 'CANCELLED', currency: 'USD', paid: [[5000, 'REFUNDED', 1]], days: 1, product: tote, line: 5000 });
    await order({ status: 'AWAITING_PAYMENT', currency: 'USD', paid: [], days: 2, product: tote, line: 90_000 });

    const talk = async (subject: string, last: TestUser, archived = false) => {
      const c = await t.prisma.conversation.create({ data: { buyerOrgId: buyer.me.org!.id, supplierOrgId: org, subject, supplierArchivedAt: archived ? new Date() : null } });
      await t.prisma.message.createMany({ data: [{ conversationId: c.id, seq: 1, clientId: 'a', senderId: last.me.id, senderOrgId: last.me.org!.id, text: 'hi' }, { conversationId: c.id, seq: 2, clientId: 'b', kind: 'SYSTEM' }] });
      return c.id;
    };
    const waiting = await talk('waiting', buyer); await talk('answered', shop); await talk('old', buyer, true);
    const quote = (validUntil: Date, status: 'OPEN' | 'DECLINED' = 'OPEN') => t.prisma.quote.create({ data: { number: `Q-${randomBytes(4).toString('hex')}`, conversationId: waiting, status, revisions: { create: { version: 1, proposedByOrgId: org, createdById: shop.me.id, currency: 'USD', items: [], leadTimeDays: 1, validUntil, milestones: [], subtotal: 1, total: 1 } } } });
    await quote(ago(-5)); await quote(ago(5)); await quote(ago(-5), 'DECLINED');

    const o = (await shop.get('/manage/overview')).body as SupplierOverview;
    // 710 yuan is 100 dollars at the reference rate.
    expect(o).toMatchObject({ revenue30d: 13_000, revenuePrev30d: 4000, openOrders: 2, waitingReply: 1, openQuotes: 1 });
    expect(o.daily.reduce((s, d) => s + d.revenue, 0)).toBe(13_000);
    expect(o.daily.at(-1)).toMatchObject({ date: new Date().toISOString().slice(0, 10), revenue: 3000, orders: 1 });
    expect(o.daily.reduce((s, d) => s + d.orders, 0)).toBe(3);
    expect(o.topProducts[0]!.image).toEqual({ url: 'https://images.unsplash.com/a.jpg', isAi: false });
    expect(o.topProducts).toMatchObject([{ productId: cap.id, units: 10, revenue: 20_000 }, { productId: tote.id, units: 10, revenue: 10_000 }]);
    expect(o.lowStock.map((v) => [v.sku, v.stock])).toEqual([['RED', 3], ['RED', 3]]);
    expect((await rival.get('/manage/overview')).body).toMatchObject({ revenue30d: 0, openOrders: 0 });
    expect((await buyer.get('/manage/overview')).status).toBe(403);
    expect((await t.guest.get('/manage/overview')).status).toBe(401);
  });
});
