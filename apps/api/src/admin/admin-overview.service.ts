import { Inject, Injectable } from '@nestjs/common';
import type { AdminOverview } from '@zelo/shared';
import { AiService } from '../ai/ai.service.js';
import { ENV, type Env } from '../core/env.js';
import { PrismaService } from '../core/prisma.js';

const DAY = 86_400_000;
const AI_DAYS = 30;
const usd = (micros: number | bigint | null | undefined) => Number(micros ?? 0) / 1_000_000;

@Injectable()
export class AdminOverviewService {
  constructor(private readonly prisma: PrismaService, private readonly ai: AiService, @Inject(ENV) private readonly env: Env) {}

  async overview(): Promise<AdminOverview> {
    const p = this.prisma;
    const week = new Date(Date.now() - 7 * DAY);
    const [users, buyers, suppliers, pendingSuppliers, products, orders, messages7d, openReports, translations, ai] = await Promise.all([
      p.user.count(), p.organization.count({ where: { type: 'BUYER' } }), p.organization.count({ where: { type: 'SUPPLIER' } }), p.supplierProfile.count({ where: { status: 'PENDING' } }),
      p.product.count({ where: { status: 'PUBLISHED' } }), p.order.count(), p.message.count({ where: { createdAt: { gte: week }, kind: { not: 'SYSTEM' } } }), p.report.count({ where: { resolvedAt: null } }),
      p.messageTranslation.groupBy({ by: ['status'], where: { updatedAt: { gte: week } }, _count: true }), this.aiSpend(),
    ]);
    const translated = (status: string) => translations.find((t) => t.status === status)?._count ?? 0;
    return {
      users, buyers, suppliers, pendingSuppliers, products, orders, messages7d, openReports, ai,
      translations7d: { done: translated('DONE'), needsReview: translated('NEEDS_REVIEW'), failed: translated('FAILED') },
    };
  }

  /** Today comes from the live budget counter, which is what stops calls. History is the usage log, last 30 days in UTC. */
  private async aiSpend(): Promise<AdminOverview['ai']> {
    const today = Date.parse(new Date().toISOString().slice(0, 10));
    const since = new Date(today - (AI_DAYS - 1) * DAY);
    const [spentToday, features, failures, days] = await Promise.all([
      this.ai.spentTodayMicros(),
      this.prisma.aiUsage.groupBy({ by: ['feature'], where: { createdAt: { gte: since } }, _count: true, _sum: { costMicros: true }, orderBy: { feature: 'asc' } }),
      this.prisma.aiUsage.groupBy({ by: ['feature'], where: { createdAt: { gte: since }, ok: false }, _count: true }),
      this.prisma.$queryRaw<{ date: string; micros: bigint }[]>`SELECT to_char("createdAt", 'YYYY-MM-DD') AS date, sum("costMicros") AS micros FROM "AiUsage" WHERE "createdAt" >= ${since} GROUP BY 1`,
    ]);
    const failed = new Map(failures.map((f) => [f.feature, f._count]));
    const byDay = new Map(days.map((d) => [d.date, d.micros]));
    return {
      budgetUsd: this.env.AI_DAILY_BUDGET_USD, spentTodayUsd: usd(spentToday), configured: this.ai.available,
      byFeature: features.map((f) => ({ feature: f.feature, calls: f._count, costUsd: usd(f._sum.costMicros), failures: failed.get(f.feature) ?? 0 })),
      daily: Array.from({ length: AI_DAYS }, (_, i) => { const date = new Date(since.getTime() + i * DAY).toISOString().slice(0, 10); return { date, costUsd: usd(byDay.get(date)) }; }),
    };
  }
}
