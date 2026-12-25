import { isDeepStrictEqual } from 'node:util';
import { Injectable, Logger } from '@nestjs/common';
import { convertMinor, type Currency, rfqSchema, type RfqCardView, type RfqDetail, type RfqRow } from '@zelo/shared';
import type { z } from 'zod';
import type { OrgActor } from '../auth/session.js';
import { ChatService } from '../chat/chat.service.js';
import { MessageViews } from '../chat/message-views.js';
import { AppError, notFound } from '../core/errors.js';
import { reference } from '../core/ids.js';
import { onSale, openSupplier } from '../core/on-sale.js';
import { PrismaService } from '../core/prisma.js';
import { RedisService } from '../core/redis.js';
import { asCurrency, supplierRef, supplierRefSelect } from '../core/views.js';
import type { Prisma, Rfq } from '../generated/prisma/client.js';
import { NotificationService } from '../notifications/notifications.js';
import { DealTranslator } from './deal-translator.js';
import { quoteInclude, quoteView, rfqCardView, type QuoteRow } from './deal-views.js';
import { filledFields } from './spec.service.js';
import { storableInput } from './storable.js';

const REPEAT_MS = 30_000;
interface Sent { conversationId: string; supplierOrgId: string; messageId: string }
const allQuotes = { orderBy: { createdAt: 'desc' }, include: quoteInclude } as const satisfies Prisma.Conversation$quotesArgs;

/** The quote that speaks for a supplier: the newest still on the table, else the agreed one, else the newest. */
const mainQuote = (quotes: QuoteRow[]): QuoteRow | undefined =>
  quotes.find((q) => q.status === 'OPEN' && q.revisions[0]!.validUntil > new Date()) ?? quotes.find((q) => q.status === 'ACCEPTED') ?? quotes[0];

/** What a supplier is asking now. A buyer's own counteroffer is not a price anyone has offered. */
function supplierPrice(q: QuoteRow | undefined): { amount: number; currency: Currency } | null {
  if (!q || (q.status !== 'OPEN' && q.status !== 'ACCEPTED')) return null;
  if (q.status === 'OPEN' && q.revisions[0]!.validUntil <= new Date()) return null;
  const r = q.status === 'ACCEPTED' ? q.revisions.find((x) => x.id === q.acceptedRevisionId) : q.revisions.find((x) => x.proposedByOrgId === q.conversation.supplierOrgId);
  return r ? { amount: r.total, currency: asCurrency(r.currency) } : null;
}
/** The request as its buyer sees it, with what came of it. */
function outcome(r: Rfq & { conversations: { id: string; supplierOrg: Parameters<typeof supplierRef>[0]; quotes: QuoteRow[] }[] }): RfqCardView & Pick<RfqDetail, 'state' | 'orders'> {
  const card = rfqCardView(r);
  const orders = r.conversations.flatMap((c) => c.quotes.flatMap((q) => {
    const { id, name, names } = supplierRef(c.supplierOrg);
    return q.order ? [{ id: q.order.id, number: q.order.number, status: q.order.status, conversationId: c.id, supplier: { id, name, names } }] : [];
  }));
  const live = orders.filter((o) => o.status !== 'CANCELLED');
  return { ...card, orders, state: live.length ? (live.every((o) => o.status === 'DELIVERED') ? 'DELIVERED' : 'ORDERED') : card.closed ? 'CLOSED' : 'OPEN' };
}
const inUsd = (p: { amount: number; currency: Currency }) => convertMinor(p.amount, p.currency, 'USD');

@Injectable()
export class RfqService {
  private readonly log = new Logger('Rfq');
  constructor(
    private readonly prisma: PrismaService, private readonly redis: RedisService, private readonly chat: ChatService, private readonly views: MessageViews,
    private readonly notifications: NotificationService, private readonly translator: DealTranslator,
  ) {}

  async create(actor: OrgActor, raw: z.output<typeof rfqSchema>): Promise<RfqDetail> {
    await this.redis.limit('rfq', actor.userId, 20, 3600);
    const input = storableInput(rfqSchema, raw);
    const fields = filledFields(input.fields);
    const supplierIds = [...new Set(input.supplierOrgIds)].sort();
    const closesAt = input.closesAt ? new Date(input.closesAt) : null;
    if (closesAt && closesAt <= new Date()) throw new AppError('VALIDATION', 'The closing time must be in the future', { closesAt: 'Choose a later time' });
    if ((await this.prisma.organization.count({ where: { id: { in: supplierIds }, ...openSupplier } })) !== supplierIds.length) throw new AppError('VALIDATION', 'A company on the list is not a supplier', { supplierOrgIds: 'Choose suppliers only' });
    const product = input.productId ? await this.prisma.product.findFirst({ where: { id: input.productId, ...onSale }, select: { id: true, orgId: true } }) : null;
    if (input.productId && !product) throw new AppError('VALIDATION', 'This product is not available', { productId: 'Not available' });

    // Per supplier: a translation nobody in the thread reads would hint that someone else was asked too.
    const targets = new Map(await Promise.all(supplierIds.map(async (s) => [s, await this.translator.readers([actor.org.id, s])] as const)));
    const { id, sent, specIds } = await this.prisma.$transaction(async (tx) => {
      // One at a time per company, so a double click finds the first request and does not send a second.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`rfq|${actor.org.id}`}, 0))`;
      const recent = await tx.rfq.findMany({ where: { buyerOrgId: actor.org.id, createdById: actor.userId, title: input.title, details: input.details, createdAt: { gt: new Date(Date.now() - REPEAT_MS) } }, include: { conversations: { select: { supplierOrgId: true } } } });
      const twin = recent.find((r) => isDeepStrictEqual(r.fields, fields) && isDeepStrictEqual(r.closesAt, closesAt) && isDeepStrictEqual(r.conversations.map((c) => c.supplierOrgId).sort(), supplierIds));
      if (twin) return { id: twin.id, sent: [], specIds: [] };

      const rfq = await tx.rfq.create({ data: { number: reference('R'), buyerOrgId: actor.org.id, createdById: actor.userId, title: input.title, details: input.details, locale: input.locale, fields, closesAt } });
      const sent: Sent[] = [];
      const specIds: string[] = [];
      for (const supplierOrgId of supplierIds) {
        // A product belongs to one supplier; showing it to the others would name a competitor.
        const productId = product?.orgId === supplierOrgId ? product.id : null;
        const c = await tx.conversation.create({ data: { buyerOrgId: actor.org.id, supplierOrgId, subject: input.title, rfqId: rfq.id, productId } });
        const from = { conversationId: c.id, senderId: actor.userId, senderOrgId: actor.org.id };
        // One message: the card shows the figures and this text says the rest, so nothing arrives twice and all of it is translated and searchable.
        const { id: messageId } = await this.chat.append(tx, { ...from, clientId: `srv:rfq:${rfq.id}`, kind: 'RFQ', refId: rfq.id, text: `${input.title}\n\n${input.details}` }, targets.get(supplierOrgId));
        if (Object.keys(fields).length) specIds.push((await tx.specRevision.create({ data: { conversationId: c.id, version: 1, fields, locale: input.locale, createdById: actor.userId }, select: { id: true } })).id);
        sent.push({ conversationId: c.id, supplierOrgId, messageId });
      }
      return { id: rfq.id, sent, specIds };
    }, { timeout: 20_000, maxWait: 5_000 });

    this.translator.enqueue({ kind: 'spec', ids: specIds, actor: { userId: actor.userId, orgId: actor.org.id } });
    await Promise.all(sent.map((s) => this.deliver(actor, s, input.title)));
    return this.detail(actor, id);
  }

  /** The request is saved by now: trouble reaching one supplier's screens must not hide it or stop the rest. */
  private async deliver(actor: OrgActor, s: Sent, title: string) {
    try {
      await this.chat.announce(s.messageId);
      await this.notifications.toOrg(s.supplierOrgId, 'RFQ_RECEIVED', { from: actor.name, subject: title }, `/messages/${s.conversationId}`);
    } catch (e) { this.log.error(`delivery to conversation ${s.conversationId}: ${(e as Error).message}`); }
  }

  async list(actor: OrgActor): Promise<RfqRow[]> {
    const rows = await this.prisma.rfq.findMany({ where: { buyerOrgId: actor.org.id }, orderBy: { createdAt: 'desc' }, take: 100, include: { conversations: { orderBy: { createdAt: 'asc' }, select: { id: true, supplierOrg: { select: supplierRefSelect }, quotes: allQuotes } } } });
    return rows.map((r) => {
      const quotes = r.conversations.flatMap((c) => mainQuote(c.quotes) ?? []);
      const prices = quotes.map(supplierPrice).filter((p) => p !== null).sort((a, b) => inUsd(a) - inUsd(b));
      return { ...outcome(r), createdAt: r.createdAt.toISOString(), suppliers: r.conversations.length, quotes: quotes.length, bestTotal: prices[0] ?? null };
    });
  }

  async detail(actor: OrgActor, id: string): Promise<RfqDetail> {
    const r = await this.prisma.rfq.findFirst({
      where: { id, buyerOrgId: actor.org.id },
      include: { conversations: { orderBy: { createdAt: 'asc' }, include: {
        supplierOrg: { select: supplierRefSelect }, quotes: allQuotes,
        messages: { where: { senderOrgId: { not: actor.org.id }, kind: { not: 'SYSTEM' } }, take: 1, select: { id: true } },
      } } },
    });
    if (!r) throw notFound();
    const { names } = await this.views.people(r.conversations.flatMap((c) => c.quotes.flatMap((q) => q.revisions.map((v) => v.createdById))));
    return {
      ...outcome(r), createdAt: r.createdAt.toISOString(),
      responses: r.conversations.map((c) => {
        const { city: _, ...supplier } = supplierRef(c.supplierOrg);
        const quote = mainQuote(c.quotes);
        return { conversationId: c.id, supplier, quote: quote ? quoteView(quote, names) : null, replied: c.messages.length > 0 };
      }),
    };
  }

  async close(actor: OrgActor, id: string): Promise<RfqDetail> {
    const closed = await this.prisma.rfq.updateMany({ where: { id, buyerOrgId: actor.org.id, closedAt: null }, data: { closedAt: new Date() } });
    const detail = await this.detail(actor, id);
    if (closed.count) await Promise.all(detail.responses.map((x) => this.chat.changed(x.conversationId, [id])));
    return detail;
  }
}
