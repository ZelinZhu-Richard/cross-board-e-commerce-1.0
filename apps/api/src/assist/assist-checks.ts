import { ASSIST_QUOTE_FIELDS, quoteBodySchema, SPEC_FIELDS, specFieldsSchema, type AssistQuote, type AssistResult, type Locale, type SpecFields } from '@zelo/shared';
import { z } from 'zod';
import type { AssistContext } from './assist-context.js';
import type { QuoteAnswer, SpecAnswer } from './assist-schemas.js';
import type { Said } from './figure-book.js';

/** Fields that are lists: one invented colour among three real ones is left out, not all four. */
const LISTS = new Set<keyof SpecFields>(['materials', 'colors', 'sizes', 'certifications', 'packaging']);

type SpecResult = Extract<AssistResult, { task: 'EXTRACT_SPEC' }>;
type QuoteResult = Extract<AssistResult, { task: 'DRAFT_QUOTE' }>;

const FIELD: Record<keyof SpecFields, [en: string, zh: string]> = {
  product: ['Product', '产品'], quantity: ['Quantity', '数量'], dimensions: ['Dimensions', '尺寸'], materials: ['Materials', '材质'], colors: ['Colours', '颜色'], sizes: ['Sizes', '尺码'], logo: ['Logo', '标志'],
  packaging: ['Packaging', '包装'], certifications: ['Certifications', '认证'], targetPrice: ['Target price', '目标价'], destination: ['Destination', '目的地'], deliverBy: ['Delivery date', '交货日期'], notes: ['Notes', '备注'],
};
const QUOTE = {
  currency: ['Currency', '币种'], items: ['Products', '产品明细'], quantity: ['Quantity', '数量'], unitPrice: ['Unit price', '单价'], fee: ['Fee amount', '费用金额'], shippingCost: ['Shipping cost', '运费'],
  incoterm: ['Trade term', '贸易术语'], leadTimeDays: ['Lead time', '交期'], validUntil: ['Valid until', '报价有效期'], milestones: ['Payment terms', '付款方式'],
} as const satisfies Record<string, readonly [string, string]>;
const say = ([en, zh]: readonly [string, string], locale: Locale) => (locale === 'zh' ? zh : en);
const withDetail = (label: readonly [string, string], detail: string, locale: Locale) => (detail ? `${say(label, locale)}${locale === 'zh' ? '：' : ': '}${detail}` : say(label, locale));

/** Cents from a written amount, or null when it does not come out whole. */
export function toMinor(amount: number): number | null {
  const minor = Math.round(amount * 100);
  return Math.abs(amount * 100 - minor) < 1e-6 && minor >= 0 ? minor : null;
}

/** Keep a field only if its figures were said, its evidence exists and it fits the requirement sheet. */
export function checkSpec(answer: SpecAnswer, ctx: AssistContext, locale: Locale): SpecResult {
  const fields: Record<string, unknown> = {};
  const evidence: SpecResult['evidence'] = [];
  const unclear = answer.unclear.map((u) => u.trim()).filter((u) => u && !ctx.said.hasUnknown(u, locale));
  for (const field of SPEC_FIELDS) {
    const raw = typeof answer[field] === 'string' ? answer[field].trim() : answer[field];
    if (raw === null || raw === '') continue;
    let value: unknown = raw;
    /** Messages containing the figure; null for a field in words. */
    let where: Said[] | null = null;
    if (field === 'quantity') where = ctx.said.count(answer.quantity!);
    else if (field === 'deliverBy') where = ctx.said.date(answer.deliverBy!);
    else if (field === 'targetPrice') { where = ctx.said.money(answer.targetPrice!.amount, answer.targetPrice!.currency); value = { amount: toMinor(answer.targetPrice!.amount), currency: answer.targetPrice!.currency }; }
    else if (ctx.said.hasUnknown(String(raw), locale)) where = [];
    else {
      const backed = backing(String(raw), LISTS.has(field), answer.evidence.filter((e) => e.field === field).map((e) => e.seq), ctx);
      where = [];
      if (backed) ({ value, where } = backed);
      if (backed?.left.length) unclear.push(`${withDetail(FIELD[field], backed.left.join(', '), locale)}${locale === 'zh' ? '（对话中没有提到）' : ' (not mentioned in the conversation)'}`);
      else if (backed?.unread) unclear.push(`${say(FIELD[field], locale)}${locale === 'zh' ? '：请对照原消息核对' : ': please check against the original message'}`);
    }

    const parsed = specFieldsSchema.shape[field].safeParse(value);
    const cited = [...new Set(answer.evidence.filter((e) => e.field === field && ctx.seqs.has(e.seq)).map((e) => e.seq))];
    const holding = where?.map((s) => s.seq!);
    // A figure's evidence is where the figure stands, whichever message the model named.
    const proof = holding ? (cited.filter((s) => holding.includes(s)).length ? cited.filter((s) => holding.includes(s)) : holding.slice(0, 1)) : cited;
    if (!parsed.success || !proof.length) { unclear.push(`${say(FIELD[field], locale)}${locale === 'zh' ? '：对话中没有明确说明' : ': not clearly stated in the conversation'}`); continue; }
    fields[field] = parsed.data;
    evidence.push(...proof.map((seq) => ({ field, seq })));
  }
  return { task: 'EXTRACT_SPEC', fields: fields as SpecFields, evidence, unclear };
}

/**
 * The part of a value that people really wrote, and where. A cited message needs one of its words;
 * a message the model did not name needs half of them. Null when there is nothing left.
 */
function backing(value: string, isList: boolean, cited: number[], ctx: AssistContext): { value: string; where: Said[]; left: string[]; unread: boolean } | null {
  const at = new Date();
  const find = (part: string): { seqs: number[]; unread: boolean } | null => {
    const named = [...new Set(cited)].flatMap((seq) => { const w = ctx.words.get(seq); return w ? [{ seq, share: w.backs(part) }] : []; });
    const good = named.filter((x) => x.share).map((x) => x.seq);
    if (good.length) return { seqs: good, unread: false };
    if (!named.length) return null;
    const other = [...ctx.words].find(([, w]) => (w.backs(part) ?? 0) >= 0.5);
    if (other) return { seqs: [other[0]], unread: false };
    // Written in a language we have no text in: nothing to compare, so the person has to look.
    const unread = named.filter((x) => x.share === null).map((x) => x.seq);
    return unread.length === named.length ? { seqs: unread, unread: true } : null;
  };
  const parts = isList ? value.split(/\s*[,，、;；]\s*/).filter(Boolean) : [value];
  const found = parts.map((part) => ({ part, hit: find(part) }));
  const kept = found.flatMap(({ part, hit }) => (hit ? [{ part, ...hit }] : []));
  if (!kept.length) return null;
  return {
    value: kept.length === parts.length ? value : kept.map((k) => k.part).join(/[，、；]/.test(value) ? '、' : ', '),
    where: [...new Set(kept.flatMap((k) => k.seqs))].sort((a, b) => a - b).map((seq) => ({ seq, at })),
    left: found.filter((f) => !f.hit).map((f) => f.part),
    unread: kept.some((k) => k.unread),
  };
}

/**
 * Keep only figures that were said or offered. In an item that is otherwise known, a missing quantity
 * or price is 0: the quotation form refuses to send 0, so the supplier has to type the real one.
 */
export function checkQuote(answer: QuoteAnswer, ctx: AssistContext, locale: Locale, now = new Date()): QuoteResult {
  const book = ctx.agreed;
  const shape = quoteBodySchema.shape;
  const quote: AssistQuote = {};
  const missing: string[] = [];
  const need = (label: keyof typeof QUOTE, detail = '') => missing.push(withDetail(QUOTE[label], detail, locale));

  const currency = answer.currency && book.knows(answer.currency) ? answer.currency : null;
  if (currency) quote.currency = currency; else need('currency');
  const money = (amount: number | null) => (amount !== null && currency && book.money(amount, currency).length ? toMinor(amount) : null);

  const items = answer.items.slice(0, 20).flatMap((i) => {
    const description = i.description.trim().slice(0, 300);
    if (!description || book.hasUnknown(description, locale)) return [];
    const quantity = i.quantity !== null && Number.isInteger(i.quantity) && book.count(i.quantity).length ? i.quantity : 0;
    const unitPrice = money(i.unitPrice) ?? 0;
    if (!quantity) need('quantity', description);
    if (!unitPrice) need('unitPrice', description);
    return [{ description, quantity, unitPrice }];
  });
  if (items.length) quote.items = items; else { need('items'); need('quantity'); need('unitPrice'); }

  const fees = answer.fees.slice(0, 10).flatMap((f) => {
    const label = book.hasUnknown(f.label, locale) ? '' : f.label.trim().slice(0, 120);
    const amount = money(f.amount);
    if (amount === null) { need('fee', label); return []; }
    return [{ kind: f.kind, label, amount }];
  });
  if (fees.length) quote.fees = fees;

  const incoterm = answer.incoterm && book.term(answer.incoterm) ? answer.incoterm : null;
  if (incoterm) quote.incoterm = incoterm; else need('incoterm');
  const place = answer.incotermPlace?.trim().slice(0, 80);
  if (place && incoterm && !book.hasUnknown(place, locale)) quote.incotermPlace = place;
  const shipping = money(answer.shippingCost);
  if (shipping !== null) quote.shippingCost = shipping;
  else if (answer.shippingCost !== null || ['CIF', 'DAP', 'DDP'].includes(incoterm ?? '')) need('shippingCost');

  if (answer.leadTimeDays !== null && book.days(answer.leadTimeDays).length && shape.leadTimeDays.safeParse(answer.leadTimeDays).success) quote.leadTimeDays = answer.leadTimeDays;
  else need('leadTimeDays');

  // A day stays a day: turned into a moment here, it would be the next day in China. It has passed once it is over everywhere.
  const day = z.iso.date().safeParse(answer.validUntil).data;
  if (day && book.date(day).length && new Date(`${day}T23:59:59-12:00`) > now) quote.validUntil = day;
  else need('validUntil');

  // "30% deposit, balance before shipment" states one percentage; the last one is what is left of 100.
  const unsaid = answer.milestones.filter((m) => !book.payment(m.percent).length).length;
  const steps = shape.milestones.safeParse(answer.milestones);
  if (steps.success && unsaid <= 1 && unsaid < answer.milestones.length) quote.milestones = steps.data; else need('milestones');
  const feesShort = answer.fees.length > (quote.fees?.length ?? 0);
  return { task: 'DRAFT_QUOTE', quote, missing: [...new Set(missing)], notInChat: ASSIST_QUOTE_FIELDS.filter((f) => quote[f] === undefined || (f === 'fees' && feesShort)) };
}
