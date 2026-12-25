import type { Locale } from './locale.js';

export const CURRENCIES = ['USD', 'CNY', 'EUR'] as const;
export type Currency = (typeof CURRENCIES)[number];

/**
 * Units of each currency per US dollar. Fixed reference values used only to show an
 * approximate price; nothing is ever charged or quoted from them.
 */
export const REFERENCE_RATES: Record<Currency, number> = { USD: 1, CNY: 7.1, EUR: 0.9 };

export function isCurrency(value: unknown): value is Currency {
  return typeof value === 'string' && (CURRENCIES as readonly string[]).includes(value);
}

/** Format integer minor units. Always names the currency when it could be confused. */
export function formatMoney(minor: number, currency: Currency, locale: Locale): string {
  return new Intl.NumberFormat(locale === 'zh' ? 'zh-CN' : 'en-US', {
    style: 'currency',
    currency,
    currencyDisplay: 'symbol',
  }).format(minor / 100);
}

export function convertMinor(minor: number, from: Currency, to: Currency): number {
  if (from === to) return minor;
  return Math.round((minor / REFERENCE_RATES[from]) * REFERENCE_RATES[to]);
}

/** Unit price for a quantity: the highest tier reached, or null below the first tier. */
export function tierPrice(tiers: { minQty: number; unitPrice: number }[], quantity: number): number | null {
  let best: { minQty: number; unitPrice: number } | null = null;
  for (const tier of tiers) {
    if (quantity >= tier.minQty && (!best || tier.minQty > best.minQty)) best = tier;
  }
  return best?.unitPrice ?? null;
}

/** Split a total by percentages so the parts always add up to the total exactly. */
export function splitByPercent(total: number, percents: number[]): number[] {
  const parts = percents.map((p) => Math.floor((total * p) / 100));
  const last = parts.length - 1;
  if (last >= 0) parts[last]! += total - parts.reduce((a, b) => a + b, 0);
  return parts;
}
