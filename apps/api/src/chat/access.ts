import { Injectable } from '@nestjs/common';
import type { OrgActor } from '../auth/session.js';
import { notFound } from '../core/errors.js';
import { PrismaService, type Tx } from '../core/prisma.js';
import type { Conversation } from '../generated/prisma/client.js';

export interface ConversationAccess { conversation: Conversation; side: 'BUYER' | 'SUPPLIER'; otherOrgId: string }

/** The single gate for anything inside a conversation: messages, files, specs, quotes, designs. */
@Injectable()
export class AccessService {
  constructor(private readonly prisma: PrismaService) {}
  async require(actor: OrgActor, conversationId: string, tx: Tx = this.prisma): Promise<ConversationAccess> {
    const c = await tx.conversation.findUnique({ where: { id: conversationId } });
    // Outsiders get "not found" so they cannot probe for conversations.
    if (!c || (c.buyerOrgId !== actor.org.id && c.supplierOrgId !== actor.org.id)) throw notFound();
    const side = c.buyerOrgId === actor.org.id ? 'BUYER' : 'SUPPLIER';
    return { conversation: c, side, otherOrgId: side === 'BUYER' ? c.supplierOrgId : c.buyerOrgId };
  }
}
