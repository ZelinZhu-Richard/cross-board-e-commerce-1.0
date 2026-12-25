import { isDeepStrictEqual } from 'node:util';
import { Injectable } from '@nestjs/common';
import { detectLocale, LOCALES, quoteBodySchema, quoteTotals, splitByPercent, translationOf, type Locale, type QuoteBody, type QuoteView, type SystemEvent, type WordTranslations } from '@zelo/shared';
import type { OrgActor } from '../auth/session.js';
import { AccessService } from '../chat/access.js';
import { ChatService } from '../chat/chat.service.js';
import { MessageViews } from '../chat/message-views.js';
import { AppError, notFound } from '../core/errors.js';
import { requireOpenSupplier } from '../core/on-sale.js';
import { reference } from '../core/ids.js';
import { PrismaService, type Tx } from '../core/prisma.js';
import { RedisService } from '../core/redis.js';
import type { Conversation, Prisma } from '../generated/prisma/client.js';
import { requireAgreed } from '../designs/agreed-version.js';
import { NotificationService } from '../notifications/notifications.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { createOrderFromQuote } from '../orders/create-from-quote.js';
import { DealTranslator, wordsOn } from './deal-translator.js';
import { quoteInclude, quoteView, rfqCardView, type QuoteRow } from './deal-views.js';
import { storableInput } from './storable.js';

const MAX_TOTAL = 2_000_000_000;
/** The same offer again within this time is a double click, not a second quote. */
const REPEAT_MS = 10_000;
type OfferInput = QuoteBody & { specVersion: number };
type Decision = 'ACCEPTED' | 'DECLINED' | 'WITHDRAWN';

/** Checks an offer and works out what to store. Totals come from here, never from the client. */
function offer(actor: OrgActor, { specVersion, ...raw }: OfferInput) {
  const b = storableInput(quoteBodySchema, raw);
  const { subtotal, total } = quoteTotals(b);
  if (total > MAX_TOTAL) throw new AppError('VALIDATION', 'The total is too large', { items: 'The total is too large' });
  if (splitByPercent(total, b.milestones.map((m) => m.percent)).includes(0)) throw new AppError('VALIDATION', 'A payment step comes to nothing', { milestones: 'The total is too small for these payment steps' });
  const validUntil = new Date(b.validUntil);
  if (validUntil <= new Date()) throw new AppError('VALIDATION', 'The offer must be valid in the future', { validUntil: 'Choose a later time' });
  const note = b.note || null;
  return {
    proposedByOrgId: actor.org.id, createdById: actor.userId, currency: b.currency, items: b.items, fees: b.fees, shippingCost: b.shippingCost, incoterm: b.incoterm, incotermPlace: b.incotermPlace || null,
    leadTimeDays: b.leadTimeDays, leadTimeFrom: b.leadTimeFrom, designVersionIds: b.designVersionIds, validUntil, milestones: b.milestones, note, noteLocale: note ? (detectLocale(note) ?? b.noteLocale ?? null) : null, subtotal, total, specVersion,
  } satisfies Omit<Prisma.QuoteRevisionUncheckedCreateWithoutQuoteInput, 'version'>;
}
type Offer = ReturnType<typeof offer>;
const sameOffer = (row: QuoteRow['revisions'][number] | undefined, o: Offer) => !!row && (Object.keys(o) as (keyof Offer)[]).every((k) => isDeepStrictEqual(row[k], o[k]));
/** Words that did not change keep their translation, so the other side can read a counteroffer at once. */
function keepTranslations(o: Offer, earlier: QuoteRow['revisions']): Prisma.InputJsonObject {
  // Revisions come latest first, so the newest translation counts.
  const known = (to: Locale) => wordsOn(o).flatMap((w) => earlier.flatMap((r) => { const x = translationOf(r.translations as WordTranslations, to, w); return x ? [[w, x] as const] : []; }).slice(0, 1));
  return Object.fromEntries(LOCALES.flatMap((to) => { const words = known(to); return words.length ? [[to, Object.fromEntries(words)]] : []; })) as unknown as Prisma.InputJsonObject;
}

@Injectable()
export class QuoteService {
  constructor(
    private readonly prisma: PrismaService, private readonly redis: RedisService, private readonly access: AccessService, private readonly chat: ChatService,
    private readonly views: MessageViews, private readonly notifications: NotificationService, private readonly translator: DealTranslator, private readonly realtime: RealtimeService,
  ) {}

  async create(actor: OrgActor, conversationId: string, body: OfferInput): Promise<QuoteView> {
    const { conversation, side } = await this.access.require(actor, conversationId);
    if (side !== 'SUPPLIER') throw new AppError('FORBIDDEN', 'Only the supplier sends a quote');
    await this.redis.limit('quote', actor.userId, 60, 60);
    const data = offer(actor, body);
    const { quote, fresh } = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Conversation" WHERE id = ${conversationId} FOR UPDATE`;
      const last = await tx.quote.findFirst({ where: { conversationId, status: 'OPEN', createdAt: { gt: new Date(Date.now() - REPEAT_MS) } }, orderBy: { createdAt: 'desc' }, include: quoteInclude });
      if (last?.currentRevision === 1 && sameOffer(last.revisions[0], data)) return { quote: last, fresh: false };
      if (conversation.rfqId) await this.requireOpenRfq(tx, conversation.rfqId);
      await this.requireCurrentSheet(tx, conversationId, body.specVersion);
      await this.requireKnown(tx, conversation, data);
      return { quote: await tx.quote.create({ data: { number: reference('Q'), conversationId, revisions: { create: { ...data, version: 1 } } }, include: quoteInclude }), fresh: true };
    });
    return this.publishOffer(actor, conversation, quote, fresh);
  }

  async revise(actor: OrgActor, id: string, { baseVersion, ...body }: OfferInput & { baseVersion: number }): Promise<QuoteView> {
    const conversation = await this.conversationOf(actor, id);
    await this.redis.limit('quote', actor.userId, 60, 60);
    const data = offer(actor, body);
    const { quote, fresh } = await this.prisma.$transaction(async (tx) => {
      const now = await this.lock(tx, id);
      // The same click arriving twice gets the same answer.
      if (now.status === 'OPEN' && now.currentRevision === baseVersion + 1 && sameOffer(now.revisions[0], data)) return { quote: now, fresh: false };
      this.requireCurrent(now, baseVersion);
      await this.requireCurrentSheet(tx, conversation.id, body.specVersion);
      await this.requireKnown(tx, conversation, data);
      return { quote: await tx.quote.update({ where: { id }, data: { currentRevision: baseVersion + 1, revisions: { create: { ...data, version: baseVersion + 1, translations: keepTranslations(data, now.revisions) } } }, include: quoteInclude }), fresh: true };
    });
    return this.publishOffer(actor, conversation, quote, fresh);
  }

  async accept(actor: OrgActor, id: string, version: number): Promise<{ quote: QuoteView; orderId: string }> {
    const { conversation, quote, fresh } = await this.decide(actor, id, version, 'ACCEPTED');
    const orderId = quote.order!.id;
    // Keys make these safe to repeat, so a second click also repairs a thread that missed its cards.
    await this.announce(actor, quote, 'QUOTE_ACCEPTED');
    // From the person who accepted: that click is what made the order. A colleague repeating it does not become its author.
    await this.chat.post({ conversationId: conversation.id, key: `order:${orderId}`, kind: 'ORDER', senderId: quote.acceptedById, senderOrgId: actor.org.id, refId: orderId });
    await this.chat.changed(conversation.id, [id]);
    if (fresh) {
      this.realtime.toConversation(conversation, 'order:changed', { orderId });
      await this.notify(actor, conversation, quote, 'QUOTE_ACCEPTED');
    }
    return { quote: await this.view(quote), orderId };
  }

  async decline(actor: OrgActor, id: string, version: number): Promise<QuoteView> {
    const { conversation, quote, fresh } = await this.decide(actor, id, version, 'DECLINED');
    await this.announce(actor, quote, 'QUOTE_DECLINED');
    await this.chat.changed(conversation.id, [id]);
    if (fresh) await this.notify(actor, conversation, quote, 'QUOTE_DECLINED');
    return this.view(quote);
  }

  async withdraw(actor: OrgActor, id: string, version: number): Promise<QuoteView> {
    const { conversation, quote } = await this.decide(actor, id, version, 'WITHDRAWN');
    await this.announce(actor, quote, 'QUOTE_WITHDRAWN');
    await this.chat.changed(conversation.id, [id]);
    return this.view(quote);
  }

  async view(quote: QuoteRow): Promise<QuoteView> {
    const { names } = await this.views.people(quote.revisions.map((r) => r.createdById));
    return quoteView(quote, names);
  }

  /** Close the quote under its row lock. Everyone deciding on one quote passes through here one at a time. */
  private async decide(actor: OrgActor, id: string, version: number, decision: Decision) {
    const conversation = await this.conversationOf(actor, id);
    const result = await this.prisma.$transaction(async (tx) => {
      const quote = await this.lock(tx, id);
      const latest = quote.revisions[0]!;
      const isMine = latest.proposedByOrgId === actor.org.id;
      const allowed = decision === 'WITHDRAWN' ? isMine : !isMine;
      // The same click arriving twice gets the same answer.
      if (quote.status === decision && latest.version === version && allowed) return { quote, fresh: false };
      this.requireCurrent(quote, version);
      if (!allowed) throw new AppError('NOT_YOUR_TURN', isMine ? 'The other side answers this offer' : 'Only the side that made the offer can withdraw it');
      if (decision === 'ACCEPTED') await requireOpenSupplier(tx, conversation.supplierOrgId);
      if (decision === 'ACCEPTED') await createOrderFromQuote(tx, { quoteId: id, revision: latest, conversation, actor });
      const accepted = decision === 'ACCEPTED' ? { acceptedRevisionId: latest.id, acceptedById: actor.userId, acceptedAt: new Date() } : {};
      return { quote: await tx.quote.update({ where: { id }, data: { status: decision, ...accepted }, include: quoteInclude }), fresh: true };
    });
    return { conversation, ...result };
  }

  private async lock(tx: Tx, id: string): Promise<QuoteRow> {
    await tx.$queryRaw`SELECT id FROM "Quote" WHERE id = ${id} FOR UPDATE`;
    return tx.quote.findUniqueOrThrow({ where: { id }, include: quoteInclude });
  }
  private requireCurrent(quote: QuoteRow, version: number) {
    const latest = quote.revisions[0]!;
    if (quote.status !== 'OPEN' && quote.status !== 'EXPIRED') throw new AppError('QUOTE_CLOSED', 'This quote is closed');
    if (latest.version !== version) throw new AppError('QUOTE_CHANGED', 'There is a newer offer');
    if (quote.status === 'EXPIRED' || latest.validUntil <= new Date()) throw new AppError('QUOTE_EXPIRED', 'This offer has expired');
  }
  /** Nobody makes an offer on details they have not read. */
  private async requireCurrentSheet(tx: Tx, conversationId: string, seen: number) {
    const latest = await tx.specRevision.findFirst({ where: { conversationId }, orderBy: { version: 'desc' }, select: { version: true } });
    if ((latest?.version ?? 0) !== seen) throw new AppError('CONFLICT', 'The details sheet changed');
  }
  /** Designs both companies approve now, and no listed product other than the one the conversation is about. */
  private async requireKnown(tx: Tx, c: Conversation, o: Offer) {
    if (o.items.some((i) => i.productId && i.productId !== c.productId)) throw new AppError('VALIDATION', 'A line names another product', { items: 'Not the product of this conversation' });
    await requireAgreed(tx, c.id, o.designVersionIds);
  }
  /** FOR SHARE makes a quote and the buyer closing the request happen in one order or the other. */
  private async requireOpenRfq(tx: Tx, rfqId: string) {
    await tx.$queryRaw`SELECT id FROM "Rfq" WHERE id = ${rfqId} FOR SHARE`;
    const rfq = await tx.rfq.findUnique({ where: { id: rfqId } });
    if (rfq && rfqCardView(rfq).closed) throw new AppError('QUOTE_CLOSED', 'This request no longer takes quotes');
  }
  private async conversationOf(actor: OrgActor, quoteId: string): Promise<Conversation> {
    const quote = await this.prisma.quote.findUnique({ where: { id: quoteId }, select: { conversationId: true } });
    if (!quote) throw notFound();
    return (await this.access.require(actor, quote.conversationId)).conversation;
  }

  private async publishOffer(actor: OrgActor, conversation: Conversation, quote: QuoteRow, fresh: boolean) {
    const latest = quote.revisions[0]!;
    await this.chat.post({ conversationId: conversation.id, key: `quote:${quote.id}:v${latest.version}`, kind: 'QUOTE', senderId: actor.userId, senderOrgId: actor.org.id, refId: quote.id, payload: { version: latest.version } });
    await this.chat.changed(conversation.id, [quote.id]);
    if (fresh) {
      this.translator.enqueue({ kind: 'quote', ids: [latest.id], actor: { userId: actor.userId, orgId: actor.org.id } });
      await this.notify(actor, conversation, quote, 'QUOTE_RECEIVED');
    }
    return this.view(quote);
  }
  private announce(actor: OrgActor, quote: QuoteRow, event: SystemEvent) {
    return this.chat.postSystem(quote.conversationId, `quote:${quote.id}:closed`, event, { number: quote.number, version: quote.currentRevision }, actor.org.id);
  }
  private notify(actor: OrgActor, c: Conversation, quote: QuoteRow, type: 'QUOTE_RECEIVED' | 'QUOTE_ACCEPTED' | 'QUOTE_DECLINED') {
    const other = actor.org.id === c.buyerOrgId ? c.supplierOrgId : c.buyerOrgId;
    return this.notifications.toOrg(other, type, { from: actor.name, number: quote.number, subject: c.subject }, `/messages/${c.id}`);
  }
}
