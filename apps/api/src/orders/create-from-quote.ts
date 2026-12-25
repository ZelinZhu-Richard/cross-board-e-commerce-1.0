import { detectLocale, LOCALES, splitByPercent, translationOf, type LocalizedText, type QuoteBody, type WordTranslations } from '@zelo/shared';
import type { OrgActor } from '../auth/session.js';
import { reference } from '../core/ids.js';
import type { Tx } from '../core/prisma.js';
import { titleOf } from '../core/views.js';
import { requireAgreed } from '../designs/agreed-version.js';
import type { Conversation, Order, Prisma, QuoteRevision } from '../generated/prisma/client.js';

/** What the offer calls a line that is not a listed product, with the translations whose figures match. */
function ownTitle(description: string, translations: WordTranslations): LocalizedText {
  const others = LOCALES.flatMap((locale) => { const x = translationOf(translations, locale, description); return x?.issues === null ? [[locale, x.text]] : []; });
  return { ...Object.fromEntries(others), [detectLocale(description) ?? 'en']: description };
}

/**
 * Turns an accepted offer into a wholesale order. Runs inside the caller's transaction, which must hold
 * the lock on the quote: the quote closes and the order appears together, or neither does.
 */
export async function createOrderFromQuote(tx: Tx, input: { quoteId: string; revision: QuoteRevision; conversation: Conversation; actor: OrgActor }): Promise<Order> {
  const { quoteId, revision: r, conversation: c, actor } = input;
  // The sheet the offer was made on, not the newest one: neither side can change the order after the price is agreed.
  const spec = r.specVersion ? await tx.specRevision.findUniqueOrThrow({ where: { conversationId_version: { conversationId: c.id, version: r.specVersion } } }) : null;
  // Exactly the designs the offer names. Both sides saw them on it.
  const designs = await requireAgreed(tx, c.id, r.designVersionIds);
  const items = r.items as unknown as QuoteBody['items'];
  const listed = items.find((i) => i.productId)?.productId;
  const product = listed
    ? await tx.product.findUnique({ where: { id: listed }, select: { id: true, translations: { select: { locale: true, title: true } }, images: { orderBy: { sortOrder: 'asc' }, take: 1, select: { url: true, isAi: true } } } })
    : null;
  const milestones = r.milestones as unknown as QuoteBody['milestones'];
  const amounts = splitByPercent(r.total, milestones.map((m) => m.percent));
  return tx.order.create({
    data: {
      number: reference('O'), kind: 'WHOLESALE', buyerOrgId: c.buyerOrgId, supplierOrgId: c.supplierOrgId, conversationId: c.id, quoteId, isDemo: c.isDemo,
      // The buyer's person placed it, even when the supplier was the one to accept their counteroffer.
      placedById: actor.org.id === c.buyerOrgId ? actor.userId : r.createdById,
      designs: { create: designs.map((d) => ({ versionId: d.id })) }, specSnapshot: (spec?.fields ?? undefined) as Prisma.InputJsonValue | undefined,
      currency: r.currency, subtotal: r.subtotal, fees: r.fees as Prisma.InputJsonValue, shippingCost: r.shippingCost, total: r.total, leadTimeDays: r.leadTimeDays,
      items: {
        create: items.map((i) => {
          // Only a line that says it is the listed product gets its name and picture, and later counts as a sale of it.
          const of = i.productId === product?.id ? product : null;
          return {
            productId: of?.id, title: of ? titleOf(of.translations) : ownTitle(i.description, r.translations as WordTranslations), options: { description: i.description }, imageUrl: of?.images[0]?.url, imageIsAi: of?.images[0]?.isAi,
            quantity: i.quantity, unitPrice: i.unitPrice, lineTotal: i.quantity * i.unitPrice,
          };
        }),
      },
      payments: { create: milestones.map((m, i) => ({ sequence: i + 1, label: m.label, amount: amounts[i]!, currency: r.currency })) },
      events: { create: { stage: 'PLACED', actorId: actor.userId } },
    },
  });
}
