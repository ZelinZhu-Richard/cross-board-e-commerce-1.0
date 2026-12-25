import { describe, expect, it } from 'vitest';
import { ORDER_STAGES, STAGE_ACTOR, type OrderKind, type OrderRow, type OrderStage, type OrderStatus, type PaymentView } from '@zelo/shared';
import { nextMove, nextStageFor, reachableStages, stageFlow, stepCount } from '../../api/src/orders/stages';
import { needsOf } from '../src/components/buying/needs';
import { readNote } from '../src/components/orders/note-text';
import { canSkipSample, daysCountFrom, stepsAhead } from '../src/components/orders/order-flow';

const pay = (label: string, status: PaymentView['status'], sequence = 1): PaymentView => ({ id: label, sequence, label, amount: 100, currency: 'USD', status, provider: 'SIMULATED', paidAt: null });
type Case = { kind: OrderKind; quoted: boolean; design: boolean; at: OrderStage; from?: OrderStage[] };

/** The same order as the server holds it and as the API would describe it to one side. */
function order({ kind, quoted, design, at }: Case, side: 'BUYER' | 'SUPPLIER' | 'ADMIN') {
  const status: OrderStatus = at === 'PLACED' ? 'AWAITING_PAYMENT' : at === 'SHIPPED' ? 'SHIPPED' : at === 'DELIVERED' ? 'DELIVERED' : 'IN_PROGRESS';
  const payments = [pay('FULL', at === 'PLACED' ? 'DUE' : 'PAID')];
  const shippingAddress = { recipient: 'A' };
  const held = { kind, status, quoteId: quoted ? 'q' : null, designs: design ? ['d'] : [], events: [{ stage: 'PLACED' as OrderStage }, { stage: at }], payments, shippingAddress };
  const seen = {
    kind, status, stage: at, mySide: side, quoteNumber: quoted ? 'Q-1' : null, designs: design && side !== 'ADMIN' ? [{ versionId: 'd', title: 'Logo', version: 1, image: { url: '/api/files/1', isAi: true }, addedAt: null }] : [],
    nextStage: nextStageFor(held, side),
  };
  return { held, seen };
}
const cases: Case[] = (['RETAIL', 'SAMPLE', 'WHOLESALE'] as const).flatMap((kind) => [true, false].flatMap((quoted) => [true, false].flatMap((design) =>
  stageFlow({ kind, quoteId: quoted ? 'q' : null }).filter((s) => design || s !== 'DESIGN_APPROVED').map((at) => ({ kind, quoted, design, at })))));

describe('order path', () => {
  it('names the next step, and draws the same path as the server, for every kind of order, at every stage, for both sides', () => {
    expect(cases.length).toBeGreaterThan(40);
    for (const c of cases) for (const side of ['BUYER', 'SUPPLIER'] as const) {
      const { held, seen } = order(c, side);
      if (c.at === 'PLACED') { expect(nextMove(held, held.payments, side)).toMatchObject({ kind: 'PAY', when: 'FIRST' }); continue; }
      const next = reachableStages(held, false)[0];
      const move = nextMove(held, held.payments, side);
      expect(stepsAhead(seen)[0]?.stage, JSON.stringify(c)).toBe(next);
      expect(stepCount(held, side).total - stepCount(held, side).done).toBe(stepsAhead(seen).length);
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
  it('tells an administrator the same whether or not the order has a design', () => {
    const [withDesign, without] = [true, false].map((design) => {
      const { held, seen } = order({ kind: 'WHOLESALE', quoted: true, design, at: 'PAID' }, 'ADMIN');
      expect(stepsAhead(seen)[0]).toMatchObject({ stage: 'DESIGN_APPROVED', certain: false });
      expect(stepCount(held, 'ADMIN').total).toBe(2 + stepsAhead(seen).length);
      return { move: nextMove(held, held.payments, 'ADMIN'), steps: stepCount(held, 'ADMIN') };
    });
    expect(withDesign).toEqual(without);
    expect(withDesign!.move).toEqual({ kind: 'UNKNOWN' });
  });
});

describe('what stops a shipment', () => {
  const packed = order({ kind: 'WHOLESALE', quoted: true, design: false, at: 'PACKING' }, 'SUPPLIER').held;
  it('is the payment before shipping, and earlier payments come first', () => {
    const payments = [pay('DEPOSIT', 'PAID'), pay('BALANCE', 'DUE', 2), pay('BEFORE_SHIPMENT', 'DUE', 3)];
    expect(nextMove(packed, payments, 'SUPPLIER')).toMatchObject({ kind: 'PAY', side: 'BUYER', when: 'BEFORE_SHIPPING', payment: { label: 'BALANCE' } });
  });
  it('is a missing address once everything is paid', () => {
    expect(nextMove({ ...packed, shippingAddress: null }, packed.payments, 'BUYER')).toEqual({ kind: 'ADDRESS', side: 'BUYER' });
  });
  it('is not a balance that is due later', () => {
    const payments = [pay('DEPOSIT', 'PAID'), pay('BALANCE', 'DUE', 2)];
    expect(nextMove(packed, payments, 'BUYER')).toEqual({ kind: 'STAGE', side: 'SUPPLIER', stage: 'SHIPPED' });
    expect(nextMove({ ...packed, status: 'DELIVERED' }, payments, 'BUYER')).toMatchObject({ kind: 'PAY', when: 'AFTER' });
  });
});

it('ends on cancellation and counts steps on the order’s own path', () => {
  const { held } = order({ kind: 'RETAIL', quoted: false, design: false, at: 'PACKING' }, 'BUYER');
  const events = (['PLACED', 'PAID', 'PACKING'] as const).map((stage) => ({ stage }));
  expect(stepCount({ ...held, events }, 'BUYER')).toEqual({ done: 3, total: 5 });
  expect(nextMove({ ...held, status: 'CANCELLED' }, held.payments, 'BUYER')).toBeNull();
  expect(stepCount({ ...held, status: 'CANCELLED', events: [...events, { stage: 'CANCELLED' }] }, 'BUYER')).toEqual({ done: 3, total: 3 });
  expect(ORDER_STAGES.length).toBe(12);
});

it('counts production days from what the offer said', () => {
  const at = (stage: OrderStage, day: number) => ({ stage, at: `2026-01-0${day}T00:00:00.000Z`, note: null, noteLocale: null, noteTranslations: {}, actorName: null });
  const events = [at('PLACED', 1), at('PAID', 2), at('SAMPLE_APPROVED', 5), at('PRODUCTION', 6)];
  expect(daysCountFrom({ leadTimeFrom: 'FIRST_PAYMENT', events })).toContain('01-02');
  expect(daysCountFrom({ leadTimeFrom: 'SAMPLE_APPROVAL', events })).toContain('01-05');
  // The sample was skipped with a reason: there is no approval, so the days start with production.
  expect(daysCountFrom({ leadTimeFrom: 'SAMPLE_APPROVAL', events: [events[0]!, events[1]!, events[3]!] })).toContain('01-06');
  expect(daysCountFrom({ leadTimeFrom: 'SAMPLE_APPROVAL', events: events.slice(0, 2) })).toBeNull();
});

it('lists what waits for the buyer from the order rows alone', () => {
  const row = (id: string, next: OrderRow['next']) => ({ id, next, total: 900, currency: 'USD' }) as OrderRow;
  const waitingOrders = [
    row('making', { kind: 'STAGE', side: 'SUPPLIER', stage: 'PACKING' }), row('arrived', { kind: 'STAGE', side: 'BUYER', stage: 'DELIVERED' }),
    row('where', { kind: 'ADDRESS', side: 'BUYER' }), row('owed', { kind: 'PAY', side: 'BUYER', payment: pay('DEPOSIT', 'DUE'), when: 'FIRST' }), row('done', null),
  ];
  expect(needsOf({ openQuotes: [], waitingOrders }).map((n) => [n.id, n.kind, n.money.amount])).toEqual([['owed', 'PAY', 100], ['where', 'ADDRESS', 900], ['arrived', 'DELIVERED', 900]]);
});

it('leads with the translation of a note only for a reader of the other language', () => {
  const event = { note: '周五发货', noteLocale: 'zh' as const, noteTranslations: { en: { text: 'Ships on Friday', issues: null } } };
  expect(readNote(event, 'en')).toMatchObject({ lead: 'Ships on Friday', foreign: true });
  expect(readNote(event, 'zh')).toEqual({ lead: '周五发货', translation: null, foreign: false });
  expect(readNote({ ...event, noteTranslations: {} }, 'en')).toEqual({ lead: '周五发货', translation: null, foreign: true });
  expect(readNote({ note: '#42', noteLocale: null, noteTranslations: {} }, 'en').foreign).toBe(false);
});
