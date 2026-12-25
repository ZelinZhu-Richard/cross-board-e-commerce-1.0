import { Injectable } from '@nestjs/common';
import { convertMinor, isCurrency, type BuyerOverview, type Currency } from '@zelo/shared';
import type { OrgActor } from '../auth/session.js';
import { PrismaService } from '../core/prisma.js';
import { supplierRefSelect } from '../core/views.js';
import { quoteInclude, quoteView } from '../deals/deal-views.js';
import { orderRow, rowInclude } from './order-views.js';

const MONTHS = 6;

@Injectable()
export class OverviewService {
  constructor(private readonly prisma: PrismaService) {}

  /** Spend is what has been paid and not refunded, converted to the reader's currency at reference rates. */
  async buyer(actor: OrgActor): Promise<BuyerOverview> {
    const org = actor.org.id;
    const now = new Date();
    const firstMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (MONTHS - 1), 1));
    const conversation = { buyerOrgId: org };
    const [user, recent, byMonth, active, quotes, conversations, openRfqs, designs] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({ where: { id: actor.userId }, select: { currency: true } }),
      this.prisma.payment.groupBy({ by: ['currency'], where: { status: 'PAID', paidAt: { gte: new Date(now.getTime() - 30 * 86_400_000) }, order: conversation }, _sum: { amount: true } }),
      this.prisma.$queryRaw<{ month: string; currency: string; amount: bigint }[]>`
        SELECT to_char(p."paidAt", 'YYYY-MM') AS month, p.currency, sum(p.amount) AS amount
        FROM "Payment" p JOIN "Order" o ON o.id = p."orderId"
        WHERE o."buyerOrgId" = ${org} AND p.status = 'PAID' AND p."paidAt" >= ${firstMonth}
        GROUP BY 1, 2`,
      // A delivered order can still have its last payment open, so it counts until that is made.
      this.prisma.order.findMany({ where: { buyerOrgId: org, OR: [{ status: { in: ['AWAITING_PAYMENT', 'IN_PROGRESS', 'SHIPPED'] } }, { status: 'DELIVERED', payments: { some: { status: 'DUE' } } }] }, include: { ...rowInclude, supplierOrg: { select: { ...supplierRefSelect, suspendedAt: true } } }, orderBy: { createdAt: 'desc' }, take: 500 }),
      this.prisma.quote.findMany({ where: { status: 'OPEN', conversation: { ...conversation, supplierOrg: { suspendedAt: null } }, revisions: { some: { validUntil: { gt: now } } } }, orderBy: { updatedAt: 'desc' }, take: 200, include: { ...quoteInclude, conversation: { include: { supplierOrg: { select: { name: true } } } } } }),
      this.prisma.conversation.count({ where: { ...conversation, buyerArchivedAt: null } }),
      this.prisma.rfq.count({ where: { ...conversation, closedAt: null, OR: [{ closesAt: null }, { closesAt: { gt: now } }], conversations: { none: { orders: { some: { status: { not: 'CANCELLED' } } } } } } }),
      this.prisma.design.count({ where: { conversation } }),
    ]);
    const currency: Currency = isCurrency(user.currency) ? user.currency : 'USD';
    const convert = (amount: number | bigint | null, from: string) => (isCurrency(from) ? convertMinor(Number(amount ?? 0), from, currency) : 0);
    const monthly = Array.from({ length: MONTHS }, (_, i) => {
      const month = new Date(Date.UTC(firstMonth.getUTCFullYear(), firstMonth.getUTCMonth() + i, 1)).toISOString().slice(0, 7);
      return { month, spend: byMonth.filter((r) => r.month === month).reduce((s, r) => s + convert(r.amount, r.currency), 0) };
    });
    const openQuotes = quotes.flatMap((q) => {
      const { waitingFor, revisions: [latest] } = quoteView(q, new Map());
      if (!latest || !waitingFor) return [];
      return [{ quoteId: q.id, number: q.number, conversationId: q.conversationId, supplierName: q.conversation.supplierOrg.name, total: latest.total, currency: latest.currency, validUntil: latest.validUntil, waitingFor }];
    });
    const rows = active.map((o) => orderRow(o, 'BUYER'));
    // Nobody can pay a suspended supplier, so that is not asked.
    const waitingOrders = rows.filter((o, n) => o.next && o.next.kind !== 'UNKNOWN' && o.next.side === 'BUYER' && !(o.next.kind === 'PAY' && active[n]!.supplierOrg.suspendedAt));
    return { currency, spend30d: recent.reduce((s, r) => s + convert(r._sum.amount, r.currency), 0), monthly, activeOrders: rows.filter((o) => o.status !== 'DELIVERED').slice(0, 10), waitingOrders, openQuotes, conversations, openRfqs, designs };
  }
}
