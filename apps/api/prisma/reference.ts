/**
 * Puts in what every site needs before anyone can use it: the categories. Runs with every database update
 * (pnpm --filter @zelo/api db:deploy) and may run any number of times: it adds what is missing and changes nothing.
 */
import { pathToFileURL } from 'node:url';
import { loadEnv } from '../src/core/env.js';
import { PrismaService, type Tx } from '../src/core/prisma.js';
import type { PrismaClient } from '../src/generated/prisma/client.js';
import { buildCategories } from './seed-data/build-catalog.js';

/** An existing slug is used as it is: its name and picture may have been changed. */
export async function seedCategories(tx: Tx, rows = buildCategories()) {
  const existing = await tx.category.findMany({ where: { slug: { in: rows.map((c) => c.slug) } }, select: { id: true, slug: true } });
  const idOf = new Map([...rows.map((c) => [c.slug, c.id!] as const), ...existing.map((c) => [c.slug, c.id] as const)]);
  const fresh = rows.filter((c) => !existing.some((e) => e.slug === c.slug));
  // Parents come before their children in the list, as the foreign key needs.
  await tx.category.createMany({ data: fresh.map(({ parentSlug, ...c }) => ({ ...c, parentId: parentSlug ? idOf.get(parentSlug)! : null })) });
  return { count: fresh.length, idOf: new Map(rows.map((c) => [c.id!, idOf.get(c.slug)!])) };
}

export const loadReference = (prisma: PrismaClient): Promise<{ categories: number }> =>
  prisma.$transaction(async (tx) => {
    // The same lock as the demo data, which adds categories too.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('demo-seed', 0))`;
    return { categories: (await seedCategories(tx)).count };
  });

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const prisma = new PrismaService(loadEnv());
  try { console.log(`Categories ready. Added: ${(await loadReference(prisma)).categories}.`); } finally { await prisma.$disconnect(); }
}
