import { Injectable } from '@nestjs/common';
import type { reportSchema } from '@zelo/shared';
import type { z } from 'zod';
import type { Actor } from '../auth/session.js';
import { notFound } from '../core/errors.js';
import { PrismaService } from '../core/prisma.js';
import { RedisService } from '../core/redis.js';

type Input = z.output<typeof reportSchema>;

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService, private readonly redis: RedisService) {}

  async create(actor: Actor, input: Input) {
    await this.redis.limit('report', actor.userId, 20, 3600);
    if (!(await this.canSee(actor, input))) throw notFound();
    const { targetType, targetId, reason, detail } = input;
    // One open report per person and thing: pressing the button again does not fill the queue.
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`report|${actor.userId}|${targetType}|${targetId}`}, 0))`;
      const open = await tx.report.count({ where: { reporterId: actor.userId, targetType, targetId, resolvedAt: null } });
      if (!open) await tx.report.create({ data: { reporterId: actor.userId, targetType, targetId, reason, detail: detail || null } });
    });
    return { ok: true };
  }

  /** People report what they can see. A message in someone else's conversation reads as missing. */
  private async canSee(actor: Actor, { targetType, targetId: id }: Input): Promise<boolean> {
    const p = this.prisma;
    switch (targetType) {
      case 'PRODUCT': return (await p.product.count({ where: { id, status: 'PUBLISHED' } })) > 0;
      case 'SUPPLIER': return (await p.organization.count({ where: { id, type: 'SUPPLIER' } })) > 0;
      case 'REVIEW': return (await p.review.count({ where: { id } })) > 0;
      case 'MESSAGE': return !!actor.org && (await p.message.count({ where: { id, conversation: { OR: [{ buyerOrgId: actor.org.id }, { supplierOrgId: actor.org.id }] } } })) > 0;
    }
  }
}
