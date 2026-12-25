import { execFile } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import path from 'node:path';
import { promisify } from 'node:util';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AdminOverview, AdminProductRow, AdminReportRow, AdminSupplierRow, AdminUserRow, AuditRow, NotificationView } from '@zelo/shared';
import { AiService } from '../src/ai/ai.service.js';
import { RedisService } from '../src/core/redis.js';
import { startTestApp, until, type TestApp, type TestUser } from './harness.js';

const API = path.join(import.meta.dirname, '..');
const run = promisify(execFile);
let t: TestApp;
let admin: TestUser;
let buyer: TestUser;
let supplier: TestUser;
let categoryId: string;
let n = 0;

async function product(status: 'PUBLISHED' | 'DRAFT' = 'PUBLISHED') {
  n += 1;
  return t.prisma.product.create({ data: { slug: `a-${n}`, sku: `ADM-${n}`, orgId: supplier.me.org!.id, categoryId, status, retailPrice: 100, translations: { create: [{ locale: 'en', title: `Cap ${n}`, description: '' }, { locale: 'zh', title: `帽子 ${n}`, description: '' }] } } });
}
const auditOf = (action: string, target: string) => t.prisma.auditLog.findMany({ where: { action, target } });
const noticesOf = async (u: TestUser, type: string) => ((await u.get('/notifications')).body as NotificationView[]).filter((x) => x.type === type);

beforeAll(async () => {
  t = await startTestApp();
  admin = await t.user('BUYER', { name: 'Root' });
  await t.prisma.user.update({ where: { id: admin.me.id }, data: { platformRole: 'ADMIN' } });
  buyer = await t.user('BUYER');
  supplier = await t.user('SUPPLIER');
  categoryId = (await t.prisma.category.create({ data: { slug: 'hats', names: { en: 'Hats' } } })).id;
});
afterAll(() => t?.close());

describe('access', () => {
  it('refuses everyone but administrators on every route', async () => {
    const calls = (u: Pick<TestUser, 'get' | 'post'>) => [
      ...['overview', 'suppliers', 'products', 'users', 'reports', 'audit'].map((p) => u.get(`/admin/${p}`)),
      u.post(`/admin/suppliers/${supplier.me.org!.id}/decision`, { status: 'VERIFIED' }), u.post('/admin/products/x/block', { blocked: true }),
      u.post(`/admin/users/${buyer.me.id}/disable`, { disabled: true }), u.post('/admin/reports/x/resolve'),
    ];
    for (const r of await Promise.all([...calls(buyer), ...calls(supplier)])) expect(r.status).toBe(403);
    for (const r of await Promise.all(calls(t.guest))) expect(r.status).toBe(401);
    expect(await t.prisma.auditLog.count()).toBe(0);
  });

  it('gives an administrator no way into a private conversation', async () => {
    const c = await buyer.post('/conversations', { supplierOrgId: supplier.me.org!.id, clientId: randomUUID(), text: 'Private price: 4.50' });
    expect((await admin.get(`/conversations/${c.body.id}`)).status).toBe(404);
    expect((await admin.get(`/conversations/${c.body.id}/messages`)).status).toBe(404);
    expect((await admin.get(`/admin/conversations/${c.body.id}`)).status).toBe(404);
  });
});

describe('supplier verification', () => {
  /** Decides about what is stored now, unless the test says the administrator saw something else. */
  const seenNow = async (orgId: string) => {
    const o = await t.prisma.organization.findUnique({ where: { id: orgId }, include: { supplier: true } });
    return { name: o?.name ?? '', names: (o?.names ?? {}) as Record<string, string>, licenseNumber: o?.supplier?.licenseNumber ?? null };
  };
  const decide = async (orgId: string, body: object) => admin.post(`/admin/suppliers/${orgId}/decision`, { seen: await seenNow(orgId), ...body });

  it('decides once, audits and tells the supplier', async () => {
    const orgId = supplier.me.org!.id;
    expect((await decide(orgId, { status: 'VERIFIED' })).body.code).toBe('CONFLICT');
    await t.prisma.supplierProfile.update({ where: { orgId }, data: { status: 'PENDING', licenseNumber: '91440101MA5' } });
    expect((await admin.get('/admin/suppliers?status=PENDING')).body as AdminSupplierRow[]).toMatchObject([{ orgId, licenseNumber: '91440101MA5', status: 'PENDING', isDemo: false }]);
    const both = await Promise.all([decide(orgId, { status: 'VERIFIED', note: 'Checked' }), decide(orgId, { status: 'VERIFIED', note: 'Checked' })]);
    for (const r of both) { expect(r.status).toBe(201); expect(r.body).toMatchObject({ status: 'VERIFIED', statusNote: 'Checked' }); }
    expect(await auditOf('supplier.decision', orgId)).toMatchObject([{ actorId: admin.me.id, detail: { from: 'PENDING', to: 'VERIFIED' } }]);
    expect(await noticesOf(supplier, 'VERIFICATION_RESULT')).toMatchObject([{ params: { status: 'VERIFIED', note: 'Checked' } }]);
    // A later rejection withdraws the badge.
    expect((await decide(orgId, { status: 'REJECTED', note: 'Licence expired' })).status).toBe(201);
    expect(await t.prisma.supplierProfile.findUnique({ where: { orgId } })).toMatchObject({ status: 'REJECTED', verifiedAt: null });
    expect((await admin.get('/admin/suppliers?status=PENDING')).body).toEqual([]);
  });

  it('stops a decision about a number or a name, in any language, that changed since the administrator looked', async () => {
    const other = await t.user('SUPPLIER');
    const orgId = other.me.org!.id;
    await t.prisma.supplierProfile.update({ where: { orgId }, data: { status: 'PENDING', licenseNumber: 'OLD-12345' } });
    const first = await seenNow(orgId);
    await other.post('/manage/verification', { licenseNumber: 'NEW-12345' });
    expect((await decide(orgId, { status: 'VERIFIED', seen: first })).body.code).toBe('CONFLICT');
    const second = await seenNow(orgId);
    await t.prisma.organization.update({ where: { id: orgId }, data: { names: { ...second.names, zh: '某知名品牌' } } });
    expect((await decide(orgId, { status: 'VERIFIED', seen: second })).body.code).toBe('CONFLICT');
    expect((await admin.post(`/admin/suppliers/${orgId}/decision`, { status: 'VERIFIED' })).status).toBe(400);
    expect(await t.prisma.supplierProfile.findUnique({ where: { orgId } })).toMatchObject({ status: 'PENDING' });
    expect((await decide(orgId, { status: 'VERIFIED' })).status).toBe(201);
    expect((await decide(orgId, { status: 'REJECTED' })).status).toBe(201);
  });

  it('refuses unknown companies, buyers and bad input', async () => {
    expect((await decide('missing', { status: 'VERIFIED' })).status).toBe(404);
    expect((await decide(buyer.me.org!.id, { status: 'VERIFIED' })).status).toBe(404);
    expect((await decide(supplier.me.org!.id, { status: 'PENDING' })).status).toBe(400);
    expect((await admin.get('/admin/suppliers?status=ODD')).status).toBe(400);
  });
});

describe('products', () => {
  it('blocks once with a notice in the reader\'s language, and unblocks to draft', async () => {
    const p = await product();
    const block = (blocked: boolean, reason?: string) => admin.post(`/admin/products/${p.id}/block`, { blocked, reason });
    const both = await Promise.all([block(true, 'Copied logo'), block(true, 'Copied logo')]);
    for (const r of both) expect(r.body).toMatchObject({ id: p.id, status: 'BLOCKED', supplierName: supplier.me.org!.name });
    expect(await auditOf('product.block', p.id)).toMatchObject([{ detail: { from: 'PUBLISHED', reason: 'Copied logo' } }]);
    expect(await noticesOf(supplier, 'PRODUCT_BLOCKED')).toMatchObject([{ params: { title: `帽子 ${n}`, reason: 'Copied logo' } }]);
    expect((await supplier.get(`/manage/products/${p.id}`)).body).toMatchObject({ status: 'BLOCKED', blockReason: 'Copied logo' });
    expect((await block(false)).body.status).toBe('DRAFT');
    expect((await supplier.get(`/manage/products/${p.id}`)).body).toMatchObject({ status: 'DRAFT', blockReason: null });
    // Unblocking something that is not blocked leaves it as it is.
    const live = await product();
    expect((await admin.post(`/admin/products/${live.id}/block`, { blocked: false })).body.status).toBe('PUBLISHED');
    expect(await auditOf('product.unblock', live.id)).toEqual([]);
    expect((await admin.post('/admin/products/missing/block', { blocked: true })).status).toBe(404);
    expect((await admin.post(`/admin/products/${p.id}/block`, { blocked: 'yes' })).status).toBe(400);
  });

  it('finds products by title in either language, code or supplier', async () => {
    const p = await product();
    const find = async (q: string) => ((await admin.get(`/admin/products?q=${encodeURIComponent(q)}`)).body as AdminProductRow[]).map((x) => x.id);
    expect(await find(`cap ${n}`)).toEqual([p.id]);
    expect(await find(`帽子 ${n}`)).toEqual([p.id]);
    expect(await find(p.sku.toLowerCase())).toEqual([p.id]);
    expect(await find(supplier.me.org!.name)).toContain(p.id);
    expect(await find('%')).toEqual([]);
  });
});

describe('people', () => {
  it('ends sessions and live connections at once, and can undo it', async () => {
    const u = await t.user('BUYER', { name: 'Temporary' });
    const s = await u.socket();
    const disable = (disabled: boolean) => admin.post(`/admin/users/${u.me.id}/disable`, { disabled });
    const both = await Promise.all([disable(true), disable(true)]);
    for (const r of both) expect(r.body as AdminUserRow).toMatchObject({ id: u.me.id, disabled: true, orgType: 'BUYER' });
    await until(() => s.disconnected);
    expect((await u.get('/auth/me')).status).toBe(401);
    expect(await t.prisma.session.count({ where: { userId: u.me.id } })).toBe(0);
    expect(await auditOf('user.disable', u.me.id)).toHaveLength(1);
    expect((await disable(false)).body.disabled).toBe(false);
    // The old session stays dead: they sign in again.
    expect((await u.get('/auth/me')).status).toBe(401);
    expect(await auditOf('user.enable', u.me.id)).toHaveLength(1);
  });

  it('does not let an administrator lock themself out', async () => {
    expect((await admin.post(`/admin/users/${admin.me.id}/disable`, { disabled: true })).status).toBe(403);
    expect((await admin.get('/admin/overview')).status).toBe(200);
    expect((await admin.post('/admin/users/missing/disable', { disabled: true })).status).toBe(404);
  });

  it('finds people by name, email or company and shows no secret', async () => {
    const rows = (await admin.get(`/admin/users?q=${encodeURIComponent(buyer.me.email)}`)).body as AdminUserRow[];
    expect(rows).toEqual([{ id: buyer.me.id, name: buyer.me.name, email: buyer.me.email, orgName: buyer.me.org!.name, orgType: 'BUYER', disabled: false, createdAt: expect.any(String), isDemo: false }]);
    expect(((await admin.get(`/admin/users?q=${encodeURIComponent(supplier.me.org!.name)}`)).body as AdminUserRow[]).map((x) => x.id)).toEqual([supplier.me.id]);
  });
});

describe('reports', () => {
  it('takes a report once per person, and closes it once', async () => {
    const p = await product();
    const body = { targetType: 'PRODUCT', targetId: p.id, reason: 'COUNTERFEIT', detail: 'Copied brand' };
    await buyer.post('/reports', body).expect(201);
    expect((await buyer.post('/reports', body)).body).toEqual({ ok: true });
    const mine = ((await admin.get('/admin/reports')).body as AdminReportRow[]).filter((r) => r.targetId === p.id);
    expect(mine).toMatchObject([{ reporter: buyer.me.name, reason: 'COUNTERFEIT', detail: 'Copied brand', resolved: false }]);
    await Promise.all([admin.post(`/admin/reports/${mine[0]!.id}/resolve`).expect(201), admin.post(`/admin/reports/${mine[0]!.id}/resolve`).expect(201)]);
    expect(await auditOf('report.resolve', mine[0]!.id)).toHaveLength(1);
    expect((await admin.post('/admin/reports/missing/resolve')).status).toBe(404);
    // Open ones come first, however old.
    await supplier.post('/reports', { targetType: 'SUPPLIER', targetId: supplier.me.org!.id, reason: 'OTHER' }).expect(201);
    expect(((await admin.get('/admin/reports')).body as AdminReportRow[]).map((r) => r.resolved)).toEqual([false, true]);
  });

  it('accepts only things the reporter can see', async () => {
    const c = await buyer.post('/conversations', { supplierOrgId: supplier.me.org!.id, clientId: randomUUID(), text: 'Hello' });
    const { id: messageId, text } = (await buyer.get(`/conversations/${c.body.id}/messages`)).body.items[0];
    const report = (u: Pick<TestUser, 'post'>, more: object) => u.post('/reports', { targetType: 'MESSAGE', targetId: messageId, reason: 'ABUSE', ...more });
    expect((await report(admin, {})).status).toBe(404);
    expect((await report(supplier, {})).status).toBe(201);
    // The administrator sees that one message and who wrote it, and no more of the conversation.
    await supplier.post(`/conversations/${c.body.id}/messages`, { clientId: randomUUID(), text: 'Something said in private' }).expect(201);
    const all = await admin.get('/admin/reports');
    expect((all.body as AdminReportRow[]).find((r) => r.targetId === messageId)?.target).toMatchObject({ text, person: buyer.me.name, name: buyer.me.org!.name, slug: null });
    expect(JSON.stringify(all.body)).not.toContain('Something said in private');
    expect((await admin.get(`/conversations/${c.body.id}`)).status).toBe(404);
    expect((await report(buyer, { targetType: 'PRODUCT', targetId: (await product('DRAFT')).id })).status).toBe(404);
    expect((await report(buyer, { targetType: 'REVIEW', targetId: 'missing' })).status).toBe(404);
    expect((await report(buyer, { reason: 'BORED' })).status).toBe(400);
    expect((await report(buyer, { detail: 'x'.repeat(1001) })).status).toBe(400);
    expect((await report(t.guest, {})).status).toBe(401);
  });
});

describe('overview and audit', () => {
  it('counts the platform and reads AI spend from the log and the live budget', async () => {
    const before = (await admin.get('/admin/overview')).body as AdminOverview;
    const usage = { feature: 'image', model: 'm', costMicros: 250_000 };
    await t.prisma.aiUsage.createMany({ data: [usage, { ...usage, ok: false, costMicros: 0 }, { ...usage, createdAt: new Date(Date.now() - 3 * 86_400_000) }, { ...usage, createdAt: new Date(Date.now() - 60 * 86_400_000) }] });
    const redis = t.app.get(RedisService);
    await redis.client.incrby(redis.key('ai-spend', new Date().toISOString().slice(0, 10)), 1_250_000);
    const after = (await admin.get('/admin/overview')).body as AdminOverview;
    expect(after).toMatchObject({ users: await t.prisma.user.count(), buyers: await t.prisma.organization.count({ where: { type: 'BUYER' } }), suppliers: 2, pendingSuppliers: 0, orders: 0, ai: { budgetUsd: 5, configured: true } });
    expect(after.ai.spentTodayUsd).toBeCloseTo((await t.app.get(AiService).spentTodayMicros()) / 1_000_000);
    expect(after.ai.spentTodayUsd).toBeGreaterThanOrEqual(1.25);
    expect(after.ai.byFeature.find((f) => f.feature === 'image')).toEqual({ feature: 'image', calls: 3, costUsd: 0.5, failures: 1 });
    expect(after.ai.daily).toHaveLength(30);
    expect(after.ai.daily.at(-1)!.costUsd - before.ai.daily.at(-1)!.costUsd).toBeCloseTo(0.25);
    expect(after.ai.daily.at(-4)!.costUsd).toBeCloseTo(0.25);
    expect(after.messages7d).toBeGreaterThan(0);
    expect(after.translations7d.done + after.translations7d.needsReview + after.translations7d.failed).toBeGreaterThan(0);
  });

  it('lists who did what, newest first', async () => {
    const rows = (await admin.get('/admin/audit')).body as AuditRow[];
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.map((r) => r.createdAt)).toEqual([...rows.map((r) => r.createdAt)].sort().reverse());
    expect(rows.find((r) => r.action === 'product.block')).toMatchObject({ actor: 'Root', detail: { reason: 'Copied logo' } });
  });
});

it('names demo companies, products and people as such, whatever their ids look like', async () => {
  const shop = await t.user('SUPPLIER', { name: 'Example Works' });
  const p = await t.prisma.product.create({ data: { slug: 'example', sku: 'EXAMPLE-1', orgId: shop.me.org!.id, categoryId, isDemo: true, translations: { create: [{ locale: 'en', title: 'Example cap', description: '' }] } } });
  await t.prisma.organization.update({ where: { id: shop.me.org!.id }, data: { isDemo: true } });
  await t.prisma.user.update({ where: { id: shop.me.id }, data: { isDemo: true } });
  const flags = async (path: string) => ((await admin.get(path)).body as { isDemo: boolean }[]).map((x) => x.isDemo);
  expect(await flags('/admin/products?q=EXAMPLE-1')).toEqual([true]);
  expect(await flags(`/admin/users?q=${encodeURIComponent(shop.me.email)}`)).toEqual([true]);
  expect(((await admin.get('/admin/suppliers')).body as AdminSupplierRow[]).filter((s) => s.isDemo).map((s) => s.orgId)).toEqual([shop.me.org!.id]);
  expect(p.id.startsWith('demo')).toBe(false);
});

describe('create-admin script', () => {
  // NODE_ENV=test keeps the script away from .env; the harness has set DATABASE_URL to the throwaway database.
  const script = (env: Record<string, string>) => run('npx', ['tsx', 'prisma/create-admin.ts'], { cwd: API, env: { ...process.env, NODE_ENV: 'test', ...env } });
  const signIn = (email: string, password: string) => request(t.url).post('/api/auth/login').send({ email, password });

  it('creates an administrator who can sign in, printing no secret', async () => {
    const password = randomBytes(12).toString('hex');
    const { stdout, stderr } = await script({ ADMIN_EMAIL: 'Root@Example.test', ADMIN_PASSWORD: password, ADMIN_NAME: 'Operator' });
    expect(stdout).toContain('Administrator created');
    expect(stdout + stderr).not.toContain(password);
    const res = await signIn('root@example.test', password);
    expect(res.body).toMatchObject({ isAdmin: true, name: 'Operator', org: null });
    const cookie = String(res.headers['set-cookie']).split(';')[0]!;
    // No company of their own: they still see the platform and every order.
    expect((await request(t.url).get('/api/admin/overview').set('Cookie', cookie)).status).toBe(200);
    expect((await request(t.url).get('/api/orders').set('Cookie', cookie)).body).toMatchObject({ total: 0 });
  });

  it('takes over an existing account completely', async () => {
    const early = await t.user('BUYER');
    const password = randomBytes(12).toString('hex');
    expect((await script({ ADMIN_EMAIL: early.me.email, ADMIN_PASSWORD: password, ADMIN_NAME: 'Ignored' })).stdout).toContain('Existing account');
    // Whoever registered the address first is signed out and their password no longer works.
    expect((await early.get('/auth/me')).status).toBe(401);
    expect((await signIn(early.me.email, password)).body).toMatchObject({ isAdmin: true, name: early.me.name });
  });

  it('names a bad field without repeating its value', async () => {
    const failed = await script({ ADMIN_EMAIL: 'root2@example.test', ADMIN_PASSWORD: 'tiny-pw' }).catch((e: { stderr: string; code: number }) => e);
    expect(failed).toMatchObject({ code: 1, stderr: expect.stringContaining('ADMIN_PASSWORD') });
    expect(failed.stderr).not.toContain('tiny-pw');
  });
});
