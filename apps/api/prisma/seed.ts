/**
 * Loads the bilingual demo dataset: pnpm --filter @zelo/api db:seed
 *
 * Safe to run at any time. It only ever inserts, and a record that is already there is skipped together
 * with everything under it, so what people changed or wrote in the demo stays as they left it.
 */
import { pathToFileURL } from 'node:url';
import { DEMO_EMAILS } from '../src/auth/auth.service.js';
import { loadEnv } from '../src/core/env.js';
import { PrismaService, type Tx } from '../src/core/prisma.js';
import type { PrismaClient } from '../src/generated/prisma/client.js';
import { buildDemo, type Demo } from './seed-data/build.js';

type Counts = Record<'categories' | 'users' | 'companies' | 'products' | 'requests' | 'conversations' | 'orders', number>;

/** Keeps the rows whose id is not in the database yet. */
async function missing<T extends { id?: string }>(rows: T[], find: (ids: string[]) => Promise<{ id: string }[]>): Promise<T[]> {
  const known = new Set((await find(rows.map((r) => r.id!))).map((r) => r.id));
  return rows.filter((r) => !known.has(r.id!));
}

/** Categories are shared with real products, so an existing slug is used as it is and never changed. */
async function seedCategories(tx: Tx, rows: Demo['categories']) {
  const existing = await tx.category.findMany({ where: { slug: { in: rows.map((c) => c.slug) } }, select: { id: true, slug: true } });
  const idOf = new Map([...rows.map((c) => [c.slug, c.id!] as const), ...existing.map((c) => [c.slug, c.id] as const)]);
  const fresh = rows.filter((c) => !existing.some((e) => e.slug === c.slug));
  // Parents come before their children in the list, as the foreign key needs.
  await tx.category.createMany({ data: fresh.map(({ parentSlug, ...c }) => ({ ...c, parentId: parentSlug ? idOf.get(parentSlug)! : null })) });
  return { count: fresh.length, idOf: new Map(rows.map((c) => [c.id!, idOf.get(c.slug)!])) };
}

async function seedPeople(tx: Tx, demo: Demo) {
  const byId = (ids: string[]) => ({ where: { id: { in: ids } }, select: { id: true } });
  const users = await missing(demo.users, (ids) => tx.user.findMany(byId(ids)));
  const orgs = await missing(demo.orgs, (ids) => tx.organization.findMany(byId(ids)));
  await tx.user.createMany({ data: users });
  await tx.organization.createMany({ data: orgs });
  await tx.supplierProfile.createMany({ data: demo.profiles.filter((p) => orgs.some((o) => o.id === p.orgId)) });
  // Someone removed from a demo team stays removed.
  await tx.membership.createMany({ data: demo.memberships.filter((m) => users.some((u) => u.id === m.userId) || orgs.some((o) => o.id === m.orgId)) });
  return { users: users.length, companies: orgs.length };
}

async function seedProducts(tx: Tx, { products, translations, images, variants, tiers }: Demo['catalog'], categoryId: Map<string, string>) {
  const fresh = await missing(products, (ids) => tx.product.findMany({ where: { id: { in: ids } }, select: { id: true } }));
  const ids = new Set(fresh.map((p) => p.id));
  const mine = <T extends { productId: string }>(rows: T[]) => rows.filter((r) => ids.has(r.productId));
  await tx.product.createMany({ data: fresh.map((p) => ({ ...p, categoryId: categoryId.get(p.categoryId)! })) });
  await tx.productTranslation.createMany({ data: mine(translations) });
  await tx.productImage.createMany({ data: mine(images) });
  await tx.productVariant.createMany({ data: mine(variants) });
  await tx.priceTier.createMany({ data: mine(tiers) });
  return fresh.length;
}

async function seedDeals(tx: Tx, demo: Demo) {
  const byId = (ids: string[]) => ({ where: { id: { in: ids } }, select: { id: true } });
  const rfqs = await missing(demo.rfqs, (ids) => tx.rfq.findMany(byId(ids)));
  await tx.rfq.createMany({ data: rfqs });

  const freshChats = new Set((await missing(demo.conversations.map((c) => c.conversation), (ids) => tx.conversation.findMany(byId(ids)))).map((c) => c.id));
  const chats = demo.conversations.filter((c) => freshChats.has(c.conversation.id));
  await tx.conversation.createMany({ data: chats.map((c) => c.conversation) });
  await tx.specRevision.createMany({ data: chats.flatMap((c) => c.specs) });
  await tx.quote.createMany({ data: chats.flatMap((c) => c.quotes) });
  await tx.quoteRevision.createMany({ data: chats.flatMap((c) => c.revisions) });
  await tx.message.createMany({ data: chats.flatMap((c) => c.messages) });
  await tx.messageTranslation.createMany({ data: chats.flatMap((c) => c.translations) });
  await tx.readState.createMany({ data: chats.flatMap((c) => c.reads) });
  await tx.notification.createMany({ data: chats.flatMap((c) => c.notifications) });

  const freshOrders = new Set((await missing(demo.orders.map((o) => o.order), (ids) => tx.order.findMany(byId(ids)))).map((o) => o.id));
  const orders = demo.orders.filter((o) => freshOrders.has(o.order.id));
  await tx.order.createMany({ data: orders.map((o) => o.order) });
  const items = orders.flatMap((o) => o.items);
  // A supplier may have removed a colour or size since. The order keeps its own copy of what was bought, as a live one does.
  const variants = new Set((await tx.productVariant.findMany(byId(items.flatMap((i) => i.variantId ?? [])))).map((v) => v.id));
  await tx.orderItem.createMany({ data: items.map((i) => ({ ...i, variantId: i.variantId && variants.has(i.variantId) ? i.variantId : null })) });
  await tx.orderEvent.createMany({ data: orders.flatMap((o) => o.events) });
  await tx.payment.createMany({ data: orders.flatMap((o) => o.payments) });
  await tx.review.createMany({ data: orders.flatMap((o) => o.reviews) });
  return { requests: rfqs.length, conversations: chats.length, orders: orders.length };
}

export async function seedDemo(prisma: PrismaClient, now = new Date()): Promise<Counts> {
  const demo = buildDemo(now);
  for (const email of Object.values(DEMO_EMAILS)) if (!demo.users.some((u) => u.email === email)) throw new Error(`No demo person has the sign-in email ${email}`);
  return prisma.$transaction(async (tx) => {
    // Two seeds at once take turns, and the second finds everything in place.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('demo-seed', 0))`;
    const categories = await seedCategories(tx, demo.categories);
    const people = await seedPeople(tx, demo);
    const products = await seedProducts(tx, demo.catalog, categories.idOf);
    return { categories: categories.count, ...people, products, ...(await seedDeals(tx, demo)) };
  }, { timeout: 25_000, maxWait: 25_000 });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const prisma = new PrismaService(loadEnv());
  try {
    const added = await seedDemo(prisma);
    console.log(`Demo data ready. Added: ${Object.entries(added).map(([k, n]) => `${n} ${k}`).join(', ')}.`);
  } finally {
    await prisma.$disconnect();
  }
}
