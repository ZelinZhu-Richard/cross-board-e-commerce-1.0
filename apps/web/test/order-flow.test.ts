import { describe, expect, it } from 'vitest';
import { ORDER_STAGES, STAGE_ACTOR, type OrderKind, type OrderStage, type OrderStatus, type PaymentView } from '@zelo/shared';
import { nextStageFor, reachableStages, stageFlow } from '../../api/src/orders/stages';
import { canSkipSample, nextMove, progress, stepsAhead } from '../src/components/orders/order-flow';

const pay = (label: string, status: PaymentView['status'], sequence = 1): PaymentView => ({ id: label, sequence, label, amount: 100, currency: 'USD', status, provider: 'SIMULATED', paidAt: null });
type Case = { kind: OrderKind; quoted: boolean; design: boolean; at: OrderStage; from?: OrderStage[] };

/** The same order as the server holds it and as the API would describe it to one side. */
function order({ kind, quoted, design, at }: Case, side: 'BUYER' | 'SUPPLIER' | 'ADMIN') {
  const status: OrderStatus = at === 'PLACED' ? 'AWAITING_PAYMENT' : at === 'SHIPPED' ? 'SHIPPED' : at === 'DELIVERED' ? 'DELIVERED' : 'IN_PROGRESS';
  const held = { kind, status, quoteId: quoted ? 'q' : null, designVersionId: design ? 'd' : null, events: [{ stage: 'PLACED' as OrderStage }, { stage: at }] };
  const seen = {
    kind, status, stage: at, mySide: side, quoteNumber: quoted ? 'Q-1' : null, designImage: design && side !== 'ADMIN' ? '/api/files/1' : null,
    nextStage: nextStageFor(held, side), payments: [pay('FULL', at === 'PLACED' ? 'DUE' : 'PAID')], shippingAddress: { recipient: 'A', phone: '12345', line1: 'x', city: 'y', postalCode: '10', country: 'US' },
  };
  return { held, seen };
}
const cases: Case[] = (['RETAIL', 'SAMPLE', 'WHOLESALE'] as const).flatMap((kind) => [true, false].flatMap((quoted) => [true, false].flatMap((design) =>
  stageFlow({ kind, quoteId: quoted ? 'q' : null }).filter((s) => design || s !== 'DESIGN_APPROVED').map((at) => ({ kind, quoted, design, at })))));

describe('order path', () => {
  it('names the same next step as the server for every kind of order, at every stage, for both sides', () => {
    expect(cases.length).toBeGreaterThan(40);
    for (const c of cases) for (const side of ['BUYER', 'SUPPLIER'] as const) {
      const { held, seen } = order(c, side);
      if (c.at === 'PLACED') { expect(nextMove(seen)).toMatchObject({ kind: 'PAY', when: 'FIRST' }); continue; }
      const next = reachableStages(held, false)[0];
      const move = nextMove(seen);
      if (!next) { expect(move, JSON.stringify(c)).toBeNull(); continue; }
      expect(move, JSON.stringify(c)).toEqual({ kind: 'STAGE', stage: next, side: STAGE_ACTOR[next] });
      expect(seen.nextStage === next).toBe(STAGE_ACTOR[next] === side);
      expect(canSkipSample(seen)).toBe(side === 'SUPPLIER' && reachableStages(held, true).includes('PRODUCTION') && next !== 'PRODUCTION');
    }
  });
  it('never offers the sample steps again once production has begun without one', () => {
    const { seen } = order({ kind: 'WHOLESALE', quoted: true, design: false, at: 'PRODUCTION' }, 'BUYER');
    expect(stepsAhead(seen).map((s) => s.stage)).toEqual(['INSPECTION', 'PACKING', 'SHIPPED', 'DELIVERED']);
  });
  it('tells an administrator that the design step is not certain', () => {
    const { seen } = order({ kind: 'WHOLESALE', quoted: true, design: true, at: 'PAID' }, 'ADMIN');
    expect(stepsAhead(seen)[0]).toMatchObject({ stage: 'DESIGN_APPROVED', certain: false });
    expect(nextMove(seen)).toEqual({ kind: 'UNKNOWN' });
  });
});

describe('what stops a shipment', () => {
  const packed = order({ kind: 'WHOLESALE', quoted: true, design: false, at: 'PACKING' }, 'SUPPLIER').seen;
  it('is the payment before shipping, and earlier payments come first', () => {
    const payments = [pay('DEPOSIT', 'PAID'), pay('BALANCE', 'DUE', 2), pay('BEFORE_SHIPMENT', 'DUE', 3)];
    expect(nextMove({ ...packed, payments })).toMatchObject({ kind: 'PAY', side: 'BUYER', when: 'BEFORE_SHIPPING', payment: { label: 'BALANCE' } });
  });
  it('is a missing address once everything is paid', () => {
    expect(nextMove({ ...packed, shippingAddress: null })).toEqual({ kind: 'ADDRESS', side: 'BUYER' });
  });
  it('is not a balance that is due later', () => {
    const payments = [pay('DEPOSIT', 'PAID'), pay('BALANCE', 'DUE', 2)];
    expect(nextMove({ ...packed, payments })).toEqual({ kind: 'STAGE', side: 'SUPPLIER', stage: 'SHIPPED' });
    expect(nextMove({ ...packed, payments, status: 'DELIVERED', stage: 'DELIVERED' })).toMatchObject({ kind: 'PAY', when: 'AFTER' });
  });
});

it('ends on cancellation and counts steps on the order’s own path', () => {
  const { seen } = order({ kind: 'RETAIL', quoted: false, design: false, at: 'PACKING' }, 'BUYER');
  const events = (['PLACED', 'PAID', 'PACKING'] as const).map((stage) => ({ stage, note: null, actorName: null, at: '' }));
  expect(progress({ ...seen, events })).toEqual({ done: 3, total: 5 });
  expect(nextMove({ ...seen, status: 'CANCELLED', stage: 'CANCELLED' })).toBeNull();
  expect(ORDER_STAGES.length).toBe(12);
});
