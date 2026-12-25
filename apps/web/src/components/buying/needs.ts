import type { BuyerOverview, OrderDetail, OrderRow } from '@zelo/shared';
import { nextMove } from '../orders/order-flow';

type Money = { amount: number; currency: OrderRow['currency'] };
export type Need =
  | { kind: 'QUOTE'; id: string; conversationId: string; href: string; name: { plain: string }; number: string; money: Money; until: string }
  | { kind: 'PAY' | 'ADDRESS' | 'DESIGN_APPROVED' | 'SAMPLE_APPROVED' | 'DELIVERED'; id: string; href: string; order: OrderRow; money: Money };

/** What only this buyer can move forward: offers that run out first, then money, then approvals and deliveries. */
export function needsOf(overview: BuyerOverview, orders: OrderDetail[]): Need[] {
  const quotes = overview.openQuotes.filter((q) => q.waitingFor === 'BUYER').sort((a, b) => a.validUntil.localeCompare(b.validUntil))
    .map((q): Need => ({ kind: 'QUOTE', id: q.quoteId, conversationId: q.conversationId, href: `/messages/${q.conversationId}`, name: { plain: q.supplierName }, number: q.number, money: { amount: q.total, currency: q.currency }, until: q.validUntil }));
  const RANK = ['PAY', 'ADDRESS', 'DESIGN_APPROVED', 'SAMPLE_APPROVED', 'DELIVERED'];
  const steps = orders.flatMap((o): Need[] => {
    const move = nextMove(o);
    if (!move || move.kind === 'UNKNOWN' || move.side !== 'BUYER') return [];
    const base = { id: o.id, href: `/orders/${o.id}`, order: o, money: { amount: o.total, currency: o.currency } };
    if (move.kind === 'PAY') return [{ ...base, kind: 'PAY', money: { amount: move.payment.amount, currency: move.payment.currency } }];
    return [{ ...base, kind: move.kind === 'ADDRESS' ? 'ADDRESS' : (move.stage as 'DELIVERED') }];
  });
  return [...quotes, ...steps.sort((a, b) => RANK.indexOf(a.kind) - RANK.indexOf(b.kind))];
}
