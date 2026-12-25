import { useLocale, useTranslations } from 'next-intl';
import { LOCALE_META, type Locale, type OrderDetail } from '@zelo/shared';
import { cn } from '@/lib/cn';
import { Badge } from '@/components/ui/misc';

type Written = Pick<OrderDetail['events'][number], 'note' | 'noteLocale' | 'noteTranslations'>;

/** A note as this reader sees it: `lead` in their language if there is a translation, and what has to stand beside it. */
export function readNote({ note, noteLocale, noteTranslations }: Written, locale: Locale) {
  const foreign = !!note && noteLocale !== null && noteLocale !== locale;
  const translation = (foreign && noteTranslations[locale]) || null;
  return { lead: translation?.text ?? note, translation, foreign };
}

/** The original beside a translated note, with a warning when a figure does not match. Says so when there is no translation. */
export function NoteOriginal({ event: e, className }: { event: Written; className?: string }) {
  const t = useTranslations('chat.translation');
  const c = useTranslations('common');
  const { translation, foreign } = readNote(e, useLocale() as Locale);
  if (!foreign) return null;
  if (!translation) return <p className={cn('mt-1.5 text-xs text-steel', className)}>{t('unavailable')}</p>;
  const { issues } = translation;
  return (
    <div className={cn('mt-2 text-xs', className)}>
      {issues && <p className="mb-2 font-medium text-alert">{t('checkFigures')} <span className="data font-semibold">{t('originalSays', { figures: issues.missing.map((f) => f.raw).join(', ') || t('noSuchFigure') })}</span></p>}
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-steel"><Badge>{c('aiText')}</Badge>{t('originalIn', { language: c(`languageNames.${e.noteLocale!}`) })}</p>
      <p lang={LOCALE_META[e.noteLocale!].bcp47} className="mt-1 whitespace-pre-wrap text-steel">{e.note}</p>
    </div>
  );
}

export function NoteText({ event }: { event: Written }) {
  const { lead } = readNote(event, useLocale() as Locale);
  return <div className="mt-2 w-fit max-w-prose rounded-md bg-mist px-3 py-2 text-sm wrap-anywhere"><p className="whitespace-pre-wrap">{lead}</p><NoteOriginal event={event} /></div>;
}
