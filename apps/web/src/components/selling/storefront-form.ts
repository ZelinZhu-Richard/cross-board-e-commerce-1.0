import { LOCALES, type Capability, type LocalizedText, type ManagedStorefront, type StorefrontInput } from '@zelo/shared';
import { toCount } from '@/lib/parse';
import { both, type Both } from './product-form';

const NUMBERS = ['foundedYear', 'employees', 'monthlyCapacity', 'leadTimeMinDays', 'leadTimeMaxDays', 'minOrderQty'] as const;
type NumberField = (typeof NUMBERS)[number];
export interface ShopForm extends Record<NumberField, string> {
  names: Both; tagline: Both; about: Both; shippingPolicy: Both; returnPolicy: Both; city: string; country: string;
  capabilities: Capability[]; certifications: string[]; exportMarkets: string[]; bannerUrl: string | null; logoUrl: string | null; galleryUrls: string[]; /** The pictures declared as made or changed by AI. */ aiImageUrls: string[]; accentColor: string; featuredProductIds: string[];
}
export type ShopProblem = 'check' | 'nameNeeded' | 'countryNeeded' | 'yearBad' | 'countBad' | 'daysBad' | 'daysOrder' | 'photoBad' | 'ownProducts' | 'characters' | 'quantityBad' | 'accentBad';
export type ShopProblems = Partial<Record<string, ShopProblem>>;

export const MAX_GALLERY = 12;
export const MAX_FEATURED = 8;
const LIMITS: Record<NumberField, [number, number, ShopProblem]> = {
  foundedYear: [1850, new Date().getFullYear(), 'yearBad'], employees: [1, 1_000_000, 'countBad'], monthlyCapacity: [1, 100_000_000, 'countBad'], leadTimeMinDays: [0, 365, 'daysBad'], leadTimeMaxDays: [0, 365, 'daysBad'], minOrderQty: [1, 10_000_000, 'quantityBad'],
};
const text = (b: Both): LocalizedText => Object.fromEntries(LOCALES.map((l) => [l, b[l].trim()] as const).filter(([, v]) => v));

export function fromShop(s: ManagedStorefront): ShopForm {
  return {
    names: both(s.names), tagline: both(s.tagline), about: both(s.about), shippingPolicy: both(s.shippingPolicy), returnPolicy: both(s.returnPolicy), city: s.city ?? '', country: s.country,
    ...(Object.fromEntries(NUMBERS.map((k) => [k, s[k] === null ? '' : String(s[k])])) as Record<NumberField, string>),
    capabilities: [...s.capabilities], certifications: [...s.certifications], exportMarkets: [...s.exportMarkets], bannerUrl: s.bannerUrl, logoUrl: s.logoUrl, galleryUrls: [...s.galleryUrls], aiImageUrls: [...s.aiImageUrls], accentColor: s.accentColor, featuredProductIds: [...s.featuredProductIds],
  };
}
export function shopProblems(f: ShopForm): ShopProblems {
  const p: ShopProblems = {};
  if (!LOCALES.some((l) => f.names[l].trim())) p.names = 'nameNeeded';
  if (!/^[A-Za-z]{2}$/.test(f.country)) p.country = 'countryNeeded';
  if (!/^#[0-9a-fA-F]{6}$/.test(f.accentColor)) p.accentColor = 'accentBad';
  for (const k of NUMBERS) {
    const [min, max, problem] = LIMITS[k];
    const n = toCount(f[k]);
    if (f[k].trim() && (n === null || n < min || n > max)) p[k] = problem;
  }
  if (!p.leadTimeMinDays && !p.leadTimeMaxDays && f.leadTimeMinDays.trim() && f.leadTimeMaxDays.trim() && toCount(f.leadTimeMinDays)! > toCount(f.leadTimeMaxDays)!) p.leadTimeMaxDays = 'daysOrder';
  return p;
}
export function toShop(f: ShopForm): StorefrontInput {
  return {
    names: text(f.names), tagline: text(f.tagline), about: text(f.about), shippingPolicy: text(f.shippingPolicy), returnPolicy: text(f.returnPolicy), city: f.city.trim() || null, country: f.country,
    ...(Object.fromEntries(NUMBERS.map((k) => [k, f[k].trim() ? toCount(f[k]) : null])) as Record<NumberField, number | null>),
    capabilities: f.capabilities, certifications: f.certifications, exportMarkets: f.exportMarkets, bannerUrl: f.bannerUrl, logoUrl: f.logoUrl, galleryUrls: f.galleryUrls, aiImageUrls: f.aiImageUrls.filter((u) => u === f.bannerUrl || u === f.logoUrl || f.galleryUrls.includes(u)), accentColor: f.accentColor, featuredProductIds: f.featuredProductIds,
  };
}
export function shopFromServer(fields: Record<string, string>): ShopProblems {
  const out: ShopProblems = {};
  for (const [path, message] of Object.entries(fields)) {
    if (/cannot be saved/i.test(message)) out[path.split('.')[0]!] = 'characters';
    else if (path === 'names') out.names = 'nameNeeded';
    else if (path === 'country') out.country = 'countryNeeded';
    else if (path === 'leadTimeMaxDays') out.leadTimeMaxDays = 'daysOrder';
    else if (path === 'featuredProductIds') out.featuredProductIds = 'ownProducts';
    else if (/^(bannerUrl|logoUrl|galleryUrls)/.test(path)) out[path] = 'photoBad';
    else out[path.split('.')[0]!] = 'check';
  }
  return out;
}
/** The check of the company: decided by an administrator or asked for beside the form, never part of it. */
export const checkOf = ({ status, statusNote, licenseNumber }: ManagedStorefront) => ({ status, statusNote, licenseNumber });
/** Whether a colleague changed anything in the form. */
export const shopChanged = (a: ManagedStorefront, b: ManagedStorefront) => { const plain = ({ status: _s, statusNote: _n, licenseNumber: _l, slug: _g, ...rest }: ManagedStorefront) => JSON.stringify(rest); return plain(a) !== plain(b); };
export const renamed = (s: ManagedStorefront, f: ShopForm) => LOCALES.some((l) => (s.names[l] ?? '') !== f.names[l].trim());
