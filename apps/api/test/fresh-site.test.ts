import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { CategoryNode } from '@zelo/shared';
import { startTestApp, type TestApp } from './harness.js';

const run = promisify(execFile);
const API = path.join(import.meta.dirname, '..');
let t: TestApp;
/** A server as it stands after its first start: the production setting, the migrations, the step that follows them, and nothing else. */
const prepare = async () => (await run(path.join(API, 'node_modules/.bin/tsx'), ['prisma/reference.ts'], { cwd: API, env: { ...process.env, NODE_ENV: 'production' } })).stdout;
beforeAll(async () => { t = await startTestApp({ NODE_ENV: 'production', AI_PROVIDER: 'openai', DEMO_LOGIN: 'false' }); });
afterAll(() => t?.close());

it('a production database without demo data can list a product', async () => {
  expect((await t.guest.get('/categories')).body).toEqual([]);
  expect(await prepare()).toMatch(/Added: [1-9]/);
  const tree = (await t.guest.get('/categories')).body as CategoryNode[];
  expect(tree.map((c) => c.slug).sort()).toEqual(['bags', 'hats', 'shirts', 'shoes']);
  expect(tree.every((c) => c.children.length > 0)).toBe(true);
  expect([await t.prisma.user.count(), await t.prisma.product.count()]).toEqual([0, 0]);

  const supplier = await t.user('SUPPLIER');
  const made = await supplier.post('/manage/products', {
    categoryId: tree[0]!.children[0]!.id, sku: 'FIRST', title: { en: 'First tote' }, description: { en: 'Strong' }, currency: 'USD', retailPrice: 1000, samplePrice: null, moq: 1, priceTiers: [], leadTimeMinDays: 1, leadTimeMaxDays: 9, readyToShip: true, customizable: false,
    weightGrams: null, retailShipping: 0, specs: [], tags: [], images: [{ url: 'https://images.unsplash.com/a.jpg' }], variants: [{ sku: 'A', options: {}, priceDelta: 0, stock: 1 }],
  });
  expect(made.status, JSON.stringify(made.body)).toBe(201);
  expect((await supplier.post(`/manage/products/${made.body.id}/status`, { status: 'PUBLISHED' })).status).toBe(201);
  expect((await t.guest.get('/products?q=tote')).body.total).toBe(1);

  // Every later start runs it again. What the operator changed stays.
  await t.prisma.category.update({ where: { slug: 'bags' }, data: { names: { en: 'Bags and cases', zh: '箱包' } } });
  expect(await prepare()).toContain('Added: 0.');
  expect((await t.prisma.category.findUniqueOrThrow({ where: { slug: 'bags' } })).names).toEqual({ en: 'Bags and cases', zh: '箱包' });
}, 60_000);

it('does not describe its own API to visitors', async () => {
  for (const p of ['/docs', '/docs-json', '/docs-yaml']) expect((await t.guest.get(p)).status, p).toBe(404);
});

it('has every index the migrations make in the schema, so the next migration does not drop one', async () => {
  const { stdout } = await run(path.join(API, 'node_modules/.bin/prisma'), ['migrate', 'diff', '--from-config-datasource', '--to-schema', 'prisma/schema.prisma', '--script'], { cwd: API, env: process.env });
  // Prisma cannot describe these three: they are for searching parts of words.
  const known = ['Message_text_trgm', 'MessageTranslation_text_trgm', 'ProductTranslation_title_trgm'];
  const rest = stdout.split('\n').filter((l) => /^(CREATE|DROP|ALTER)/.test(l) && !known.some((k) => l.includes(`"${k}"`)));
  expect(rest).toEqual([]);
}, 60_000);
