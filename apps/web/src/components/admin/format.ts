/** AI calls cost fractions of a cent, so small amounts keep more digits instead of reading as zero. */
export function formatUsd(usd: number, locale: string): string {
  const digits = usd > 0 && usd < 0.1 ? 4 : 2;
  return new Intl.NumberFormat(locale === 'zh' ? 'zh-CN' : 'en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: digits, maximumFractionDigits: digits }).format(usd);
}

/** The next 1, 2 or 5 times a power of ten: an axis top people can halve in their head. */
export function axisTop(max: number): number {
  if (!(max > 0)) return 1;
  const power = 10 ** Math.floor(Math.log10(max));
  const step = [1, 2, 5, 10].find((s) => s * power >= max * (1 - 1e-9))!;
  return Number((step * power).toPrecision(1));
}

/** A share in whole percent that never rounds a real count away to 0% or up to 100%. */
export function sharePercent(part: number, whole: number): number {
  if (!whole || !part) return 0;
  if (part === whole) return 100;
  return Math.min(99, Math.max(1, Math.round((part / whole) * 100)));
}
