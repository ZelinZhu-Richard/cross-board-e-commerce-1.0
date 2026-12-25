import type { useTranslations } from 'next-intl';
import { placeText, type Locale } from '@zelo/shared';

type Common = Pick<ReturnType<typeof useTranslations<'common'>>, 'has'> & ((key: never) => string);
/** A country in the reader's language. Suppliers may also write a region in their own words, which stays as it is. */
export function placeName(value: string, t: Common, locale: string): string {
  if (!/^[A-Z]{2}$/.test(value)) return value;
  if (t.has(`countries.${value}` as never)) return t(`countries.${value}` as never);
  try { return new Intl.DisplayNames([locale === 'zh' ? 'zh-Hans' : 'en'], { type: 'region' }).of(value) ?? value; } catch { return value; }
}

/** City and country as the reader's language writes them. */
export const placeOf = (s: { city: string | null; country: string }, t: Common, locale: string) => placeText(s.city, placeName(s.country, t, locale), locale as Locale);
