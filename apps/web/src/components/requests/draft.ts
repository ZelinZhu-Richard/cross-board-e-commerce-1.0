import { detectLocale, rfqSchema, type Currency, type ImageView, type Locale, type LocalizedText, type RfqInput, type SupplierRef } from '@zelo/shared';
import { adoptGuestDraft, dropDraft, readDraft, writeDraft } from '@/lib/drafts';
import { toCount, toMinor } from '@/lib/parse';

/** The sheet of optional details, in the order a factory reads them. Lengths follow the contract. */
export const DETAIL_FIELDS = { materials: 500, colors: 300, sizes: 300, dimensions: 200, logo: 500, packaging: 500, certifications: 300, destination: 200 } as const;
export type DetailField = keyof typeof DETAIL_FIELDS;
export const DETAIL_KEYS = Object.keys(DETAIL_FIELDS) as DetailField[];
export const MAX_SUPPLIERS = 10;

export type PickedSupplier = Pick<SupplierRef, 'id' | 'slug' | 'name' | 'names'> & { minOrderQty: number | null };
export interface PickedProduct { id: string; slug: string; title: LocalizedText; image: Pick<ImageView, 'url' | 'isAi'> | null; moq: number; supplierId: string }

/** Everything as typed, so nothing a person wrote is lost to a parse. */
export interface RfqDraft extends Record<DetailField, string> {
  title: string; details: string; quantity: string; deliverBy: string; price: string; currency: Currency; closesOn: string;
  category: string; capability: string;
  product: PickedProduct | null;
  suppliers: PickedSupplier[];
}
const TEXT_KEYS = ['title', 'details', 'quantity', 'deliverBy', 'price', 'closesOn', 'category', 'capability', ...DETAIL_KEYS] as const;

export const emptyDraft = (currency: Currency): RfqDraft => ({ ...(Object.fromEntries(TEXT_KEYS.map((k) => [k, ''])) as Record<(typeof TEXT_KEYS)[number], string>), currency, product: null, suppliers: [] });

/** A few words name the thing; a longer search is already a description. */
export function placeQuery(q: string): { title: string; details: string } {
  const text = q.trim();
  return [...text].length <= 60 ? { title: text, details: '' } : { title: '', details: text.slice(0, 4000) };
}

export type RfqField = 'title' | 'details' | 'quantity' | 'targetPrice' | 'deliverBy' | 'closesAt' | 'supplierOrgIds' | 'productId' | DetailField;
/** "fields.targetPrice.amount" and "supplierOrgIds.2" both belong to one control on the page. */
export function fieldOf(path: string): RfqField { return path.replace(/^fields\./, '').split('.')[0] as RfqField; }

/** What will be sent, or every field that needs another look. `today` is yyyy-mm-dd where the reader is. */
export function toRfqInput(d: RfqDraft, reader: Locale, today: string, endOfDay: (day: string) => string): { input: RfqInput } | { wrong: RfqField[] } {
  const wrong = new Set<RfqField>();
  const quantity = toCount(d.quantity);
  if (!quantity) wrong.add('quantity');
  const amount = d.price.trim() ? toMinor(d.price) : undefined;
  if (amount === null || amount === 0) wrong.add('targetPrice');
  if (d.deliverBy && d.deliverBy < today) wrong.add('deliverBy');
  if (d.closesOn && d.closesOn < today) wrong.add('closesAt');
  const input: RfqInput = {
    title: d.title.trim(), details: d.details.trim(),
    // The language it is written in, not the language of the page it was written on.
    locale: detectLocale(`${d.title}\n${d.details}`) ?? reader,
    fields: {
      product: d.title.trim() || undefined, quantity: quantity ?? undefined, deliverBy: d.deliverBy || undefined,
      targetPrice: amount ? { amount, currency: d.currency } : undefined,
      ...Object.fromEntries(DETAIL_KEYS.flatMap((k) => (d[k].trim() ? [[k, d[k].trim()]] : []))),
    },
    supplierOrgIds: d.suppliers.map((s) => s.id),
    // Only its own supplier is shown the product, so without that supplier it says nothing.
    productId: d.product && d.suppliers.some((s) => s.id === d.product!.supplierId) ? d.product.id : undefined,
    closesAt: d.closesOn ? endOfDay(d.closesOn) : undefined,
  };
  const checked = rfqSchema.safeParse(input);
  if (!checked.success) for (const i of checked.error.issues) wrong.add(fieldOf(i.path.join('.')));
  return wrong.size ? { wrong: [...wrong] } : { input };
}

/* Kept in this tab only and for this person only, so a failed send or a trip to the sign-in page costs nobody their words. */
const KEY = 'rfq-draft';
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

/** `origin` is the query string the page was opened with. A page opened for something else starts fresh. */
export function parseDraft(raw: string | null, origin: string, blank: RfqDraft): RfqDraft | null {
  try {
    const saved: unknown = JSON.parse(raw ?? 'null');
    if (!isObject(saved) || !isObject(saved.draft) || (origin !== '' && saved.origin !== origin)) return null;
    const d = saved.draft;
    if (!TEXT_KEYS.every((k) => typeof d[k] === 'string') || !Array.isArray(d.suppliers) || !d.suppliers.every((s) => isObject(s) && typeof s.id === 'string' && typeof s.name === 'string')) return null;
    return { ...blank, ...(d as unknown as RfqDraft) };
  } catch { return null; }
}
/** `userId` is null for a visitor, whose words follow them through the sign-in page. */
export function loadDraft(userId: string | null, origin: string, blank: RfqDraft): RfqDraft | null {
  if (userId) adoptGuestDraft(userId, KEY);
  return parseDraft(readDraft(userId, KEY), origin, blank);
}
export const keepDraft = (userId: string | null, origin: string, draft: RfqDraft) => writeDraft(userId, KEY, JSON.stringify({ origin, draft }));
export const forgetDraft = (userId: string | null) => dropDraft(userId, KEY);
