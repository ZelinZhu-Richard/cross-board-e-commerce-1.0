'use client';
import { useMemo } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { formatMoney, type Currency, type Locale } from '@zelo/shared';

/** Quantities and prices written the way this trade counts: shoes in pairs, everything else in pieces. */
export function useWords(unit: string, currency: Currency) {
  const t = useTranslations('product.units');
  const locale = useLocale() as Locale;
  return useMemo(() => ({
    amount: (count: number) => t('amount', { unit, count }),
    each: t(unit === 'pairs' ? 'each.pairs' : 'each.pcs'),
    price: (minor: number) => formatMoney(minor, currency, locale),
  }), [t, unit, currency, locale]);
}
