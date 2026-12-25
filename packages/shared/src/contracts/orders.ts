import { z } from 'zod';
import type { Currency } from '../money.js';
import type { Locale } from '../locale.js';
import { idSchema, quantitySchema, type LocalizedText } from './common.js';
import { addressSchema } from './auth.js';
import type { ImageView, Picture, SupplierRef, VariantView } from './catalog.js';
import type { LeadTimeStart, SpecFields } from './deals.js';
import type { NoteTranslation, WordTranslations } from '../words.js';

/*
 * GET  /cart                 -> CartView
 * POST /cart                 CartAddInput -> CartView          adds to an existing line
 * PATCH /cart/:itemId        { quantity } -> CartView
 * DELETE /cart/:itemId       -> CartView
 * POST /checkout             CheckoutInput -> { orderIds }     one order per supplier and currency; idempotent on key. UNPAID_LIMIT when the company left MAX_UNPAID_ORDERS cart orders unpaid in the last week
 * GET  /orders?side=buying|selling&status&page -> Page<OrderRow>
 * GET  /orders/:id           -> OrderDetail                    either company, or admin
 * POST /orders/:id/pay       { paymentId, idempotencyKey } -> OrderDetail       buyer; SIMULATED, no money moves
 * POST /orders/:id/stage     AdvanceStageInput -> OrderDetail
 * POST /orders/:id/cancel    { reason } -> OrderDetail
 * POST /orders/:id/address   { address } -> OrderDetail        buyer, before shipping
 * POST /orders/:id/designs   { versionId } -> OrderDetail      either side of an order from a quote, before the sample is made; the version must be approved by both and takes the place of an earlier version of the same design
 * POST /orders/:id/reorder   -> CartView                       retail and sample orders
 * GET  /buying/overview      -> BuyerOverview
 */

export interface CartLine {
  id: string;
  product: { id: string; slug: string; title: LocalizedText; image: ImageView | null; moq: number };
  variant: VariantView;
  quantity: number;
  isSample: boolean;
  unitPrice: number;
  lineTotal: number;
  /** RETAIL below the first tier, WHOLESALE once a tier applies. */
  priceKind: 'RETAIL' | 'WHOLESALE' | 'SAMPLE';
  issue: 'OUT_OF_STOCK' | 'BELOW_MOQ' | 'UNAVAILABLE' | null;
}
export interface CartGroup { supplier: SupplierRef; /** False once the company was suspended: it has no page to visit. */ supplierOpen: boolean; currency: Currency; lines: CartLine[]; subtotal: number; shipping: number; total: number }
export interface CartView { groups: CartGroup[]; count: number }
export const cartAddSchema = z.object({ variantId: idSchema, quantity: quantitySchema, isSample: z.boolean().default(false) });
export type CartAddInput = z.input<typeof cartAddSchema>;
export const cartUpdateSchema = z.object({ quantity: quantitySchema });

export const checkoutSchema = z.object({
  idempotencyKey: z.string().min(8).max(64),
  address: addressSchema,
  saveAddress: z.boolean().default(false),
  /** Totals the buyer saw, so a price change stops the order instead of surprising them. */
  expected: z.array(z.object({ supplierOrgId: idSchema, currency: z.string(), total: z.int() })).min(1),
});
export type CheckoutInput = z.input<typeof checkoutSchema>;

export type OrderKind = 'RETAIL' | 'SAMPLE' | 'WHOLESALE';
/**
 * An order from the cart takes its goods off sale. Unpaid, it is cancelled after this long, so they can be sold again.
 * A company that already left an order of the same supplier unpaid this week gets the short time for wholesale too, and so
 * do the orders of one large cart beyond MAX_UNPAID_ORDERS.
 * What counts for one order is its own `payBy`.
 */
export const UNPAID_HOURS: Record<OrderKind, number> = { RETAIL: 2, SAMPLE: 2, WHOLESALE: 48 };
/** Cart orders of the last seven days that a company may leave unpaid before it has to pay one to order again. */
export const MAX_UNPAID_ORDERS = 5;
export type OrderStatus = 'AWAITING_PAYMENT' | 'IN_PROGRESS' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED';
export const ORDER_STAGES = ['PLACED', 'PAID', 'DESIGN_APPROVED', 'SAMPLE_PRODUCTION', 'SAMPLE_APPROVED', 'PRODUCTION', 'INSPECTION', 'PACKING', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'REFUNDED'] as const;
export type OrderStage = (typeof ORDER_STAGES)[number];

/** The path each kind of order follows. */
export const STAGE_FLOW: Record<OrderKind, OrderStage[]> = {
  RETAIL: ['PLACED', 'PAID', 'PACKING', 'SHIPPED', 'DELIVERED'],
  SAMPLE: ['PLACED', 'PAID', 'SAMPLE_PRODUCTION', 'SHIPPED', 'DELIVERED'],
  WHOLESALE: ['PLACED', 'PAID', 'DESIGN_APPROVED', 'SAMPLE_PRODUCTION', 'SAMPLE_APPROVED', 'PRODUCTION', 'INSPECTION', 'PACKING', 'SHIPPED', 'DELIVERED'],
};
/** Who moves an order into a stage. PLACED and PAID happen by checkout and payment. */
export const STAGE_ACTOR: Partial<Record<OrderStage, 'BUYER' | 'SUPPLIER'>> = {
  DESIGN_APPROVED: 'BUYER', SAMPLE_PRODUCTION: 'SUPPLIER', SAMPLE_APPROVED: 'BUYER', PRODUCTION: 'SUPPLIER',
  INSPECTION: 'SUPPLIER', PACKING: 'SUPPLIER', SHIPPED: 'SUPPLIER', DELIVERED: 'BUYER',
};

export const advanceStageSchema = z.object({
  stage: z.enum(ORDER_STAGES),
  note: z.string().trim().max(500).optional(),
  carrier: z.string().trim().max(60).optional(),
  trackingNumber: z.string().trim().max(60).optional(),
});
export type AdvanceStageInput = z.input<typeof advanceStageSchema>;
export const paySchema = z.object({ paymentId: idSchema, idempotencyKey: z.string().min(8).max(64) });
export const cancelOrderSchema = z.object({ reason: z.string().trim().min(3).max(500) });
export const orderDesignSchema = z.object({ versionId: idSchema });
export const orderAddressSchema = z.object({ address: addressSchema });

/** The one thing that has to happen next and who does it. The server works it out; screens only show it. */
export type OrderMove =
  /** FIRST starts the order, BEFORE_SHIPPING holds up the shipment, AFTER is what is left once the goods have arrived. */
  | { kind: 'PAY'; side: 'BUYER'; payment: PaymentView; when: 'FIRST' | 'BEFORE_SHIPPING' | 'AFTER' }
  /** Ready to ship, but there is no address. */
  | { kind: 'ADDRESS'; side: 'BUYER' }
  | { kind: 'STAGE'; side: 'BUYER' | 'SUPPLIER'; stage: OrderStage }
  /** Only for administrators, who are not told whether the order has a design: its approval, or the sample. */
  | { kind: 'UNKNOWN' };

export interface OrderRow {
  id: string; number: string; kind: OrderKind; status: OrderStatus; stage: OrderStage;
  buyer: { id: string; name: string; names: LocalizedText; isDemo: boolean }; supplier: SupplierRef;
  /** The picture and its AI label as they were when the order was made. A picture found to be AI-made later is labelled here too. */
  title: LocalizedText; image: Picture | null; itemCount: number; currency: Currency; total: number; createdAt: string;
  /** Null when nothing is left to do. */
  next: OrderMove | null;
  /** Steps finished, and all steps on this order's own path. */
  steps: { done: number; total: number };
}
/** A design version both companies approved. */
export interface OrderDesign { versionId: string; title: string; version: number; image: Picture | null; /** When it was added to a finished order; null when it came with the offer. */ addedAt: string | null }
export interface PaymentView { id: string; sequence: number; label: string; amount: number; currency: Currency; status: 'DUE' | 'PAID' | 'REFUNDED' | 'VOID'; provider: 'SIMULATED'; paidAt: string | null }
export interface OrderDetail extends OrderRow {
  mySide: 'BUYER' | 'SUPPLIER' | 'ADMIN';
  items: { id: string; productId: string | null; productSlug: string | null; title: LocalizedText;
    /** What the accepted offer says the line is, in the words of its author. Null for cart orders. */
    description: string | null; options: VariantView['options']; image: Picture | null; quantity: number; unitPrice: number; lineTotal: number;
    /** Someone at the buyer's company reviewed this product for this order, which can be done once. */
    reviewed: boolean }[];
  subtotal: number;
  fees: { kind: string; label: string; amount: number }[];
  shippingCost: number;
  shippingAddress: z.output<typeof addressSchema> | null;
  leadTimeDays: number | null;
  /** What those days count from. */
  leadTimeFrom: LeadTimeStart;
  /** The rest of the accepted offer. Null for cart orders. */
  terms: { incoterm: string; place: string | null; /** Only for the two companies. */ note: string | null; /** Of the note, place, descriptions and fee names. */ translations: WordTranslations } | null;
  carrier: string | null;
  trackingNumber: string | null;
  /** What the person who cancelled wrote. The CANCELLED event has the same words with their translation. */
  cancelReason: string | null;
  /** The platform cancelled it because nobody paid. Never taken from anything a person wrote. */
  cancelledUnpaid: boolean;
  /** An order from the cart holds stock until then. Null once it is paid, for orders made from a quote, and between demo companies. */
  payBy: string | null;
  events: { stage: OrderStage; note: string | null; noteLocale: Locale | null; noteTranslations: Partial<Record<Locale, NoteTranslation>>; actorName: string | null; at: string }[];
  payments: PaymentView[];
  conversationId: string | null;
  quoteNumber: string | null;
  spec: SpecFields | null;
  designs: OrderDesign[];
  /** Approved by both in the conversation, not on the order, and still possible to add. */
  designsToAdd: OrderDesign[];
  /** Stage the viewer can move to now, if any. */
  nextStage: OrderStage | null;
  canCancel: boolean;
}

export interface BuyerOverview {
  currency: Currency;
  spend30d: number;
  monthly: { month: string; spend: number }[];
  /** The ten newest. */
  activeOrders: OrderRow[];
  /** Every order whose next step is the buyer's, however old. */
  waitingOrders: OrderRow[];
  openQuotes: { quoteId: string; number: string; conversationId: string; supplierName: string; total: number; currency: Currency; validUntil: string; waitingFor: 'BUYER' | 'SUPPLIER' | null }[];
  conversations: number;
  /** Requests that still take quotes and led to no order. */
  openRfqs: number;
  designs: number;
}
