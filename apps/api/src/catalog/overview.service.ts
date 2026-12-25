import { Injectable } from '@nestjs/common';
import { convertMinor, type SupplierOverview } from '@zelo/shared';
import type { OrgActor } from '../auth/session.js';
import { PrismaService } from '../core/prisma.js';
import { asCurrency, picture, titleOf } from '../core/views.js';
import { SupplierService } from './suppliers.service.js';

const DAY = 86_400_000;
const PERIOD = 30;
const LOW_STOCK = 10;
const day = (d: Date) => d.toISOString().slice(0, 10);

@Injectable()
export class OverviewService {
  constructor(private readonly prisma: PrismaService, private readonly suppliers: SupplierService) {}

  async supplier(actor: OrgActor): Promise<SupplierOverview> {
    const org = actor.org.id;
    // Whole UTC days, today included, so the total always equals the sum of the chart.
    const today = Date.parse(day(new Date()));
    const start = new Date(today - (PERIOD - 1) * DAY);
    const before = new Date(start.getTime() - PERIOD * DAY);
    const [user, paid, placed, openOrders, waiting, openQuotes, lowStock, sold, response] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({ where: { id: actor.userId }, select: { currency: true } }),
      this.prisma.payment.findMany({ where: { status: 'PAID', paidAt: { gte: before }, order: { supplierOrgId: org } }, select: { amount: true, currency: true, paidAt: true } }),
      this.prisma.order.findMany({ where: { supplierOrgId: org, createdAt: { gte: start }, status: { not: 'CANCELLED' } }, select: { createdAt: true } }),
      this.prisma.order.count({ where: { supplierOrgId: org, status: { in: ['AWAITING_PAYMENT', 'IN_PROGRESS', 'SHIPPED'] } } }),
      this.prisma.$queryRaw<{ n: number }[]>`
        SELECT count(*)::int AS n FROM "Conversation" c CROSS JOIN LATERAL (
          SELECT m."senderOrgId" FROM "Message" m WHERE m."conversationId" = c.id AND m.kind <> 'SYSTEM' AND m."senderOrgId" IS NOT NULL ORDER BY m.seq DESC LIMIT 1) last
        WHERE c."supplierOrgId" = ${org} AND c."supplierArchivedAt" IS NULL AND last."senderOrgId" = c."buyerOrgId"`,
      // A quote past its date is still OPEN in the table, so the date of its latest revision decides.
      this.prisma.$queryRaw<{ n: number }[]>`
        SELECT count(*)::int AS n FROM "Quote" q JOIN "Conversation" c ON c.id = q."conversationId" JOIN "QuoteRevision" r ON r."quoteId" = q.id AND r.version = q."currentRevision"
        WHERE c."supplierOrgId" = ${org} AND q.status = 'OPEN' AND r."validUntil" > (now() AT TIME ZONE 'UTC')`,
      // Stock only matters for goods sold from stock, not for goods made to order.
      this.prisma.productVariant.findMany({
        where: { stock: { lte: LOW_STOCK }, product: { orgId: org, status: 'PUBLISHED', OR: [{ readyToShip: true }, { retailPrice: { not: null } }] } }, orderBy: [{ stock: 'asc' }, { id: 'asc' }], take: 10,
        select: { id: true, sku: true, stock: true, productId: true, product: { select: { translations: { select: { locale: true, title: true } } } } },
      }),
      this.prisma.$queryRaw<{ productId: string; currency: string; units: number; revenue: number }[]>`
        SELECT i."productId", o.currency, sum(i.quantity)::float8 AS units, sum(i."lineTotal")::float8 AS revenue FROM "OrderItem" i JOIN "Order" o ON o.id = i."orderId"
        WHERE o."supplierOrgId" = ${org} AND i."productId" IS NOT NULL AND o.status IN ('IN_PROGRESS', 'SHIPPED', 'DELIVERED') AND o."createdAt" >= ${start.toISOString()}::timestamp GROUP BY 1, 2`,
      this.suppliers.responseMinutes([org]),
    ]);
    const currency = asCurrency(user.currency);
    const daily = new Map(Array.from({ length: PERIOD }, (_, i) => [day(new Date(start.getTime() + i * DAY)), { revenue: 0, orders: 0 }]));
    let revenuePrev30d = 0;
    for (const p of paid) {
      const amount = convertMinor(p.amount, asCurrency(p.currency), currency);
      const slot = daily.get(day(p.paidAt!));
      if (slot) slot.revenue += amount;
      else if (p.paidAt! < start) revenuePrev30d += amount;
    }
    for (const o of placed) { const slot = daily.get(day(o.createdAt)); if (slot) slot.orders += 1; }
    return {
      currency, revenue30d: [...daily.values()].reduce((n, d) => n + d.revenue, 0), revenuePrev30d, daily: [...daily].map(([date, d]) => ({ date, ...d })),
      openOrders, waitingReply: waiting[0]!.n, openQuotes: openQuotes[0]!.n,
      lowStock: lowStock.map((v) => ({ variantId: v.id, productId: v.productId, title: titleOf(v.product.translations), sku: v.sku, stock: v.stock })),
      topProducts: await this.top(sold.map((s) => ({ ...s, revenue: convertMinor(s.revenue, asCurrency(s.currency), currency) }))),
      responseMinutes: response.get(org) ?? null,
    };
  }

  private async top(sold: { productId: string; units: number; revenue: number }[]): Promise<SupplierOverview['topProducts']> {
    const total = new Map<string, { units: number; revenue: number }>();
    for (const s of sold) { const t = total.get(s.productId) ?? { units: 0, revenue: 0 }; total.set(s.productId, { units: t.units + s.units, revenue: t.revenue + s.revenue }); }
    const best = [...total].sort((a, b) => b[1].revenue - a[1].revenue || b[1].units - a[1].units).slice(0, 5);
    const rows = await this.prisma.product.findMany({ where: { id: { in: best.map(([id]) => id) } }, select: { id: true, translations: { select: { locale: true, title: true } }, images: { orderBy: { sortOrder: 'asc' }, take: 1, select: { url: true, isAi: true } } } });
    return best.flatMap(([productId, t]) => { const p = rows.find((r) => r.id === productId); return p ? [{ productId, title: titleOf(p.translations), image: picture(p.images[0]?.url, p.images[0]?.isAi), ...t }] : []; });
  }
}
