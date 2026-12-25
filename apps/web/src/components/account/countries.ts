'use client';
import { useMemo } from 'react';
import { useMessages, useTranslations } from 'next-intl';

export function useCountryName() {
  const t = useTranslations('common.countries');
  return (code: string) => (t.has(code) ? t(code) : code);
}
/** Every country, in the reading order the message file keeps: by name in English, by pinyin with home first in Chinese. */
export function useCountries(): { code: string; name: string }[] {
  const { common } = useMessages() as unknown as { common: { countries: Record<string, string> } };
  return useMemo(() => Object.entries(common.countries).map(([code, name]) => ({ code, name })), [common]);
}
