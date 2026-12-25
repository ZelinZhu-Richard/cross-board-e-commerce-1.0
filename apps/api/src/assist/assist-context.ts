import { Injectable } from '@nestjs/common';
import { SPEC_FIELDS, type Locale, type SpecFields } from '@zelo/shared';
import type { ConversationAccess } from '../chat/access.js';
import { PrismaService } from '../core/prisma.js';
import { asLocale, titleOf } from '../core/views.js';
import { Wording } from './assist-words.js';
import { FigureBook } from './figure-book.js';

const MESSAGES = 80;
const MAX_CHARS = 24_000;
const MAX_FACT_CHARS = 8000;
/** Room for the longest honest message; see clip. */
const MAX_MESSAGE_CHARS = 6000;

/** Data for a prompt. Escaping "<" keeps a message from closing the tag it is wrapped in, and JSON keeps one message on one line. */
export const asData = (value: unknown) => JSON.stringify(value).replaceAll('<', '\\u003c');

/**
 * Cut a text so that it takes at most `max` characters in the prompt. Escaping can make a message six
 * times longer, and one written for that ("<<<<") would push everything else out of the model's sight.
 */
export function clip(text: string, max: number): string {
  let kept = text;
  for (let size = asData(kept).length; size > max; size = asData(kept).length) kept = kept.slice(0, Math.min(kept.length - 1, Math.floor((kept.length * max) / size)));
  return kept === text ? text : `${kept} [cut]`;
}

export interface AssistContext {
  /** Tagged blocks for the prompt. */
  prompt: string;
  /** Messages the model was shown; evidence may point at these and no others. */
  seqs: Set<number>;
  /** What those messages say, with their translations: evidence for a field in words must stand in here. */
  words: Map<number, Wording>;
  /** Figures said in those messages. */
  said: FigureBook;
  /** The same, plus figures from the saved requirement sheet and open offers. Prices only ever come from messages and offers. */
  agreed: FigureBook;
  /** Everything the model was shown, wishes and list prices included: what a summary may repeat. */
  shown: FigureBook;
}

const major = (minor: number, currency: string) => `${currency} ${(minor / 100).toFixed(2)}`;
function specFacts(fields: SpecFields): Record<string, string | number> {
  return Object.fromEntries(SPEC_FIELDS.flatMap((key) => {
    const value = fields[key];
    if (value === undefined) return [];
    return [[key, typeof value === 'object' ? major(value.amount, value.currency) : typeof value === 'string' ? clip(value, key === 'notes' ? 1200 : 500) : value]];
  }));
}

@Injectable()
export class AssistContextService {
  constructor(private readonly prisma: PrismaService) {}

  async build({ conversation }: ConversationAccess): Promise<AssistContext> {
    const now = new Date();
    const [rows, c] = await Promise.all([
      this.prisma.message.findMany({ where: { conversationId: conversation.id, OR: [{ text: { not: null } }, { kind: 'RFQ' }] }, orderBy: { seq: 'desc' }, take: MESSAGES, select: { seq: true, kind: true, text: true, locale: true, senderOrgId: true, createdAt: true, translations: { where: { text: { not: null } }, select: { text: true, correctedText: true } } } }),
      this.prisma.conversation.findUniqueOrThrow({
        where: { id: conversation.id },
        include: {
          rfq: true, specs: { orderBy: { version: 'desc' }, take: 1 }, product: { include: { translations: true, priceTiers: { orderBy: { minQty: 'asc' } } } },
          quotes: { where: { status: 'OPEN' }, orderBy: { createdAt: 'desc' }, take: 5, include: { revisions: { orderBy: { version: 'desc' }, take: 1 } } },
        },
      }),
    ]);
    const sideOf = (orgId: string | null) => (orgId === conversation.buyerOrgId ? 'BUYER' : 'SUPPLIER');
    const spec = c.specs[0] ? (c.specs[0].fields as SpecFields) : null;
    const offers = c.quotes.flatMap((q) => q.revisions).filter((r) => r.validUntil > now);

    const said = new FigureBook();
    const agreed = new FigureBook();
    const shown = new FigureBook();
    const record = { seq: null, at: now };
    const facts = [
      ...(spec ? [{ requirement_sheet: specFacts(spec) }] : []),
      ...(c.product ? [{
        product_page: {
          title: titleOf(c.product.translations), minimum_order: c.product.moq, lead_time_days: [c.product.leadTimeMinDays, c.product.leadTimeMaxDays],
          list_prices_not_agreed: c.product.priceTiers.map((t) => ({ from_quantity: t.minQty, unit_price: major(t.unitPrice, c.product!.currency) })),
        },
      }] : []),
      ...offers.map((r) => {
        const items = r.items as unknown as { description: string; quantity: number; unitPrice: number }[];
        const fees = r.fees as unknown as { kind: string; label: string; amount: number }[];
        return {
          open_offer: {
            from: sideOf(r.proposedByOrgId), items: items.map((i) => ({ description: clip(i.description, 300), quantity: i.quantity, unit_price: major(i.unitPrice, r.currency) })), fees: fees.map((f) => ({ kind: f.kind, label: clip(f.label, 150), amount: major(f.amount, r.currency) })),
            shipping: major(r.shippingCost, r.currency), incoterm: r.incoterm, place: r.incotermPlace, lead_time_days: r.leadTimeDays, payment: r.milestones, valid_until: r.validUntil.toISOString().slice(0, 10), total: major(r.total, r.currency),
          },
        };
      }),
    ].map(asData);
    shown.add(facts.join('\n'), null, record);
    if (c.product) for (const days of [c.product.leadTimeMinDays, c.product.leadTimeMaxDays]) shown.addKey(`measure:day:${days}`, record);
    // The longest goes first, so that one swollen record cannot crowd out the others.
    while (facts.join('\n').length > MAX_FACT_CHARS) facts.splice(facts.reduce((longest, f, i) => (f.length > facts[longest]!.length ? i : longest), 0), 1);

    if (spec) {
      // The buyer's target price is a wish, not an agreement, so no money from the sheet counts as agreed.
      const { targetPrice: _, quantity, ...words } = spec;
      if (quantity) agreed.addKey(`number:${quantity}`, record);
      for (const value of Object.values(words)) if (value) { agreed.add(value, asLocale(c.specs[0]!.locale), record, true); shown.add(value, asLocale(c.specs[0]!.locale), record); }
    }
    for (const r of offers) {
      const amounts = [...(r.items as unknown as { unitPrice: number }[]).map((i) => i.unitPrice), ...(r.fees as unknown as { amount: number }[]).map((f) => f.amount), r.shippingCost];
      for (const amount of amounts) agreed.addKey(`money:${r.currency}:${amount / 100}`, record);
      for (const i of r.items as unknown as { quantity: number }[]) agreed.addKey(`number:${i.quantity}`, record);
      for (const m of r.milestones as unknown as { percent: number }[]) for (const key of [`percent:${m.percent}`, `payment:${m.percent}`]) for (const book of [agreed, shown]) book.addKey(key, record);
      for (const key of [`measure:day:${r.leadTimeDays}`, `term:${r.incoterm}`]) for (const book of [agreed, shown]) book.addKey(key, record);
    }

    const lines: string[] = [];
    const seqs = new Set<number>();
    const words = new Map<number, Wording>();
    let room = MAX_CHARS - facts.join('\n').length;
    for (const m of rows) {
      // A request for quotation: what the buyer wrote, then the form part.
      const text = m.kind === 'RFQ' && c.rfq ? [m.text ?? c.rfq.title, ...Object.entries(specFacts(c.rfq.fields as SpecFields)).map(([k, v]) => `${k}: ${v}`)].join('\n') : m.text;
      if (!text) continue;
      const line = asData({ seq: m.seq, date: m.createdAt.toISOString().slice(0, 10), side: sideOf(m.senderOrgId), text: clip(text, MAX_MESSAGE_CHARS) });
      // Stop at the first that does not fit: a gap in the middle would change what the rest means.
      if (line.length > room) break;
      room -= line.length + 1;
      lines.unshift(line);
      seqs.add(m.seq);
      words.set(m.seq, new Wording(text, ...m.translations.map((x) => x.correctedText ?? x.text ?? '')));
      const locale: Locale | null = asLocale(m.kind === 'RFQ' ? (c.rfq?.locale ?? null) : m.locale);
      const where = { seq: m.seq, at: m.createdAt };
      said.add(text, locale, where);
      agreed.add(text, locale, where, m.kind === 'RFQ');
      shown.add(text, locale, where);
      shown.addKey(`date:${m.createdAt.toISOString().slice(0, 10)}`, where);
    }
    const prompt = [`<deal_facts>\n${facts.join('\n')}\n</deal_facts>`, `<conversation>\n${lines.join('\n')}\n</conversation>`].join('\n\n');
    return { prompt, seqs, words, said, agreed, shown };
  }
}
