import type { Capability, FEE_KINDS, INCOTERMS, OrderKind, OrderStage, QuoteBody, SpecFields } from '@zelo/shared';

/** Copy that must exist in both languages. */
export interface Bi { en: string; zh: string }

export interface PersonSeed { key: string; email: string; name: string; locale: 'en' | 'zh'; org: string | null; role: 'OWNER' | 'MANAGER' | 'AGENT' }

export interface SupplierSeed {
  status: 'VERIFIED' | 'PENDING' | 'UNVERIFIED';
  tagline: Bi; about: Bi; shipping: Bi; returns: Bi;
  founded: number; employees: number; monthlyCapacity: number; capacityUnit: string; lead: [number, number]; minOrder: number;
  capabilities: Capability[]; certifications: string[]; markets: string[]; accent: string;
  /** Photo ids. Workshop pictures are stock photos, which every `about` text says. */
  banner: string; gallery: string[]; featured: string[];
}
export interface OrgSeed { key: string; type: 'BUYER' | 'SUPPLIER'; slug: string; names: Bi; country: string; city: string; supplier?: SupplierSeed }

export interface ColorSeed extends Bi { hex: string }
export type SpecKey = 'material' | 'lining' | 'dimensions' | 'capacity' | 'closure' | 'strap' | 'brim' | 'crown' | 'fabricWeight' | 'fit' | 'collar' | 'care' | 'sole' | 'upper' | 'heel' | 'print' | 'yarn' | 'packing';

export interface ProductSeed {
  /** Same as the photo id, and the public slug. */
  id: string;
  org: string; category: string; sku: string; currency: 'USD' | 'CNY';
  /** Minor units. Null means wholesale only. */
  retail: number | null; sample: number; tiers: [minQty: number, unitPrice: number][];
  lead: [number, number]; ready?: boolean; custom?: boolean; grams: number; shipping: number;
  title: Bi; description: Bi; specs: [SpecKey, en: string, zh: string][]; tags: string[];
  colors: ColorSeed[]; sizes?: string[]; stock: number;
}

/** Days before now plus a UTC clock time, or minutes before now for the most recent things. */
export type When = [daysAgo: number, utc: string] | number;

export interface TextSeed { kind: 'text'; from: string; at: When; text: string; tr?: string; correction?: { by: string; text: string } }
export type ThreadEntry =
  | TextSeed
  | { kind: 'product'; from: string; at: When }
  | { kind: 'rfq'; from: string; at: When }
  | { kind: 'sample'; from: string; at: When; quantity: number; note: string; tr?: string }
  | { kind: 'spec'; from: string; at: When; fields: SpecFields; /** Only the text fields this version changed. */ tr?: Partial<Record<keyof SpecFields, string>> }
  | { kind: 'quote'; from: string; at: When; body: QuoteSeed }
  | { kind: 'accept'; from: string; at: When; order: string }
  | { kind: 'pay'; from: string; at: When; sequence: number }
  | { kind: 'stage'; from: string; at: When; stage: OrderStage; note?: string };

export interface QuoteSeed {
  currency: 'USD' | 'CNY'; items: QuoteBody['items']; fees?: { kind: (typeof FEE_KINDS)[number]; label: string; amount: number }[]; shippingCost?: number;
  incoterm: (typeof INCOTERMS)[number]; place: string; /** The place for a reader of the other language. */ placeTr: string; leadTimeDays: number; leadTimeFrom?: QuoteBody['leadTimeFrom']; validDays: number; milestones: QuoteBody['milestones']; note?: string; noteTr?: string;
}
export interface ConversationSeed {
  key: string; buyer: string; supplier: string; subject: string; product?: string; rfq?: string;
  /** Last message each person has seen, counted back from the end. Missing people have read everything. */
  unread?: Record<string, number>;
  entries: ThreadEntry[];
}
export interface RfqSeed { key: string; from: string; title: string; titleTr: string; details: string; locale: 'en' | 'zh'; fields: SpecFields; detailsTr: string; fieldsTr: Partial<Record<keyof SpecFields, string>>; at: When; closesInDays: number }

export interface OrderSeed {
  key: string; kind: OrderKind; by: string; supplier: string; placedAt: When;
  items: { product: string; variant?: number; quantity: number }[];
  /** Time of each stage after PLACED, in the order stageFlow() gives for this kind of order. */
  stages: When[];
  cancelled?: { at: When; reason: string; reasonTr: string };
  carrier?: string; tracking?: string; address: string;
}
export interface ReviewSeed { order: string; product: string; by: string; at: When; rating: number; body: string; tr: string }
