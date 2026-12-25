import { ORDER_STAGES, STAGE_ACTOR, STAGE_FLOW, type OrderDetail, type OrderStage, type PaymentView } from '@zelo/shared';

export type Side = 'BUYER' | 'SUPPLIER';
type FlowOrder = Pick<OrderDetail, 'kind' | 'status' | 'stage' | 'quoteNumber' | 'designImage' | 'nextStage' | 'mySide' | 'payments' | 'shippingAddress'>;
/** `certain` is false only for an administrator, who is not told whether the order has a design. */
export interface Step { stage: OrderStage; actor: Side; certain: boolean }

const rank = (s: OrderStage) => ORDER_STAGES.indexOf(s);

/**
 * What still lies ahead. The API says where the order is and what the viewer can do; this fills in the
 * rest of the path by the same rules as the server (apps/api/src/orders/stages.ts, compared in the tests).
 */
export function stepsAhead(o: FlowOrder): Step[] {
  if (o.status === 'CANCELLED' || o.status === 'DELIVERED') return [];
  // Wholesale goods bought from the cart are standard products: no design, sample or inspection.
  const path = o.kind === 'WHOLESALE' && !o.quoteNumber ? STAGE_FLOW.RETAIL : STAGE_FLOW[o.kind];
  const hasDesign = !!o.designImage || o.nextStage === 'DESIGN_APPROVED';
  return path
    .filter((s) => rank(s) > rank(o.stage))
    .filter((s) => s !== 'DESIGN_APPROVED' || hasDesign || o.mySide === 'ADMIN')
    .map((stage) => ({ stage, actor: STAGE_ACTOR[stage] ?? 'BUYER', certain: stage !== 'DESIGN_APPROVED' || hasDesign }));
}

export const firstDue = (payments: PaymentView[]) => payments.find((p) => p.status === 'DUE') ?? null;

export type Move =
  | { kind: 'PAY'; side: 'BUYER'; payment: PaymentView; when: 'FIRST' | 'BEFORE_SHIPPING' | 'AFTER' }
  | { kind: 'ADDRESS'; side: 'BUYER' }
  | { kind: 'STAGE'; side: Side; stage: OrderStage }
  /** Only for administrators: the design approval or the sample, depending on something they are not shown. */
  | { kind: 'UNKNOWN' }
  | null;

/** The one thing that has to happen next, and who does it. Null when the order is finished. */
export function nextMove(o: FlowOrder): Move {
  if (o.status === 'CANCELLED') return null;
  const due = firstDue(o.payments);
  if (o.status === 'AWAITING_PAYMENT') return due && { kind: 'PAY', side: 'BUYER', payment: due, when: 'FIRST' };
  const [next] = stepsAhead(o);
  if (!next) return due && { kind: 'PAY', side: 'BUYER', payment: due, when: 'AFTER' };
  if (next.stage === 'SHIPPED') {
    // The server refuses to ship until both of these are settled, and takes payments in order.
    if (due && o.payments.some((p) => p.label === 'BEFORE_SHIPMENT' && p.status === 'DUE')) return { kind: 'PAY', side: 'BUYER', payment: due, when: 'BEFORE_SHIPPING' };
    if (!o.shippingAddress) return { kind: 'ADDRESS', side: 'BUYER' };
  }
  if (!next.certain) return { kind: 'UNKNOWN' };
  return { kind: 'STAGE', side: next.actor, stage: next.stage };
}

/** With a written reason a supplier may skip the sample, as long as none has been started. */
export const canSkipSample = (o: FlowOrder) => o.mySide === 'SUPPLIER' && o.nextStage === 'SAMPLE_PRODUCTION' && stepsAhead(o).some((s) => s.stage === 'PRODUCTION');

/** How far along: steps finished of all steps on this order's own path. */
export function progress(o: FlowOrder & Pick<OrderDetail, 'events'>) {
  const done = new Set(o.events.map((e) => e.stage).filter((s) => s !== 'CANCELLED' && s !== 'REFUNDED')).size;
  return { done, total: done + stepsAhead(o).length };
}
