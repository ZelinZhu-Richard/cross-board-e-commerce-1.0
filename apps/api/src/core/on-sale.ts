import { AppError } from './errors.js';
import type { Tx } from './prisma.js';
import { Prisma } from '../generated/prisma/client.js';

/** What buyers may find, open and buy. An administrator can suspend a company, which hides all of it at once. */
export const onSale = { status: 'PUBLISHED', org: { suspendedAt: null } } as const satisfies Prisma.ProductWhereInput;
/** A supplier that can take new business. */
export const openSupplier = { type: 'SUPPLIER', suspendedAt: null } as const satisfies Prisma.OrganizationWhereInput;
/** The same rule in SQL, for a query that calls the product `p`. */
export const P_ON_SALE = Prisma.sql`p.status = 'PUBLISHED' AND NOT EXISTS (SELECT 1 FROM "Organization" sus WHERE sus.id = p."orgId" AND sus."suspendedAt" IS NOT NULL)`;

/** Chats and orders with a suspended company stay open so both sides can settle them, but no new order and no payment. */
export async function requireOpenSupplier(tx: Tx, orgId: string) {
  if (!(await tx.organization.count({ where: { id: orgId, ...openSupplier } }))) throw new AppError('SUPPLIER_SUSPENDED', 'This supplier is suspended');
}
