import { Inject, Injectable, Logger } from '@nestjs/common';
import { checkFigures, detectLocale, extractFigures, type ConversationDetail, type ConversationRow, type MessageHit, type MessageKind, type MessagePage, type MessageView, type Participant, type SystemEvent, type sendMessageSchema, type startConversationSchema } from '@zelo/shared';
import type { z } from 'zod';
import { AiService } from '../ai/ai.service.js';
import type { OrgActor } from '../auth/session.js';
import { AuditService } from '../core/audit.js';
import { ENV, type Env } from '../core/env.js';
import { AppError, notFound } from '../core/errors.js';
import { onSale, openSupplier } from '../core/on-sale.js';
import { isUniqueViolation, literally, PrismaService, type Tx } from '../core/prisma.js';
import { RedisService } from '../core/redis.js';
import { asLocale, imageView, supplierRef, supplierRefSelect, text, titleOf, picture } from '../core/views.js';
import { designInclude, designView, quoteInclude, quoteView, specView } from '../deals/deal-views.js';
import { Prisma } from '../generated/prisma/client.js';
import { NotificationService } from '../notifications/notifications.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { AccessService } from './access.js';
import { MessageTranslator, sourceLocale } from './message-translator.js';
import { messageInclude, MessageViews, systemNote, translationView, wordsByLocale } from './message-views.js';

export interface NewMessage {
  conversationId: string;
  clientId: string;
  kind: MessageKind;
  senderId?: string | null;
  senderOrgId?: string | null;
  text?: string;
  refId?: string;
  payload?: Prisma.InputJsonObject;
  replyToId?: string;
  fileIds?: string[];
  /** The last message the sender had on screen. */
  seenSeq?: number;
}
/** A message that was just delivered, for whoever wants to read along. */
export interface Heard { conversationId: string; seq: number; kind: MessageKind; senderId: string | null; senderOrgId: string | null; text: string | null; hasPicture: boolean }
type Sides = { id: string; buyerOrgId: string; supplierOrgId: string };
/** Written by the other company, or by nobody in particular. */
const notFrom = (orgId: string) => ({ OR: [{ senderOrgId: null }, { senderOrgId: { not: orgId } }] });
/** The caller's own archive mark. */
const archiveOf = (c: { buyerOrgId: string }, orgId: string) => (c.buyerOrgId === orgId ? 'buyerArchivedAt' : 'supplierArchivedAt');

@Injectable()
export class ChatService {
  private readonly log = new Logger('Chat');
  private readonly listeners: ((m: Heard) => void)[] = [];
  constructor(
    private readonly prisma: PrismaService, private readonly redis: RedisService, private readonly access: AccessService, private readonly views: MessageViews,
    private readonly translator: MessageTranslator, private readonly realtime: RealtimeService, private readonly notifications: NotificationService, private readonly audit: AuditService,
    private readonly ai: AiService, @Inject(ENV) private readonly env: Env,
  ) {}

  /** Called for every message after it was delivered. The listener must not throw and must not take long. */
  onHeard(listener: (m: Heard) => void) { this.listeners.push(listener); }

  // ---------------------------------------------------------------- writing

  /**
   * Save one message inside a transaction. The row lock on the conversation hands out sequence
   * numbers one at a time, so they have no gaps and no duplicates however many people type at once.
   * Call `announce` after the transaction commits.
   */
  async append(tx: Tx, m: NewMessage, targets: Awaited<ReturnType<MessageTranslator['targetsFor']>> = []): Promise<{ id: string; seq: number }> {
    const c = await tx.conversation.update({ where: { id: m.conversationId }, data: { lastSeq: { increment: 1 }, lastMessageAt: new Date() }, select: { lastSeq: true, buyerOrgId: true, buyerArchivedAt: true, supplierArchivedAt: true } });
    const { lastSeq } = c;
    // Something to read brings the chat back for the company that has to read it. The writer's own archive is their business.
    if (m.kind !== 'SYSTEM' && m.senderOrgId) {
      const theirs = m.senderOrgId === c.buyerOrgId ? 'supplierArchivedAt' : 'buyerArchivedAt';
      if (c[theirs]) await tx.conversation.update({ where: { id: m.conversationId }, data: { [theirs]: null } });
    }
    const locale = m.text ? detectLocale(m.text) : null;
    const row = await tx.message.create({
      data: {
        conversationId: m.conversationId, seq: lastSeq, clientId: m.clientId, kind: m.kind, senderId: m.senderId, senderOrgId: m.senderOrgId, text: m.text || null, locale,
        figures: m.text && locale ? JSON.parse(JSON.stringify(extractFigures(m.text, locale))) : [], refId: m.refId, payload: m.payload ?? {}, replyToId: m.replyToId,
        translations: locale ? { createMany: { data: this.translator.initialRows(targets.filter((t) => t !== locale)) } } : undefined,
      },
      select: { id: true, seq: true },
    });
    if (m.fileIds?.length) {
      const linked = await tx.fileAsset.updateMany({ where: { id: { in: m.fileIds }, conversationId: m.conversationId, uploaderId: m.senderId, messageId: null, purpose: 'CHAT' }, data: { messageId: row.id } });
      if (linked.count !== new Set(m.fileIds).size) throw new AppError('VALIDATION', 'A file is missing or was already sent', { fileIds: 'Attach the file again' });
    }
    if (m.senderId && m.senderOrgId) {
      const { conversationId, senderId: userId } = m;
      await tx.readState.createMany({ data: [{ conversationId, userId, lastReadSeq: 0 }], skipDuplicates: true });
      const { lastReadSeq } = await tx.readState.findUniqueOrThrow({ where: { conversationId_userId: { conversationId, userId } }, select: { lastReadSeq: true } });
      const seen = Math.max(lastReadSeq, Math.min(m.seenSeq ?? 0, lastSeq - 1));
      // Your own message is read by definition, but the mark may not jump over something the other company wrote that was not on your screen yet.
      const unseen = await tx.message.count({ where: { conversationId, seq: { gt: seen, lt: lastSeq }, kind: { not: 'SYSTEM' }, ...notFrom(m.senderOrgId) } });
      const mark = unseen ? seen : lastSeq;
      await tx.readState.updateMany({ where: { conversationId, userId, lastReadSeq: { lt: mark } }, data: { lastReadSeq: mark } });
    }
    return row;
  }

  /** Deliver a saved message to both companies and start its translation. */
  async announce(messageId: string): Promise<MessageView> {
    const row = await this.prisma.message.findUniqueOrThrow({ where: { id: messageId }, include: { ...messageInclude, conversation: true } });
    const [view] = await this.views.build([row]);
    this.realtime.toConversation(row.conversation, 'message:upsert', view!);
    if (row.senderId && row.senderOrgId) {
      const read = await this.prisma.readState.findUnique({ where: { conversationId_userId: { conversationId: row.conversationId, userId: row.senderId } }, select: { lastReadSeq: true } });
      if (read) this.realtime.toConversation(row.conversation, 'conversation:read', { conversationId: row.conversationId, userId: row.senderId, orgId: row.senderOrgId, seq: read.lastReadSeq });
      // The badge and the bell count the same messages, so they go together.
      if (read && read.lastReadSeq >= row.seq) await this.notifications.markHrefRead(row.senderId, `/messages/${row.conversationId}`);
    }
    await this.translator.enqueue(row.translations.filter((t) => t.status === 'PENDING').map((t) => t.id));
    // An order card needs no notice of its own: accepting the quote sent one, and opening a chat about an order says nothing yet.
    if (row.senderId && row.kind !== 'SYSTEM' && row.kind !== 'ORDER') void this.notifyMessage(row.conversation, row.senderId, row.senderOrgId, row.sender?.name ?? '').catch((e: Error) => this.log.warn(e.message));
    for (const tell of this.listeners) tell({ conversationId: row.conversationId, seq: row.seq, kind: row.kind, senderId: row.senderId, senderOrgId: row.senderOrgId, text: row.text, hasPicture: row.files.some((f) => f.mime.startsWith('image/')) });
    return view!;
  }

  private async notifyMessage(c: Sides & { subject: string }, senderId: string, senderOrgId: string | null, from: string) {
    const other = senderOrgId === c.buyerOrgId ? c.supplierOrgId : c.buyerOrgId;
    const members = await this.prisma.membership.findMany({ where: { orgId: other, userId: { not: senderId } }, select: { userId: true } });
    await this.notifications.newMessage(members.map((m) => m.userId), { from, subject: c.subject }, `/messages/${c.id}`);
  }

  async send(actor: OrgActor, conversationId: string, input: z.output<typeof sendMessageSchema>): Promise<MessageView> {
    const { conversation } = await this.access.require(actor, conversationId);
    // A retry of something already saved must succeed even when the sender has hit the limit.
    const existing = await this.findByClientId(conversationId, input.clientId, actor.userId);
    if (existing) return existing;
    await this.redis.limit('message', actor.userId, 60, 60);
    if (input.replyToId && !(await this.prisma.message.count({ where: { id: input.replyToId, conversationId } }))) throw new AppError('VALIDATION', 'The message you are answering is not in this conversation');

    let kind: MessageKind = input.fileIds?.length ? 'FILE' : 'TEXT';
    let refId: string | undefined;
    let payload: Prisma.InputJsonObject = {};
    const productId = input.sampleRequest?.productId ?? input.productId;
    if (productId) {
      const product = await this.prisma.product.findFirst({ where: { id: productId, orgId: conversation.supplierOrgId, ...onSale }, include: { translations: { select: { locale: true, title: true } } } });
      if (!product) throw new AppError('VALIDATION', 'This product is not available from this supplier');
      kind = input.sampleRequest ? 'SAMPLE_REQUEST' : 'PRODUCT';
      if (kind === 'SAMPLE_REQUEST' && conversation.buyerOrgId !== actor.org.id) throw new AppError('FORBIDDEN', 'Only the buyer can ask for a sample');
      refId = product.id;
      if (input.sampleRequest) payload = { quantity: input.sampleRequest.quantity, note: input.sampleRequest.note ?? null, title: titleOf(product.translations) as Prisma.InputJsonObject };
    }
    // The sample note is ordinary message text, so it is translated and number-checked like any other.
    const body = input.sampleRequest?.note || input.text;
    const targets = await this.translator.targetsFor(conversation, body ? detectLocale(body) : null);
    try {
      const { id } = await this.prisma.$transaction((tx) => this.append(tx, { conversationId, clientId: input.clientId, kind, senderId: actor.userId, senderOrgId: actor.org.id, text: body, refId, payload, replyToId: input.replyToId, fileIds: input.fileIds, seenSeq: input.seenSeq }, targets));
      return await this.announce(id);
    } catch (e) {
      // The same message arrived twice at the same moment: the first one won, return it.
      if (isUniqueViolation(e)) { const saved = await this.findByClientId(conversationId, input.clientId, actor.userId); if (saved) return saved; }
      throw e;
    }
  }

  private async findByClientId(conversationId: string, clientId: string, senderId: string) {
    const row = await this.prisma.message.findUnique({ where: { conversationId_clientId: { conversationId, clientId } }, include: messageInclude });
    if (!row) return null;
    if (row.senderId !== senderId) throw new AppError('CONFLICT', 'Message id already used');
    return (await this.views.build([row]))[0]!;
  }

  /** Card or system line written by the server itself. `key` makes it safe to repeat. */
  async post(m: Omit<NewMessage, 'clientId'> & { key: string }): Promise<MessageView | null> {
    const { key, ...rest } = m;
    const c = await this.prisma.conversation.findUniqueOrThrow({ where: { id: m.conversationId } });
    const targets = await this.translator.targetsFor(c, m.text ? detectLocale(m.text) : null);
    try {
      const { id } = await this.prisma.$transaction((tx) => this.append(tx, { ...rest, clientId: `srv:${key}` }, targets));
      return await this.announce(id);
    } catch (e) { if (isUniqueViolation(e)) return null; throw e; }
  }
  postSystem(conversationId: string, key: string, event: SystemEvent, params: Record<string, string | number> = {}, senderOrgId?: string) {
    return this.post({ conversationId, key, kind: 'SYSTEM', senderOrgId, payload: { event, params } });
  }

  /** A quote, design or order changed: refresh its cards in the thread and tell open screens to reload the deal panel. */
  async changed(conversationId: string, refIds: string[] = []) {
    const c = await this.prisma.conversation.findUniqueOrThrow({ where: { id: conversationId } });
    if (refIds.length) {
      const rows = await this.prisma.message.findMany({ where: { conversationId, refId: { in: refIds } }, include: messageInclude, orderBy: { seq: 'desc' }, take: 30 });
      for (const view of await this.views.build(rows)) this.realtime.toConversation(c, 'message:upsert', view);
    }
    this.realtime.toConversation(c, 'conversation:changed', { conversationId });
  }

  async start(actor: OrgActor, input: z.output<typeof startConversationSchema>): Promise<ConversationDetail> {
    if (actor.org.type !== 'BUYER' && !input.orderId) throw new AppError('FORBIDDEN', 'Only buyers start conversations');
    await this.redis.limit('new-conversation', actor.userId, 30, 3600);
    if (input.orderId) return this.startFromOrder(actor, input.orderId, input);
    const product = input.productId ? await this.prisma.product.findFirst({ where: { id: input.productId, ...onSale }, include: { translations: true } }) : null;
    if (input.productId && !product) throw notFound();
    const supplierOrgId = product?.orgId ?? input.supplierOrgId!;
    const supplier = await this.prisma.organization.findFirst({ where: { id: supplierOrgId, ...openSupplier } });
    if (!supplier) throw notFound();
    const titles = product ? titleOf(product.translations) : null;
    const { id, card } = await this.prisma.$transaction(async (tx) => {
      // One lock per buyer, supplier and product, so a double click opens one conversation.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`${actor.org.id}|${supplierOrgId}|${product?.id ?? ''}`}, 0))`;
      const open = await tx.conversation.findFirst({ where: { buyerOrgId: actor.org.id, supplierOrgId, productId: product?.id ?? null, rfqId: null }, orderBy: { lastMessageAt: 'desc' } });
      // One that was put away is taken out again: a second one would split the history.
      if (open?.buyerArchivedAt) await tx.conversation.update({ where: { id: open.id }, data: { buyerArchivedAt: null } });
      if (open) return { id: open.id, card: null };
      const c = await tx.conversation.create({ data: { buyerOrgId: actor.org.id, supplierOrgId, productId: product?.id, subject: titles?.[actor.locale] ?? titles?.en ?? titles?.zh ?? supplier.name } });
      const card = product && await this.append(tx, { conversationId: c.id, clientId: `srv:product:${product.id}`, kind: 'PRODUCT', senderId: actor.userId, senderOrgId: actor.org.id, refId: product.id });
      return { id: c.id, card };
    });
    if (card) await this.announce(card.id);
    if (input.text) await this.send(actor, id, { clientId: input.clientId, text: input.text });
    return this.detail(actor, id);
  }

  /**
   * The one conversation an order belongs to. Orders from the cart start without one, and either company
   * may open it: this is the only way a supplier can write first, and only to a company that ordered from it.
   */
  private async startFromOrder(actor: OrgActor, orderId: string, input: { clientId: string; text?: string }): Promise<ConversationDetail> {
    const { id, card } = await this.prisma.$transaction(async (tx) => {
      // The lock makes both companies, or two clicks, take turns: the second one finds the conversation of the first.
      await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${orderId} FOR UPDATE`;
      const o = await tx.order.findUnique({ where: { id: orderId }, include: { items: { select: { productId: true } } } });
      if (!o || (o.buyerOrgId !== actor.org.id && o.supplierOrgId !== actor.org.id)) throw notFound();
      if (o.conversationId) return { id: o.conversationId, card: null };
      const products = [...new Set(o.items.flatMap((i) => i.productId ?? []))];
      const productId = products.length === 1 ? products[0]! : null;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`${o.buyerOrgId}|${o.supplierOrgId}|${productId ?? ''}`}, 0))`;
      // If the two already talk about what was ordered, the order belongs in that conversation.
      const open = await tx.conversation.findMany({ where: { buyerOrgId: o.buyerOrgId, supplierOrgId: o.supplierOrgId, rfqId: null, OR: [{ productId: null }, { productId: { in: products } }] }, orderBy: { lastMessageAt: 'desc' }, select: { id: true, productId: true } });
      // The subject is the order number, which both sides can read and find on the order page.
      const c = open.find((x) => x.productId) ?? open[0] ?? (await tx.conversation.create({ data: { buyerOrgId: o.buyerOrgId, supplierOrgId: o.supplierOrgId, productId, subject: o.number } }));
      await tx.order.update({ where: { id: orderId }, data: { conversationId: c.id } });
      await tx.conversation.update({ where: { id: c.id }, data: { [archiveOf(o, actor.org.id)]: null } });
      return { id: c.id, card: await this.append(tx, { conversationId: c.id, clientId: `srv:order:${orderId}`, kind: 'ORDER', senderId: actor.userId, senderOrgId: actor.org.id, refId: orderId }) };
    });
    if (card) { await this.announce(card.id); await this.changed(id); }
    if (input.text) await this.send(actor, id, { clientId: input.clientId, text: input.text });
    return this.detail(actor, id);
  }

  async markRead(actor: OrgActor, conversationId: string, seq: number) {
    const { conversation } = await this.access.require(actor, conversationId);
    const upTo = Math.min(seq, conversation.lastSeq);
    await this.prisma.readState.createMany({ data: [{ conversationId, userId: actor.userId, lastReadSeq: 0 }], skipDuplicates: true });
    // Only ever forward: a slow request from an old tab cannot mark things unread.
    const moved = await this.prisma.readState.updateMany({ where: { conversationId, userId: actor.userId, lastReadSeq: { lt: upTo } }, data: { lastReadSeq: upTo } });
    if (moved.count) this.realtime.toConversation(conversation, 'conversation:read', { conversationId, userId: actor.userId, orgId: actor.org.id, seq: upTo });
    if (upTo >= conversation.lastSeq) await this.notifications.markHrefRead(actor.userId, `/messages/${conversationId}`);
    return { ok: true };
  }

  async update(actor: OrgActor, id: string, input: { archived?: boolean; subject?: string }) {
    const { conversation } = await this.access.require(actor, id);
    await this.prisma.conversation.update({ where: { id }, data: { subject: input.subject, ...(input.archived === undefined ? {} : { [archiveOf(conversation, actor.org.id)]: input.archived ? new Date() : null }) } });
    // Putting a chat away is nobody else's business. A new subject is.
    if (input.subject !== undefined) this.realtime.toConversation(conversation, 'conversation:changed', { conversationId: id });
    else this.realtime.toOrg(actor.org.id, 'conversation:changed', { conversationId: id });
    return this.detail(actor, id);
  }

  // ---------------------------------------------------------------- reading

  async page(actor: OrgActor, conversationId: string, q: { before?: number; after?: number; ids?: string[]; limit: number }): Promise<MessagePage> {
    const { conversation } = await this.access.require(actor, conversationId);
    if (q.ids) {
      const rows = await this.prisma.message.findMany({ where: { conversationId, id: { in: q.ids } }, orderBy: { seq: 'asc' }, include: messageInclude });
      return { items: await this.views.build(rows), hasMoreBefore: false, lastSeq: conversation.lastSeq };
    }
    const forward = q.after !== undefined;
    const rows = await this.prisma.message.findMany({
      where: { conversationId, seq: forward ? { gt: q.after } : q.before !== undefined ? { lt: q.before } : undefined },
      orderBy: { seq: forward ? 'asc' : 'desc' }, take: q.limit, include: messageInclude,
    });
    if (!forward) rows.reverse();
    void this.translator.backfill(rows, actor.locale, { userId: actor.userId, orgId: actor.org.id }).catch((e: Error) => this.log.warn(e.message));
    return { items: await this.views.build(rows), hasMoreBefore: (rows[0]?.seq ?? 1) > 1, lastSeq: conversation.lastSeq };
  }

  async list(actor: OrgActor, q: { archived: boolean; q?: string }): Promise<ConversationRow[]> {
    const mine = actor.org.id;
    const contains = q.q ? { contains: literally(q.q), mode: 'insensitive' as const } : null;
    const archived = q.archived ? { not: null } : null;
    const rows = await this.prisma.conversation.findMany({
      where: {
        AND: [
          { OR: [{ buyerOrgId: mine, buyerArchivedAt: archived }, { supplierOrgId: mine, supplierArchivedAt: archived }] },
          contains ? { OR: [{ subject: contains }, { buyerOrg: { name: contains } }, { supplierOrg: { name: contains } }] } : {},
        ],
      },
      orderBy: { lastMessageAt: 'desc' }, take: 200,
      include: {
        buyerOrg: { select: supplierRefSelect }, supplierOrg: { select: supplierRefSelect },
        product: { select: { images: { orderBy: { sortOrder: 'asc' }, take: 1, select: { url: true, isAi: true } } } },
        messages: { orderBy: { seq: 'desc' }, take: 1, include: { translations: true } },
        readStates: { where: { userId: actor.userId } },
        quotes: { where: { status: 'OPEN' }, select: { id: true }, take: 1 }, orders: { where: { status: { not: 'CANCELLED' } }, select: { id: true }, take: 1 },
      },
    });
    const otherOrgs = [...new Set(rows.map((r) => (r.buyerOrgId === mine ? r.supplierOrgId : r.buyerOrgId)))];
    const [members, unread] = await Promise.all([this.prisma.membership.findMany({ where: { orgId: { in: otherOrgs } }, select: { orgId: true, userId: true } }), this.unreadByConversation(actor, q.archived)]);
    const online = await this.realtime.online(members.map((m) => m.userId));
    const orgOnline = new Set(members.filter((m) => online.has(m.userId)).map((m) => m.orgId));
    return rows.map((r) => {
      const other = supplierRef(r.buyerOrgId === mine ? r.supplierOrg : r.buyerOrg);
      const last = r.messages[0];
      return {
        id: r.id, subject: r.subject,
        other: { orgId: other.id, name: other.name, names: other.names, slug: r.buyerOrgId === mine ? other.slug : null, country: other.country, verified: other.verified, online: orgOnline.has(other.id), isDemo: other.isDemo },
        productImage: picture(r.product?.images[0]?.url, r.product?.images[0]?.isAi),
        lastMessage: last ? { seq: last.seq, kind: last.kind, text: last.text, translations: wordsByLocale(last.translations), system: systemNote(last), senderOrgId: last.senderOrgId, at: last.createdAt.toISOString() } : null,
        unread: unread.get(r.id) ?? 0, stage: r.orders.length ? 'ORDERED' : r.quotes.length ? 'QUOTED' : 'TALKING', archived: r[archiveOf(r, mine)] !== null, lastMessageAt: r.lastMessageAt.toISOString(),
      };
    });
  }

  /** Messages from the other company past this person's read mark, in the inbox or in the archive. */
  async unreadByConversation(actor: { userId: string; org: { id: string } }, archived = false): Promise<Map<string, number>> {
    const rows = await this.prisma.$queryRaw<{ id: string; n: bigint }[]>`
      SELECT c.id, count(m.id) AS n
      FROM "Conversation" c
      LEFT JOIN "ReadState" r ON r."conversationId" = c.id AND r."userId" = ${actor.userId}
      JOIN "Message" m ON m."conversationId" = c.id AND m.seq > COALESCE(r."lastReadSeq", 0) AND m."senderOrgId" IS DISTINCT FROM ${actor.org.id} AND m.kind <> 'SYSTEM'
      WHERE (c."buyerOrgId" = ${actor.org.id} AND (c."buyerArchivedAt" IS NOT NULL) = ${archived}) OR (c."supplierOrgId" = ${actor.org.id} AND (c."supplierArchivedAt" IS NOT NULL) = ${archived})
      GROUP BY c.id`;
    return new Map(rows.map((r) => [r.id, Number(r.n)]));
  }

  async detail(actor: OrgActor, id: string): Promise<ConversationDetail> {
    const { side } = await this.access.require(actor, id);
    const c = await this.prisma.conversation.findUniqueOrThrow({
      where: { id },
      include: {
        buyerOrg: { include: { members: { include: { user: { select: { id: true, name: true, locale: true } } } } } },
        supplierOrg: { select: { ...supplierRefSelect, members: { include: { user: { select: { id: true, name: true, locale: true } } } } } },
        product: { include: { translations: true, images: { orderBy: { sortOrder: 'asc' }, take: 1 }, priceTiers: { orderBy: { minQty: 'asc' } } } },
        readStates: true, specs: { orderBy: { version: 'desc' }, take: 1 }, quotes: { orderBy: { createdAt: 'desc' }, include: quoteInclude }, designs: { orderBy: { createdAt: 'desc' }, include: designInclude },
        orders: { orderBy: { createdAt: 'desc' }, select: { id: true, number: true, status: true, total: true, currency: true } },
      },
    });
    const { names, orgOf } = await this.views.people([...c.specs.map((s) => s.createdById), ...c.quotes.flatMap((q) => q.revisions.map((r) => r.createdById)), ...c.designs.flatMap((d) => d.versions.map((v) => v.createdById))], [c.buyerOrgId, c.supplierOrgId]);
    const members = [...c.buyerOrg.members, ...c.supplierOrg.members];
    const online = await this.realtime.online(members.map((m) => m.userId));
    const read = new Map(c.readStates.map((r) => [r.userId, r.lastReadSeq]));
    const participants: Participant[] = members.map((m) => ({ userId: m.userId, orgId: m.orgId, name: m.user.name, locale: asLocale(m.user.locale) ?? 'en', lastReadSeq: read.get(m.userId) ?? 0, online: online.has(m.userId) }));
    const p = c.product;
    return {
      id: c.id, subject: c.subject, buyer: { id: c.buyerOrg.id, name: c.buyerOrg.name, names: text(c.buyerOrg.names), country: c.buyerOrg.country },
      supplier: { ...supplierRef(c.supplierOrg), responseMinutes: null }, mySide: side, participants,
      product: p ? { id: p.id, slug: p.slug, title: titleOf(p.translations), image: imageView(p.images[0]), moq: p.moq, currency: p.currency, priceTiers: p.priceTiers.map((t) => ({ minQty: t.minQty, unitPrice: t.unitPrice })), samplePrice: p.samplePrice, customizable: p.customizable } : null,
      rfqId: side === 'BUYER' ? c.rfqId : null, spec: c.specs[0] ? specView(c.specs[0], names, orgOf) : null, quotes: c.quotes.map((q) => quoteView(q, names)), designs: c.designs.map((d) => designView(d, names, orgOf)),
      autoPictures: !this.env.AI_AUTO_PICTURES || !this.ai.available ? 'OFF' : (await this.ai.hasRoomForPicture({ userId: actor.userId, orgId: actor.org.id })) || c.designs.some((d) => d.versions.some((v) => v.status === 'GENERATING')) ? 'ON' : 'PAUSED',
      orders: c.orders, lastSeq: c.lastSeq, archived: c[archiveOf(c, actor.org.id)] !== null, isDemo: c.isDemo,
    };
  }

  /** Finds words in what was typed and in what was read, so either side can search in their own language. */
  async search(actor: OrgActor, q: string, conversationId?: string): Promise<MessageHit[]> {
    const contains = { contains: literally(q), mode: 'insensitive' as const };
    const mine = actor.org.id;
    const rows = await this.prisma.message.findMany({
      where: {
        conversation: { id: conversationId, OR: [{ buyerOrgId: mine }, { supplierOrgId: mine }] },
        OR: [{ text: contains }, { translations: { some: { OR: [{ correctedText: contains }, { correctedText: null, text: contains }] } } }, { files: { some: { name: contains } } }],
      },
      orderBy: { createdAt: 'desc' }, take: 50,
      include: { translations: { where: { locale: actor.locale } }, files: { select: { name: true } }, conversation: { select: { subject: true, buyerOrgId: true, buyerOrg: { select: { name: true } }, supplierOrg: { select: { name: true } } } } },
    });
    return rows.map((m) => ({
      messageId: m.id, conversationId: m.conversationId, seq: m.seq, subject: m.conversation.subject, otherName: m.conversation.buyerOrgId === mine ? m.conversation.supplierOrg.name : m.conversation.buyerOrg.name,
      text: m.text ?? m.files.map((f) => f.name).join(', '), translation: m.translations[0]?.correctedText ?? m.translations[0]?.text ?? null, at: m.createdAt.toISOString(),
    }));
  }

  // ---------------------------------------------------------------- translations

  private async messageFor(actor: OrgActor, messageId: string) {
    const m = await this.prisma.message.findUnique({ where: { id: messageId } });
    if (!m) throw notFound();
    const { conversation } = await this.access.require(actor, m.conversationId);
    return { m, conversation };
  }
  async retranslate(actor: OrgActor, messageId: string, locale: 'en' | 'zh') {
    const { m } = await this.messageFor(actor, messageId);
    // A message whose language we could not tell can still be asked for: the reader knows that they cannot read it.
    if (!m.text || m.locale === locale) throw new AppError('VALIDATION', 'Nothing to translate');
    await this.redis.limit('retranslate', actor.userId, 30, 60);
    return translationView(await this.translator.request(m.id, locale, { userId: actor.userId, orgId: actor.org.id }));
  }
  async correct(actor: OrgActor, messageId: string, locale: 'en' | 'zh', corrected: string) {
    const { m, conversation } = await this.messageFor(actor, messageId);
    if (!m.text || m.locale === locale) throw new AppError('VALIDATION', 'Nothing to correct');
    // People get the same number check as the machine; a mismatch stays visible to both sides.
    const check = checkFigures(m.text, sourceLocale(m.locale, locale), corrected, locale);
    const data = { status: check.ok ? ('DONE' as const) : ('NEEDS_REVIEW' as const), correctedText: corrected, correctedBy: actor.userId, correctedByOrgId: actor.org.id, figureIssues: check.ok ? Prisma.DbNull : (JSON.parse(JSON.stringify({ missing: check.missing, unexpected: check.unexpected })) as Prisma.InputJsonObject) };
    const row = await this.prisma.$transaction(async (tx) => {
      // Lock the message, so two people correcting at once take turns and the second one sees the first.
      await tx.$queryRaw`SELECT id FROM "Message" WHERE id = ${messageId} FOR UPDATE`;
      const before = await tx.messageTranslation.findUnique({ where: { messageId_locale: { messageId, locale } } });
      // One side may not rewrite the other side's correction. They can reply instead.
      if (before?.correctedText && before.correctedByOrgId !== actor.org.id) throw new AppError('CONFLICT', 'The other company already corrected this translation');
      const saved = await tx.messageTranslation.upsert({ where: { messageId_locale: { messageId, locale } }, create: { messageId, locale, ...data }, update: data });
      // Administrators read the log, and they have no business in the conversation: no message text here.
      await this.audit.write(actor.userId, 'translation.correct', messageId, { locale, figuresMatch: check.ok, replacedCorrection: !!before?.correctedText }, tx);
      return saved;
    });
    const view = translationView(row, actor.name);
    this.realtime.toConversation(conversation, 'translation:update', { conversationId: conversation.id, messageId, translation: view });
    return view;
  }
}
