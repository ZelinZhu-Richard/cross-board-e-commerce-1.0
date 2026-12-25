'use client';
import { useLocale, useTranslations } from 'next-intl';
import { formatMoney, isCurrency, type Locale, type SystemNote } from '@zelo/shared';

/** What happened, as a sentence in the reader's language. The thread and every list that previews it use the same words. */
export function useSystemText(): (note: SystemNote) => string {
  const t = useTranslations('chat.system');
  const stage = useTranslations('chat.stages');
  const locale = useLocale() as Locale;
  return ({ event, params }) => {
    const values = { ...params };
    if (typeof values.stage === 'string' && stage.has(values.stage)) values.stage = stage(values.stage);
    if (event === 'PAYMENT_MADE') values.amount = typeof params.amount === 'number' && isCurrency(params.currency) ? formatMoney(params.amount, params.currency, locale) : '';
    return t(event, values);
  };
}
