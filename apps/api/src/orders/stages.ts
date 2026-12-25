import { ORDER_STAGES, STAGE_ACTOR, STAGE_FLOW, type OrderKind, type OrderStage, type OrderStatus } from '@zelo/shared';

export interface FlowOrder { kind: OrderKind; quoteId: string | null }
export interface StageOrder extends FlowOrder { status: OrderStatus; designVersionId: string | null; events: { stage: OrderStage }[] }

/**
 * The path an order follows. Wholesale goods bought from the cart already exist or are standard
 * products, so they skip the design, sample and inspection steps of custom production.
 */
export function stageFlow(order: FlowOrder): OrderStage[] {
  return order.kind === 'WHOLESALE' && order.quoteId === null ? STAGE_FLOW.RETAIL : STAGE_FLOW[order.kind];
}

const rank = (s: OrderStage) => ORDER_STAGES.indexOf(s);
/** ORDER_STAGES is listed in the order things happen, so the furthest event is where the order is. */
export const currentStage = (events: { stage: OrderStage }[]): OrderStage =>
  events.reduce<OrderStage>((best, e) => (rank(e.stage) > rank(best) ? e.stage : best), 'PLACED');

/**
 * Stages the order can move to now. Normally one: the next step. Two shortcuts exist:
 *  - no design attached: there is nothing to approve, so DESIGN_APPROVED is left out;
 *  - a supplier who writes a note may go straight to production without a sample. Once a sample has
 *    been started this is closed, because the buyer's approval of it must not be skipped.
 */
export function reachableStages(order: StageOrder, hasNote: boolean): OrderStage[] {
  if (order.status !== 'IN_PROGRESS' && order.status !== 'SHIPPED') return [];
  const flow = stageFlow(order).filter((s) => s !== 'DESIGN_APPROVED' || order.designVersionId !== null);
  const at = currentStage(order.events);
  const ahead = flow.filter((s) => rank(s) > rank(at));
  const next = ahead[0];
  if (!next) return [];
  return hasNote && next === 'SAMPLE_PRODUCTION' && ahead.includes('PRODUCTION') ? [next, 'PRODUCTION'] : [next];
}

export function nextStageFor(order: StageOrder, side: 'BUYER' | 'SUPPLIER' | 'ADMIN'): OrderStage | null {
  const next = reachableStages(order, false)[0];
  return next && STAGE_ACTOR[next] === side ? next : null;
}

/** Until goods are being made or packed. For a sample order, making the sample is the work. */
export function canCancel(order: StageOrder): boolean {
  if (order.status !== 'AWAITING_PAYMENT' && order.status !== 'IN_PROGRESS') return false;
  const workStarts: OrderStage = order.kind === 'SAMPLE' ? 'SAMPLE_PRODUCTION' : 'PRODUCTION';
  return rank(currentStage(order.events)) < rank(workStarts);
}
