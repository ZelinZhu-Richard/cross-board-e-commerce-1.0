import { Injectable, Logger, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import { STAGE_ACTOR, type addressSchema, type advanceStageSchema, type CartView, type NotificationType, type OrderDesign, type OrderDetail, type OrderRow, type OrderStage, type OrderStatus, type Page, type SystemEvent } from '@zelo/shared';
import type { z } from 'zod';
import type { Actor, OrgActor } from '../auth/session.js';
import { ChatService } from '../chat/chat.service.js';
import { AppError, notFound } from '../core/errors.js';
import { requireOpenSupplier } from '../core/on-sale.js';
import { PrismaService, type Tx } from '../core/prisma.js';
import { agreedVersions, requireAgreed } from '../designs/agreed-version.js';
import type { Prisma } from '../generated/prisma/client.js';
import { NotificationService } from '../notifications/notifications.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { CartService, holdProducts, TX_OPTIONS } from './cart.service.js';
import { OrderTranslator, written } from './order-translator.js';
import { designSelect, detailInclude, orderDesign, orderDetail, orderRow, rowInclude, tookStock, type OrderDetailData } from './order-views.js';
import { canAddDesign, canCancel, holdsShipment, reachableStages, type Side } from './stages.js';

const PAGE_SIZE = 20;
type Params = Record<string, string | number>;
/** What to tell people once a change is saved. */
interface Effect { notice: { type: NotificationType; params?: Params }; line?: { event: SystemEvent; key: string; params?: Params };
  /** The step whose note needs a translation. */
  noteOn?: OrderStage }
interface ListQuery { side?: 'buying' | 'selling'; status?: OrderStatus; page: number }

const states = (message: string) => new AppError('ORDER_STATE', message);

@Injectable()
export class OrdersService implements OnApplicationBootstrap, OnApplicationShutdown {
  private timer?: NodeJS.Timeout;
  private readonly log = new Logger('Orders');
  constructor(private readonly prisma: PrismaService, private readonly chat: ChatService, private readonly notifications: NotificationService, private readonly cart: CartService, private readonly realtime: RealtimeService, private readonly translator: OrderTranslator) {}

  // ---------------------------------------------------------------- reading

  async list(actor: Actor, q: ListQuery): Promise<Page<OrderRow>> {
    if (!actor.org && !actor.isAdmin) throw new AppError('FORBIDDEN', 'Needs a company account');
    const side = q.side ?? (actor.org?.type === 'SUPPLIER' ? 'selling' : 'buying');
    // An administrator without a company sees every order; anyone else only their company's.
    const mine: Prisma.OrderWhereInput = !actor.org ? {} : side === 'buying' ? { buyerOrgId: actor.org.id } : { supplierOrgId: actor.org.id };
    const where = { ...mine, status: q.status };
    const [total, rows] = await Promise.all([
      this.prisma.order.count({ where }),
      this.prisma.order.findMany({ where, include: rowInclude, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (q.page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
    ]);
    const viewer: Side = !actor.org ? 'ADMIN' : side === 'buying' ? 'BUYER' : 'SUPPLIER';
    return { items: rows.map((o) => orderRow(o, viewer)), total, page: q.page, pageSize: PAGE_SIZE };
  }

  async detail(actor: Actor, id: string): Promise<OrderDetail> {
    const o = await this.prisma.order.findUnique({ where: { id }, include: detailInclude });
    const side = this.sideOf(actor, o);
    const users = await this.prisma.user.findMany({ where: { id: { in: o!.events.flatMap((e) => e.actorId ?? []) } }, select: { id: true, name: true } });
    return orderDetail(o!, side, new Map(users.map((u) => [u.id, u.name])), side === 'ADMIN' ? [] : await this.designsToAdd(o!));
  }
  /** Designs both companies approved in the conversation that the order does not have, while it can still take them. */
  private async designsToAdd(o: OrderDetailData): Promise<OrderDesign[]> {
    if (!o.conversationId || !canAddDesign(o)) return [];
    const ids = (await agreedVersions(this.prisma, o.conversationId)).map((v) => v.id).filter((id) => !o.designs.some((d) => d.versionId === id));
    const rows = await this.prisma.designVersion.findMany({ where: { id: { in: ids } }, select: designSelect });
    return ids.flatMap((id) => rows.filter((v) => v.id === id).map((v) => orderDesign(v, null)));
  }

  /** Outsiders get "not found", so order numbers cannot be probed. */
  private sideOf(actor: Actor, o: { buyerOrgId: string; supplierOrgId: string } | null): Side {
    if (o && actor.org?.id === o.buyerOrgId) return 'BUYER';
    if (o && actor.org?.id === o.supplierOrgId) return 'SUPPLIER';
    if (o && actor.isAdmin) return 'ADMIN';
    throw notFound();
  }

  // ---------------------------------------------------------------- changing

  /**
   * Every change to an order runs here. The row lock makes changes to one order take turns, so each
   * one checks the state the one before it left behind. `work` returns null when there was nothing to do.
   */
  private async change(actor: OrgActor, id: string, only: 'BUYER' | 'SUPPLIER' | null, work: (tx: Tx, o: OrderDetailData, side: 'BUYER' | 'SUPPLIER') => Promise<Effect | null>): Promise<OrderDetail> {
    const done = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${id} FOR UPDATE`;
      const order = await tx.order.findUnique({ where: { id }, include: detailInclude });
      const side = this.sideOf(actor, order);
      if (side === 'ADMIN' || (only && side !== only)) throw new AppError('FORBIDDEN', 'The other company does this');
      const effect = await work(tx, order!, side);
      return effect && { effect, order: order!, side };
    }, TX_OPTIONS);
    if (done) await this.announce(actor, done.order, done.side, done.effect);
    return this.detail(actor, id);
  }

  /** The change is already saved, so a failure to announce it is logged and not reported as a failed change. */
  private async announce(actor: OrgActor, o: OrderDetailData, side: 'BUYER' | 'SUPPLIER', { notice, line, noteOn }: Effect) {
    // Colleagues have the order open too. They see the change at once; only the other company gets a notification about it.
    this.realtime.toConversation(o, 'order:changed', { orderId: o.id });
    if (noteOn) this.translator.enqueue({ orderId: o.id, stage: noteOn });
    const other = side === 'BUYER' ? o.supplierOrgId : o.buyerOrgId;
    const tell = this.notifications.toOrg(other, notice.type, { number: o.number, ...notice.params }, `/orders/${o.id}`, actor.userId);
    const post = async (conversationId: string) => {
      if (line) await this.chat.postSystem(conversationId, `order:${o.id}:${line.key}`, line.event, { number: o.number, ...line.params }, actor.org.id);
      await this.chat.changed(conversationId, [o.id]);
    };
    for (const r of await Promise.allSettled([tell, o.conversationId ? post(o.conversationId) : null])) if (r.status === 'rejected') this.log.warn(String(r.reason));
  }

  /** Simulated: a payment is marked paid and no money moves. Paying twice, with any key, pays once. */
  pay(actor: OrgActor, id: string, input: { paymentId: string; idempotencyKey: string }) {
    return this.change(actor, id, 'BUYER', async (tx, o) => {
      const payment = o.payments.find((p) => p.id === input.paymentId);
      if (!payment) throw notFound();
      if (payment.status === 'PAID') return null;
      if (payment.status !== 'DUE') throw states('This payment is closed');
      await requireOpenSupplier(tx, o.supplierOrgId);
      if (o.payments.some((p) => p.status === 'DUE' && p.sequence < payment.sequence)) throw states('An earlier payment is still due');
      // Kept per order: the column is unique across the platform, and one company's key must not block another's.
      const idempotencyKey = `${o.id}:${input.idempotencyKey}`;
      if (o.payments.some((p) => p.idempotencyKey === idempotencyKey)) throw new AppError('CONFLICT', 'This key was used for another payment');
      await tx.payment.update({ where: { id: payment.id }, data: { status: 'PAID', paidAt: new Date(), idempotencyKey } });
      if (o.status === 'AWAITING_PAYMENT') {
        await tx.order.update({ where: { id }, data: { status: 'IN_PROGRESS', events: { create: { stage: 'PAID', actorId: actor.userId } } } });
      }
      const params = { label: payment.label, amount: payment.amount, currency: payment.currency };
      return { notice: { type: 'PAYMENT_MADE', params }, line: { event: 'PAYMENT_MADE', key: `pay:${payment.id}`, params } };
    });
  }

  advance(actor: OrgActor, id: string, input: z.output<typeof advanceStageSchema>) {
    return this.change(actor, id, null, async (tx, o, side) => {
      const { stage, note } = input;
      if (STAGE_ACTOR[stage] && STAGE_ACTOR[stage] !== side) throw new AppError('FORBIDDEN', 'The other company does this step');
      if (!reachableStages(o, !!note).includes(stage)) throw states('The order cannot move to this step now');
      const data: Prisma.OrderUpdateInput = { events: { create: { stage, actorId: actor.userId, ...(note ? written(note, actor.org.id) : {}) } } };
      if (stage === 'SHIPPED') Object.assign(data, { status: 'SHIPPED', ...this.shipment(o, input) });
      if (stage === 'DELIVERED') { data.status = 'DELIVERED'; await this.countSold(tx, o); }
      await tx.order.update({ where: { id }, data });
      return { notice: { type: 'ORDER_UPDATED', params: { stage } }, line: { event: 'ORDER_STAGE', key: `stage:${stage}`, params: { stage } }, noteOn: note ? stage : undefined };
    });
  }

  private shipment(o: OrderDetailData, { carrier, trackingNumber }: { carrier?: string; trackingNumber?: string }) {
    if (!carrier || !trackingNumber) throw new AppError('VALIDATION', 'Enter the carrier and tracking number', { ...(carrier ? {} : { carrier: 'Required' }), ...(trackingNumber ? {} : { trackingNumber: 'Required' }) });
    const held = holdsShipment(o);
    if (held) throw states(held === 'PAYMENT' ? 'The payment before shipment is still due' : 'The buyer has not given a shipping address');
    return { carrier, trackingNumber };
  }

  private async countSold(tx: Tx, o: OrderDetailData) {
    const sold = new Map<string, number>();
    for (const i of o.items) if (i.productId) sold.set(i.productId, (sold.get(i.productId) ?? 0) + i.quantity);
    // Same order every time, so two deliveries of the same products cannot deadlock.
    for (const [productId, n] of [...sold].sort(([a], [b]) => (a < b ? -1 : 1))) await tx.product.update({ where: { id: productId }, data: { soldCount: { increment: n } } });
  }

  cancel(actor: OrgActor, id: string, reason: string) {
    return this.change(actor, id, null, async (tx, o) => {
      if (!canCancel(o)) throw states('The order can no longer be cancelled');
      await this.close(tx, o, { reason, actorId: actor.userId, orgId: actor.org.id });
      return { notice: { type: 'ORDER_UPDATED', params: { stage: 'CANCELLED', reason } }, line: { event: 'ORDER_CANCELLED', key: 'cancel', params: { reason } }, noteOn: 'CANCELLED' };
    });
  }

  /** Puts the goods back on the shelf and closes the payments. Nobody in `by` means the platform did it. The caller holds the order's row lock. */
  private async close(tx: Tx, o: OrderDetailData, by: { reason: string; actorId: string; orgId: string } | null) {
    const stock = new Map<string, number>();
    for (const i of o.items) if (i.variantId && tookStock(i.options)) stock.set(i.variantId, (stock.get(i.variantId) ?? 0) + i.quantity);
    await holdProducts(tx, [...stock.keys()]);
    // A variant deleted since has no shelf to go back to.
    for (const [variantId, n] of [...stock].sort(([a], [b]) => (a < b ? -1 : 1))) await tx.productVariant.updateMany({ where: { id: variantId }, data: { stock: { increment: n } } });
    const refunded = (await tx.payment.updateMany({ where: { orderId: o.id, status: 'PAID' }, data: { status: 'REFUNDED' } })).count > 0;
    await tx.payment.updateMany({ where: { orderId: o.id, status: 'DUE' }, data: { status: 'VOID' } });
    const actorId = by?.actorId ?? null;
    const events: Prisma.OrderEventCreateWithoutOrderInput[] = [{ stage: 'CANCELLED', actorId, ...(by ? written(by.reason, by.orgId) : {}) }, ...(refunded ? [{ stage: 'REFUNDED' as const, actorId }] : [])];
    await tx.order.update({ where: { id: o.id }, data: { status: 'CANCELLED', cancelReason: by?.reason ?? null, events: { create: events } } });
  }

  // ---------------------------------------------------------------- unpaid orders

  onApplicationBootstrap() {
    this.timer = setInterval(() => void this.releaseUnpaid().catch((e: Error) => this.log.error(`unpaid orders: ${e.message}`)), 10 * 60_000);
    this.timer.unref();
  }
  onApplicationShutdown() { clearInterval(this.timer); }

  /** An order from the cart takes its goods off sale at once. When nobody pays, they go back at the order's `payBy`. Safe to run twice at a time. */
  async releaseUnpaid(now = new Date()): Promise<number> {
    const overdue = { status: 'AWAITING_PAYMENT', payBy: { lt: now } } as const;
    const rows = await this.prisma.order.findMany({ where: overdue, select: { id: true }, orderBy: { createdAt: 'asc' }, take: 200 });
    let released = 0;
    for (const { id } of rows) {
      const o = await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${id} FOR UPDATE`;
        const order = await tx.order.findFirst({ where: { id, ...overdue }, include: detailInclude });
        if (order) await this.close(tx, order, null);
        return order;
      }, TX_OPTIONS);
      if (!o) continue;
      released++;
      this.realtime.toConversation(o, 'order:changed', { orderId: o.id });
      const params = { number: o.number, stage: 'CANCELLED' };
      for (const r of await Promise.allSettled([o.buyerOrgId, o.supplierOrgId].map((org) => this.notifications.toOrg(org, 'ORDER_UPDATED', params, `/orders/${o.id}`)))) if (r.status === 'rejected') this.log.warn(String(r.reason));
    }
    return released;
  }

  /** Both companies already approved the design, so either may put it on the order. A newer version takes the place of an older one. */
  addDesign(actor: OrgActor, id: string, versionId: string) {
    return this.change(actor, id, null, async (tx, o) => {
      if (!canAddDesign(o)) throw states('The order no longer takes a design');
      if (o.designs.some((d) => d.versionId === versionId)) return null;
      const version = await tx.designVersion.findFirst({ where: { id: versionId, design: { conversationId: o.conversationId ?? '' } }, include: { design: { select: { title: true } } } });
      if (!version) throw notFound();
      await requireAgreed(tx, o.conversationId!, [versionId]);
      await tx.orderDesign.deleteMany({ where: { orderId: id, version: { designId: version.designId } } });
      await tx.orderDesign.create({ data: { orderId: id, versionId, addedById: actor.userId } });
      return { notice: { type: 'ORDER_UPDATED', params: { change: 'DESIGN', title: version.design.title, version: version.version } } };
    });
  }

  setAddress(actor: OrgActor, id: string, address: z.output<typeof addressSchema>) {
    return this.change(actor, id, 'BUYER', async (tx, o) => {
      if (o.status !== 'AWAITING_PAYMENT' && o.status !== 'IN_PROGRESS') throw states('The address can no longer be changed');
      const { label: _label, isDefault: _isDefault, ...shippingAddress } = address;
      await tx.order.update({ where: { id }, data: { shippingAddress } });
      return { notice: { type: 'ORDER_UPDATED', params: { change: 'ADDRESS' } } };
    });
  }

  /** Orders bought from the cart go back into the cart at today's prices. A quoted order needs a new quote. */
  async reorder(actor: OrgActor, id: string): Promise<CartView> {
    const o = await this.prisma.order.findUnique({ where: { id }, include: { items: true } });
    if (this.sideOf(actor, o) !== 'BUYER') throw new AppError('FORBIDDEN', 'Only the buyer can order again');
    if (o!.quoteId) throw states('Ask for a new quote to order this again');
    return this.cart.refill(actor, o!.items, o!.kind === 'SAMPLE');
  }
}
