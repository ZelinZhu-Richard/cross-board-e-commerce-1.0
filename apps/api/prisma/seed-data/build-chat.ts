import { isDeepStrictEqual } from 'node:util';
import {
  detectLocale, extractFigures, inTwoLanguages, quoteBodySchema, quoteTotals, SPEC_FIELDS, SPEC_TEXT_FIELDS, specFieldsSchema, splitByPercent, STAGE_ACTOR, type Locale, type MessageKind, type OrderStage, type SpecFields, type SystemEvent, type WordTranslations,
} from '@zelo/shared';
import type { Prisma } from '../../src/generated/prisma/client.js';
import { stageFlow } from '../../src/orders/stages.js';
import { imageUrl, productTitle } from './build-catalog.js';
import { shippingAddress, statusAt, type OrderRows } from './build-orders.js';
import { OTHER_CONVERSATIONS, SNEAKER_RFQ } from './conversations-other.js';
import { TOTE } from './conversation-tote.js';
import { daysFrom, id, json, membersOf, other, person, stableReference, type Clock, type Problems } from './kit.js';
import type { ConversationSeed, QuoteSeed, RfqSeed, When } from './types.js';

export const CONVERSATIONS: ConversationSeed[] = [TOTE, ...OTHER_CONVERSATIONS];
export const RFQS: RfqSeed[] = [SNEAKER_RFQ];

export interface ConversationRows {
  conversation: Prisma.ConversationCreateManyInput;
  messages: Prisma.MessageCreateManyInput[];
  translations: Prisma.MessageTranslationCreateManyInput[];
  reads: Prisma.ReadStateCreateManyInput[];
  specs: Prisma.SpecRevisionCreateManyInput[];
  quotes: Prisma.QuoteCreateManyInput[];
  revisions: Prisma.QuoteRevisionCreateManyInput[];
  notifications: Prisma.NotificationCreateManyInput[];
  orders: OrderRows[];
}
type Person = ReturnType<typeof person>;
type SpecTexts = Partial<Record<keyof SpecFields, string>>;
type SpecTranslations = Partial<Record<Locale, SpecTexts>>;
interface Line { kind: MessageKind; at: Date; key: string; from?: Person; orgId?: string; text?: string; tr?: string; refId?: string; payload?: object; correction?: { by: string; text: string } }

/** Replays one conversation the way ChatService, SpecService, QuoteService and OrdersService would have written it. */
class Thread {
  readonly rows: ConversationRows;
  private readonly cid: string;
  private readonly members: Person[];
  private readonly buyer: Person;
  private readonly supplier: Person;
  private spec: { version: number; fields: SpecFields; translations: SpecTranslations } | null = null;

  constructor(private readonly c: ConversationSeed, private readonly at: Clock, private readonly problems: Problems) {
    this.cid = id('conversation', c.key);
    this.buyer = person(c.buyer);
    this.supplier = person(c.supplier);
    this.members = [...membersOf(this.buyer.org!), ...membersOf(this.supplier.org!)];
    const started = at(c.entries[0]!.at);
    this.rows = {
      conversation: {
        id: this.cid, buyerOrgId: this.buyer.orgId, supplierOrgId: this.supplier.orgId, subject: c.subject, productId: c.product ? id('product', c.product) : null, rfqId: c.rfq ? id('rfq', c.rfq) : null,
        isDemo: true, createdAt: started, lastSeq: 0, lastMessageAt: started,
      },
      messages: [], translations: [], reads: [], specs: [], quotes: [], revisions: [], notifications: [], orders: [],
    };
    for (const entry of c.entries) this.play(entry);
    this.readAndNotify();
  }

  /** True when someone in the thread reads the other language, which is when live messages get translated. */
  private readsOther(from: Locale) { return this.members.some((m) => m.locale === other(from)); }

  private say(l: Line) {
    const { conversation: c, messages, translations } = this.rows;
    const seq = messages.length + 1;
    const where = `${this.c.key} #${seq}`;
    const messageId = id('message', this.c.key, seq);
    const locale = l.text ? detectLocale(l.text) : null;
    const before = messages.at(-1)?.createdAt as Date | undefined;
    this.problems.expect(!before || l.at >= before, where, 'is older than the message before it');
    messages.push({
      id: messageId, conversationId: this.cid, seq, clientId: l.key, kind: l.kind, senderId: l.from?.id ?? null, senderOrgId: l.from?.orgId ?? l.orgId ?? null, text: l.text ?? null, locale,
      figures: l.text && locale ? json(extractFigures(l.text, locale)) : [], refId: l.refId ?? null, payload: json(l.payload ?? {}), createdAt: l.at,
    });
    c.lastSeq = seq;
    c.lastMessageAt = l.at;
    if (!l.text) return;
    if (l.from) this.problems.expect(locale === l.from.locale, where, `is not in ${l.from.name}'s language`);
    if (!locale || !this.readsOther(locale)) return this.problems.expect(!l.tr, where, 'has a translation nobody reads');
    if (!l.tr) return this.problems.add(where, 'needs a translation');
    this.problems.translation(where, l.text, locale, l.tr);
    if (l.correction) this.problems.translation(`${where} correction`, l.text, locale, l.correction.text);
    // A machine translation takes a few seconds.
    const done = new Date(l.at.getTime() + 3000);
    translations.push({
      id: id('translation', this.c.key, seq), messageId, locale: other(locale), status: 'DONE', text: l.tr, correctedText: l.correction?.text ?? null, correctedBy: l.correction ? person(l.correction.by).id : null, model: 'demo', attempts: 1,
      createdAt: l.at, updatedAt: done,
    });
  }
  private system(at: Date, key: string, orgId: string, event: SystemEvent, params: Record<string, string | number>) {
    this.say({ kind: 'SYSTEM', at, key: `srv:${key}`, orgId, payload: { event, params } });
  }

  private play(e: ConversationSeed['entries'][number]) {
    const at = this.at(e.at);
    const from = person(e.from);
    const typed = `demo-${this.c.key}-${String(this.rows.messages.length + 1).padStart(4, '0')}`;
    this.problems.expect(from.org === this.buyer.org || from.org === this.supplier.org, this.c.key, `${e.from} is not in this conversation`);
    switch (e.kind) {
      case 'text': return this.say({ kind: 'TEXT', at, key: typed, from, text: e.text, tr: e.tr, correction: e.correction });
      case 'product': return this.say({ kind: 'PRODUCT', at, key: `srv:product:${id('product', this.c.product!)}`, from, refId: id('product', this.c.product!) });
      case 'sample': return this.say({ kind: 'SAMPLE_REQUEST', at, key: typed, from, text: e.note, tr: e.tr, refId: id('product', this.c.product!), payload: { quantity: e.quantity, note: e.note, title: productTitle(this.c.product!) } });
      case 'rfq': return this.rfq(from, at);
      case 'spec': {
        const { specId, changed } = this.saveSpec(from, at, e.fields, e.tr ?? {});
        return this.say({ kind: 'SPEC', at, key: `srv:spec:${specId}`, from, refId: specId, payload: { changed } });
      }
      case 'quote': return this.quote(from, at, e.body);
      case 'accept': return this.accept(from, at, e.order);
      case 'pay': return this.pay(from, at, e.sequence);
      case 'stage': return this.stage(from, at, e.stage, e.note);
    }
  }

  /** A request arrives as its card with the whole text, and the first version of the spec sheet. */
  private rfq(from: Person, at: Date) {
    const r = RFQS.find((x) => x.key === this.c.rfq)!;
    const rfqId = id('rfq', r.key);
    const translated = this.readsOther(r.locale);
    this.say({ kind: 'RFQ', at, key: `srv:rfq:${rfqId}`, from, refId: rfqId, text: `${r.title}\n\n${r.details}`, tr: translated ? `${r.titleTr}\n\n${r.detailsTr}` : undefined });
    this.saveSpec(from, at, r.fields, translated ? r.fieldsTr : {});
  }

  private saveSpec(from: Person, at: Date, fields: SpecFields, tr: SpecTexts) {
    const before = this.spec;
    const version = (before?.version ?? 0) + 1;
    const where = `${this.c.key} spec v${version}`;
    const parsed = specFieldsSchema.safeParse(fields);
    if (!parsed.success) this.problems.add(where, parsed.error.message);
    const changed = SPEC_FIELDS.filter((f) => !isDeepStrictEqual(before?.fields[f], fields[f]));
    // Fields that did not change keep their translation; changed ones are translated again, field by field.
    const translations: SpecTranslations = Object.fromEntries(Object.entries(before?.translations ?? {}).map(([l, v]) => [l, Object.fromEntries(Object.entries(v).filter(([f]) => !changed.includes(f as keyof SpecFields)))]));
    for (const f of SPEC_TEXT_FIELDS) {
      const value = fields[f];
      const locale = value && changed.includes(f) ? detectLocale(value) : null;
      if (!value || !locale || !this.readsOther(locale)) { this.problems.expect(!tr[f], where, `${f} needs no translation`); continue; }
      const translated = tr[f];
      if (!translated) { this.problems.add(where, `${f} needs a translation`); continue; }
      this.problems.translation(`${where} ${f}`, value, locale, translated);
      translations[other(locale)] = { ...translations[other(locale)], [f]: translated };
    }
    const specId = id('spec', this.c.key, version);
    this.rows.specs.push({ id: specId, conversationId: this.cid, version, fields: json(fields), translations: json(translations), locale: from.locale, source: 'HUMAN', createdById: from.id, createdAt: at });
    this.spec = { version, fields, translations };
    return { specId, changed };
  }

  private quote(from: Person, at: Date, q: QuoteSeed) {
    const { quotes, revisions } = this.rows;
    const quoteId = id('quote', this.c.key);
    const version = revisions.length + 1;
    const where = `${this.c.key} quote v${version}`;
    const validUntil = daysFrom(at, q.validDays);
    const fees = q.fees ?? [];
    const leadTimeFrom = q.leadTimeFrom ?? 'FIRST_PAYMENT';
    // In a conversation about a product, the quote form names it on the line.
    const items = q.items.map((i) => ({ ...i, ...(this.c.product ? { productId: id('product', this.c.product) } : {}) }));
    const shippingCost = q.shippingCost ?? 0;
    const parsed = quoteBodySchema.safeParse({ currency: q.currency, items, fees, shippingCost, incoterm: q.incoterm, incotermPlace: q.place, leadTimeDays: q.leadTimeDays, leadTimeFrom, validUntil: validUntil.toISOString(), milestones: q.milestones, note: q.note });
    if (!parsed.success) this.problems.add(where, parsed.error.message);
    this.problems.expect(version > 1 || from.orgId === this.supplier.orgId, where, 'only the supplier opens a quote');
    if (q.note) {
      if (this.readsOther(from.locale) && q.noteTr) this.problems.translation(`${where} note`, q.note, from.locale, q.noteTr);
      else this.problems.add(where, 'the note needs a translation');
    }
    // Lines and fee names are written in both languages, so only the place and the note are translated.
    for (const text of [...items.map((i) => i.description), ...fees.map((f) => f.label)]) this.problems.expect(inTwoLanguages(text), where, `not in both languages: ${text}`);
    const translations: WordTranslations = {};
    const translate = (text: string, tr: string) => { const from = detectLocale(text)!; (translations[other(from)] ??= {})[text] = { text: tr, issues: null }; };
    if (this.readsOther(detectLocale(q.place)!)) translate(q.place, q.placeTr);
    if (q.note && q.noteTr) translate(q.note, q.noteTr);
    const { subtotal, total } = quoteTotals({ items: q.items, fees, shippingCost });
    revisions.push({
      id: id('revision', this.c.key, version), quoteId, version, proposedByOrgId: from.orgId, createdById: from.id, currency: q.currency, items: json(items), fees: json(fees), shippingCost, incoterm: q.incoterm, incotermPlace: q.place,
      specVersion: this.spec?.version ?? 0, leadTimeDays: q.leadTimeDays, leadTimeFrom, validUntil, milestones: json(q.milestones), note: q.note ?? null, noteLocale: q.note ? from.locale : null, translations: json(translations), subtotal, total, createdAt: at,
    });
    if (version === 1) quotes.push({ id: quoteId, number: stableReference('Q', this.c.key), conversationId: this.cid, status: 'OPEN', createdAt: at });
    Object.assign(quotes[0]!, { currentRevision: version, updatedAt: at });
    this.say({ kind: 'QUOTE', at, key: `srv:quote:${quoteId}:v${version}`, from, refId: quoteId, payload: { version } });
  }

  /** The quote closes and its order appears together, see createOrderFromQuote. */
  private accept(from: Person, at: Date, key: string) {
    const quote = this.rows.quotes[0]!;
    const offer = this.rows.revisions.at(-1)!;
    this.problems.expect(offer.proposedByOrgId !== from.orgId, this.c.key, 'a side cannot accept its own offer');
    this.problems.expect(offer.specVersion === this.spec?.version, this.c.key, 'the offer was made on another details sheet');
    this.problems.expect((offer.validUntil as Date) > at, this.c.key, 'the offer had expired');
    Object.assign(quote, { status: 'ACCEPTED', acceptedRevisionId: offer.id, acceptedById: from.id, acceptedAt: at, updatedAt: at });
    const orderId = id('order', key);
    const items = offer.items as unknown as QuoteSeed['items'];
    const milestones = offer.milestones as unknown as QuoteSeed['milestones'];
    const amounts = splitByPercent(offer.total, milestones.map((m) => m.percent));
    this.rows.orders.push({
      order: {
        id: orderId, number: stableReference('O', key), kind: 'WHOLESALE', status: 'AWAITING_PAYMENT', buyerOrgId: this.buyer.orgId, supplierOrgId: this.supplier.orgId, placedById: from.id, conversationId: this.cid, quoteId: quote.id!,
        specSnapshot: json(this.spec!.fields), currency: offer.currency, subtotal: offer.subtotal, fees: offer.fees, shippingCost: offer.shippingCost, total: offer.total, shippingAddress: shippingAddress('portland', this.problems),
        leadTimeDays: offer.leadTimeDays, isDemo: true, createdAt: at, updatedAt: at,
      },
      items: items.map((i, n) => ({
        id: id('item', key, n), orderId, productId: id('product', this.c.product!), title: json(productTitle(this.c.product!)), options: json({ description: i.description }), imageUrl: imageUrl(this.c.product!), quantity: i.quantity, unitPrice: i.unitPrice,
        lineTotal: i.quantity * i.unitPrice,
      })),
      events: [{ id: id('event', key, 'PLACED'), orderId, stage: 'PLACED', actorId: from.id, createdAt: at }],
      payments: milestones.map((m, n) => ({ id: id('payment', key, n + 1), orderId, sequence: n + 1, label: m.label, amount: amounts[n]!, currency: offer.currency, status: 'DUE' as const, provider: 'SIMULATED', createdAt: at })),
      reviews: [],
    });
    this.system(at, `quote:${quote.id}:closed`, from.orgId, 'QUOTE_ACCEPTED', { number: quote.number, version: offer.version });
    this.say({ kind: 'ORDER', at, key: `srv:order:${orderId}`, from, refId: orderId });
  }

  private pay(from: Person, at: Date, sequence: number) {
    const { order, payments } = this.rows.orders[0]!;
    const payment = payments[sequence - 1]!;
    Object.assign(payment, { status: 'PAID', paidAt: at });
    if (order.status === 'AWAITING_PAYMENT') this.reach(from, at, 'PAID');
    this.system(at, `order:${order.id}:pay:${payment.id}`, from.orgId, 'PAYMENT_MADE', { number: order.number, label: payment.label, amount: payment.amount, currency: payment.currency });
  }
  private stage(from: Person, at: Date, stage: OrderStage, note?: string) {
    const { order } = this.rows.orders[0]!;
    const side = from.orgId === this.buyer.orgId ? 'BUYER' : 'SUPPLIER';
    this.problems.expect(STAGE_ACTOR[stage] === side, this.c.key, `${stage} is the other company's step`);
    this.reach(from, at, stage, note);
    this.system(at, `order:${order.id}:stage:${stage}`, from.orgId, 'ORDER_STAGE', { number: order.number, stage });
  }
  private reach(from: Person, at: Date, stage: OrderStage, note?: string) {
    const { order, events } = this.rows.orders[0]!;
    // No design is attached to a seeded order, so the design step does not exist for it.
    const flow = stageFlow({ kind: order.kind, quoteId: order.quoteId ?? null }).filter((s) => s !== 'DESIGN_APPROVED');
    this.problems.expect(flow[events.length] === stage, this.c.key, `${stage} is not the next step`);
    events.push({ id: id('event', order.id!, stage), orderId: order.id!, stage, note: note ?? null, actorId: from.id, createdAt: at });
    Object.assign(order, { status: statusAt(stage), updatedAt: at });
  }

  private readAndNotify() {
    const { messages, reads, notifications, conversation: c, quotes } = this.rows;
    for (const m of this.members) {
      const lastReadSeq = messages.length - (this.c.unread?.[m.key] ?? 0);
      const unread = messages.slice(lastReadSeq);
      // Sending marks everything up to that message as read, so nothing unread can be your own.
      this.problems.expect(unread.every((x) => x.senderOrgId !== m.orgId && x.kind !== 'SYSTEM'), this.c.key, `unread count of ${m.key} is not possible`);
      reads.push({ conversationId: this.cid, userId: m.id, lastReadSeq });
      const last = unread.at(-1);
      if (!last) continue;
      const sender = [this.buyer, this.supplier, ...this.members].find((p) => p.id === last.senderId)!;
      const note = (type: string, params: object, createdAt: Date) => notifications.push({ id: id('notification', this.c.key, m.key, type), userId: m.id, type, params: json(params), href: `/messages/${this.cid}`, createdAt });
      note('NEW_MESSAGE', { from: sender.name, subject: c.subject }, last.createdAt as Date);
      const offer = unread.find((x) => x.kind === 'QUOTE');
      if (offer) note('QUOTE_RECEIVED', { from: sender.name, number: quotes[0]!.number, subject: c.subject }, offer.createdAt as Date);
    }
  }
}

export const buildConversations = (at: Clock, problems: Problems) => CONVERSATIONS.map((c) => new Thread(c, at, problems).rows);

export function buildRfqs(now: Date, at: (w: When) => Date): Prisma.RfqCreateManyInput[] {
  return RFQS.map((r) => ({
    id: id('rfq', r.key), number: stableReference('R', r.key), buyerOrgId: person(r.from).orgId, createdById: person(r.from).id, title: r.title, fields: json(r.fields), details: r.details, locale: r.locale,
    closesAt: daysFrom(now, r.closesInDays), createdAt: at(r.at),
  }));
}
