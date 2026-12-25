import { LOCALES, pickText, type Currency, type Locale, type LocalizedText, type ManagedProduct, type ProductInput, type SpecRow } from '@zelo/shared';
import { fromMinor, toCount, toMinor } from '@/lib/parse';

export type Both = Record<Locale, string>;
export interface PhotoRow { key: string; url: string; alt: Both; isAi: boolean; aiFixed: boolean; credit: string }
export interface SpecLine { key: string; name: string; label: Both; value: Both }
export interface TierRow { key: string; minQty: string; price: string }
export interface ColorRow { key: string; en: string; zh: string; hex: string }
export interface VariantRow { key: string; id?: string; colorKey: string | null; size: string; sku: string; delta: string; stock: string; stockBefore?: number }
/** Everything as it is typed. Only `toInput` turns it into numbers. */
export interface ProductForm {
  categoryId: string; sku: string; title: Both; description: Both; aiTranslated: Locale[]; currency: Currency;
  retailPrice: string; samplePrice: string; moq: string; tiers: TierRow[]; leadMin: string; leadMax: string;
  readyToShip: boolean; customizable: boolean; weight: string; shipping: string;
  specs: SpecLine[]; tags: string[]; photos: PhotoRow[]; colors: ColorRow[]; variants: VariantRow[];
  /** Sizes for the grid, as typed. Kept in step with the lines, so a size nobody turned into a line is noticed. */
  sizes: string;
}
export type Problem =
  | 'check' | 'photoNeeded' | 'photoBad' | 'titleNeeded' | 'descriptionNeeded' | 'categoryNeeded' | 'codeNeeded' | 'codeTaken' | 'codeTwice' | 'priceNeeded' | 'priceBad' | 'priceZero' | 'quantityBad' | 'tierLow' | 'tierTwice'
  | 'daysBad' | 'daysOrder' | 'weightBad' | 'stockBad' | 'deltaBad' | 'deltaLow' | 'colorName' | 'colorUnused' | 'sizeUnused' | 'variantTwice' | 'variantNeeded' | 'specName' | 'specValue' | 'characters';
export type Problems = Partial<Record<string, Problem>>;

export const MAX_VARIANTS = 60;
export const MAX_PHOTOS = 12;
export const MAX_TIERS = 8;
export const MAX_SPECS = 30;
export const MAX_TAGS = 20;
const MAX_MONEY = 2_000_000_000;

// Kept drafts bring their keys back after a reload, so keys from two page loads must not meet.
const load = Math.random().toString(36).slice(2, 8);
let last = 0;
export const rowKey = () => `${load}${++last}`;
export const both = (t?: LocalizedText | null): Both => ({ en: t?.en ?? '', zh: t?.zh ?? '' });
const text = (b: Both): LocalizedText => Object.fromEntries(LOCALES.map((l) => [l, b[l].trim()] as const).filter(([, v]) => v));
const has = (b: Both) => LOCALES.some((l) => b[l].trim());

export function blankForm(currency: Currency): ProductForm {
  return {
    categoryId: '', sku: '', title: both(), description: both(), aiTranslated: [], currency, retailPrice: '', samplePrice: '', moq: '1', tiers: [], leadMin: '7', leadMax: '30', readyToShip: false, customizable: false, weight: '', shipping: '0',
    specs: [], tags: [], photos: [], colors: [], variants: [{ key: rowKey(), colorKey: null, size: '', sku: '', delta: '', stock: '0' }], sizes: '',
  };
}
export const sizesOf = (variants: VariantRow[]) => [...new Set(variants.map((v) => v.size.trim()).filter(Boolean))];

export function fromProduct(p: ManagedProduct): ProductForm {
  const colors: ColorRow[] = [];
  // Each color is edited once, so variants that share its names and shade point at one row.
  const colorKey = (c: ManagedProduct['variants'][number]['options']['color']) => {
    if (!c) return null;
    const row = { en: c.en ?? '', zh: c.zh ?? '', hex: c.hex ?? '' };
    const same = colors.find((x) => x.en === row.en && x.zh === row.zh && x.hex === row.hex);
    if (same) return same.key;
    colors.push({ key: rowKey(), ...row });
    return colors.at(-1)!.key;
  };
  return {
    categoryId: p.categoryId, sku: p.sku, title: both(p.title), description: both(p.description), aiTranslated: [...p.aiTranslated], currency: p.currency, retailPrice: fromMinor(p.retailPrice), samplePrice: fromMinor(p.samplePrice), moq: String(p.moq),
    tiers: p.priceTiers.map((t) => ({ key: rowKey(), minQty: String(t.minQty), price: fromMinor(t.unitPrice) })), leadMin: String(p.leadTimeMinDays), leadMax: String(p.leadTimeMaxDays), readyToShip: p.readyToShip, customizable: p.customizable,
    weight: p.weightGrams === null ? '' : String(p.weightGrams), shipping: fromMinor(p.retailShipping), specs: p.specs.map((s) => ({ key: rowKey(), name: s.key, label: both(s.label), value: both(s.value) })), tags: [...p.tags],
    photos: p.images.map((i) => ({ key: rowKey(), url: i.url, alt: both(i.alt), isAi: i.isAi, aiFixed: i.isAi, credit: i.credit ?? '' })),
    variants: p.variants.map((v) => ({ key: rowKey(), id: v.id, colorKey: colorKey(v.options.color), size: v.options.size ?? '', sku: v.sku, delta: v.priceDelta ? fromMinor(v.priceDelta) : '', stock: String(v.stock), stockBefore: v.stock })),
    colors, sizes: [...new Set(p.variants.flatMap((v) => v.options.size || []))].join(', '),
  };
}

// ---------------------------------------------------------------- reading what was typed

/** "-0.80", "+1.5" or empty. Null when it is not an amount. */
export function toDelta(input: string): number | null {
  const s = input.trim().replace(/^[－−–]/, '-').replace(/^＋/, '+');
  if (!s) return 0;
  const n = toMinor(s.replace(/^[+-]/, ''));
  return n === null || n > 1_000_000 ? null : s.startsWith('-') && n ? -n : n;
}
const money = (s: string) => { const n = toMinor(s); return n === null || n > MAX_MONEY ? null : n; };
const count = (s: string, min: number, max: number) => { const n = toCount(s); return n === null || n < min || n > max ? null : n; };
const quantity = (s: string) => count(s, 1, 10_000_000);

/** The code each variant will be saved with. An empty one is made from the product code, its color and its size. */
export function codesOf(f: Pick<ProductForm, 'sku' | 'colors' | 'variants'>): string[] {
  const used = new Set(f.variants.map((v) => v.sku.trim()).filter(Boolean));
  const base = f.sku.trim() || 'ITEM';
  return f.variants.map((v) => {
    if (v.sku.trim()) return v.sku.trim();
    const color = v.colorKey ? f.colors.findIndex((c) => c.key === v.colorKey) + 1 : 0;
    const wish = [base.slice(0, 40), color ? String(color).padStart(2, '0') : '', v.size.trim().replace(/\s+/g, '')].filter(Boolean).join('-').slice(0, 56);
    let code = wish;
    for (let n = 2; used.has(code); n++) code = `${wish}-${n}`;
    used.add(code);
    return code;
  });
}

/** Rows nobody filled in are dropped before anything is checked, so line numbers match what the server sees. */
export function prune(f: ProductForm): ProductForm {
  return {
    ...f,
    tiers: f.tiers.filter((t) => t.minQty.trim() || t.price.trim()),
    specs: f.specs.filter((s) => has(s.label) || has(s.value)),
    aiTranslated: f.aiTranslated.filter((l) => f.title[l].trim() || f.description[l].trim()),
  };
}

// ---------------------------------------------------------------- checks

/** What has to be right before saving, and with `publish` before buyers may see it. Keys are the server's field paths. */
export function findProblems(f: ProductForm, publish: boolean): Problems {
  const p: Problems = {};
  if (publish && !f.photos.length) p.images = 'photoNeeded';
  if (!LOCALES.some((l) => f.title[l].trim().length >= 3)) p.title = 'titleNeeded';
  else if (publish && !LOCALES.some((l) => f.title[l].trim() && f.description[l].trim())) p.description = 'descriptionNeeded';
  if (!f.categoryId) p.categoryId = 'categoryNeeded';
  if (!f.sku.trim()) p.sku = 'codeNeeded';
  f.specs.forEach((s, i) => { if (!has(s.label)) p[`specs.${i}.label`] = 'specName'; else if (!has(s.value)) p[`specs.${i}.value`] = 'specValue'; });

  // Colors and sizes are only saved through their lines, so one without a line would be lost without a word.
  f.colors.forEach((c, i) => { if (!f.variants.some((v) => v.colorKey === c.key)) p[`colors.${i}`] = 'colorUnused'; else if (!c.en.trim() && !c.zh.trim()) p[`colors.${i}`] = 'colorName'; });
  const listed = sizesOf(f.variants).map((x) => x.toLowerCase());
  if (readSizes(f.sizes).some((x) => !listed.includes(x.toLowerCase()))) p.sizes = 'sizeUnused';
  if (!f.variants.length) p.variants = 'variantNeeded';
  const codes = codesOf(f);
  const pairs = new Set<string>();
  f.variants.forEach((v, i) => {
    const pair = `${v.colorKey ?? ''}|${v.size.trim().toLowerCase()}`;
    if (pairs.has(pair)) p[`variants.${i}.size`] = 'variantTwice';
    pairs.add(pair);
    if (codes.indexOf(codes[i]!) !== i) p[`variants.${i}.sku`] = 'codeTwice';
    if (count(v.stock, 0, 10_000_000) === null) p[`variants.${i}.stock`] = 'stockBad';
    if (toDelta(v.delta) === null) p[`variants.${i}.priceDelta`] = 'deltaBad';
  });

  const retail = f.retailPrice.trim() ? money(f.retailPrice) : null;
  if (f.retailPrice.trim() && retail === null) p.retailPrice = 'priceBad';
  else if (retail === 0) p.retailPrice = 'priceZero';
  else if (!f.retailPrice.trim() && !f.tiers.length) p.retailPrice = 'priceNeeded';
  if (f.samplePrice.trim() && money(f.samplePrice) === null) p.samplePrice = 'priceBad';
  const moq = quantity(f.moq);
  if (moq === null) p.moq = 'quantityBad';
  const quantities = new Set<number>();
  f.tiers.forEach((t, i) => {
    const q = quantity(t.minQty);
    const price = money(t.price);
    if (q === null) p[`priceTiers.${i}.minQty`] = 'quantityBad';
    else if (moq !== null && q < moq) p[`priceTiers.${i}.minQty`] = 'tierLow';
    else if (quantities.has(q)) p[`priceTiers.${i}.minQty`] = 'tierTwice';
    if (q !== null) quantities.add(q);
    if (price === null) p[`priceTiers.${i}.unitPrice`] = 'priceBad';
    else if (price === 0) p[`priceTiers.${i}.unitPrice`] = 'priceZero';
  });
  // A sample may be free, but only when its price says so.
  const prices = [...(retail ? [retail] : []), ...(money(f.samplePrice) ? [money(f.samplePrice)!] : []), ...f.tiers.flatMap((t) => money(t.price) || [])];
  if (prices.length) f.variants.forEach((v, i) => { const d = toDelta(v.delta); if (d !== null && Math.min(...prices) + d < 1) p[`variants.${i}.priceDelta`] ??= 'deltaLow'; });

  const [min, max] = [count(f.leadMin, 0, 365), count(f.leadMax, 0, 365)];
  if (min === null) p.leadTimeMinDays = 'daysBad';
  if (max === null) p.leadTimeMaxDays = 'daysBad';
  else if (min !== null && min > max) p.leadTimeMaxDays = 'daysOrder';
  if (money(f.shipping) === null) p.retailShipping = 'priceBad';
  if (f.weight.trim() && count(f.weight, 1, 100_000) === null) p.weightGrams = 'weightBad';
  return p;
}

export type TierWarning = 'order' | 'notLower' | 'aboveRetail';
/** Unusual but allowed: said next to the line, never in the way of saving. */
export function tierWarning(f: Pick<ProductForm, 'tiers' | 'retailPrice'>, i: number): TierWarning | null {
  const read = (t: TierRow) => ({ q: quantity(t.minQty), price: money(t.price) });
  const at = read(f.tiers[i]!);
  if (at.q === null) return null;
  const above = i ? read(f.tiers[i - 1]!) : null;
  if (above && above.q !== null && at.q < above.q) return 'order';
  if (at.price === null) return null;
  if (f.tiers.map(read).some((t) => t.q !== null && t.price !== null && t.q < at.q! && t.price <= at.price!)) return 'notLower';
  const retail = f.retailPrice.trim() ? money(f.retailPrice) : null;
  return retail !== null && at.price > retail ? 'aboveRetail' : null;
}
/** The quantities a tier covers. `to` is null for the last one. */
export function tierRangeOf(tiers: TierRow[], i: number): { from: number; to: number | null } | null {
  const from = quantity(tiers[i]!.minQty);
  if (from === null) return null;
  const next = tiers.flatMap((t) => quantity(t.minQty) ?? []).filter((q) => q > from).sort((a, b) => a - b)[0];
  return { from, to: next === undefined ? null : next - 1 };
}

/** The words the server uses, turned into ours. Anything unknown still marks the right field. */
export function fromServer(fields: Record<string, string>): Problems {
  const out: Problems = {};
  for (const [path, message] of Object.entries(fields)) {
    if (/cannot be saved/i.test(message)) out[path] = 'characters';
    else if (path === 'sku') out.sku = /already/i.test(message) ? 'codeTaken' : 'codeNeeded';
    else if (path === 'images') out.images = 'photoNeeded';
    else if (path.startsWith('images.')) out[`images.${path.split('.')[1]}`] = 'photoBad';
    else if (path === 'title') out.title = 'titleNeeded';
    else if (path === 'description') out.description = 'descriptionNeeded';
    else if (path === 'categoryId') out.categoryId = 'categoryNeeded';
    else if (path === 'retailPrice') out.retailPrice = /zero/i.test(message) ? 'priceZero' : 'priceNeeded';
    else if (path === 'priceTiers') out.priceTiers = /minimum/i.test(message) ? 'tierLow' : 'tierTwice';
    else if (path === 'variants') out.variants = /code/i.test(message) ? 'codeTwice' : 'check';
    else if (/^variants\.\d+\.priceDelta$/.test(path)) out[path] = 'deltaLow';
    else if (path === 'leadTimeMaxDays') out[path] = 'daysOrder';
    else out[path] = 'check';
  }
  return out;
}

// ---------------------------------------------------------------- saving

/** Call after `findProblems` found nothing: numbers are read again here and trusted. */
export function toInput(f: ProductForm): ProductInput {
  const codes = codesOf(f);
  const color = (key: string | null) => {
    const c = key && f.colors.find((x) => x.key === key);
    return c ? { ...text({ en: c.en, zh: c.zh }), ...(c.hex ? { hex: c.hex } : {}) } : undefined;
  };
  return {
    categoryId: f.categoryId, sku: f.sku.trim(), title: text(f.title), description: text(f.description), aiTranslated: [...f.aiTranslated].sort(), currency: f.currency, retailPrice: f.retailPrice.trim() ? money(f.retailPrice) : null, samplePrice: f.samplePrice.trim() ? money(f.samplePrice) : null,
    moq: quantity(f.moq) ?? 1, priceTiers: f.tiers.map((t) => ({ minQty: quantity(t.minQty) ?? 1, unitPrice: money(t.price) ?? 0 })), leadTimeMinDays: count(f.leadMin, 0, 365) ?? 0, leadTimeMaxDays: count(f.leadMax, 0, 365) ?? 0, readyToShip: f.readyToShip, customizable: f.customizable,
    weightGrams: f.weight.trim() ? count(f.weight, 1, 100_000) : null, retailShipping: money(f.shipping) ?? 0, specs: f.specs.map((s) => ({ key: s.name || specName(s.label), label: text(s.label), value: text(s.value) })), tags: f.tags,
    images: f.photos.map((i) => ({ url: i.url, alt: text(i.alt), isAi: i.isAi, credit: i.credit.trim() || null })),
    variants: f.variants.map((v, i) => ({ ...(v.id ? { id: v.id, stockBefore: v.stockBefore } : {}), sku: codes[i]!, options: { ...(v.colorKey ? { color: color(v.colorKey) } : {}), ...(v.size.trim() ? { size: v.size.trim() } : {}) }, priceDelta: toDelta(v.delta) ?? 0, stock: count(v.stock, 0, 10_000_000) ?? 0 })),
  };
}
const specName = (label: Both) => (label.en.trim() || label.zh.trim()).toLowerCase().replace(/\s+/g, '-').slice(0, 40);

/** The same product, whatever the row keys: used to know if anything is unsaved. */
export const fingerprint = (f: ProductForm) => JSON.stringify({ ...f, colors: f.colors.map(({ key: _k, ...c }) => c), tiers: f.tiers.map(({ key: _k, ...t }) => t), specs: f.specs.map(({ key: _k, ...s }) => s), photos: f.photos.map(({ key: _k, ...i }) => i), variants: f.variants.map(({ key: _k, stockBefore: _s, colorKey, ...v }) => ({ ...v, color: f.colors.findIndex((c) => c.key === colorKey) })) });

/** Whether a colleague changed anything but stock. A block and its reason come from an administrator. Stock moves with every sale and is compared line by line. */
export function changedBeyondStock(before: ManagedProduct, now: ManagedProduct): boolean {
  const plain = ({ updatedAt: _u, status: _s, blockReason: _r, slug: _g, variants, ...rest }: ManagedProduct) => JSON.stringify({ ...rest, variants: variants.map(({ stock: _a, stockBefore: _b, ...v }) => v) });
  return plain(before) !== plain(now);
}
export interface StockMove { key: string; id: string; was: number; now: number; typed: string; touched: boolean }
/** Stock that is no longer what this form was opened with. */
export function stockMoves(f: ProductForm, now: ManagedProduct): StockMove[] {
  const latest = new Map(now.variants.map((v) => [v.id, v.stock]));
  return f.variants.flatMap((v) => {
    const n = v.id ? latest.get(v.id) : undefined;
    if (n === undefined || v.stockBefore === undefined || n === v.stockBefore) return [];
    const typed = toCount(v.stock);
    // Typing exactly what is there now is agreement, not a conflict.
    return [{ key: v.key, id: v.id!, was: v.stockBefore, now: n, typed: v.stock, touched: typed !== v.stockBefore && typed !== n }];
  });
}
/** Take the current stock where `keep` is false, and record what was seen, so the server knows which lines were meant. */
export function settleStock(f: ProductForm, moves: StockMove[], keepTyped: boolean): ProductForm {
  const by = new Map(moves.map((m) => [m.key, m]));
  return { ...f, variants: f.variants.map((v) => { const m = by.get(v.key); return m ? { ...v, stockBefore: m.now, stock: m.touched && keepTyped ? v.stock : String(m.now) } : v; }) };
}
/** Lines that no longer exist on the server are saved as new ones. */
export function dropGoneIds(f: ProductForm, now: ManagedProduct): ProductForm {
  const ids = new Set(now.variants.map((v) => v.id));
  return { ...f, variants: f.variants.map((v) => (v.id && !ids.has(v.id) ? { ...v, id: undefined, stockBefore: undefined } : v)) };
}

// ---------------------------------------------------------------- colors by sizes

export const readSizes = (s: string) => [...new Set(s.split(/[,，、;；\n]+|\s+/).map((x) => x.trim().slice(0, 20)).filter(Boolean))];

/**
 * Every color in every size. Lines that exist stay as they are; a line without a size or color yet
 * becomes the first new combination that fits, so its stock and history are kept.
 */
export function fillGrid(f: Pick<ProductForm, 'colors' | 'variants' | 'sizes'>): { variants: VariantRow[]; added: number } {
  const known = sizesOf(f.variants);
  const typed = readSizes(f.sizes);
  const sizes = typed.length ? typed : known;
  const colors: (string | null)[] = f.colors.length ? f.colors.map((c) => c.key) : [null];
  const wanted = colors.flatMap((colorKey) => (sizes.length ? sizes : ['']).map((size) => ({ colorKey, size })));
  const rows = f.variants.map((v) => ({ ...v }));
  const same = (v: { colorKey: string | null; size: string }, w: { colorKey: string | null; size: string }) => v.colorKey === w.colorKey && v.size.trim().toLowerCase() === w.size.toLowerCase();
  let added = 0;
  for (const w of wanted) {
    if (rows.some((v) => same(v, w))) continue;
    // Only a line the grid does not ask for in its own right may be completed.
    const open = rows.find((v) => !wanted.some((x) => same(v, x)) && (v.colorKey === null || v.colorKey === w.colorKey) && (!v.size.trim() || v.size.trim().toLowerCase() === w.size.toLowerCase()));
    if (open) { open.colorKey = w.colorKey; open.size = w.size; } else rows.push({ key: rowKey(), ...w, sku: '', delta: '', stock: '0' });
    added++;
  }
  const colorAt = (v: VariantRow) => (v.colorKey ? f.colors.findIndex((c) => c.key === v.colorKey) : -1);
  const order = known.every((k) => sizes.includes(k)) ? ['', ...sizes] : ['', ...known, ...sizes.filter((x) => !known.includes(x))];
  rows.sort((a, b) => colorAt(a) - colorAt(b) || order.indexOf(a.size.trim()) - order.indexOf(b.size.trim()));
  return { variants: rows, added };
}
export const variantName = (v: VariantRow, colors: ColorRow[], locale: Locale) => {
  const c = v.colorKey ? colors.find((x) => x.key === v.colorKey) : undefined;
  return [c && pickText({ en: c.en, zh: c.zh }, locale), v.size.trim()].filter(Boolean).join(', ');
};

// ---------------------------------------------------------------- taking parts of an AI draft

export const sameSpec = (a: Pick<SpecLine, 'name' | 'label'>, b: SpecRow) => (!!b.key && a.name === b.key) || LOCALES.some((l) => a.label[l].trim() && a.label[l].trim().toLowerCase() === (b.label[l] ?? '').trim().toLowerCase());
/** Adds the fact, or writes over the line with the same name. */
export function takeSpec(specs: SpecLine[], row: SpecRow): SpecLine[] {
  const at = specs.findIndex((s) => sameSpec(s, row));
  const line = (key: string): SpecLine => ({ key, name: row.key, label: both(row.label), value: both(row.value) });
  if (at >= 0) return specs.map((s, i) => (i === at ? line(s.key) : s));
  return specs.length >= MAX_SPECS ? specs : [...specs, line(rowKey())];
}
export function mergeTags(tags: string[], more: string[]): string[] {
  const out = [...tags];
  for (const t of more) { const x = t.trim().slice(0, 40); if (x && out.length < MAX_TAGS && !out.some((o) => o.toLowerCase() === x.toLowerCase())) out.push(x); }
  return out;
}
