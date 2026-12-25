import { z } from 'zod';
import type { Locale } from '../locale.js';
import type { Currency } from '../money.js';
import { currencySchema, idSchema, localeSchema, localizedTextSchema, minorSchema, quantitySchema, type LocalizedText, type Page } from './common.js';

/*
 * Public
 * GET  /categories                     -> CategoryNode[]
 * GET  /home                           -> HomeFeed
 * GET  /products?ProductQuery          -> ProductSearchResult
 * GET  /products/compare?ids=a,b,c     -> ProductDetail[]          (max 4)
 * GET  /products/:slug                 -> ProductDetail            (records a recent view when signed in)
 * GET  /products/:slug/similar         -> ProductCard[]
 * GET  /products/:slug/reviews?page    -> Page<ReviewView>
 * GET  /suppliers?SupplierQuery        -> Page<SupplierCard>
 * GET  /suppliers/:slug                -> Storefront
 * POST /search/interpret               InterpretInput -> InterpretResult   (AI; falls back to keywords)
 * Signed in
 * GET  /saved                          -> { products: ProductCard[]; suppliers: SupplierCard[] }
 * PUT|DELETE /saved/products/:id       -> {ok}
 * PUT|DELETE /saved/suppliers/:orgId   -> {ok}
 * GET  /recent                         -> ProductCard[]
 * POST /products/:id/reviews           ReviewInput -> ReviewView   (delivered order required)
 * Supplier
 * GET  /manage/products?status&q&page  -> Page<ManagedProductRow>
 * GET  /manage/products/:id            -> ManagedProduct
 * POST /manage/products                ProductInput -> ManagedProduct
 * PUT  /manage/products/:id            ProductInput -> ManagedProduct
 * POST /manage/products/:id/status     { status: 'DRAFT'|'PUBLISHED'|'ARCHIVED' } -> ManagedProduct
 * PATCH /manage/variants/:id           { stock, stockBefore } -> {ok}      409 CONFLICT if the stock is no longer stockBefore
 * POST /manage/products/assist         ListingAssistInput -> ListingAssistResult  (AI draft only, never saves)
 * GET  /manage/storefront              -> StorefrontInput & { status, statusNote }
 * PUT  /manage/storefront              StorefrontInput -> same
 * POST /manage/verification            { licenseNumber } -> {status}
 * GET  /manage/overview                -> SupplierOverview
 * POST /files?purpose=PRODUCT|STOREFRONT  multipart "file" -> UploadedFile
 */

export interface CategoryNode {
  id: string;
  slug: string;
  names: LocalizedText;
  imageUrl: string | null;
  productCount: number;
  children: CategoryNode[];
}

export const CAPABILITIES = ['OEM', 'ODM', 'SAMPLES', 'LOGO', 'PACKAGING', 'SMALL_BATCH'] as const;
export type Capability = (typeof CAPABILITIES)[number];

export const PRODUCT_SORTS = ['relevance', 'newest', 'price_asc', 'price_desc', 'rating', 'moq_asc'] as const;
/** Query strings arrive as text, so numbers and flags are coerced. */
const flag = z.enum(['true', 'false']).transform((v) => v === 'true');
export const productQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  category: z.string().max(80).optional(),
  /** Only this company's products, by storefront slug. */
  supplier: z.string().max(120).optional(),
  /** retail: can be bought singly. wholesale: has price tiers. custom: can be made to order. */
  mode: z.enum(['retail', 'wholesale', 'custom']).optional(),
  /** Major units in `currency`, compared after conversion to each product's currency. */
  minPrice: z.coerce.number().min(0).optional(),
  maxPrice: z.coerce.number().min(0).optional(),
  currency: currencySchema.default('USD'),
  /** Buyer needs this many: only products whose MOQ is at or below it. */
  quantity: z.coerce.number().int().min(1).optional(),
  maxLeadDays: z.coerce.number().int().min(1).optional(),
  country: z.string().length(2).optional(),
  readyToShip: flag.optional(),
  verified: flag.optional(),
  sort: z.enum(PRODUCT_SORTS).default('relevance'),
  page: z.coerce.number().int().min(1).max(500).default(1),
  pageSize: z.coerce.number().int().min(1).max(60).default(24),
});
export type ProductQuery = z.input<typeof productQuerySchema>;

/** A picture where only the picture itself is shown. One made by AI is labelled wherever it appears. */
export interface Picture { url: string; isAi: boolean }
export interface ImageView extends Picture { alt: LocalizedText; credit: string | null }

export interface SupplierRef {
  id: string;
  slug: string;
  name: string;
  names: LocalizedText;
  country: string;
  city: string | null;
  verified: boolean;
  isDemo: boolean;
}

export interface ProductCard {
  id: string;
  slug: string;
  title: LocalizedText;
  image: ImageView | null;
  categorySlug: string;
  currency: Currency;
  retailPrice: number | null;
  /** Lowest and highest wholesale tier price, null when there are no tiers. */
  tierRange: { min: number; max: number } | null;
  moq: number;
  readyToShip: boolean;
  customizable: boolean;
  leadTimeMaxDays: number;
  ratingAvg: number;
  ratingCount: number;
  supplier: SupplierRef;
}

export interface ProductSearchResult extends Page<ProductCard> {
  facets: { categories: { slug: string; names: LocalizedText; count: number }[]; countries: { country: string; count: number }[] };
}

export interface SpecRow { key: string; label: LocalizedText; value: LocalizedText }
export interface VariantView {
  id: string;
  sku: string;
  options: { color?: LocalizedText & { hex?: string }; size?: string };
  priceDelta: number;
  stock: number;
}
export interface ProductDetail extends ProductCard {
  description: LocalizedText;
  /** Languages whose text was machine-written and approved by the supplier. */
  aiTranslated: Locale[];
  images: ImageView[];
  variants: VariantView[];
  priceTiers: { minQty: number; unitPrice: number }[];
  samplePrice: number | null;
  leadTimeMinDays: number;
  weightGrams: number | null;
  retailShipping: number;
  specs: SpecRow[];
  tags: string[];
  categoryPath: { slug: string; names: LocalizedText }[];
  saved: boolean;
  supplierCard: SupplierCard;
  isDemo: boolean;
}

export interface SupplierCard extends SupplierRef {
  tagline: LocalizedText;
  logoUrl: string | null;
  bannerUrl: string | null;
  /** The storefront pictures (logo, banner, workshop) that AI made or changed. Each is labelled where it is shown. */
  aiImageUrls: string[];
  foundedYear: number | null;
  monthlyCapacity: number | null;
  capacityUnit: string;
  minOrderQty: number | null;
  leadTimeMinDays: number | null;
  leadTimeMaxDays: number | null;
  capabilities: Capability[];
  categories: string[];
  productCount: number;
  ratingAvg: number;
  ratingCount: number;
  /** Median minutes to first reply over the last 90 days; null without enough data. */
  responseMinutes: number | null;
  previewImages: Picture[];
}
export const supplierQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  category: z.string().max(80).optional(),
  capability: z.enum(CAPABILITIES).optional(),
  country: z.string().length(2).optional(),
  verified: flag.optional(),
  quantity: z.coerce.number().int().min(1).optional(),
  page: z.coerce.number().int().min(1).max(500).default(1),
  pageSize: z.coerce.number().int().min(1).max(60).default(20),
});
export type SupplierQuery = z.input<typeof supplierQuerySchema>;

export interface Storefront extends SupplierCard {
  about: LocalizedText;
  shippingPolicy: LocalizedText;
  returnPolicy: LocalizedText;
  employees: number | null;
  certifications: string[];
  exportMarkets: string[];
  galleryUrls: string[];
  accentColor: string;
  featured: ProductCard[];
  saved: boolean;
  isDemo: boolean;
}

export interface HomeFeed {
  categories: CategoryNode[];
  newest: ProductCard[];
  readyToShip: ProductCard[];
  customizable: ProductCard[];
  bulk: ProductCard[];
  suppliers: SupplierCard[];
  recent: ProductCard[];
  recommended: ProductCard[];
}

export const interpretSchema = z.object({ text: z.string().trim().min(2).max(400), locale: localeSchema });
export type InterpretInput = z.input<typeof interpretSchema>;
export interface InterpretResult {
  /** What to put in the marketplace URL. */
  query: ProductQuery;
  /** False when AI was unavailable and the words were used as typed. */
  usedAi: boolean;
  /** Set when the sentence asks for companies, not goods: what to put in the supplier search URL. `unmatched` are words no supplier's page mentions. */
  suppliers?: { query: SupplierQuery; unmatched?: string };
}

export interface ReviewView { id: string; author: string; rating: number; body: string; locale: Locale; translations: LocalizedText; createdAt: string }
export const reviewSchema = z.object({ orderId: idSchema, rating: z.int().min(1).max(5), body: z.string().trim().min(3).max(2000) });
export type ReviewInput = z.input<typeof reviewSchema>;

/** Uploads, and the photo library the demo data uses. The page policy (apps/web/src/proxy.ts) loads pictures from nowhere else. */
const urlSchema = z.string().max(1000).refine((v) => v.startsWith('/api/files/') || v.startsWith('https://images.unsplash.com/'), 'Must be an uploaded picture');

export const productInputSchema = z
  .object({
    categoryId: idSchema,
    sku: z.string().trim().min(1).max(60),
    title: localizedTextSchema.refine((t) => Object.values(t).some((v) => v && v.length >= 3), 'Enter a title in at least one language'),
    description: localizedTextSchema,
    aiTranslated: z.array(localeSchema).default([]),
    currency: currencySchema,
    retailPrice: minorSchema.nullable(),
    samplePrice: minorSchema.nullable(),
    moq: quantitySchema,
    priceTiers: z.array(z.object({ minQty: quantitySchema, unitPrice: minorSchema.min(1) })).max(8),
    leadTimeMinDays: z.int().min(0).max(365),
    leadTimeMaxDays: z.int().min(0).max(365),
    readyToShip: z.boolean(),
    customizable: z.boolean(),
    weightGrams: z.int().min(1).max(100_000).nullable(),
    retailShipping: minorSchema,
    specs: z.array(z.object({ key: z.string().max(40), label: localizedTextSchema, value: localizedTextSchema })).max(30),
    tags: z.array(z.string().trim().min(1).max(40)).max(20),
    images: z.array(z.object({ url: urlSchema, alt: localizedTextSchema.default({}), isAi: z.boolean().default(false), credit: z.string().max(200).nullable().default(null) })).max(12),
    variants: z
      .array(
        z.object({
          id: idSchema.optional(),
          sku: z.string().trim().min(1).max(60),
          options: z.object({
            color: z.object({ en: z.string().max(40).optional(), zh: z.string().max(40).optional(), hex: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional() }).optional(),
            size: z.string().max(20).optional(),
          }),
          priceDelta: z.int().min(-1_000_000).max(1_000_000),
          stock: z.int().min(0).max(10_000_000),
          /** Stock when the form was opened, as GET returned it. Equal to `stock` means untouched, so sales made since are kept. */
          stockBefore: z.int().min(0).max(10_000_000).optional(),
        }),
      )
      .min(1)
      .max(60),
  })
  .refine((v) => v.leadTimeMinDays <= v.leadTimeMaxDays, { path: ['leadTimeMaxDays'], message: 'Must be at least the shortest lead time' })
  .refine((v) => v.retailPrice !== null || v.priceTiers.length > 0, { path: ['retailPrice'], message: 'Set a retail price or at least one wholesale price' })
  .refine((v) => new Set(v.priceTiers.map((t) => t.minQty)).size === v.priceTiers.length, { path: ['priceTiers'], message: 'Each tier needs a different quantity' })
  .refine((v) => new Set(v.variants.map((t) => t.sku)).size === v.variants.length, { path: ['variants'], message: 'Each variant needs a different code' });
export type ProductInput = z.input<typeof productInputSchema>;
export type ProductStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED' | 'BLOCKED';
export type ManagedProduct = z.output<typeof productInputSchema> & { id: string; slug: string; status: ProductStatus; updatedAt: string;
  /** What the administrator wrote when taking the product down. */
  blockReason: string | null };
export interface ManagedProductRow {
  id: string; slug: string; sku: string; title: LocalizedText; image: Picture | null; status: ProductStatus;
  currency: Currency; retailPrice: number | null; tierRange: { min: number; max: number } | null; moq: number;
  stock: number; soldCount: number; updatedAt: string;
}
export const productStatusSchema = z.object({ status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']) });
/** `stockBefore` is the figure the person was looking at. If it has moved since, by a sale for example, the answer is CONFLICT and nothing changes. */
export const stockSchema = z.object({ stock: z.int().min(0).max(10_000_000), stockBefore: z.int().min(0).max(10_000_000) });

export const listingAssistSchema = z.object({
  /** Whatever the supplier typed, in any language. */
  notes: z.string().trim().min(10).max(4000),
  categoryId: idSchema.optional(),
  title: localizedTextSchema.optional(),
  description: localizedTextSchema.optional(),
});
export type ListingAssistInput = z.input<typeof listingAssistSchema>;
export interface ListingAssistResult { title: LocalizedText; description: LocalizedText; tags: string[]; specs: SpecRow[]; warnings: string[] }

export const storefrontInputSchema = z.object({
  names: localizedTextSchema,
  city: z.string().trim().max(80).nullable(),
  country: z.string().length(2),
  tagline: localizedTextSchema,
  about: localizedTextSchema,
  shippingPolicy: localizedTextSchema,
  returnPolicy: localizedTextSchema,
  foundedYear: z.int().min(1850).max(2100).nullable(),
  employees: z.int().min(1).max(1_000_000).nullable(),
  monthlyCapacity: z.int().min(1).max(100_000_000).nullable(),
  leadTimeMinDays: z.int().min(0).max(365).nullable(),
  leadTimeMaxDays: z.int().min(0).max(365).nullable(),
  minOrderQty: quantitySchema.nullable(),
  capabilities: z.array(z.enum(CAPABILITIES)).max(6),
  certifications: z.array(z.string().trim().min(1).max(60)).max(20),
  exportMarkets: z.array(z.string().trim().min(1).max(60)).max(30),
  bannerUrl: urlSchema.nullable(),
  logoUrl: urlSchema.nullable(),
  galleryUrls: z.array(urlSchema).max(12),
  /** Which of these pictures AI made or changed, as the supplier declares. The server adds the ones it knows of. */
  aiImageUrls: z.array(urlSchema).max(20).default([]),
  accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  featuredProductIds: z.array(idSchema).max(8),
});
export type StorefrontInput = z.input<typeof storefrontInputSchema>;
export type VerificationStatus = 'UNVERIFIED' | 'PENDING' | 'VERIFIED' | 'REJECTED';
export interface ManagedStorefront extends z.output<typeof storefrontInputSchema> { status: VerificationStatus; statusNote: string | null; slug: string;
  /** The number sent for the check. Only owners and managers get it. */
  licenseNumber: string | null }
export const verificationSchema = z.object({ licenseNumber: z.string().trim().min(5).max(60) });

export interface SupplierOverview {
  currency: Currency;
  /** Paid amounts, converted to `currency` at reference rates. */
  revenue30d: number;
  revenuePrev30d: number;
  daily: { date: string; revenue: number; orders: number }[];
  openOrders: number;
  waitingReply: number;
  openQuotes: number;
  lowStock: { variantId: string; productId: string; title: LocalizedText; sku: string; stock: number }[];
  topProducts: { productId: string; title: LocalizedText; image: Picture | null; units: number; revenue: number }[];
  responseMinutes: number | null;
}

export interface UploadedFile { id: string; url: string; name: string; mime: string; size: number; width: number | null; height: number | null }
