import { Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService, type Tx } from './prisma.js';

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}
  /** Record who did what. Pass the transaction when the action has one, so both succeed or neither. */
  async write(actorId: string | null, action: string, target?: string, detail: Prisma.InputJsonObject = {}, tx: Tx = this.prisma) {
    await tx.auditLog.create({ data: { actorId, action, target, detail } });
  }
}
