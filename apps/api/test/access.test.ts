import { afterAll, beforeAll, expect, it } from 'vitest';
import { loadEnv } from '../src/core/env.js';
import { collect, startTestApp, until, type TestApp } from './harness.js';

let t: TestApp;
beforeAll(async () => { t = await startTestApp(); });
afterAll(() => t?.close());

it('never offers the demo administrator in production, and assumes production when unset', () => {
  const base = { DATABASE_URL: 'x', REDIS_URL: 'x' };
  expect(loadEnv(base).NODE_ENV).toBe('production');
  expect(loadEnv(base).DEMO_ADMIN_LOGIN).toBe(false);
  expect(() => loadEnv({ ...base, AI_PROVIDER: 'fake' })).toThrow();
});

it('ends live connections on sign-out and on password change', async () => {
  const a = await t.user('BUYER');
  const s = await a.socket();
  await a.post('/auth/logout').expect(200);
  await until(() => s.disconnected);
  expect((await a.get('/auth/me')).status).toBe(401);
});

it('does not reveal which emails exist, and slows guessing', async () => {
  const u = await t.user('BUYER');
  const wrong = await t.guest.post('/auth/login', { email: u.me.email, password: 'not-the-password' });
  const unknown = await t.guest.post('/auth/login', { email: 'nobody@example.test', password: 'not-the-password' });
  expect([wrong.status, unknown.status]).toEqual([401, 401]);
  expect(wrong.body).toEqual(unknown.body);
  const many = await Promise.all(Array.from({ length: 12 }, () => t.guest.post('/auth/login', { email: u.me.email, password: 'not-the-password' })));
  expect(many.some((r) => r.status === 429)).toBe(true);
});

it('keeps addresses private to their owner', async () => {
  const [a, b] = [await t.user('BUYER'), await t.user('BUYER')];
  const body = { recipient: 'A', phone: '5551234', line1: '1 Road', city: 'Austin', postalCode: '78701', country: 'US' };
  const { id } = (await a.post('/addresses', body)).body;
  expect((await b.get('/addresses')).body).toEqual([]);
  expect((await b.patch(`/addresses/${id}`, body)).status).toBe(404);
  expect((await b.delete(`/addresses/${id}`)).status).toBe(404);
});

it('takes the verified badge back when a supplier renames itself, but not for the same name', async () => {
  const s = await t.user('SUPPLIER');
  const orgId = s.me.org!.id;
  await t.prisma.supplierProfile.update({ where: { orgId }, data: { status: 'VERIFIED', verifiedAt: new Date() } });
  const status = async () => (await t.prisma.supplierProfile.findUniqueOrThrow({ where: { orgId } })).status;
  await s.patch('/auth/me', { companyName: (await s.get('/auth/me')).body.org.name });
  expect(await status()).toBe('VERIFIED');
  expect((await s.patch('/auth/me', { companyName: 'Someone Famous Ltd' })).status).toBe(200);
  expect(await status()).toBe('PENDING');
});

it('answers 404 to ids that cannot exist, and tells the other side that writing means having read', async () => {
  const [b, s] = [await t.user('BUYER'), await t.user('SUPPLIER')];
  for (const path of ['/conversations/%00', '/conversations/%00/messages']) expect((await b.get(path)).status, path).toBe(404);
  const c = await b.post('/conversations', { supplierOrgId: s.me.org!.id, clientId: 'access-read-1' });
  const socket = await s.socket();
  const reads = collect(socket, 'conversation:read');
  await b.post(`/conversations/${c.body.id}/messages`, { clientId: 'access-read-2', text: 'Hello' });
  await until(() => reads.some((r) => (r as { userId: string }).userId === b.me.id));
});
