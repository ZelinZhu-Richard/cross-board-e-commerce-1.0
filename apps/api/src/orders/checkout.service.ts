import { Injectable, Logger } from '@nestjs/common';
import { MAX_UNPAID_ORDERS, UNPAID_HOURS, type checkoutSchema } from '@zelo/shared';
import type { z } from 'zod';
import type { OrgActor } from '../auth/session.js';
import { AppError } from '../core/errors.js';
import { reference } from '../core/ids.js';
import { PrismaService, type Tx } from '../core/prisma.js';
import { RedisService } from '../core/redis.js';
import { titleOf } from '../core/views.js';
import type { Prisma } from '../generated/prisma/client.js';
import { NotificationService } from '../notifications/notifications.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { cartRows, holdProducts, lockCart, TX_OPTIONS } from './cart.service.js';
import { snapshotOptions } from './order-views.js';
import { groupKey, MAX_TOTAL, priceCart, totalsOf, usesStock, type PricedGroup, type PricedLine } from './pricing.js';

type Input = z.output<typeof checkoutSchema>;

@Injectable()
export class CheckoutService {
  private readonly log = new Logger('Checkout');
  constructor(private readonly prisma: PrismaService, private readonly notifications: NotificationService, private readonly realtime: RealtimeService, private readonly redis: RedisService) {}

  /**
   * Buys the supplier groups listed in `expected`, all or nothing. Other groups stay in the cart.
   * The cart lock makes two copies of one request run one after the other; the second finds the
   * first one's CheckoutRequest and returns its orders.
   */
  async checkout(actor: OrgActor, input: Input): Promise<{ orderIds: string[] }> {
    await this.redis.limit('checkout', actor.org.id, 60, 3600);
    const { orders, created } = await this.prisma.$transaction(async (tx) => {
      await lockCart(tx, actor.userId);
      const key = { userId: actor.userId, idempotencyKey: input.idempotencyKey };
      const before = await tx.checkoutRequest.findUnique({ where: { userId_idempotencyKey: key } });
      if (before) return { orders: await this.ordersOf(tx, before.id), created: false };

      // Everyone who tries the demo shares one company, and its orders never hold a real supplier's goods.
      const unpaid = actor.isDemo ? [] : await this.unpaidAt(tx, actor.org.id);
      if (unpaid.length >= MAX_UNPAID_ORDERS) throw new AppError('UNPAID_LIMIT', 'Too many unpaid orders this week');
      await holdProducts(tx, (await tx.cartItem.findMany({ where: { userId: actor.userId }, select: { variantId: true } })).map((l) => l.variantId));
      const groups = this.agreedGroups(priceCart(await cartRows(tx, actor.userId)), input.expected);
      const lines = groups.flatMap((g) => g.lines);
      const { id: checkoutId } = await tx.checkoutRequest.create({ data: key });
      await this.takeStock(tx, lines.filter((l) => this.holds(actor, l.row)));
      let placed = unpaid.length;
      for (const g of groups) {
        // Samples follow their own path, so they become their own order.
        for (const part of [g.lines.filter((l) => !l.row.isSample), g.lines.filter((l) => l.row.isSample)]) {
          if (!part.length) continue;
          // One cart may hold more suppliers than the limit: the rest are sold, but not kept off sale for two days.
          const short = ++placed > MAX_UNPAID_ORDERS || unpaid.includes(g.supplierOrgId);
          await tx.order.create({ data: this.orderData(actor, checkoutId, g, part, input.address, short) });
        }
      }
      await tx.cartItem.deleteMany({ where: { userId: actor.userId, id: { in: lines.map((l) => l.row.id) } } });
      if (input.saveAddress) await this.saveAddress(tx, actor.userId, input.address);
      return { orders: await this.ordersOf(tx, checkoutId), created: true };
    }, TX_OPTIONS);

    if (created) {
      for (const o of orders) this.realtime.toConversation(o, 'order:changed', { orderId: o.id });
      await Promise.all(orders.map((o) => this.notifications.toOrg(o.supplierOrgId, 'ORDER_PLACED', { number: o.number, from: o.buyerOrg.name }, `/orders/${o.id}`, actor.userId)))
        .catch((e: Error) => this.log.warn(e.message));
    }
    return { orderIds: orders.map((o) => o.id) };
  }

  /**
   * Suppliers of the cart orders this company placed in the last week and never paid: still open, run out, or cancelled by its
   * own people. An unpaid order takes goods off sale for free, so this is counted per company, one checkout at a time.
   * An order whose supplier is suspended does not count: it cannot be paid.
   */
  private async unpaidAt(tx: Tx, orgId: string): Promise<string[]> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`unpaid|${orgId}`}, 0))`;
    const people = (await tx.membership.findMany({ where: { orgId }, select: { userId: true } })).map((m) => m.userId);
    const rows = await tx.order.findMany({
      where: {
        buyerOrgId: orgId, supplierOrg: { suspendedAt: null }, payBy: { not: null }, createdAt: { gt: new Date(Date.now() - 7 * 86_400_000) }, payments: { every: { paidAt: null } },
        OR: [{ status: 'AWAITING_PAYMENT' }, { status: 'CANCELLED', events: { some: { stage: 'CANCELLED', OR: [{ actorId: null }, { actorId: { in: people } }] } } }],
      },
      select: { supplierOrgId: true },
    });
    return rows.map((o) => o.supplierOrgId);
  }

  /** A demo buyer's order never takes a real supplier's goods off sale. */
  private holds(actor: OrgActor, row: PricedLine['row']) { return usesStock(row) && (!actor.isDemo || row.product.org.isDemo); }

  private ordersOf(tx: Tx, checkoutId: string) {
    return tx.order.findMany({ where: { checkoutId }, orderBy: { id: 'asc' }, select: { id: true, number: true, buyerOrgId: true, supplierOrgId: true, buyerOrg: { select: { name: true } } } });
  }

  /** The groups the buyer agreed to, or the reason they cannot be bought as seen. */
  private agreedGroups(cart: PricedGroup[], expected: Input['expected']): PricedGroup[] {
    if (!cart.length) throw new AppError('CART_EMPTY', 'The cart is empty');
    const byKey = new Map(cart.map((g) => [groupKey(g.supplierOrgId, g.currency), g]));
    const picked = new Map<string, PricedGroup>();
    for (const e of expected) {
      const key = groupKey(e.supplierOrgId, e.currency);
      const g = byKey.get(key);
      const problem = g?.lines.find((l) => l.issue);
      // A product that is no longer sold reads the same to a buyer as one that ran out.
      if (problem) throw new AppError(problem.issue === 'BELOW_MOQ' ? 'BELOW_MOQ' : 'OUT_OF_STOCK', 'A line cannot be bought', { [problem.row.id]: problem.issue! });
      if (!g || g.total !== e.total) throw new AppError('PRICE_CHANGED', 'The total is different now');
      if (g.total > MAX_TOTAL) throw new AppError('VALIDATION', 'The order is too large to place online');
      picked.set(key, g);
    }
    return [...picked.values()];
  }

  /** Always in variant order, so two checkouts wanting the same goods queue instead of deadlocking. */
  private async takeStock(tx: Tx, lines: PricedLine[]) {
    const wanted = new Map<string, number>();
    for (const { row } of lines) if (usesStock(row)) wanted.set(row.variantId, (wanted.get(row.variantId) ?? 0) + row.quantity);
    for (const [id, quantity] of [...wanted].sort(([a], [b]) => (a < b ? -1 : 1))) {
      const taken = await tx.productVariant.updateMany({ where: { id, stock: { gte: quantity } }, data: { stock: { decrement: quantity } } });
      if (!taken.count) throw new AppError('OUT_OF_STOCK', 'Someone else just bought the last ones');
    }
  }

  private orderData(actor: OrgActor, checkoutId: string, g: PricedGroup, lines: PricedLine[], address: Input['address'], short: boolean): Prisma.OrderUncheckedCreateInput {
    const kind = lines[0]!.row.isSample ? 'SAMPLE' : lines.some((l) => l.priceKind === 'WHOLESALE') ? 'WHOLESALE' : 'RETAIL';
    const hours = short ? Math.min(UNPAID_HOURS[kind], UNPAID_HOURS.RETAIL) : UNPAID_HOURS[kind];
    // Demo companies trading with each other keep their unpaid orders as part of the tour.
    const payBy = actor.isDemo && lines[0]!.row.product.org.isDemo ? null : new Date(Date.now() + hours * 3_600_000);
    const { subtotal, shipping, total } = totalsOf(lines);
    const { label: _label, isDefault: _isDefault, ...shippingAddress } = address;
    return {
      number: reference('O'), kind, payBy,
      checkoutId, buyerOrgId: actor.org.id, supplierOrgId: g.supplierOrgId, placedById: actor.userId, isDemo: actor.isDemo,
      currency: g.currency, subtotal, shippingCost: shipping, total, shippingAddress, leadTimeDays: Math.max(...lines.map((l) => l.row.product.leadTimeMaxDays)),
      items: {
        create: lines.map(({ row, unitPrice, lineTotal }) => ({
          productId: row.productId, variantId: row.variantId, title: titleOf(row.product.translations) as Prisma.InputJsonObject,
          options: snapshotOptions(row.variant.options, this.holds(actor, row)), imageUrl: row.product.images[0]?.url, imageIsAi: row.product.images[0]?.isAi, quantity: row.quantity, unitPrice, lineTotal,
        })),
      },
      events: { create: { stage: 'PLACED', actorId: actor.userId } },
      payments: { create: { sequence: 1, label: 'FULL', amount: total, currency: g.currency } },
    };
  }

  private async saveAddress(tx: Tx, userId: string, address: Input['address']) {
    const { isDefault, label, ...place } = address;
    const same = await tx.address.findFirst({ where: { userId, ...place, line2: place.line2 ?? null, region: place.region ?? null } });
    // A full address book must not stop a purchase.
    if (same || (await tx.address.count({ where: { userId } })) >= 50) return;
    if (isDefault) await tx.address.updateMany({ where: { userId }, data: { isDefault: false } });
    await tx.address.create({ data: { ...place, label, isDefault: isDefault ?? false, userId } });
  }
}
