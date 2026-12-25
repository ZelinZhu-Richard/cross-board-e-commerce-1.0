import type { Currency } from '@zelo/shared';

/** "1,250.5" -> 125050. Null when it is not a price. Works on text, so no floating point surprises. */
export function toMinor(input: string): number | null {
  const s = input.trim().replace(/[\s,，]/g, '').replace(/^[$¥€￥]/, '');
  const m = /^(\d{1,8})(?:[.。](\d{0,2}))?$/.exec(s);
  return m ? Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0')) : null;
}
export const fromMinor = (minor: number | undefined | null) => (minor === undefined || minor === null ? '' : (minor / 100).toFixed(2).replace(/\.00$/, ''));
/** Accepts "15,000" and "1.5万". */
export function toCount(input: string): number | null {
  const s = input.trim().replace(/[\s,，]/g, '');
  const wan = /^(\d{1,4}(?:\.\d{1,4})?)[万萬]$/.exec(s);
  if (wan) return Math.round(Number(wan[1]) * 10_000);
  return /^\d{1,8}$/.test(s) ? Number(s) : null;
}
export const CURRENCY_SIGN: Record<Currency, string> = { USD: '$', CNY: '¥', EUR: '€' };
/** Today plus some days, as yyyy-mm-dd in the reader's own zone, for date inputs. */
export function dayFromNow(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
}
/** End of that day where the reader is. */
export const endOfDay = (day: string) => new Date(`${day}T23:59:59`).toISOString();
export const dayOf = (iso: string) => { const d = new Date(iso); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-'); };
