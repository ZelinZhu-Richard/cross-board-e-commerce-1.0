import type { LeadTimeStart, OrderDesign, OrderDetail, OrderRow, PaymentView, SpecFields, VariantView, WordTranslations } from '@zelo/shared';
import { asCurrency, asLocale, picture, supplierRef, supplierRefSelect, text } from '../core/views.js';
import type { Prisma } from '../generated/prisma/client.js';
import { canCancel, currentStage, nextMove, nextStageFor, stepCount, type Side } from './stages.js';

/**
 * Whether stock was taken is written on the line when it is bought. The product's own setting may
 * change later, and cancelling must give back exactly what was taken.
 */
export const snapshotOptions = (options: Prisma.JsonValue, fromStock: boolean): Prisma.InputJsonObject => ({ ...(options as Prisma.InputJsonObject), ...(fromStock ? { fromStock: true } : {}) });
export const tookStock = (options: Prisma.JsonValue) => (options as { fromStock?: boolean } | null)?.fromStock === true;

export const rowInclude = {
  buyerOrg: { select: { id: true, name: true, names: true, isDemo: true } }, supplierOrg: { select: supplierRefSelect },
  items: { orderBy: { id: 'asc' } }, events: { orderBy: [{ createdAt: 'asc' }, { stage: 'asc' }] }, payments: { orderBy: { sequence: 'asc' } }, designs: { select: { versionId: true } },
} as const satisfies Prisma.OrderInclude;
export type OrderRowData = Prisma.OrderGetPayload<{ include: typeof rowInclude }>;

const paymentView = (p: Prisma.PaymentGetPayload<object>): PaymentView => ({ id: p.id, sequence: p.sequence, label: p.label, amount: p.amount, currency: asCurrency(p.currency), status: p.status, provider: 'SIMULATED', paidAt: p.paidAt?.toISOString() ?? null });

export const orderRow = (o: OrderRowData, side: Side): OrderRow => ({
  id: o.id, number: o.number, kind: o.kind, status: o.status, stage: currentStage(o.events),
  buyer: { id: o.buyerOrg.id, name: o.buyerOrg.name, names: text(o.buyerOrg.names), isDemo: o.buyerOrg.isDemo }, supplier: supplierRef(o.supplierOrg),
  title: text(o.items[0]?.title), image: picture(o.items[0]?.imageUrl, o.items[0]?.imageIsAi), itemCount: o.items.length, currency: asCurrency(o.currency), total: o.total, createdAt: o.createdAt.toISOString(),
  next: nextMove(o, o.payments.map(paymentView), side), steps: stepCount(o, side),
});

/** What a design on an order shows. */
export const designSelect = { id: true, version: true, designId: true, design: { select: { title: true } }, file: { select: { id: true, isAi: true } } } as const satisfies Prisma.DesignVersionSelect;
type DesignData = Prisma.DesignVersionGetPayload<{ select: typeof designSelect }>;
export const orderDesign = (v: DesignData, addedAt: Date | null): OrderDesign => ({ versionId: v.id, title: v.design.title, version: v.version, image: v.file && picture(`/api/files/${v.file.id}`, v.file.isAi), addedAt: addedAt?.toISOString() ?? null });

export const detailInclude = {
  ...rowInclude,
  items: { orderBy: { id: 'asc' }, include: { product: { select: { slug: true } } } },
  // The accepted offer is always the latest one: accepting closes the quote.
  quote: { select: { number: true, revisions: { orderBy: { version: 'desc' }, take: 1, select: { incoterm: true, incotermPlace: true, leadTimeFrom: true, note: true, translations: true } } } },
  designs: { orderBy: [{ createdAt: 'asc' }, { versionId: 'asc' }], select: { versionId: true, addedById: true, createdAt: true, version: { select: designSelect } } },
  reviews: { select: { productId: true } },
} as const satisfies Prisma.OrderInclude;
export type OrderDetailData = Prisma.OrderGetPayload<{ include: typeof detailInclude }>;

/** Terms of the accepted offer that the order's own row does not hold. */
function termsOf(o: OrderDetailData, member: boolean): OrderDetail['terms'] {
  const offer = o.quote?.revisions[0];
  if (!offer) return null;
  const { incoterm, incotermPlace: place, note } = offer;
  const all = offer.translations as WordTranslations;
  // What the companies wrote to each other stays between them, in every language.
  const translations = member || !note ? all : (Object.fromEntries(Object.entries(all).map(([locale, words]) => [locale, Object.fromEntries(Object.entries(words ?? {}).filter(([text]) => text !== note))])) as WordTranslations);
  return { incoterm, place, note: member ? note : null, translations };
}

export function orderDetail(o: OrderDetailData, side: Side, names: Map<string, string>, designsToAdd: OrderDesign[] = []): OrderDetail {
  // The conversation and its files stay private to the two companies, also from administrators.
  const member = side !== 'ADMIN';
  return {
    ...orderRow(o, side), mySide: side,
    items: o.items.map((i) => {
      const { color, size } = i.options as VariantView['options'];
      return {
        id: i.id, productId: i.productId, productSlug: i.product?.slug ?? null, title: text(i.title), description: (i.options as { description?: string }).description ?? null, options: { color, size }, image: picture(i.imageUrl, i.imageIsAi), quantity: i.quantity, unitPrice: i.unitPrice, lineTotal: i.lineTotal,
        reviewed: o.reviews.some((r) => r.productId === i.productId),
      };
    }),
    subtotal: o.subtotal, fees: o.fees as unknown as OrderDetail['fees'], shippingCost: o.shippingCost, shippingAddress: o.shippingAddress as OrderDetail['shippingAddress'], leadTimeDays: o.leadTimeDays,
    leadTimeFrom: (o.quote?.revisions[0]?.leadTimeFrom ?? 'FIRST_PAYMENT') as LeadTimeStart, terms: termsOf(o, member),
    carrier: o.carrier, trackingNumber: o.trackingNumber, cancelReason: o.cancelReason, cancelledUnpaid: o.events.some((e) => e.stage === 'CANCELLED' && e.actorId === null),
    payBy: o.status === 'AWAITING_PAYMENT' ? (o.payBy?.toISOString() ?? null) : null,
    events: o.events.map((e) => ({ stage: e.stage, note: e.note, noteLocale: asLocale(e.noteLocale), noteTranslations: e.noteTranslations as OrderDetail['events'][number]['noteTranslations'], actorName: (e.actorId && names.get(e.actorId)) || null, at: e.createdAt.toISOString() })),
    payments: o.payments.map(paymentView), conversationId: member ? o.conversationId : null, quoteNumber: o.quote?.number ?? null, spec: member ? (o.specSnapshot as SpecFields | null) : null,
    designs: member ? o.designs.map((d) => orderDesign(d.version, d.addedById ? d.createdAt : null)) : [], designsToAdd: member ? designsToAdd : [],
    nextStage: nextStageFor(o, side), canCancel: member && canCancel(o),
  };
}
