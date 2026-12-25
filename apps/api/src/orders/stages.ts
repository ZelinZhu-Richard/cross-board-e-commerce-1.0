import { ORDER_STAGES, STAGE_ACTOR, STAGE_FLOW, type OrderKind, type OrderMove, type OrderRow, type OrderStage, type OrderStatus, type PaymentView } from '@zelo/shared';

export interface FlowOrder { kind: OrderKind; quoteId: string | null }
export type Side = 'BUYER' | 'SUPPLIER' | 'ADMIN';
/** `designs`: whatever is attached; only whether there is any matters here. */
export interface StageOrder extends FlowOrder { status: OrderStatus; designs: unknown[]; events: { stage: OrderStage }[] }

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

const isOver = (o: { status: OrderStatus }) => o.status === 'CANCELLED' || o.status === 'DELIVERED';
/** Steps still to come. Without a design there is nothing to approve, so that step is left out. */
const stagesAhead = (order: StageOrder, hasDesign = order.designs.length > 0): OrderStage[] =>
  isOver(order) ? [] : stageFlow(order).filter((s) => (s !== 'DESIGN_APPROVED' || hasDesign) && rank(s) > rank(currentStage(order.events)));

/**
 * Stages the order can move to now. Normally one: the next step. Two shortcuts exist:
 *  - no design attached: DESIGN_APPROVED is left out;
 *  - a supplier who writes a note may go straight to production without a sample. Once a sample has
 *    been started this is closed, because the buyer's approval of it must not be skipped.
 */
export function reachableStages(order: StageOrder, hasNote: boolean): OrderStage[] {
  if (order.status !== 'IN_PROGRESS' && order.status !== 'SHIPPED') return [];
  const ahead = stagesAhead(order);
  const next = ahead[0];
  if (!next) return [];
  return hasNote && next === 'SAMPLE_PRODUCTION' && ahead.includes('PRODUCTION') ? [next, 'PRODUCTION'] : [next];
}

export function nextStageFor(order: StageOrder, side: Side): OrderStage | null {
  const next = reachableStages(order, false)[0];
  return next && STAGE_ACTOR[next] === side ? next : null;
}

interface PaidOrder { payments: { label: string; status: PaymentView['status'] }[]; shippingAddress: unknown }
/** What the buyer still owes before the goods may leave. */
export function holdsShipment(o: PaidOrder): 'PAYMENT' | 'ADDRESS' | null {
  if (o.payments.some((p) => p.label === 'BEFORE_SHIPMENT' && p.status !== 'PAID')) return 'PAYMENT';
  return o.shippingAddress ? null : 'ADDRESS';
}

/** The one thing that has to happen next, and who does it. `payments` in the order they are taken. */
export function nextMove(o: StageOrder & { shippingAddress: unknown }, payments: PaymentView[], side: Side): OrderMove | null {
  const due = payments.find((p) => p.status === 'DUE');
  const pay = (when: Extract<OrderMove, { kind: 'PAY' }>['when']): OrderMove | null => (due ? { kind: 'PAY', side: 'BUYER', payment: due, when } : null);
  if (o.status === 'CANCELLED') return null;
  if (o.status === 'AWAITING_PAYMENT') return pay('FIRST');
  const [stage] = stagesAhead(o);
  if (!stage) return pay('AFTER');
  if (stage === 'SHIPPED') {
    const held = holdsShipment({ ...o, payments });
    // Payments are taken in order, so an earlier one that is due comes first.
    if (held === 'PAYMENT') return pay('BEFORE_SHIPPING');
    if (held === 'ADDRESS') return { kind: 'ADDRESS', side: 'BUYER' };
  }
  if (side === 'ADMIN' && stagesAhead(o, true)[0] === 'DESIGN_APPROVED') return { kind: 'UNKNOWN' };
  return { kind: 'STAGE', side: STAGE_ACTOR[stage] ?? 'BUYER', stage };
}

/** How far along. An administrator is not told whether there is a design, so the step always counts for them. */
export function stepCount(o: StageOrder, side: Side): OrderRow['steps'] {
  const done = new Set(o.events.map((e) => e.stage).filter((s) => s !== 'CANCELLED' && s !== 'REFUNDED')).size;
  return { done, total: done + stagesAhead(o, side === 'ADMIN' || o.designs.length > 0).length };
}

/** An order from a quote takes another agreed design until its sample, or the goods themselves, are being made. */
export const canAddDesign = (o: StageOrder): boolean =>
  o.quoteId !== null && (o.status === 'AWAITING_PAYMENT' || o.status === 'IN_PROGRESS') && rank(currentStage(o.events)) < rank('SAMPLE_PRODUCTION');

/** Until goods are being made or packed. For a sample order, making the sample is the work. */
export function canCancel(order: StageOrder): boolean {
  if (order.status !== 'AWAITING_PAYMENT' && order.status !== 'IN_PROGRESS') return false;
  const workStarts: OrderStage = order.kind === 'SAMPLE' ? 'SAMPLE_PRODUCTION' : 'PRODUCTION';
  return rank(currentStage(order.events)) < rank(workStarts);
}
