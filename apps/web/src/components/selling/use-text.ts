'use client';
import { useLocale } from 'next-intl';
import { pickText, type Locale, type LocalizedText } from '@zelo/shared';

/** For places that only take plain text, such as options and labels. Elsewhere use <T>. */
export function useText() {
  const locale = useLocale() as Locale;
  return (t: LocalizedText | null | undefined) => pickText(t, locale);
}
