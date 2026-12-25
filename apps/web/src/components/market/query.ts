import { detectLocale, extractFigures, productQuerySchema, supplierQuerySchema, type ProductQuery } from '@zelo/shared';
import { toQuery } from '@/lib/api';
import type { ShopMode } from '@/components/shell/preferences';

/** What the address bar holds, as text. Only values the API accepts; defaults are left out. */
export type Params = Record<string, string>;
export type RawSearch = Record<string, string | string[] | undefined>;
type Patch = Record<string, string | number | boolean | null | undefined>;

const DEFAULTS: Params = { sort: 'relevance', page: '1' };
const PRODUCT_KEYS = Object.keys(productQuerySchema.shape).filter((k) => k !== 'pageSize') as (keyof ProductQuery)[];
const SUPPLIER_KEYS = Object.keys(supplierQuerySchema.shape).filter((k) => k !== 'pageSize');

function clean(shape: Record<string, { safeParse: (v: unknown) => { success: boolean } }>, keys: string[], raw: RawSearch): Params {
  const out: Params = {};
  for (const key of keys) {
    const value = [raw[key]].flat()[0]?.trim();
    // A damaged link loses the damaged part and keeps the rest. An unticked box is the same as no box.
    if (!value || value === 'false' || value === DEFAULTS[key] || !shape[key]!.safeParse(value).success) continue;
    out[key] = value;
  }
  return out;
}

export function readProductParams(raw: RawSearch): Params {
  const out = clean(productQuerySchema.shape, PRODUCT_KEYS, raw);
  if (!out.minPrice && !out.maxPrice) delete out.currency;
  return { ...out, ...spoken(raw, 'asked', 400) };
}
export const readSupplierParams = (raw: RawSearch): Params => ({ ...clean(supplierQuerySchema.shape, SUPPLIER_KEYS, raw), ...spoken(raw, 'asked', 400), ...spoken(raw, 'missed', 200) });
/** Words shown back to the person: the sentence they `asked`, and the part of it that no supplier's page mentions (`missed`). */
function spoken(raw: RawSearch, key: 'asked' | 'missed', max: number): Params {
  const text = [raw[key]].flat()[0]?.trim();
  return text ? { [key]: text.slice(0, max) } : {};
}

/** The same search with something changed. Anything but turning the page starts again at page one. */
export function change(params: Params, patch: Patch): Params {
  const next: Params = { ...params };
  if (!('page' in patch)) delete next.page;
  for (const [k, v] of Object.entries(patch)) {
    if (v === null || v === undefined || v === '' || v === false || String(v) === DEFAULTS[k]) delete next[k];
    else next[k] = String(v);
  }
  if (!next.minPrice && !next.maxPrice) delete next.currency;
  return next;
}
export const hrefOf = (path: '/market' | '/suppliers', params: Params) => `${path}${toQuery(params)}`;

/** What to ask the API: the words the person typed (`asked`) are only for showing. */
export const supplierApiQuery = ({ asked: _asked, missed: _missed, ...rest }: Params, extra: Patch = {}) => toQuery({ ...rest, ...extra });
export function apiQuery(params: Params, mode: ShopMode, extra: Patch = {}): string {
  const { asked: _asked, ...rest } = params;
  return toQuery({ ...rest, mode, ...extra });
}

/** Filters a person can take off one by one. The two prices belong together. */
export function activeFilters(params: Params): { id: string; without: Params }[] {
  const ids = ['q', 'category', 'supplier', 'price', 'quantity', 'maxLeadDays', 'country', 'readyToShip', 'verified', 'capability'];
  return ids.flatMap((id) => {
    if (id === 'price') return params.minPrice || params.maxPrice ? [{ id, without: change(params, { minPrice: null, maxPrice: null }) }] : [];
    return params[id] ? [{ id, without: change(params, { [id]: null }) }] : [];
  });
}

/** True for a sentence such as "canvas totes, 500 pieces, under $5", which matches badly word by word. */
export function looksLikeRequest(q: string | undefined): boolean {
  if (!q) return false;
  const words = q.split(/[\s,，、。;；]+/).filter(Boolean).length;
  const han = (q.match(/\p{Script=Han}/gu) ?? []).length;
  if (words > 4 || han > 8) return true;
  return (words > 1 || han > 2) && extractFigures(q, detectLocale(q) ?? 'en').length > 0;
}
