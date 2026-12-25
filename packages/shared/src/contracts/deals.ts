import { z } from 'zod';
import type { Locale } from '../locale.js';
import type { Currency } from '../money.js';
import { currencySchema, idSchema, localeSchema, minorSchema, quantitySchema, type LocalizedText } from './common.js';
import type { FileView } from './chat.js';
import type { OrderStatus } from './orders.js';
import type { WordTranslations } from '../words.js';

/*
 * Every route needs membership of the conversation's buyer or supplier company.
 * PUT  /conversations/:id/spec                 SaveSpecInput -> SpecView          409 CONFLICT if baseVersion is stale
 * GET  /conversations/:id/spec/history         -> SpecView[]
 * POST /conversations/:id/quotes               QuoteInput -> QuoteView            supplier only
 * POST /quotes/:id/revisions                   QuoteInput & { baseVersion } -> QuoteView      either side (counteroffer)
 * POST /quotes/:id/accept                      { version } -> { quote, orderId }  only the side that did not make the latest offer. The order holds what that version says, its designs included; CONFLICT when one of them is no longer approved by both
 * POST /quotes/:id/decline | /withdraw         { version } -> QuoteView
 * POST /conversations/:id/designs              NewDesignInput -> DesignView       202-style: version starts GENERATING
 * POST /designs/:id/versions                   NewDesignVersionInput -> DesignView
 * POST /design-versions/:id/approve            -> DesignView                      once per company
 * DELETE /design-versions/:id/approve          -> DesignView
 * POST /design-versions/:id/retry              -> DesignView
 * GET  /designs                                -> DesignRow[]                     all of my company's designs
 * GET  /rfqs, POST /rfqs RfqInput, GET /rfqs/:id, POST /rfqs/:id/close -> RfqRow[], RfqDetail   (buyer)
 */

/** The requirement sheet. All optional: it fills up as the two sides agree. */
export const specFieldsSchema = z.object({
  product: z.string().trim().max(200).optional(),
  quantity: quantitySchema.optional(),
  dimensions: z.string().trim().max(200).optional(),
  materials: z.string().trim().max(500).optional(),
  colors: z.string().trim().max(300).optional(),
  sizes: z.string().trim().max(300).optional(),
  logo: z.string().trim().max(500).optional(),
  packaging: z.string().trim().max(500).optional(),
  certifications: z.string().trim().max(300).optional(),
  targetPrice: z.object({ amount: minorSchema, currency: currencySchema }).optional(),
  destination: z.string().trim().max(200).optional(),
  deliverBy: z.iso.date().optional(),
  notes: z.string().trim().max(2000).optional(),
});
export type SpecFields = z.output<typeof specFieldsSchema>;
export const SPEC_TEXT_FIELDS = ['product', 'dimensions', 'materials', 'colors', 'sizes', 'logo', 'packaging', 'certifications', 'destination', 'notes'] as const;
export const SPEC_FIELDS = ['product', 'quantity', 'dimensions', 'materials', 'colors', 'sizes', 'logo', 'packaging', 'certifications', 'targetPrice', 'destination', 'deliverBy', 'notes'] as const satisfies readonly (keyof SpecFields)[];

export const saveSpecSchema = z.object({
  /** Version the editor started from; 0 when there was none. */
  baseVersion: z.int().min(0),
  fields: specFieldsSchema,
  locale: localeSchema,
  source: z.enum(['HUMAN', 'AI']).default('HUMAN'),
});
export type SaveSpecInput = z.input<typeof saveSpecSchema>;
export interface SpecView {
  id: string;
  version: number;
  fields: SpecFields;
  locale: Locale;
  translations: Partial<Record<Locale, Partial<Record<(typeof SPEC_TEXT_FIELDS)[number], string>>>>;
  source: 'HUMAN' | 'AI';
  createdBy: { id: string; name: string; orgId: string };
  createdAt: string;
}

export const INCOTERMS = ['EXW', 'FOB', 'CIF', 'DAP', 'DDP'] as const;
export const FEE_KINDS = ['MOLD', 'SAMPLE', 'PACKAGING', 'CUSTOM'] as const;
/** What the production days count from. */
export const LEAD_TIME_STARTS = ['FIRST_PAYMENT', 'SAMPLE_APPROVAL'] as const;
export type LeadTimeStart = (typeof LEAD_TIME_STARTS)[number];
export const quoteBodySchema = z.object({
  currency: currencySchema,
  items: z.array(z.object({
    description: z.string().trim().min(1).max(300), quantity: quantitySchema, unitPrice: minorSchema.min(1),
    /** Set when the line is the listed product the conversation is about; no other product is accepted. Without it the order shows only the description, no product picture. */
    productId: idSchema.optional(),
  })).min(1).max(20),
  fees: z.array(z.object({ kind: z.enum(FEE_KINDS), label: z.string().trim().max(120).default(''), amount: minorSchema })).max(10).default([]),
  shippingCost: minorSchema.default(0),
  incoterm: z.enum(INCOTERMS),
  incotermPlace: z.string().trim().max(80).optional(),
  leadTimeDays: z.int().min(1).max(365),
  leadTimeFrom: z.enum(LEAD_TIME_STARTS).default('FIRST_PAYMENT'),
  validUntil: z.iso.datetime(),
  milestones: z
    .array(z.object({ label: z.enum(['FULL', 'DEPOSIT', 'BEFORE_SHIPMENT', 'BALANCE']), percent: z.int().min(1).max(100) }))
    .min(1)
    .max(4)
    .refine((m) => m.reduce((s, x) => s + x.percent, 0) === 100, 'Payment steps must add up to 100%'),
  note: z.string().trim().max(2000).optional(),
  noteLocale: localeSchema.optional(),
  /** Design versions both companies approved that go with the order. Both sides see them on the offer. One agreed later is added on the order. */
  designVersionIds: z.array(idSchema).max(10).default([]),
});
export type QuoteBody = z.output<typeof quoteBodySchema>;
/**
 * An offer is made on one version of the details sheet (0 when there is none), and an order made from it uses exactly that version.
 * If the sheet has moved on since the person writing the offer read it, the offer stops with CONFLICT.
 */
export const quoteInputSchema = quoteBodySchema.extend({ specVersion: z.int().min(0) });
export type QuoteInput = z.input<typeof quoteInputSchema>;
export type QuoteDraft = Partial<z.input<typeof quoteBodySchema>>;
export const quoteRevisionSchema = quoteInputSchema.extend({ baseVersion: z.int().min(1) });
export const quoteDecisionSchema = z.object({ version: z.int().min(1) });
export type QuoteStatus = 'OPEN' | 'ACCEPTED' | 'DECLINED' | 'WITHDRAWN' | 'EXPIRED';
export interface QuoteRevisionView extends QuoteBody {
  id: string;
  version: number;
  /** The details sheet this offer was made on; 0 when there was none. */
  specVersion: number;
  proposedBy: 'BUYER' | 'SUPPLIER';
  createdBy: { id: string; name: string };
  /** The note, line descriptions, fee names and delivery place in other languages. */
  translations: WordTranslations;
  subtotal: number;
  total: number;
  createdAt: string;
}
export interface QuoteView {
  id: string;
  number: string;
  conversationId: string;
  status: QuoteStatus;
  /** Latest first. */
  revisions: QuoteRevisionView[];
  acceptedVersion: number | null;
  orderId: string | null;
  /** Side that can accept or counter right now; null when closed. */
  waitingFor: 'BUYER' | 'SUPPLIER' | null;
}

/** Totals are always computed here, on both client and server, never typed in. */
export function quoteTotals(q: Pick<QuoteBody, 'items' | 'fees' | 'shippingCost'>): { subtotal: number; fees: number; total: number } {
  const subtotal = q.items.reduce((s, i) => s + i.quantity * i.unitPrice, 0);
  const fees = q.fees.reduce((s, f) => s + f.amount, 0);
  return { subtotal, fees, total: subtotal + fees + q.shippingCost };
}

export const newDesignSchema = z
  .object({
    title: z.string().trim().min(1).max(120),
    instructions: z.string().trim().max(2000).default(''),
    locale: localeSchema,
    referenceFileIds: z.array(idSchema).max(4).default([]),
    /** Share a drawing or photo of your own instead of generating one. */
    uploadedFileId: idSchema.optional(),
  })
  .refine((v) => v.uploadedFileId || v.instructions.length >= 3, { path: ['instructions'], message: 'Describe the design' });
export type NewDesignInput = z.input<typeof newDesignSchema>;
export const newDesignVersionSchema = z
  .object({
    baseVersionId: idSchema,
    instructions: z.string().trim().max(2000).default(''),
    locale: localeSchema,
    referenceFileIds: z.array(idSchema).max(4).default([]),
    uploadedFileId: idSchema.optional(),
  })
  .refine((v) => v.uploadedFileId || v.instructions.length >= 3, { path: ['instructions'], message: 'Describe the change' });
export type NewDesignVersionInput = z.input<typeof newDesignVersionSchema>;

export interface DesignVersionView {
  id: string;
  designId: string;
  version: number;
  baseVersionId: string | null;
  instructions: string;
  locale: Locale;
  instructionTranslations: LocalizedText;
  status: 'GENERATING' | 'READY' | 'FAILED';
  error: string | null;
  file: FileView | null;
  source: 'AI' | 'HUMAN';
  /** Drawn from the chat without anybody asking. `createdBy` is then the person whose message set it off. */
  automatic: boolean;
  createdBy: { id: string; name: string; orgId: string };
  approvedBy: ('BUYER' | 'SUPPLIER')[];
  createdAt: string;
}
export interface DesignView {
  id: string; conversationId: string; title: string; versions: DesignVersionView[]; agreedVersionId: string | null;
  /** The agreed version already belongs to an order that was not cancelled. */
  agreedInOrder: boolean;
}
export interface DesignRow extends DesignView { otherName: string }

export const rfqSchema = z.object({
  title: z.string().trim().min(3).max(200),
  details: z.string().trim().min(10).max(4000),
  locale: localeSchema,
  fields: specFieldsSchema,
  supplierOrgIds: z.array(idSchema).min(1).max(10),
  productId: idSchema.optional(),
  closesAt: z.iso.datetime().optional(),
});
export type RfqInput = z.input<typeof rfqSchema>;
export interface RfqCardView { id: string; number: string; title: string; details: string; locale: Locale; fields: SpecFields; closesAt: string | null; closed: boolean }
/**
 * Where a request stands for the buyer. An order that was not cancelled counts before the closing date does.
 * Only the buyer gets this: a supplier must never learn that another one was chosen.
 */
export type RfqState = 'OPEN' | 'ORDERED' | 'DELIVERED' | 'CLOSED';
/** An order that came out of a request, cancelled ones included. A buyer may split a request between suppliers. */
export interface RfqOrder { id: string; number: string; status: OrderStatus; conversationId: string; supplier: { id: string; name: string; names: LocalizedText } }
export interface RfqRow extends RfqCardView { state: RfqState; orders: RfqOrder[]; createdAt: string; suppliers: number; quotes: number; bestTotal: { amount: number; currency: Currency } | null }
export interface RfqDetail extends RfqCardView {
  state: RfqState;
  orders: RfqOrder[];
  createdAt: string;
  responses: { conversationId: string; supplier: { id: string; slug: string; name: string; names: LocalizedText; country: string; verified: boolean; isDemo: boolean }; quote: QuoteView | null; replied: boolean }[];
}
