'use client';
import { useLocale, useTranslations } from 'next-intl';
import { formatMoney, pickText, UNPAID_HOURS, type Locale, type OrderDetail, type PaymentView } from '@zelo/shared';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/button';
import { Time } from '@/components/ui/time';
import { NoteOriginal, readNote } from './note-text';
import { canSkipSample } from './order-flow';
import type { StageAsk } from './stage-dialog';

/** The answer to "what happens now, and is it me?". Navy when the reader has to act, quiet when they wait. */
export function NextMove({ order: o, onPay, onStage, onAddress, canReview }: { order: OrderDetail; onPay: (p: PaymentView) => void; onStage: (ask: StageAsk) => void; onAddress: () => void; canReview: boolean }) {
  const t = useTranslations('buying.move');
  const p = useTranslations('buying.payments');
  const b = useTranslations('buying.order');
  const locale = useLocale() as Locale;
  const move = o.next;
  // The reason is the note of the cancellation, which also has its translation.
  const cancelled = o.events.find((e) => e.stage === 'CANCELLED' && e.note);
  const name = (side: 'BUYER' | 'SUPPLIER') => { const org = side === 'BUYER' ? o.buyer : o.supplier; return pickText(org.names, locale) || org.name; };
  const mine = !!move && move.kind !== 'UNKNOWN' && move.side === o.mySide;

  let title: string;
  let body: string | null = null;
  let action = null;
  const act = 'bg-white text-navy hover:bg-navy-tint';
  if (!move) {
    title = o.status === 'CANCELLED' ? t('cancelledTitle') : t('doneTitle');
    body = o.status === 'CANCELLED' ? (o.cancelledUnpaid ? b('cancelledUnpaid', { hours: UNPAID_HOURS }) : cancelled ? b('cancelledBecause', { reason: readNote(cancelled, locale).lead! }) : null) : o.mySide === 'BUYER' ? (canReview ? t('doneBuyerReview') : t('doneBuyer')) : t('doneSupplier');
  } else if (move.kind === 'UNKNOWN') title = t('designUnknown');
  else if (move.kind === 'PAY') {
    const label = p.has(`labels.${move.payment.label}`) ? p(`labels.${move.payment.label}`) : move.payment.label;
    title = mine ? t('mine.PAY', { label }) : t(`other.${move.when === 'FIRST' ? 'PAY' : move.when === 'AFTER' ? 'BALANCE' : 'PAY_LATER'}`, { name: name('BUYER') });
    if (mine) {
      body = t(`body.${move.when === 'FIRST' ? 'PAY' : move.when === 'AFTER' ? 'BALANCE' : 'PAY_LATER'}`);
      action = <Button size="lg" className={act} onClick={() => onPay(move.payment)}>{p('pay', { amount: formatMoney(move.payment.amount, move.payment.currency, locale) })}</Button>;
    }
  } else if (move.kind === 'ADDRESS') {
    title = mine ? t('mine.ADDRESS') : t('other.ADDRESS', { name: name('BUYER') });
    if (mine) { body = t('body.ADDRESS'); action = <Button size="lg" className={act} onClick={onAddress}>{t('act.ADDRESS')}</Button>; }
  } else {
    const stage = move.stage as 'SAMPLE_PRODUCTION';
    title = mine ? t(`mine.${stage}`) : t(`other.${stage}`, { name: name(move.side) });
    if (mine) {
      const skip = canSkipSample(o);
      body = stage === 'SAMPLE_PRODUCTION' && !skip ? t('body.SAMPLE_PRODUCTION_ONLY') : t(`body.${stage}`);
      action = <><Button size="lg" className={act} onClick={() => onStage({ stage })}>{t(`act.${stage}`)}</Button>{skip && <Button size="lg" variant="quiet" className="text-white hover:bg-navy-deep" onClick={() => onStage({ stage: 'PRODUCTION', skipSample: true })}>{t('skipSample')}</Button>}</>;
    }
  }
  return (
    <section aria-live="polite" className={cn('flex flex-wrap items-center justify-between gap-x-8 gap-y-5 rounded-lg px-6 py-6', mine ? 'bg-navy text-white [&_:focus-visible]:outline-white' : o.status === 'CANCELLED' ? 'bg-alert-tint' : 'bg-mist')}>
      <div className="min-w-0 flex-1 basis-72"><h2 id="next-move" tabIndex={-1} className="text-xl outline-none">{title}</h2>{body && <p className={cn('mt-1.5 max-w-prose text-sm wrap-anywhere', mine ? 'text-navy-tint' : 'text-steel')}>{body}</p>}{cancelled && <NoteOriginal event={cancelled} className="max-w-prose wrap-anywhere" />}{o.payBy && <p className={cn('mt-1.5 max-w-prose text-sm', mine ? 'text-navy-tint' : 'text-steel')}>{b.rich('payBy', { date: () => <Time value={o.payBy!} format="full" /> })}</p>}</div>
      {action && <div className="flex flex-wrap gap-2">{action}</div>}
    </section>
  );
}
