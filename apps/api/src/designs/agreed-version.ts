import { AppError } from '../core/errors.js';
import type { Tx } from '../core/prisma.js';

/** The version both companies approved, for every design of the conversation that has one. Latest agreement first. */
export const agreedVersions = (db: Tx, conversationId: string) => db.$queryRaw<{ id: string; designId: string }[]>`
  SELECT v.id, v."designId" FROM "DesignVersion" v JOIN "Design" d ON d.id = v."designId" JOIN "DesignApproval" a ON a."versionId" = v.id
  WHERE d."conversationId" = ${conversationId} GROUP BY v.id HAVING count(*) = 2 ORDER BY max(a."createdAt") DESC`;

/**
 * Checks that both companies still approve these versions. Call it inside the transaction that saves an offer or an
 * order: approving and withdrawing lock the design too, so what passes here stays agreed until that is saved.
 */
export async function requireAgreed(tx: Tx, conversationId: string, versionIds: string[]): Promise<{ id: string; designId: string }[]> {
  if (!versionIds.length) return [];
  await tx.$queryRaw`SELECT id FROM "Design" WHERE "conversationId" = ${conversationId} ORDER BY id FOR SHARE`;
  // A separate statement, so it sees a withdrawal that committed while we waited for the lock.
  const agreed = await agreedVersions(tx, conversationId);
  return [...new Set(versionIds)].map((id) => {
    const found = agreed.find((v) => v.id === id);
    if (!found) throw new AppError('CONFLICT', 'A design is not approved by both companies', { designVersionIds: 'Not approved by both companies' });
    return found;
  });
}
