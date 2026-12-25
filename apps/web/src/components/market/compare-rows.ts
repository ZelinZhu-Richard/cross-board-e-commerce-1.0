import { pickText, type Locale, type LocalizedText, type ProductDetail } from '@zelo/shared';

/** One line of the comparison. `key` decides whether two products are the same here; `null` means not stated. */
export interface CompareRow { id: string; label?: LocalizedText; keys: (string | null)[] }

const FACTS: [string, (p: ProductDetail) => unknown][] = [
  ['retail', (p) => p.retailPrice && [p.currency, p.retailPrice]],
  ['shipping', (p) => p.retailPrice && [p.currency, p.retailShipping]],
  ['tiers', (p) => p.priceTiers.length > 0 && [p.currency, p.priceTiers.map((t) => [t.minQty, t.unitPrice])]],
  ['moq', (p) => p.moq],
  ['sample', (p) => p.samplePrice !== null && [p.currency, p.samplePrice]],
  ['leadTime', (p) => [p.leadTimeMinDays, p.leadTimeMaxDays]],
  ['ready', (p) => (p.readyToShip ? 'yes' : 'no')],
  ['custom', (p) => (p.customizable ? 'yes' : 'no')],
];
const LAST: [string, (p: ProductDetail) => unknown][] = [
  ['weight', (p) => p.weightGrams],
  ['rating', (p) => p.ratingCount > 0 && [p.ratingAvg.toFixed(1), p.ratingCount]],
  ['from', (p) => [p.supplier.country, p.supplier.city]],
];

/** Lines where the products differ, and lines where all of them say the same. Lines nobody filled in are left out. */
export function compareRows(products: ProductDetail[], locale: Locale): { differ: CompareRow[]; same: CompareRow[] } {
  const fact = ([id, read]: (typeof FACTS)[number]): CompareRow => ({ id, keys: products.map((p) => { const v = read(p); return v === null || v === undefined || v === false ? null : JSON.stringify(v); }) });
  const specs = new Map<string, LocalizedText>();
  for (const p of products) for (const s of p.specs) if (!specs.has(s.key)) specs.set(s.key, s.label);
  const gaps = (r: CompareRow) => r.keys.filter((k) => k === null).length;
  const rows = [
    ...FACTS.map(fact),
    ...[...specs].map(([key, label]): CompareRow => ({ id: `spec:${key}`, label, keys: products.map((p) => pickText(p.specs.find((s) => s.key === key)?.value, locale) || null) }))
      // A collar says nothing about a bag: lines most products leave empty go last.
      .sort((a, b) => gaps(a) - gaps(b)),
    ...LAST.map(fact),
  ].filter((r) => r.keys.some((k) => k !== null));
  const alike = (r: CompareRow) => new Set(r.keys).size === 1;
  return { differ: rows.filter((r) => products.length < 2 || !alike(r)), same: rows.filter((r) => products.length > 1 && alike(r)) };
}
