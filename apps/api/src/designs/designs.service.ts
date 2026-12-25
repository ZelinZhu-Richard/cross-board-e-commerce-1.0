import { Injectable } from '@nestjs/common';
import { detectLocale, newDesignSchema, newDesignVersionSchema, type DesignRow, type DesignView } from '@zelo/shared';
import type { z } from 'zod';
import { AiService } from '../ai/ai.service.js';
import type { OrgActor } from '../auth/session.js';
import { AccessService, type ConversationAccess } from '../chat/access.js';
import { ChatService } from '../chat/chat.service.js';
import { MessageViews } from '../chat/message-views.js';
import { AppError, notFound } from '../core/errors.js';
import { PrismaService, type Tx } from '../core/prisma.js';
import { RedisService } from '../core/redis.js';
import { designInclude, designView } from '../deals/deal-views.js';
import { storableInput } from '../deals/storable.js';
import type { FileAsset, Prisma } from '../generated/prisma/client.js';
import { NotificationService } from '../notifications/notifications.js';
import { DesignGenerator } from './design-generator.js';

/** What a new version is made from, for a new design and for a revision alike. */
interface Request { instructions: string; locale: string; referenceFileIds: string[]; uploadedFileId?: string }

@Injectable()
export class DesignsService {
  constructor(
    private readonly prisma: PrismaService, private readonly redis: RedisService, private readonly access: AccessService, private readonly ai: AiService, private readonly chat: ChatService,
    private readonly views: MessageViews, private readonly notifications: NotificationService, private readonly generator: DesignGenerator,
  ) {}

  // ---------------------------------------------------------------- reading

  async list(actor: OrgActor): Promise<DesignRow[]> {
    const mine = actor.org.id;
    const name = { select: { name: true } };
    const rows = await this.prisma.design.findMany({
      where: { conversation: { OR: [{ buyerOrgId: mine }, { supplierOrgId: mine }] } }, orderBy: { createdAt: 'desc' }, take: 200,
      include: { ...designInclude, conversation: { select: { buyerOrgId: true, supplierOrgId: true, buyerOrg: name, supplierOrg: name } } },
    });
    const orgs = [...new Set(rows.flatMap((r) => [r.conversation.buyerOrgId, r.conversation.supplierOrgId]))];
    const { names } = await this.views.people(rows.flatMap((r) => r.versions.map((v) => v.createdById)));
    const members = await this.prisma.membership.findMany({ where: { orgId: { in: orgs } }, select: { userId: true, orgId: true } });
    return rows.map((r) => {
      const c = r.conversation;
      const orgOf = new Map(members.filter((m) => m.orgId === c.buyerOrgId || m.orgId === c.supplierOrgId).map((m) => [m.userId, m.orgId]));
      return { ...designView(r, names, orgOf), otherName: c.buyerOrgId === mine ? c.supplierOrg.name : c.buyerOrg.name };
    });
  }

  private async view(designId: string): Promise<DesignView> {
    const row = await this.prisma.design.findUniqueOrThrow({ where: { id: designId }, include: designInclude });
    const { names, orgOf } = await this.views.people(row.versions.map((v) => v.createdById), [row.conversation.buyerOrgId, row.conversation.supplierOrgId]);
    return designView(row, names, orgOf);
  }

  // ---------------------------------------------------------------- new pictures

  async create(actor: OrgActor, conversationId: string, raw: z.output<typeof newDesignSchema>): Promise<DesignView> {
    const input = storableInput(newDesignSchema, raw);
    await this.access.require(actor, conversationId);
    const upload = await this.check(conversationId, input);
    const made = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`design|${conversationId}|${actor.userId}`}, 0))`;
      const repeat = await this.repeatOf(tx, actor, input, { baseVersionId: null, design: { conversationId, title: input.title } });
      if (repeat) return { ...repeat, isNew: false };
      await this.limit(actor, input);
      const design = await tx.design.create({ data: { conversationId, title: input.title, createdById: actor.userId } });
      const version = await tx.designVersion.create({ data: { designId: design.id, version: 1, ...this.row(actor, input, upload) } });
      return { id: version.id, designId: design.id, isNew: true };
    });
    if (made.isNew) await this.begin({ userId: actor.userId, orgId: actor.org.id }, conversationId, made.id, input);
    return this.view(made.designId);
  }

  async revise(actor: OrgActor, designId: string, raw: z.output<typeof newDesignVersionSchema>): Promise<DesignView> {
    const input = storableInput(newDesignVersionSchema, raw);
    const design = await this.prisma.design.findUnique({ where: { id: designId } });
    if (!design) throw notFound();
    await this.access.require(actor, design.conversationId);
    const base = await this.prisma.designVersion.findFirst({ where: { id: input.baseVersionId, designId } });
    if (!base) throw new AppError('VALIDATION', 'The version to change is not part of this design', { baseVersionId: 'Choose a version of this design' });
    if (!input.uploadedFileId && (base.status !== 'READY' || !base.fileId)) throw new AppError('CONFLICT', 'The version to change has no picture yet');
    const upload = await this.check(design.conversationId, input);
    const made = await this.prisma.$transaction(async (tx) => {
      await this.lockDesign(tx, designId);
      const repeat = await this.repeatOf(tx, actor, input, { baseVersionId: base.id, designId });
      if (repeat) return { ...repeat, isNew: false };
      await this.limit(actor, input);
      const last = await tx.designVersion.aggregate({ where: { designId }, _max: { version: true } });
      const version = await tx.designVersion.create({ data: { designId, version: (last._max.version ?? 0) + 1, baseVersionId: base.id, ...this.row(actor, input, upload) } });
      return { id: version.id, designId, isNew: true };
    });
    if (made.isNew) await this.begin({ userId: actor.userId, orgId: actor.org.id }, design.conversationId, made.id, input);
    return this.view(designId);
  }

  /** Pictures this company is waiting for. Each may still have to reserve its money. */
  async pendingOf(db: Prisma.TransactionClient, orgId: string): Promise<number> {
    const members = await db.membership.findMany({ where: { orgId }, select: { userId: true } });
    return db.designVersion.count({ where: { status: 'GENERATING', createdById: { in: members.map((m) => m.userId) } } });
  }

  /**
   * A picture nobody asked for: the chat described something new (`target` null) or something else than before.
   * `by` wrote the message that set it off, and their company pays. 'wait' when a picture in progress has to be finished first, 'no' when
   * the money is used up: a card that says so would be about a picture nobody asked for.
   */
  async drawFromChat(conversationId: string, by: { userId: string; orgId: string }, raw: z.output<typeof newDesignSchema>, target: { designId: string; baseVersionId: string | null } | null): Promise<'drawn' | 'wait' | 'no'> {
    const input = storableInput(newDesignSchema, raw);
    const made = await this.prisma.$transaction(async (tx) => {
      for (const key of [`chat-picture|${conversationId}`, `chat-picture-of|${by.orgId}`]) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
      if (target) await this.lockDesign(tx, target.designId);
      if (await tx.designVersion.count({ where: { status: 'GENERATING', design: { conversationId }, OR: [{ design: target ? { id: target.designId } : { title: input.title } }, { createdById: { not: by.userId } }] } })) return 'wait';
      const pending = await this.pendingOf(tx, by.orgId);
      if (!(await this.ai.hasRoomForPicture(by, pending))) return pending ? 'wait' : 'no';
      // Half of what a company may draw in an hour stays free for the pictures its people ask for.
      await this.redis.limit('design-auto', by.orgId, 10, 3600);
      await this.redis.limit('design', by.orgId, 20, 3600);
      const designId = target?.designId ?? (await tx.design.create({ data: { conversationId, title: input.title, createdById: by.userId } })).id;
      const last = await tx.designVersion.aggregate({ where: { designId }, _max: { version: true } });
      return tx.designVersion.create({ data: { designId, version: (last._max.version ?? 0) + 1, baseVersionId: target?.baseVersionId, automatic: true, ...this.row(by, input, null) } });
    });
    if (typeof made === 'string') return made;
    await this.begin(by, conversationId, made.id, input, true);
    return 'drawn';
  }

  /** Everything that can be refused is refused here, before a row exists. Returns the uploaded picture, if any. */
  private async check(conversationId: string, input: Request): Promise<FileAsset | null> {
    if (!input.uploadedFileId && !this.ai.available) throw new AppError('AI_UNAVAILABLE', 'No AI key is configured');
    const wanted = [...new Set([...input.referenceFileIds, ...(input.uploadedFileId ? [input.uploadedFileId] : [])])];
    const files = await this.prisma.fileAsset.findMany({ where: { id: { in: wanted }, conversationId, mime: { startsWith: 'image/' } } });
    const has = (id: string) => files.some((f) => f.id === id);
    if (input.uploadedFileId && !has(input.uploadedFileId)) throw new AppError('VALIDATION', 'Not a picture in this conversation', { uploadedFileId: 'Choose a picture from this conversation' });
    if (!input.referenceFileIds.every(has)) throw new AppError('VALIDATION', 'References must be pictures in this conversation', { referenceFileIds: 'Choose pictures from this conversation' });
    return files.find((f) => f.id === input.uploadedFileId) ?? null;
  }
  /**
   * Same allowance as AiService gives pictures, checked early so the person is told at once and no failed
   * version appears. Called inside the transaction, after repeats are ruled out: extra clicks cost nothing.
   */
  private limit(actor: OrgActor, input: { uploadedFileId?: string } = {}) {
    return input.uploadedFileId ? this.redis.limit('design-upload', actor.org.id, 60, 3600) : this.redis.limit('design', actor.org.id, 20, 3600);
  }

  private row(actor: { userId: string }, input: Request, upload: FileAsset | null) {
    return {
      instructions: input.instructions, locale: detectLocale(input.instructions) ?? input.locale, referenceFileIds: [...new Set(input.referenceFileIds)], createdById: actor.userId,
      // Sharing an AI picture again does not make it a person's drawing: it stays labelled.
      ...(upload ? { status: 'READY' as const, source: upload.isAi ? ('AI' as const) : ('HUMAN' as const), fileId: upload.id } : { status: 'GENERATING' as const, source: 'AI' as const }),
    };
  }

  /** A double click sends the same request twice; the second gets the version the first one made. */
  private repeatOf(tx: Tx, actor: OrgActor, input: Request, where: Prisma.DesignVersionWhereInput) {
    return tx.designVersion.findFirst({
      where: {
        ...where, createdById: actor.userId, instructions: input.instructions, referenceFileIds: { equals: [...new Set(input.referenceFileIds)] },
        ...(input.uploadedFileId ? { fileId: input.uploadedFileId, status: 'READY' } : { status: 'GENERATING' }),
      },
      select: { id: true, designId: true },
    });
  }

  /** The card of an automatic picture has no sender: nobody sent it. */
  private async begin(by: { userId: string; orgId: string }, conversationId: string, versionId: string, input: Request, automatic = false) {
    // Queue first: if posting the card fails, the picture is still made and shows in the deal panel.
    if (!input.uploadedFileId) await this.generator.enqueuePicture(versionId, by);
    if (detectLocale(input.instructions)) await this.generator.enqueueTranslation(versionId, by);
    await this.chat.post({ conversationId, key: `design:${versionId}`, kind: 'DESIGN', ...(automatic ? {} : { senderId: by.userId, senderOrgId: by.orgId }), refId: versionId });
    await this.chat.changed(conversationId);
  }

  async retry(actor: OrgActor, versionId: string): Promise<DesignView> {
    const { version, conversationId } = await this.versionFor(actor, versionId);
    if (version.status === 'READY') throw new AppError('CONFLICT', 'This version already has a picture');
    if (version.status === 'FAILED') {
      if (!this.ai.available) throw new AppError('AI_UNAVAILABLE', 'No AI key is configured');
      // Only one click wins the switch, so ten clicks pay for one picture.
      const won = await this.prisma.$transaction(async (tx) => {
        const { count } = await tx.designVersion.updateMany({ where: { id: versionId, status: 'FAILED' }, data: { status: 'GENERATING', error: null } });
        if (count) await this.limit(actor);
        return count > 0;
      });
      if (won) {
        await this.generator.enqueuePicture(versionId, { userId: actor.userId, orgId: actor.org.id });
        await this.chat.changed(conversationId, [versionId]);
      }
    }
    return this.view(version.designId);
  }

  // ---------------------------------------------------------------- approval

  async approve(actor: OrgActor, versionId: string): Promise<DesignView> {
    const { version, access, title } = await this.versionFor(actor, versionId);
    const conversationId = access.conversation.id;
    const result = await this.prisma.$transaction(async (tx) => {
      // One approval at a time per design: with both companies clicking at once, exactly one of them completes the agreement.
      await this.lockDesign(tx, version.designId);
      const now = await tx.designVersion.findUniqueOrThrow({ where: { id: versionId }, include: { approvals: true } });
      if (now.status !== 'READY') throw new AppError('CONFLICT', 'Only a finished picture can be approved');
      if (now.approvals.some((a) => a.orgId === actor.org.id)) return null;
      const approval = await tx.designApproval.create({ data: { versionId, orgId: actor.org.id, userId: actor.userId } });
      const agreed = now.approvals.some((a) => a.orgId === access.otherOrgId);
      if (agreed) await tx.designApproval.deleteMany({ where: { versionId: { not: versionId }, version: { designId: version.designId } } });
      return { agreed, at: approval.createdAt.getTime() };
    });
    if (result) {
      const params = { title, version: version.version };
      await this.chat.postSystem(conversationId, `design-approved:${versionId}:${actor.org.id}:${result.at}`, 'DESIGN_APPROVED', params, actor.org.id);
      if (result.agreed) await this.chat.postSystem(conversationId, `design-agreed:${versionId}:${result.at}`, 'DESIGN_AGREED', params);
      await this.notifications.toOrg(access.otherOrgId, 'DESIGN_APPROVED', params, `/messages/${conversationId}`);
      await this.refresh(conversationId, version.designId);
    }
    return this.view(version.designId);
  }

  async withdraw(actor: OrgActor, versionId: string): Promise<DesignView> {
    const { version, conversationId } = await this.versionFor(actor, versionId);
    const removed = await this.prisma.$transaction(async (tx) => {
      await this.lockDesign(tx, version.designId);
      // Saving an order that points at this version needs a share lock on it, so this waits for one in progress.
      await tx.$queryRaw`SELECT id FROM "DesignVersion" WHERE id = ${versionId} FOR UPDATE`;
      if (await tx.orderDesign.count({ where: { versionId, order: { status: { not: 'CANCELLED' } } } })) throw new AppError('CONFLICT', 'An order already uses this version');
      return (await tx.designApproval.deleteMany({ where: { versionId, orgId: actor.org.id } })).count;
    });
    if (removed) await this.refresh(conversationId, version.designId);
    return this.view(version.designId);
  }

  private async versionFor(actor: OrgActor, versionId: string): Promise<{ version: { designId: string; version: number; status: string }; conversationId: string; title: string; access: ConversationAccess }> {
    const row = await this.prisma.designVersion.findUnique({ where: { id: versionId }, include: { design: { select: { conversationId: true, title: true } } } });
    if (!row) throw notFound();
    const access = await this.access.require(actor, row.design.conversationId);
    return { version: row, conversationId: row.design.conversationId, title: row.design.title, access };
  }
  private lockDesign(tx: Tx, designId: string) { return tx.$queryRaw`SELECT id FROM "Design" WHERE id = ${designId} FOR UPDATE`; }

  /** An approval can clear approvals on other versions, so every card of the design is refreshed. */
  private async refresh(conversationId: string, designId: string) {
    const versions = await this.prisma.designVersion.findMany({ where: { designId }, select: { id: true } });
    await this.chat.changed(conversationId, versions.map((v) => v.id));
  }
}
