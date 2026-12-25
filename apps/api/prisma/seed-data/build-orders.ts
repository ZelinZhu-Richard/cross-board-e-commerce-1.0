import { addressSchema, detectLocale, STAGE_ACTOR, type OrderStage } from '@zelo/shared';
import type { Prisma } from '../../src/generated/prisma/client.js';
import { stageFlow } from '../../src/orders/stages.js';
import { findProduct, imageUrl, unitPrice, variantsOf } from './build-catalog.js';
import { id, json, other, ownerOf, person, stableReference, type Clock, type Problems } from './kit.js';
import { ADDRESSES, ORDERS, REVIEWS } from './orders.js';
import type { OrderSeed } from './types.js';

export interface OrderRows {
  order: Prisma.OrderCreateManyInput;
  items: Prisma.OrderItemCreateManyInput[];
  events: Prisma.OrderEventCreateManyInput[];
  payments: Prisma.PaymentCreateManyInput[];
  reviews: Prisma.ReviewCreateManyInput[];
}

export function shippingAddress(key: string, problems: Problems) {
  const parsed = addressSchema.safeParse(ADDRESSES[key]);
  if (!parsed.success) problems.add(`address ${key}`, parsed.error.message);
  return json(ADDRESSES[key]);
}
export const statusAt = (stage: OrderStage) => (stage === 'PLACED' ? 'AWAITING_PAYMENT' : stage === 'SHIPPED' || stage === 'DELIVERED' || stage === 'CANCELLED' ? stage : 'IN_PROGRESS');

/** An order from the cart, priced and moved along exactly as checkout and OrdersService would. */
function cartOrder(o: OrderSeed, at: Clock, problems: Problems): OrderRows {
  const orderId = id('order', o.key);
  const buyer = person(o.by);
  const seller = ownerOf(o.supplier);
  const where = `order ${o.key}`;
  const pieces = (product: string) => o.items.filter((i) => i.product === product).reduce((s, i) => s + i.quantity, 0);
  const lines = o.items.map((i) => {
    const product = findProduct(i.product);
    const { price, wholesale } = unitPrice(product, pieces(i.product), o.kind === 'SAMPLE');
    const variant = variantsOf(product)[i.variant ?? 0];
    if (price === null || !variant) throw new Error(`${where}: ${i.product} cannot be bought this way`);
    problems.expect(product.org === o.supplier, where, `${i.product} belongs to another company`);
    problems.expect(wholesale === (o.kind === 'WHOLESALE'), where, `quantity does not fit a ${o.kind} order`);
    return { ...i, product, variant, price };
  });
  const { currency } = lines[0]!.product;
  problems.expect(lines.every((l) => l.product.currency === currency), where, 'mixes currencies');
  const subtotal = lines.reduce((s, l) => s + l.price * l.quantity, 0);
  // Once per product; freight for bulk goods is agreed with the supplier.
  const shippingCost = o.kind === 'WHOLESALE' ? 0 : [...new Set(lines.map((l) => l.product))].reduce((s, p) => s + p.shipping, 0);
  const total = subtotal + shippingCost;

  const flow = stageFlow({ kind: o.kind, quoteId: null }).slice(1);
  problems.expect(o.stages.length <= flow.length, where, 'has more stages than its flow');
  const steps = [{ stage: 'PLACED' as OrderStage, when: o.placedAt }, ...o.stages.map((when, i) => ({ stage: flow[i]!, when })), ...(o.cancelled ? [{ stage: 'CANCELLED' as OrderStage, when: o.cancelled.at }] : [])];
  const events = steps.map(({ stage, when }) => ({
    id: id('event', o.key, stage), orderId, stage, ...(stage === 'CANCELLED' ? reasonOf(o.cancelled!, buyer) : {}), actorId: STAGE_ACTOR[stage] === 'SUPPLIER' ? seller.id : buyer.id, createdAt: at(when),
  }));
  const last = steps.at(-1)!;
  const shipped = o.stages.length >= flow.indexOf('SHIPPED') + 1;
  problems.expect(shipped === !!o.tracking && shipped === !!o.carrier, where, 'carrier and tracking number go with a shipped order');
  const paid = o.stages.length > 0;
  return {
    order: {
      id: orderId, number: stableReference('O', o.key), kind: o.kind, status: statusAt(last.stage), buyerOrgId: buyer.orgId, supplierOrgId: seller.orgId, placedById: buyer.id, currency, subtotal, shippingCost, total,
      shippingAddress: shippingAddress(o.address, problems), leadTimeDays: Math.max(...lines.map((l) => l.product.lead[1])), carrier: o.carrier ?? null, trackingNumber: o.tracking ?? null, cancelReason: o.cancelled?.reason ?? null,
      isDemo: true, createdAt: at(o.placedAt), updatedAt: at(last.when),
    },
    items: lines.map((l, i) => ({
      id: id('item', o.key, i), orderId, productId: id('product', l.product.id), variantId: l.variant.id, title: json(l.product.title),
      // fromStock is what cancelling reads to know whether to put the goods back.
      options: json({ ...l.variant.options, ...(l.product.ready ? { fromStock: true } : {}) }), imageUrl: imageUrl(l.product.id), quantity: l.quantity, unitPrice: l.price, lineTotal: l.price * l.quantity,
    })),
    events,
    payments: [{ id: id('payment', o.key, 1), orderId, sequence: 1, label: 'FULL', amount: total, currency, status: o.cancelled ? 'VOID' : paid ? 'PAID' : 'DUE', provider: 'SIMULATED', paidAt: paid ? at(o.stages[0]!) : null, createdAt: at(o.placedAt) }],
    reviews: reviewsOf(o, at, problems),
  };
}

/** As the site stores a reason written by the buyer, with its translation. */
function reasonOf({ reason, reasonTr }: NonNullable<OrderSeed['cancelled']>, by: { orgId: string }) {
  const noteLocale = detectLocale(reason)!;
  return { note: reason, noteLocale, noteOrgId: by.orgId, noteTranslations: json({ [noteLocale === 'zh' ? 'en' : 'zh']: { text: reasonTr, issues: null } }) };
}

function reviewsOf(o: OrderSeed, at: Clock, problems: Problems): Prisma.ReviewCreateManyInput[] {
  return REVIEWS.filter((r) => r.order === o.key).map((r) => {
    const where = `review ${o.key} ${r.product}`;
    const locale = detectLocale(r.body) ?? 'en';
    problems.translation(where, r.body, locale, r.tr);
    problems.expect(o.stages.length === stageFlow({ kind: o.kind, quoteId: null }).length - 1 && at(r.at) > at(o.stages.at(-1)!), where, 'comes before delivery');
    problems.expect(o.items.some((i) => i.product === r.product) && person(r.by).org === person(o.by).org, where, 'reviewer did not buy this');
    return { id: id('review', o.key, r.product), productId: id('product', r.product), userId: person(r.by).id, orderId: id('order', o.key), rating: r.rating, body: r.body, locale, bodyTranslations: json({ [other(locale)]: r.tr }), createdAt: at(r.at) };
  });
}

export function buildCartOrders(at: Clock, problems: Problems): OrderRows[] {
  problems.expect(REVIEWS.every((r) => ORDERS.some((o) => o.key === r.order)), 'reviews', 'point at an order that does not exist');
  // The live rule: one review per product and order.
  problems.expect(new Set(REVIEWS.map((r) => `${r.order}|${r.product}`)).size === REVIEWS.length, 'reviews', 'an order was reviewed twice');
  return ORDERS.map((o) => cartOrder(o, at, problems));
}
