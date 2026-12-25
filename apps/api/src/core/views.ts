import type { Currency, ImageView, Locale, LocalizedText, Picture, SupplierRef } from '@zelo/shared';
import type { Prisma } from '../generated/prisma/client.js';

/** Small mappers from database rows to what the interface receives. */
export const text = (json: unknown): LocalizedText => (json && typeof json === 'object' && !Array.isArray(json) ? (json as LocalizedText) : {});
export const asLocale = (v: string | null): Locale | null => (v === 'en' || v === 'zh' ? v : null);
export const asCurrency = (v: string) => v as Currency;

export const supplierRefSelect = { id: true, slug: true, name: true, names: true, country: true, city: true, isDemo: true, supplier: { select: { status: true } } } as const satisfies Prisma.OrganizationSelect;
type SupplierRow = Prisma.OrganizationGetPayload<{ select: typeof supplierRefSelect }>;
export const supplierRef = (o: SupplierRow): SupplierRef => ({ id: o.id, slug: o.slug, name: o.name, names: text(o.names), country: o.country, city: o.city, verified: o.supplier?.status === 'VERIFIED', isDemo: o.isDemo });

export const titleOf = (translations: { locale: string; title: string }[]): LocalizedText => Object.fromEntries(translations.map((t) => [t.locale, t.title]));
export const picture = (url: string | null | undefined, isAi = false): Picture | null => (url ? { url, isAi } : null);
export const imageView = (i: { url: string; alt: unknown; isAi: boolean; credit: string | null } | undefined): ImageView | null => (i ? { url: i.url, alt: text(i.alt), isAi: i.isAi, credit: i.credit } : null);
