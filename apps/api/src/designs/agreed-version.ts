import type { Tx } from '../core/prisma.js';

/**
 * The version both companies approved most recently, for the order made from an accepted quote.
 * Call it inside the order's transaction: approving and withdrawing lock the design too, so what is
 * returned stays agreed until the order is saved.
 */
export async function agreedVersionId(tx: Tx, conversationId: string): Promise<string | null> {
  await tx.$queryRaw`SELECT id FROM "Design" WHERE "conversationId" = ${conversationId} ORDER BY id FOR SHARE`;
  // A separate statement, so it sees a withdrawal that committed while we waited for the lock.
  const [agreed] = await tx.$queryRaw<{ id: string }[]>`
    SELECT v.id FROM "DesignVersion" v JOIN "Design" d ON d.id = v."designId" JOIN "DesignApproval" a ON a."versionId" = v.id
    WHERE d."conversationId" = ${conversationId} GROUP BY v.id HAVING count(*) = 2 ORDER BY max(a."createdAt") DESC LIMIT 1`;
  return agreed?.id ?? null;
}
