import { isDeepStrictEqual } from 'node:util';
import { Injectable } from '@nestjs/common';
import { SPEC_FIELDS, SPEC_TEXT_FIELDS, type saveSpecSchema, type SpecFields, type SpecView } from '@zelo/shared';
import type { z } from 'zod';
import type { OrgActor } from '../auth/session.js';
import { AccessService } from '../chat/access.js';
import { ChatService } from '../chat/chat.service.js';
import { MessageViews } from '../chat/message-views.js';
import { AppError } from '../core/errors.js';
import { PrismaService } from '../core/prisma.js';
import { RedisService } from '../core/redis.js';
import type { SpecRevision } from '../generated/prisma/client.js';
import { DealTranslator } from './deal-translator.js';
import { specView } from './deal-views.js';
import { storable } from './storable.js';

/** A cleared box arrives as an empty string and means the same as no answer. */
export const filledFields = (fields: SpecFields): SpecFields => Object.fromEntries(Object.entries(storable(fields)).filter(([, v]) => v !== undefined && v !== ''));
const changedFields = (before: SpecFields, after: SpecFields) => SPEC_FIELDS.filter((f) => !isDeepStrictEqual(before[f], after[f]));

/** Translations of fields that did not change are still right, so they move to the new version. */
function keptTranslations(latest: SpecRevision | null, changed: (keyof SpecFields)[]): SpecView['translations'] {
  const before = (latest?.translations ?? {}) as SpecView['translations'];
  return Object.fromEntries(Object.entries(before).map(([locale, values]) => [locale, Object.fromEntries(SPEC_TEXT_FIELDS.filter((f) => values[f] && !changed.includes(f)).map((f) => [f, values[f]]))]));
}

@Injectable()
export class SpecService {
  constructor(
    private readonly prisma: PrismaService, private readonly redis: RedisService, private readonly access: AccessService, private readonly chat: ChatService,
    private readonly views: MessageViews, private readonly translator: DealTranslator,
  ) {}

  async save(actor: OrgActor, conversationId: string, input: z.output<typeof saveSpecSchema>): Promise<SpecView> {
    await this.access.require(actor, conversationId);
    await this.redis.limit('spec', actor.userId, 60, 60);
    const fields = filledFields(input.fields);
    const { row, changed } = await this.prisma.$transaction(async (tx) => {
      // Saves on one sheet take turns, so exactly one of two editors with the same base wins.
      await tx.$queryRaw`SELECT id FROM "Conversation" WHERE id = ${conversationId} FOR UPDATE`;
      const latest = await tx.specRevision.findFirst({ where: { conversationId }, orderBy: { version: 'desc' } });
      const changed = changedFields((latest?.fields ?? {}) as SpecFields, fields);
      // Checked before the version, so a repeated save gets its own result back and not a conflict.
      if (latest && !changed.length) return { row: latest, changed };
      if (input.baseVersion !== (latest?.version ?? 0)) throw new AppError('CONFLICT', 'Someone saved a newer version of this sheet');
      if (!changed.length) throw new AppError('VALIDATION', 'Fill in at least one field', { fields: 'Fill in at least one field' });
      const row = await tx.specRevision.create({
        data: { conversationId, version: input.baseVersion + 1, fields, translations: keptTranslations(latest, changed), locale: input.locale, source: input.source, createdById: actor.userId },
      });
      return { row, changed };
    });
    if (changed.length) {
      await this.chat.post({ conversationId, key: `spec:${row.id}`, kind: 'SPEC', senderId: actor.userId, senderOrgId: actor.org.id, refId: row.id, payload: { changed } });
      await this.chat.changed(conversationId);
      this.translator.enqueue({ kind: 'spec', ids: [row.id], actor: { userId: actor.userId, orgId: actor.org.id } });
    }
    return (await this.toViews(actor, conversationId, [row]))[0]!;
  }

  /** Newest first. */
  async history(actor: OrgActor, conversationId: string): Promise<SpecView[]> {
    await this.access.require(actor, conversationId);
    return this.toViews(actor, conversationId, await this.prisma.specRevision.findMany({ where: { conversationId }, orderBy: { version: 'desc' }, take: 200 }));
  }

  private async toViews(actor: OrgActor, conversationId: string, rows: SpecRevision[]) {
    const { conversation: c } = await this.access.require(actor, conversationId);
    const { names, orgOf } = await this.views.people(rows.map((r) => r.createdById), [c.buyerOrgId, c.supplierOrgId]);
    return rows.map((r) => specView(r, names, orgOf));
  }
}
