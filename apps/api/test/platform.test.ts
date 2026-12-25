import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { request as open } from 'node:http';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { AdminSupplierRow, CartView, ManagedProduct, NotificationView, OrderDetail, Page, ProductInput, ProductSearchResult, SupplierCard, UploadedFile } from '@zelo/shared';
import { ENV, type Env } from '../src/core/env.js';
import { visitorAddress } from '../src/core/ids.js';
import { RedisService } from '../src/core/redis.js';
import { FilesService } from '../src/files/files.service.js';
import { startTestApp, until, type TestApp, type TestUser } from './harness.js';

let t: TestApp;
let env: Env;
let admin: TestUser;
let supplier: TestUser;
let buyer: TestUser;
let categoryId: string;
let png: Buffer;
let n = 0;
const MB = 1024 * 1024;
const address = { recipient: 'Ana Diaz', phone: '+1 555 0100', line1: '1 Main St', city: 'Austin', region: 'TX', postalCode: '78701', country: 'US' };
const input = (over: Partial<ProductInput> = {}): ProductInput => ({
  categoryId, sku: `P-${++n}`, title: { en: `Canvas tote ${n}` }, description: { en: 'Strong' }, currency: 'USD', retailPrice: 1000, samplePrice: null, moq: 1, priceTiers: [], leadTimeMinDays: 1, leadTimeMaxDays: 9, readyToShip: true, customizable: false,
  weightGrams: null, retailShipping: 0, specs: [], tags: [], images: [{ url: 'https://images.unsplash.com/a.jpg' }], variants: [{ sku: 'A', options: {}, priceDelta: 0, stock: 100 }], ...over,
});
async function product(who: TestUser, over: Partial<ProductInput> = {}): Promise<ManagedProduct> {
  const made = await who.post('/manage/products', input(over));
  expect(made.status, JSON.stringify(made.body)).toBe(201);
  const live = await who.post(`/manage/products/${made.body.id}/status`, { status: 'PUBLISHED' });
  expect(live.status, JSON.stringify(live.body)).toBe(201);
  return live.body as ManagedProduct;
}
const chatOf = async (u: TestUser, s: TestUser) => (await u.post('/conversations', { supplierOrgId: s.me.org!.id, clientId: randomUUID(), text: 'Hello' })).body.id as string;
const limitsOff = async (...names: string[]) => { const r = t.app.get(RedisService); for (const x of names) { const keys = await r.client.keys(r.key('limit', x, '*')); if (keys.length) await r.client.del(...keys); } };
const person = async (type: 'BUYER' | 'SUPPLIER') => { await limitsOff('register'); return t.user(type); };
const from = (ip: string, p: string, body: object) => request(t.url).post(`/api${p}`).set('Origin', 'http://localhost:3000').set('X-Forwarded-For', ip).send(body);
const filePath = async (id: string) => { const { storageKey: k } = await t.prisma.fileAsset.findUniqueOrThrow({ where: { id } }); return path.join(env.STORAGE_DIR, k.slice(0, 2), k); };

beforeAll(async () => {
  t = await startTestApp({ TRUST_PROXY: 'loopback' });
  env = t.app.get(ENV);
  admin = await t.user('BUYER');
  await t.prisma.user.update({ where: { id: admin.me.id }, data: { platformRole: 'ADMIN' } });
  supplier = await t.user('SUPPLIER');
  buyer = await t.user('BUYER');
  categoryId = (await t.prisma.category.create({ data: { slug: 'bags', names: { en: 'Bags', zh: '箱包' } } })).id;
  png = await (await import('sharp')).default({ create: { width: 40, height: 30, channels: 3, background: '#335' } }).png().toBuffer();
});
afterAll(() => t?.close());

describe('uploads', () => {
  beforeEach(() => limitsOff('upload'));
  const defaults = () => ({ UPLOAD_QUOTA_MB: 1024, UPLOAD_QUOTA_NEW_MB: 200, UPLOAD_MIN_FREE_MB: 1024 });

  it('lets one person have three uploads on the way, and refuses the rest before they are read', async () => {
    const u = await person('SUPPLIER');
    const chat = await chatOf(buyer, u);
    // Real connections that say how much is coming and then send almost nothing, as a slow or hostile client does.
    const { port } = new URL(t.url);
    const cookie = String((await request(t.url).post('/api/auth/login').set('Origin', 'http://localhost:3000').send({ email: u.me.email, password: passwordOf(u) })).headers['set-cookie']).split(';')[0]!;
    const slow = Array.from({ length: 3 }, () => {
      const r = open({ port, method: 'POST', path: `/api/conversations/${chat}/files`, headers: { Origin: 'http://localhost:3000', Cookie: cookie, 'Content-Type': 'multipart/form-data; boundary=x', 'Content-Length': 5 * MB } });
      r.on('error', () => undefined);
      r.write('--x\r\nContent-Disposition: form-data; name="file"; filename="a.png"\r\nContent-Type: image/png\r\n\r\n');
      return r;
    });
    await until(async () => (await limitCount('upload', u.me.id)) >= 3);
    const more = await Promise.all(Array.from({ length: 5 }, () => u.upload(`/conversations/${chat}/files`, png, 'b.png')));
    expect(more.map((r) => [r.status, r.body.code])).toEqual(Array(5).fill([429, 'RATE_LIMITED']));
    // The other place that takes files counts the same uploads.
    expect((await u.upload('/files?purpose=PRODUCT', png, 'b.png')).status).toBe(429);
    // Someone else is not held up, and hanging up frees the places.
    const other = await person('BUYER');
    expect((await other.upload(`/conversations/${await chatOf(other, supplier)}/files`, png, 'c.png')).status).toBe(201);
    for (const r of slow) r.destroy();
    await until(async () => (await u.upload(`/conversations/${chat}/files`, png, 'd.png')).status === 201);
  });

  it('refuses a body that says it is too large without waiting for it', async () => {
    const { port } = new URL(t.url);
    const cookie = String((await request(t.url).post('/api/auth/login').set('Origin', 'http://localhost:3000').send({ email: supplier.me.email, password: passwordOf(supplier) })).headers['set-cookie']).split(';')[0]!;
    const status = await new Promise<number>((resolve, reject) => {
      const r = open({ port, method: 'POST', path: '/api/files?purpose=PRODUCT', headers: { Origin: 'http://localhost:3000', Cookie: cookie, 'Content-Type': 'multipart/form-data; boundary=x', 'Content-Length': 400 * MB } }, (res) => { resolve(res.statusCode!); r.destroy(); });
      r.on('error', reject);
      r.write('--x\r\n');
    });
    expect(status).toBe(413);
  });

  it('counts refused attempts, also those to a conversation that is not theirs', async () => {
    const u = await person('BUYER');
    const theirs = await chatOf(buyer, supplier);
    for (let i = 0; i < 60; i += 3) expect((await Promise.all([1, 2, 3].map(() => u.upload(`/conversations/${theirs}/files`, png, 'a.png')))).map((r) => r.status)).toEqual([404, 404, 404]);
    expect((await u.upload(`/conversations/${theirs}/files`, png, 'a.png')).status).toBe(429);
  });

  it('gives a company a fixed space, less in its first week, also when files arrive together', async () => {
    const s = await person('SUPPLIER');
    const one = (await s.upload('/files?purpose=PRODUCT', png, 'a.png')).body as UploadedFile;
    const org = s.me.org!.id;
    // Room for exactly one more of the same picture.
    await t.prisma.fileAsset.update({ where: { id: one.id }, data: { size: 200 * MB - one.size - 1 } });
    const together = await Promise.all([1, 2, 3].map(() => s.upload('/files?purpose=PRODUCT', png, 'a.png')));
    expect(together.map((r) => r.status).sort()).toEqual([201, 413, 413]);
    expect(together.find((r) => r.status === 413)!.body.code).toBe('STORAGE_FULL');
    const { _sum } = await t.prisma.fileAsset.aggregate({ where: { orgId: org }, _sum: { size: true } });
    expect(_sum.size!).toBeLessThanOrEqual(200 * MB);
    // A company that has been here for a while has more.
    await t.prisma.organization.update({ where: { id: org }, data: { createdAt: new Date(Date.now() - 8 * 86_400_000) } });
    expect((await s.upload('/files?purpose=PRODUCT', png, 'a.png')).status).toBe(201);
  });

  it('stops for everyone while the disk is nearly full', async () => {
    try {
      env.UPLOAD_MIN_FREE_MB = 1e12;
      const r = await supplier.upload('/files?purpose=PRODUCT', png, 'a.png');
      expect([r.status, r.body.code]).toEqual([503, 'UPLOADS_PAUSED']);
    } finally { Object.assign(env, defaults()); }
    expect((await supplier.upload('/files?purpose=PRODUCT', png, 'a.png')).status).toBe(201);
  });

  it('clears away files nobody sent within a day, and only those', async () => {
    const chat = await chatOf(buyer, supplier);
    const up = async () => ((await buyer.upload(`/conversations/${chat}/files`, png, 'a.png')).body as UploadedFile).id;
    const [old, fresh, sent, design] = [await up(), await up(), await up(), await up()];
    await buyer.post(`/conversations/${chat}/messages`, { clientId: randomUUID(), fileIds: [sent] });
    const d = await t.prisma.design.create({ data: { conversationId: chat, title: 'Tote', createdById: buyer.me.id } });
    await t.prisma.designVersion.create({ data: { designId: d.id, version: 1, createdById: buyer.me.id, referenceFileIds: [design], instructions: 'Navy', locale: 'en', status: 'READY' } });
    await t.prisma.fileAsset.updateMany({ where: { id: { in: [old, sent, design] } }, data: { createdAt: new Date(Date.now() - 25 * 3_600_000) } });
    const where = await filePath(old);
    expect(existsSync(where)).toBe(true);
    expect(await t.app.get(FilesService).dropUnattached()).toBe(1);
    expect(existsSync(where)).toBe(false);
    expect((await t.prisma.fileAsset.findMany({ where: { id: { in: [old, fresh, sent, design] } } })).map((f) => f.id).sort()).toEqual([fresh, sent, design].sort());
  });

  it('takes documents in a chat only', async () => {
    expect((await supplier.upload('/files?purpose=PRODUCT', Buffer.from('hello'), 'a.txt')).body.code).toBe('FILE_TYPE');
    expect((await buyer.upload(`/conversations/${await chatOf(buyer, supplier)}/files`, Buffer.from('a,b'), 'a.csv')).status).toBe(201);
  });
});

describe('who can open a picture', () => {
  it('asks again for a private one every time, and shows a listing picture only while it is on sale', async () => {
    await limitsOff('upload');
    const chat = await chatOf(buyer, supplier);
    const secret = (await buyer.upload(`/conversations/${chat}/files`, png, 'a.png')).body as UploadedFile;
    const mine = await buyer.get(`/files/${secret.id}`);
    expect(mine.headers['cache-control']).toBe('private, no-cache');
    // The browser may keep it, but has to ask: the owner is told it is still good, the next person at the computer is not.
    expect((await buyer.get(`/files/${secret.id}`).set('If-None-Match', mine.headers.etag!)).status).toBe(304);
    expect((await t.guest.get(`/files/${secret.id}`).set('If-None-Match', mine.headers.etag!)).status).toBe(404);

    const picture = (await supplier.upload('/files?purpose=PRODUCT', png, 'p.png')).body as UploadedFile;
    const see = (u: Pick<TestUser, 'get'>) => u.get(`/files/${picture.id}`).then((r) => r.status);
    const stranger = await person('SUPPLIER');
    expect([await see(t.guest), await see(supplier)]).toEqual([404, 200]);
    const p = await product(supplier, { images: [{ url: picture.url }] });
    const shown = await t.guest.get(`/files/${picture.id}`);
    expect([shown.status, shown.headers['cache-control']]).toEqual([200, 'public, max-age=600']);
    await admin.post(`/admin/products/${p.id}/block`, { blocked: true, reason: 'Counterfeit' }).expect(201);
    expect([await see(t.guest), await see(stranger), await see(supplier), await see(admin), await see(buyer)]).toEqual([404, 404, 200, 200, 200]);
  });
});

describe('suspending a company', () => {
  it('closes it for new business and leaves what is under way open', async () => {
    const s = await person('SUPPLIER');
    const id = s.me.org!.id;
    const u = await person('BUYER');
    const p = await product(s, { title: { en: 'Suspended satchel' }, customizable: true });
    const v = p.variants[0]!.id!;
    const chat = await chatOf(u, s);
    await u.post('/cart', { variantId: v, quantity: 1 }).expect(201);
    const cart = (await u.get('/cart')).body as CartView;
    const checkout = { address, expected: cart.groups.map((g) => ({ supplierOrgId: g.supplier.id, currency: g.currency, total: g.total })) };
    const order = (await u.post('/checkout', { ...checkout, idempotencyKey: randomUUID() }).expect(201)).body.orderIds[0] as string;
    const quote = await s.post(`/conversations/${chat}/quotes`, { currency: 'USD', items: [{ description: 'Satchel', quantity: 10, unitPrice: 500 }], fees: [], shippingCost: 0, incoterm: 'FOB', incotermPlace: 'Ningbo', leadTimeDays: 10, specVersion: 0, validUntil: new Date(Date.now() + 7 * 86_400_000).toISOString(), milestones: [{ label: 'DEPOSIT', percent: 30 }, { label: 'BALANCE', percent: 70 }] });
    expect(quote.status, JSON.stringify(quote.body)).toBe(201);
    await u.post('/cart', { variantId: v, quantity: 1 }).expect(201);
    await u.put(`/saved/products/${p.id}`).expect(200);
    await u.put(`/saved/suppliers/${id}`).expect(200);

    const suspend = (who: TestUser, body: object) => who.post(`/admin/suppliers/${id}/suspend`, body);
    expect((await suspend(s, { suspended: true, reason: 'x' })).status).toBe(403);
    expect((await suspend(admin, { suspended: true })).body.fields).toHaveProperty('reason');
    expect((await admin.post(`/admin/suppliers/${u.me.org!.id}/suspend`, { suspended: true, reason: 'x' })).status).toBe(404);
    const row = (await suspend(admin, { suspended: true, reason: 'Sold copies' }).expect(201)).body as AdminSupplierRow;
    expect(row.suspended).toMatchObject({ reason: 'Sold copies' });
    // Twice is once.
    await suspend(admin, { suspended: true, reason: 'Again' }).expect(201);
    expect(await t.prisma.auditLog.findMany({ where: { action: 'supplier.suspend', target: id } })).toMatchObject([{ actorId: admin.me.id, detail: { reason: 'Sold copies' } }]);
    expect(((await s.get('/notifications')).body as NotificationView[]).filter((x) => x.type === 'COMPANY_SUSPENDED').map((x) => x.params)).toEqual([{ reason: 'Sold copies' }]);
    expect((await s.get('/auth/me')).body.org.suspended).toEqual({ reason: 'Sold copies' });

    const found = async (q: string) => ((await t.guest.get(q)).body as Page<{ id: string }>).items.some((x) => x.id === p.id || x.id === id);
    expect([await found('/products?q=satchel'), await found('/suppliers?pageSize=60')]).toEqual([false, false]);
    for (const path of [`/products/${p.slug}`, `/suppliers/${s.me.org!.slug}`]) expect((await t.guest.get(path)).status, path).toBe(404);
    expect((await u.get('/saved')).body).toEqual({ products: [], suppliers: [] });
    const after = (await u.get('/cart')).body as CartView;
    expect([after.groups[0]!.lines[0]!.issue, after.groups[0]!.supplierOpen]).toEqual(['UNAVAILABLE', false]);
    expect((await u.post('/cart', { variantId: v, quantity: 1 })).status).toBeGreaterThanOrEqual(400);
    expect((await u.post('/checkout', { ...checkout, idempotencyKey: randomUUID() })).status).toBe(409);
    const stranger = await person('BUYER');
    expect((await stranger.post('/conversations', { supplierOrgId: id, clientId: randomUUID(), text: 'Hi' })).status).toBeGreaterThanOrEqual(400);
    expect((await stranger.post('/conversations', { productId: p.id, clientId: randomUUID(), text: 'Hi' })).status).toBeGreaterThanOrEqual(400);
    expect((await u.post(`/quotes/${quote.body.id}/accept`, { version: 1 })).body.code).toBe('SUPPLIER_SUSPENDED');
    const paid = (await u.get(`/orders/${order}`)).body as OrderDetail;
    expect((await u.post(`/orders/${order}/pay`, { paymentId: paid.payments[0]!.id, idempotencyKey: randomUUID() })).body.code).toBe('SUPPLIER_SUSPENDED');

    // What exists stays readable, and both can still talk about it.
    for (const who of [u, s]) { expect((await who.get(`/conversations/${chat}`)).status).toBe(200); expect((await who.get(`/orders/${order}`)).status).toBe(200); }
    expect((await u.post(`/conversations/${chat}/messages`, { clientId: randomUUID(), text: 'What about my order?' })).status).toBe(201);

    await suspend(admin, { suspended: false }).expect(201);
    expect((await u.post(`/quotes/${quote.body.id}/accept`, { version: 1 })).status).toBeLessThan(300);
    expect([await found('/products?q=satchel'), await found('/suppliers?pageSize=60'), ((await u.get('/cart')).body as CartView).groups[0]!.lines[0]!.issue]).toEqual([true, true, null]);
    expect((await s.get('/auth/me')).body.org.suspended).toBeUndefined();
  });
});

describe('signing in', () => {
  const wrong = (ip: string, email: string) => from(ip, '/auth/login', { email, password: 'not the password' });
  const right = (ip: string, u: TestUser) => from(ip, '/auth/login', { email: u.me.email, password: passwordOf(u) });

  it('locks out whoever guesses, not the owner of the email', async () => {
    const u = await person('BUYER');
    expect((await right('203.0.113.5', u)).status).toBe(200);
    const tries = [];
    for (let i = 0; i < 12; i++) tries.push((await wrong('198.51.100.7', u.me.email)).status);
    expect([tries[0], tries.at(-1)]).toEqual([401, 429]);
    expect((await right('198.51.100.7', u)).status).toBe(429);
    // From elsewhere, the owner is not affected.
    expect((await right('203.0.113.5', u)).status).toBe(200);
    expect((await right('203.0.113.80', u)).status).toBe(200);
  });

  it('still lets the owner in from a known place while many places guess', async () => {
    const u = await person('BUYER');
    expect((await right('203.0.113.6', u)).status).toBe(200);
    const all = [];
    for (let i = 0; i < 11; i++) all.push(...(await Promise.all(Array.from({ length: 10 }, (_, k) => wrong(`10.9.${i}.${k + 1}`, u.me.email)))).map((r) => r.status));
    expect(all.filter((s) => s === 429).length).toBeGreaterThan(0);
    expect((await right('203.0.113.99', u)).status).toBe(429);
    expect((await right('203.0.113.6', u)).status).toBe(200);
  }, 60_000);

  it('does not count sign-ins that worked', async () => {
    const u = await person('BUYER');
    for (let i = 0; i < 12; i++) expect((await right('203.0.113.7', u)).status).toBe(200);
  }, 30_000);

  it('counts an IPv6 network as one visitor and tells networks apart', () => {
    expect(visitorAddress('::ffff:203.0.113.5')).toBe('203.0.113.5');
    expect(visitorAddress('2001:db8:1:2:3:4:5:6')).toBe(visitorAddress('2001:db8:1:2::9'));
    expect(visitorAddress('2001:db8:1:2::9')).not.toBe(visitorAddress('2001:db8:1:3::9'));
  });
});

describe('answers', () => {
  it('carry the headers that keep them out of caches and stop type guessing', async () => {
    for (const p of ['/categories', '/auth/me', '/nothing-here']) expect((await t.guest.get(p)).headers, p).toMatchObject({ 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' });
    expect((await t.guest.get('/docs')).status).toBe(404);
  });

  it('answer NUL and numbers past the end of a column with 4xx, wherever they are put', async () => {
    const nul = '%00';
    const chat = await chatOf(buyer, supplier);
    const asked = await Promise.all([
      t.guest.get(`/products?q=a${nul}b`), t.guest.get(`/products/a${nul}b`), t.guest.get(`/suppliers/a${nul}`), t.guest.get(`/files/a${nul}`), t.guest.get(`/auth/invites/a${nul}`), buyer.get(`/orders/a${nul}`), buyer.get(`/orders?status=a${nul}`),
      buyer.get(`/conversations?q=a${nul}`), buyer.get(`/conversations/a${nul}`), buyer.get(`/conversations/${chat}/messages?after=99999999999`), buyer.get(`/rfqs/a${nul}`), buyer.get(`/messages/search?q=ab${nul}`), admin.get(`/admin/users?q=a${nul}`),
      buyer.post(`/conversations/${chat}/messages`, { clientId: randomUUID(), text: 'a\u0000b' }), buyer.patch('/auth/me', { name: 'a\u0000b' }), from('203.0.113.9', '/auth/login', { email: 'a@b.co', password: 'a\u0000bcdefgh' }),
      buyer.post('/auth/addresses', { ...address, city: 'A\u0000' }), supplier.put('/manage/storefront', { names: { en: 'a\u0000' } }),
    ]);
    expect(asked.map((r) => r.status).filter((s) => s >= 500)).toEqual([]);
  });
});

describe('listings', () => {
  it('take a picture that was uploaded here or comes from Unsplash, not one from anywhere', async () => {
    for (const url of ['https://tracker.example/a.jpg', 'https://images.unsplash.com.evil.example/a.jpg', 'https://images.unsplash.com@evil.example/a.jpg']) expect((await supplier.post('/manage/products', input({ images: [{ url }] }))).status, url).toBe(400);
  });

  it('keep a paid sample paid, and let a free one be free', async () => {
    const cheap = { retailPrice: 1000, samplePrice: 200 };
    const off = (priceDelta: number) => [{ sku: 'A', options: {}, priceDelta, stock: 5 }];
    for (const priceDelta of [-200, -500]) expect((await supplier.post('/manage/products', input({ ...cheap, variants: off(priceDelta) }))).body.fields, String(priceDelta)).toBeDefined();
    expect((await supplier.post('/manage/products', input({ ...cheap, variants: off(-199) }))).status).toBe(201);
    expect((await supplier.post('/manage/products', input({ retailPrice: 1000, samplePrice: 0, variants: off(-500) }))).status).toBe(201);
  });

  it('say in the cart where wholesale really starts', async () => {
    const u = await person('BUYER');
    const p = await product(supplier, { retailPrice: null, moq: 10, priceTiers: [{ minQty: 50, unitPrice: 400 }] });
    await u.post('/cart', { variantId: p.variants[0]!.id!, quantity: 20 }).expect(201);
    const line = ((await u.get('/cart')).body as CartView).groups[0]!.lines[0]!;
    expect([line.issue, line.product.moq]).toEqual(['BELOW_MOQ', 50]);
    const fixed = (await u.patch(`/cart/${line.id}`, { quantity: line.product.moq })).body as CartView;
    expect(fixed.groups[0]!.lines[0]).toMatchObject({ issue: null, unitPrice: 400 });
  });
});

describe('finding suppliers by what they offer', () => {
  const blank = { target: 'products', keywords: '', category: null, mode: null, minPrice: null, maxPrice: null, quantity: null, maxLeadDays: null, country: null, readyToShip: false, verified: false, capability: null, sort: null };
  let packer: TestUser;
  beforeAll(async () => {
    packer = await person('SUPPLIER');
    await product(packer);
    await t.prisma.supplierProfile.update({ where: { orgId: packer.me.org!.id }, data: { capabilities: ['PACKAGING', 'SMALL_BATCH'], about: { en: 'We use sustainable cotton.' } } });
  });
  const hits = async (q: string) => ((await t.guest.get(`/suppliers?q=${encodeURIComponent(q)}`)).body as Page<SupplierCard>).items.map((s) => s.id);

  it('by the words for a declared service, in both languages', async () => {
    for (const q of ['custom packaging', 'suppliers offering custom packaging', '定制包装', '可以定制包装的供应商', '小批量']) expect(await hits(q), q).toEqual([packer.me.org!.id]);
    expect(await hits('来样加工')).toEqual([]);
  });

  it('leads a sentence about suppliers to suppliers', async () => {
    const ask = (text: string) => buyer.post('/search/interpret', { text, locale: 'en' }).then((r) => r.body);
    t.ai.next('search_filters', { ...blank, target: 'suppliers', keywords: 'sustainable', capability: 'PACKAGING' });
    expect((await ask('suppliers offering sustainable packaging')).suppliers).toEqual({ query: { q: 'sustainable', capability: 'PACKAGING' } });
    // A word no supplier uses is set aside and named, so it does not hide everyone who fits.
    t.ai.next('search_filters', { ...blank, target: 'suppliers', keywords: 'compostable', capability: 'PACKAGING' });
    expect((await ask('suppliers offering compostable packaging')).suppliers).toEqual({ query: { capability: 'PACKAGING' }, unmatched: 'compostable' });
    t.ai.next('search_filters', { ...blank, keywords: 'canvas tote' });
    expect((await ask('a canvas tote for my mother please')).suppliers).toBeUndefined();
    expect(((await t.guest.get('/products?q=canvas')).body as ProductSearchResult).total).toBeGreaterThan(0);
  });
});

/** As the harness makes them. */
function passwordOf(u: TestUser) { return `pw-${process.env.REDIS_PREFIX}-${u.me.email.slice(1, u.me.email.indexOf('@'))}`; }
async function limitCount(name: string, who: string) { const r = t.app.get(RedisService); const keys = await r.client.keys(r.key('limit', name, `*${who}*`)); return keys.length ? Number(await r.client.get(keys[0]!)) : 0; }
