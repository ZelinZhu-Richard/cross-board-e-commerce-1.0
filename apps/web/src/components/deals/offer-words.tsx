import { useLocale, useTranslations } from 'next-intl';
import { cityName, foreignTo, LOCALE_META, LOCALES, translationOf, type Locale, type LeadTimeStart, type WordTranslations } from '@zelo/shared';
import { NoteOriginal, readNote } from '../orders/note-text';

const written = (text: string, translations: WordTranslations, locale: Locale) => ({
  note: text, noteLocale: foreignTo(text, locale), noteTranslations: Object.fromEntries(LOCALES.flatMap((l) => { const x = translationOf(translations, l, text); return x ? [[l, x]] : []; })),
});
interface Props { text: string; translations: WordTranslations }

/** Words somebody wrote on an offer, in the reader's language, with the original and any wrong figure right below. */
export function Words({ text, translations }: Props) {
  const locale = useLocale() as Locale;
  const event = written(text, translations, locale);
  return <><span className="whitespace-pre-wrap">{readNote(event, locale).lead}</span><NoteOriginal event={event} className="font-normal" /></>;
}

/** For a small card or a table cell: a translation with a wrong figure is not used, the full offer explains it. */
export function ShortWords({ text, translations }: Props) {
  const translation = translationOf(translations, useLocale() as Locale, text);
  return translation && !translation.issues ? <>{translation.text}<span className="block text-xs text-steel">{text}</span></> : <>{text}</>;
}

/** The delivery place on one line: "Ningbo (宁波)". */
export function Place({ text, translations }: Props) {
  const locale = useLocale() as Locale;
  const c = useTranslations('common');
  const from = foreignTo(text, locale);
  if (!from) return <>{text}</>;
  const known = cityName(text, locale);
  const translation = translationOf(translations, locale, text);
  if (known === text && (!translation || translation.issues)) return <Words text={text} translations={translations} />;
  return <>{known === text ? translation!.text : known} <span lang={LOCALE_META[from].bcp47} className="font-normal text-steel">({text})</span>{known === text && <span className="block text-xs font-normal text-steel">{c('aiText')}</span>}</>;
}

export function LeadTime({ days, from }: { days: number; from: LeadTimeStart }) {
  return <>{useTranslations('deals.quote')(`daysFrom.${from}`, { count: days })}</>;
}
