import { ORDER_STAGES, STAGE_ACTOR, STAGE_FLOW, type OrderDetail, type OrderStage, type PaymentView } from '@zelo/shared';

export type Side = 'BUYER' | 'SUPPLIER';
type FlowOrder = Pick<OrderDetail, 'kind' | 'status' | 'stage' | 'quoteNumber' | 'designs' | 'nextStage' | 'mySide'>;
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
  const hasDesign = o.designs.length > 0 || o.nextStage === 'DESIGN_APPROVED';
  return path
    .filter((s) => rank(s) > rank(o.stage))
    .filter((s) => s !== 'DESIGN_APPROVED' || hasDesign || o.mySide === 'ADMIN')
    .map((stage) => ({ stage, actor: STAGE_ACTOR[stage] ?? 'BUYER', certain: stage !== 'DESIGN_APPROVED' || hasDesign }));
}

/** The moment production days count from, once it has come. Without a sample to approve, that is the start of production. */
export function daysCountFrom(o: Pick<OrderDetail, 'leadTimeFrom' | 'events'>): string | null {
  const at = (stage: OrderStage) => o.events.find((e) => e.stage === stage)?.at ?? null;
  return o.leadTimeFrom === 'FIRST_PAYMENT' ? at('PAID') : (at('SAMPLE_APPROVED') ?? at('PRODUCTION'));
}

export const firstDue = (payments: PaymentView[]) => payments.find((p) => p.status === 'DUE') ?? null;

/** With a written reason a supplier may skip the sample, as long as none has been started. */
export const canSkipSample = (o: FlowOrder) => o.mySide === 'SUPPLIER' && o.nextStage === 'SAMPLE_PRODUCTION' && stepsAhead(o).some((s) => s.stage === 'PRODUCTION');
