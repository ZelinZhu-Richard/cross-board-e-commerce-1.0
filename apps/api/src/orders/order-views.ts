import { UNPAID_HOURS, type OrderDetail, type OrderRow, type PaymentView, type SpecFields, type VariantView } from '@zelo/shared';
import { asCurrency, supplierRef, supplierRefSelect, text } from '../core/views.js';
import type { Prisma } from '../generated/prisma/client.js';
import { canCancel, currentStage, nextStageFor } from './stages.js';

export type Side = OrderDetail['mySide'];

/**
 * Whether stock was taken is written on the line when it is bought. The product's own setting may
 * change later, and cancelling must give back exactly what was taken.
 */
export const snapshotOptions = (options: Prisma.JsonValue, fromStock: boolean): Prisma.InputJsonObject => ({ ...(options as Prisma.InputJsonObject), ...(fromStock ? { fromStock: true } : {}) });
export const tookStock = (options: Prisma.JsonValue) => (options as { fromStock?: boolean } | null)?.fromStock === true;

export const rowInclude = {
  buyerOrg: { select: { id: true, name: true, names: true } }, supplierOrg: { select: supplierRefSelect },
  items: { orderBy: { id: 'asc' } }, events: { orderBy: [{ createdAt: 'asc' }, { stage: 'asc' }] },
} as const satisfies Prisma.OrderInclude;
export type OrderRowData = Prisma.OrderGetPayload<{ include: typeof rowInclude }>;

export const orderRow = (o: OrderRowData): OrderRow => ({
  id: o.id, number: o.number, kind: o.kind, status: o.status, stage: currentStage(o.events),
  buyer: { id: o.buyerOrg.id, name: o.buyerOrg.name, names: text(o.buyerOrg.names) }, supplier: supplierRef(o.supplierOrg),
  title: text(o.items[0]?.title), imageUrl: o.items[0]?.imageUrl ?? null, itemCount: o.items.length, currency: asCurrency(o.currency), total: o.total, createdAt: o.createdAt.toISOString(),
});

export const detailInclude = {
  ...rowInclude,
  items: { orderBy: { id: 'asc' }, include: { product: { select: { slug: true } } } },
  payments: { orderBy: { sequence: 'asc' } }, quote: { select: { number: true } }, designVersion: { select: { fileId: true } },
  reviews: { select: { productId: true, userId: true } },
} as const satisfies Prisma.OrderInclude;
export type OrderDetailData = Prisma.OrderGetPayload<{ include: typeof detailInclude }>;

const paymentView = (p: Prisma.PaymentGetPayload<object>): PaymentView => ({ id: p.id, sequence: p.sequence, label: p.label, amount: p.amount, currency: asCurrency(p.currency), status: p.status, provider: 'SIMULATED', paidAt: p.paidAt?.toISOString() ?? null });

export function orderDetail(o: OrderDetailData, side: Side, viewerId: string, names: Map<string, string>): OrderDetail {
  // The conversation and its files stay private to the two companies, also from administrators.
  const member = side !== 'ADMIN';
  return {
    ...orderRow(o), mySide: side,
    items: o.items.map((i) => {
      const { color, size } = i.options as VariantView['options'];
      return {
        id: i.id, productId: i.productId, productSlug: i.product?.slug ?? null, title: text(i.title), options: { color, size }, imageUrl: i.imageUrl, quantity: i.quantity, unitPrice: i.unitPrice, lineTotal: i.lineTotal,
        reviewed: o.reviews.some((r) => r.productId === i.productId && r.userId === viewerId),
      };
    }),
    subtotal: o.subtotal, fees: o.fees as unknown as OrderDetail['fees'], shippingCost: o.shippingCost, shippingAddress: o.shippingAddress as OrderDetail['shippingAddress'], leadTimeDays: o.leadTimeDays,
    carrier: o.carrier, trackingNumber: o.trackingNumber, cancelReason: o.cancelReason, cancelledUnpaid: o.events.some((e) => e.stage === 'CANCELLED' && e.actorId === null),
    payBy: o.status === 'AWAITING_PAYMENT' && !o.quoteId && !o.isDemo ? new Date(o.createdAt.getTime() + UNPAID_HOURS * 3_600_000).toISOString() : null,
    events: o.events.map((e) => ({ stage: e.stage, note: e.note, actorName: (e.actorId && names.get(e.actorId)) || null, at: e.createdAt.toISOString() })),
    payments: o.payments.map(paymentView), conversationId: member ? o.conversationId : null, quoteNumber: o.quote?.number ?? null, spec: member ? (o.specSnapshot as SpecFields | null) : null,
    designImage: member && o.designVersion?.fileId ? `/api/files/${o.designVersion.fileId}` : null,
    nextStage: nextStageFor(o, side), canCancel: member && canCancel(o),
  };
}
