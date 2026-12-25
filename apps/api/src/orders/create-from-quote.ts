import { detectLocale, splitByPercent, type LocalizedText, type QuoteBody } from '@zelo/shared';
import type { OrgActor } from '../auth/session.js';
import { reference } from '../core/ids.js';
import type { Tx } from '../core/prisma.js';
import { titleOf } from '../core/views.js';
import { agreedVersionId } from '../designs/agreed-version.js';
import type { Conversation, Order, Prisma, QuoteRevision } from '../generated/prisma/client.js';

type Item = QuoteBody['items'][number];

/** The product's own name; with several lines, also what makes each line different. */
function lineTitle(item: Item, product: LocalizedText | null, lines: number): LocalizedText {
  if (!product || !Object.keys(product).length) return { [detectLocale(item.description) ?? 'en']: item.description };
  if (lines === 1) return product;
  return Object.fromEntries(Object.entries(product).map(([locale, title]) => [locale, `${title} (${item.description})`]));
}

/**
 * Turns an accepted offer into a wholesale order. Runs inside the caller's transaction, which must hold
 * the lock on the quote: the quote closes and the order appears together, or neither does.
 */
export async function createOrderFromQuote(tx: Tx, input: { quoteId: string; revision: QuoteRevision; conversation: Conversation; actor: OrgActor }): Promise<Order> {
  const { quoteId, revision: r, conversation: c, actor } = input;
  // The sheet the offer was made on, not the newest one: neither side can change the order after the price is agreed.
  const spec = r.specVersion ? await tx.specRevision.findUniqueOrThrow({ where: { conversationId_version: { conversationId: c.id, version: r.specVersion } } }) : null;
  const designVersionId = await agreedVersionId(tx, c.id);
  const product = c.productId
    ? await tx.product.findUnique({ where: { id: c.productId }, select: { id: true, translations: { select: { locale: true, title: true } }, images: { orderBy: { sortOrder: 'asc' }, take: 1, select: { url: true, isAi: true } } } })
    : null;
  const items = r.items as unknown as Item[];
  const milestones = r.milestones as unknown as QuoteBody['milestones'];
  const amounts = splitByPercent(r.total, milestones.map((m) => m.percent));
  const title = product ? titleOf(product.translations) : null;
  return tx.order.create({
    data: {
      number: reference('O'), kind: 'WHOLESALE', buyerOrgId: c.buyerOrgId, supplierOrgId: c.supplierOrgId, conversationId: c.id, quoteId, isDemo: c.isDemo,
      // The buyer's person placed it, even when the supplier was the one to accept their counteroffer.
      placedById: actor.org.id === c.buyerOrgId ? actor.userId : r.createdById,
      designVersionId, specSnapshot: (spec?.fields ?? undefined) as Prisma.InputJsonValue | undefined,
      currency: r.currency, subtotal: r.subtotal, fees: r.fees as Prisma.InputJsonValue, shippingCost: r.shippingCost, total: r.total, leadTimeDays: r.leadTimeDays,
      items: {
        create: items.map((i) => ({
          productId: product?.id, title: lineTitle(i, title, items.length), options: { description: i.description }, imageUrl: product?.images[0]?.url, imageIsAi: product?.images[0]?.isAi,
          quantity: i.quantity, unitPrice: i.unitPrice, lineTotal: i.quantity * i.unitPrice,
        })),
      },
      payments: { create: milestones.map((m, i) => ({ sequence: i + 1, label: m.label, amount: amounts[i]!, currency: r.currency })) },
      events: { create: { stage: 'PLACED', actorId: actor.userId } },
    },
  });
}
