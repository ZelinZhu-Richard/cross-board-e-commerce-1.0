'use client';
import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { LOCALE_META, LOCALES, type Locale, type LocalizedText } from '@zelo/shared';
import { Badge } from '@/components/ui/misc';

/** The supplier's words. A machine translation is named as one, with the original a click away. */
export function Description({ text, aiTranslated }: { text: LocalizedText; aiTranslated: Locale[] }) {
  const t = useTranslations('product.details');
  const common = useTranslations('common');
  const locale = useLocale() as Locale;
  const [showOriginal, setShowOriginal] = useState(false);
  const own = LOCALES.find((l) => l !== locale && text[l] && !aiTranslated.includes(l)) ?? LOCALES.find((l) => l !== locale && text[l]);
  const isAi = !!text[locale] && aiTranslated.includes(locale);
  const shown = text[locale] && !(showOriginal && own) ? locale : own;
  if (!shown) return <p className="text-steel">{t('none')}</p>;
  return (
    <div>
      {isAi && (
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <Badge>{common('aiText')}</Badge>
          {own && <button type="button" onClick={() => setShowOriginal(!showOriginal)} className="inline-flex min-h-10 items-center text-sm font-medium text-navy underline underline-offset-4 hover:no-underline">{showOriginal ? t('showTranslation') : t('showOriginal')}</button>}
        </div>
      )}
      {!text[locale] && <p className="mb-3 text-sm text-steel">{t('onlyIn', { language: common(`languageNames.${shown}`) })}</p>}
      <p lang={LOCALE_META[shown].bcp47} className="max-w-prose whitespace-pre-line">{text[shown]}</p>
    </div>
  );
}
