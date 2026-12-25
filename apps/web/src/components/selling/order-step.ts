import { STAGE_ACTOR, STAGE_FLOW, type OrderDetail, type OrderRow, type OrderStage } from '@zelo/shared';

/**
 * Whether an order in the list needs the supplier. A row does not say everything: wholesale orders
 * take two different paths after payment, and shipping can wait for the buyer's second payment.
 * Those answer 'check', and the full order decides.
 */
export function stepFromRow(o: Pick<OrderRow, 'kind' | 'status' | 'stage'>): OrderStage | 'check' | null {
  if (o.status !== 'IN_PROGRESS') return null;
  const flow = STAGE_FLOW[o.kind];
  const next = flow[flow.indexOf(o.stage) + 1];
  if ((o.kind === 'WHOLESALE' && o.stage === 'PAID') || next === 'SHIPPED') return 'check';
  return next && STAGE_ACTOR[next] === 'SUPPLIER' ? next : null;
}
export function stepFromDetail(d: Pick<OrderDetail, 'nextStage' | 'payments' | 'shippingAddress'>): OrderStage | null {
  if (d.nextStage !== 'SHIPPED') return d.nextStage;
  const waitsForBuyer = !d.shippingAddress || d.payments.some((p) => p.label === 'BEFORE_SHIPMENT' && p.status !== 'PAID');
  return waitsForBuyer ? null : 'SHIPPED';
}
