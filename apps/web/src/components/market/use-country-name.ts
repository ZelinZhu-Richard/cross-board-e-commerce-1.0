'use client';
import { useCallback } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { LOCALE_META, type Locale } from '@zelo/shared';

/** Our own names first; the browser knows the rest, so a new country never shows as two letters. */
export function useCountryName() {
  const t = useTranslations('common.countries');
  const locale = useLocale() as Locale;
  return useCallback((code: string) => {
    if (t.has(code)) return t(code);
    try { return new Intl.DisplayNames(LOCALE_META[locale].bcp47, { type: 'region' }).of(code) ?? code; } catch { return code; }
  }, [t, locale]);
}
