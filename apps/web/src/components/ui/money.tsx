'use client';
import { useLocale, useTranslations } from 'next-intl';
import { convertMinor, formatMoney, type Currency, type Locale } from '@zelo/shared';
import { cn } from '@/lib/cn';
import { usePreferences } from '@/components/shell/preferences';

/**
 * A price in the currency it is really set in. When the reader prefers another currency an
 * approximate conversion follows, clearly marked: only the first figure is ever charged.
 */
export function Money({ amount, currency, approx = false, className }: { amount: number; currency: Currency; approx?: boolean; className?: string }) {
  const locale = useLocale() as Locale;
  const t = useTranslations('common');
  const { currency: preferred } = usePreferences();
  return (
    <span className={cn('data whitespace-nowrap', className)}>
      {formatMoney(amount, currency, locale)}
      {approx && preferred !== currency && (
        <span className="ml-1.5 text-xs font-normal text-steel">{t('approx', { price: formatMoney(convertMinor(amount, currency, preferred), preferred, locale) })}</span>
      )}
    </span>
  );
}
export function MoneyRange({ min, max, currency, className }: { min: number; max: number; currency: Currency; className?: string }) {
  const locale = useLocale() as Locale;
  return <span className={cn('data whitespace-nowrap', className)}>{min === max ? formatMoney(min, currency, locale) : `${formatMoney(min, currency, locale)} – ${formatMoney(max, currency, locale)}`}</span>;
}
