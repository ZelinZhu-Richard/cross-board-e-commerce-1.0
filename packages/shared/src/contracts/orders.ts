import { z } from 'zod';
import type { Currency } from '../money.js';
import { idSchema, quantitySchema, type LocalizedText } from './common.js';
import { addressSchema } from './auth.js';
import type { ImageView, SupplierRef, VariantView } from './catalog.js';
import type { SpecFields } from './deals.js';

/*
 * GET  /cart                 -> CartView
 * POST /cart                 CartAddInput -> CartView          adds to an existing line
 * PATCH /cart/:itemId        { quantity } -> CartView
 * DELETE /cart/:itemId       -> CartView
 * POST /checkout             CheckoutInput -> { orderIds }     one order per supplier and currency; idempotent on key
 * GET  /orders?side=buying|selling&status&page -> Page<OrderRow>
 * GET  /orders/:id           -> OrderDetail                    either company, or admin
 * POST /orders/:id/pay       { paymentId, idempotencyKey } -> OrderDetail       buyer; SIMULATED, no money moves
 * POST /orders/:id/stage     AdvanceStageInput -> OrderDetail
 * POST /orders/:id/cancel    { reason } -> OrderDetail
 * POST /orders/:id/address   { address } -> OrderDetail        buyer, before shipping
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
export interface CartGroup { supplier: SupplierRef; currency: Currency; lines: CartLine[]; subtotal: number; shipping: number; total: number }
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
/** Orders from the cart that nobody pays are cancelled after this long, so the goods can be sold again. */
export const UNPAID_HOURS = 48;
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
export const orderAddressSchema = z.object({ address: addressSchema });

export interface OrderRow {
  id: string; number: string; kind: OrderKind; status: OrderStatus; stage: OrderStage;
  buyer: { id: string; name: string; names: LocalizedText }; supplier: SupplierRef;
  title: LocalizedText; imageUrl: string | null; itemCount: number; currency: Currency; total: number; createdAt: string;
}
export interface PaymentView { id: string; sequence: number; label: string; amount: number; currency: Currency; status: 'DUE' | 'PAID' | 'REFUNDED' | 'VOID'; provider: 'SIMULATED'; paidAt: string | null }
export interface OrderDetail extends OrderRow {
  mySide: 'BUYER' | 'SUPPLIER' | 'ADMIN';
  items: { id: string; productId: string | null; productSlug: string | null; title: LocalizedText; options: VariantView['options']; imageUrl: string | null; quantity: number; unitPrice: number; lineTotal: number; reviewed: boolean }[];
  subtotal: number;
  fees: { kind: string; label: string; amount: number }[];
  shippingCost: number;
  shippingAddress: z.output<typeof addressSchema> | null;
  leadTimeDays: number | null;
  carrier: string | null;
  trackingNumber: string | null;
  /** What the person who cancelled wrote. */
  cancelReason: string | null;
  /** The platform cancelled it because nobody paid. Never taken from anything a person wrote. */
  cancelledUnpaid: boolean;
  /** An order from the cart holds stock until then. Null once it is paid, and for orders made from a quote. */
  payBy: string | null;
  events: { stage: OrderStage; note: string | null; actorName: string | null; at: string }[];
  payments: PaymentView[];
  conversationId: string | null;
  quoteNumber: string | null;
  spec: SpecFields | null;
  designImage: string | null;
  /** Stage the viewer can move to now, if any. */
  nextStage: OrderStage | null;
  canCancel: boolean;
}

export interface BuyerOverview {
  currency: Currency;
  spend30d: number;
  monthly: { month: string; spend: number }[];
  activeOrders: OrderRow[];
  openQuotes: { quoteId: string; number: string; conversationId: string; supplierName: string; total: number; currency: Currency; validUntil: string; waitingFor: 'BUYER' | 'SUPPLIER' | null }[];
  conversations: number;
  openRfqs: number;
  designs: number;
}
