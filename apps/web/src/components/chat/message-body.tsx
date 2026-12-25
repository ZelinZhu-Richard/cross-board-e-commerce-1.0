'use client';
import { useState, type FormEvent } from 'react';
import { LoaderCircle, TriangleAlert } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { LOCALE_META, type Locale, type MessageView, type TranslationView } from '@zelo/shared';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/field';
import { useToast } from '@/components/ui/feedback';
import { FigureLink, FigureText } from './figure-text';

const link = 'min-h-8 rounded-sm text-xs font-medium text-navy underline-offset-2 hover:underline';

/**
 * The heart of the product. A reader sees their own language first and can always reach the
 * original. A sender sees what they typed and can check what the other side reads.
 */
export function MessageBody({ message, mine, otherLocale, showBoth, onTranslation }: { message: MessageView; mine: boolean; otherLocale: Locale | null; showBoth: boolean; onTranslation: (t: TranslationView) => void }) {
  const t = useTranslations('chat.translation');
  const names = useTranslations('common');
  const reader = useLocale() as Locale;
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [fixing, setFixing] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!message.text) return null;

  /** Its language could not be told, as in a short word or a code. Only the reader knows whether they need it in theirs. */
  const unsure = message.locale === null && !mine && /\p{L}{3}|\p{Script=Han}/u.test(message.text);
  const foreign = unsure || (message.locale !== null && message.locale !== reader);
  // My own words: compare against the other side's language. Theirs: against mine.
  const target: Locale | null = message.locale === null && !unsure ? null : foreign ? reader : otherLocale && otherLocale !== message.locale ? otherLocale : null;
  const tr = target ? message.translations[target] : undefined;
  const usable = tr?.text ? tr : null;
  const leadWithTranslation = foreign && !!usable;
  const second = showBoth || open || tr?.status === 'NEEDS_REVIEW';
  const bad = new Set([...(tr?.issues?.missing ?? []), ...(tr?.issues?.unexpected ?? [])].map((f) => f.key));

  const original = <FigureText text={message.text} figures={message.figures} bad={bad} />;
  const translated = usable && <FigureText text={usable.text!} figures={usable.figures} bad={bad} />;
  const langOf = (l: Locale | null) => (l ? LOCALE_META[l].bcp47 : undefined);

  const again = async () => {
    if (!target) return;
    setBusy(true);
    try { onTranslation(await api.post<TranslationView>(`/messages/${message.id}/translate`, { locale: target })); } catch (e) { toast.fail(e); } finally { setBusy(false); }
  };
  const correct = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const text = String(new FormData(e.currentTarget).get('text') ?? '').trim();
    if (!text || !target) return;
    setBusy(true);
    try { onTranslation(await api.put<TranslationView>(`/messages/${message.id}/translation`, { locale: target, text })); setFixing(false); toast.ok(t('corrected')); } catch (err) { toast.fail(err); } finally { setBusy(false); }
  };

  return (
    <FigureLink>
      <p lang={langOf(leadWithTranslation ? reader : message.locale)}>{leadWithTranslation ? translated : original}</p>
      {usable && second && (
        <div className="mt-2 border-t border-line-strong/40 pt-2 text-sm text-steel">
          <p className="mb-0.5 text-xs font-medium">{leadWithTranslation ? message.locale ? t('originalIn', { language: names(`languageNames.${message.locale}`) }) : t('original') : t('theyRead', { language: names(`languageNames.${target!}`) })}</p>
          <p lang={langOf(leadWithTranslation ? message.locale : target)}>{leadWithTranslation ? original : translated}</p>
        </div>
      )}
      {tr?.status === 'NEEDS_REVIEW' && (
        <div role="note" className="mt-2 flex gap-2 rounded-md bg-alert-tint px-3 py-2 text-sm text-alert">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>{t('checkFigures')} {bad.size > 0 && <span className="data font-semibold">{t('originalSays', { figures: (tr.issues?.missing ?? []).map((f) => f.raw).join(', ') || t('noSuchFigure') })}</span>}</p>
        </div>
      )}
      {unsure && !tr && <button className={cn(link, 'mt-1 min-h-10')} disabled={busy} onClick={() => void again()}>{t('ask')}</button>}
      {tr && !fixing && (
        <div className={cn('mt-1 flex flex-wrap items-center gap-x-3 text-xs text-steel', !usable && 'mt-1.5')}>
          {tr.status === 'PENDING' && <span className="inline-flex items-center gap-1.5 py-1.5"><LoaderCircle className="size-3.5 animate-spin" aria-hidden />{t('working')}</span>}
          {tr.status === 'UNAVAILABLE' && <span className="py-1.5">{t('unavailable')}</span>}
          {tr.status === 'FAILED' && <span className="py-1.5">{t('failed')}</span>}
          {(tr.status === 'FAILED' || tr.status === 'NEEDS_REVIEW') && !tr.correctedBy && <button className={link} disabled={busy} onClick={() => void again()}>{t('again')}</button>}
          {usable && !showBoth && tr.status !== 'NEEDS_REVIEW' && <button className={link} aria-expanded={open} onClick={() => setOpen(!open)}>{open ? t('hide') : leadWithTranslation ? t('showOriginal') : t('showTheirs')}</button>}
          {usable && (second || tr.status === 'NEEDS_REVIEW') && <button className={link} onClick={() => setFixing(true)}>{t('correct')}</button>}
          {tr.correctedBy && <span className="py-1.5">{t('correctedBy', { name: tr.correctedBy })}</span>}
        </div>
      )}
      {fixing && tr && (
        <form onSubmit={(e) => void correct(e)} className="mt-2 flex flex-col gap-2">
          <Textarea name="text" aria-label={t('correct')} defaultValue={tr.text ?? ''} rows={3} autoFocus className="text-sm" />
          <div className="flex gap-2"><Button type="submit" size="sm" busy={busy}>{t('saveCorrection')}</Button><Button size="sm" variant="quiet" onClick={() => setFixing(false)}>{t('cancel')}</Button></div>
        </form>
      )}
    </FigureLink>
  );
}
