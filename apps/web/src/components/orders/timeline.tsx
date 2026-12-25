'use client';
import { useState, type ReactNode } from 'react';
import { Check, Copy, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import type { OrderDetail } from '@zelo/shared';
import { cn } from '@/lib/cn';
import { IconButton } from '@/components/ui/button';
import { Money } from '@/components/ui/money';
import { formatTime, Time } from '@/components/ui/time';
import { stepsAhead } from './order-flow';

function Entry({ mark, last, children }: { mark: 'done' | 'next' | 'later' | 'stopped'; last: boolean; children: ReactNode }) {
  const solid = mark === 'done';
  return (
    <li aria-current={mark === 'next' ? 'step' : undefined} className="relative grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-4 pb-7 last:pb-0">
      {!last && <span aria-hidden className={cn('absolute top-7 bottom-0 left-[0.8125rem] w-0.5', solid ? 'bg-navy' : 'bg-line')} />}
      <span aria-hidden className={cn('grid size-7 place-items-center rounded-full border-2', solid ? 'border-navy bg-navy text-white' : mark === 'stopped' ? 'border-alert bg-alert text-white' : mark === 'next' ? 'border-navy bg-white' : 'border-line bg-white')}>
        {solid ? <Check className="size-4" strokeWidth={3} /> : mark === 'stopped' ? <X className="size-4" strokeWidth={3} /> : mark === 'next' && <span className="size-2.5 rounded-full bg-navy" />}
      </span>
      <div className="min-w-0 pt-0.5">{children}</div>
    </li>
  );
}

function Tracking({ carrier, number }: { carrier: string; number: string }) {
  const t = useTranslations('buying.order');
  const c = useTranslations('common');
  const [copied, setCopied] = useState(false);
  const copy = async () => { try { await navigator.clipboard.writeText(number); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* the number stays selectable */ } };
  return <p className="mt-1.5 flex flex-wrap items-center gap-x-2 text-sm">{carrier}, <span className="data font-medium break-all select-all">{number}</span><IconButton label={copied ? c('copied') : t('copyTracking')} className="size-10" onClick={() => void copy()}>{copied ? <Check className="size-4" /> : <Copy className="size-4" />}</IconButton><span role="status" className="sr-only">{copied ? c('copied') : ''}</span></p>;
}

/** Everything that happened, by whom and when, followed by what is still to come and who does it. */
export function Timeline({ order: o }: { order: OrderDetail }) {
  const t = useTranslations('buying.order');
  const s = useTranslations('buying.steps');
  const p = useTranslations('buying.payments');
  const locale = useLocale();
  const ahead = stepsAhead(o);
  const label = (l: string) => (p.has(`labels.${l}`) ? p(`labels.${l}`) : l);
  // The first payment is the PAID step itself. Later ones have no step of their own, so they are placed by date.
  const [first, ...later] = o.payments;
  const history = [
    ...o.events.map((e) => ({ at: e.at, event: e, payment: e.stage === 'PAID' ? first : undefined })),
    ...later.filter((x) => x.paidAt).map((x) => ({ at: x.paidAt!, event: null, payment: x })),
  ].map((x, i) => ({ ...x, i })).sort((a, b) => a.at.localeCompare(b.at) || a.i - b.i);
  const beforeShipping = later.filter((x) => x.status === 'DUE' && x.label === 'BEFORE_SHIPMENT');
  const upcoming = ahead.flatMap((step) => [...(step.stage === 'SHIPPED' ? beforeShipping.map((payment) => ({ payment, step: null })) : []), { payment: null, step }]);
  const who = (side: 'BUYER' | 'SUPPLIER') => (side === o.mySide ? t('whoYou') : side === 'BUYER' ? t('whoBuyer') : t('whoSupplier'));
  const paidAt = o.events.find((e) => e.stage === 'PAID')?.at;
  const shipped = o.status === 'SHIPPED' || o.status === 'DELIVERED' || o.status === 'CANCELLED';
  const ready = paidAt && o.leadTimeDays !== null ? formatTime(new Date(new Date(paidAt).getTime() + o.leadTimeDays * 86_400_000), 'date', locale, 'UTC') : null;
  const when = 'flex flex-wrap gap-x-3 text-sm text-steel md:absolute md:top-0.5 md:right-0 md:text-right';
  return (
    <>
      {o.quoteNumber && o.leadTimeDays !== null && !shipped && <p className="mb-6 text-sm text-steel">{ready ? t('readyAround', { date: ready, days: o.leadTimeDays }) : t('leadTime', { days: o.leadTimeDays })}</p>}
      <ol>
        {history.map((h, i) => {
          const e = h.event;
          const stopped = e?.stage === 'CANCELLED';
          return (
            <Entry key={i} mark={stopped ? 'stopped' : 'done'} last={i === history.length - 1 && !upcoming.length}>
              <p className="flex flex-wrap items-baseline gap-x-2 font-medium">{e ? s(`${e.stage}.done`) : <>{label(h.payment!.label)} <span className="text-sm font-normal text-steel">{p('simulated')}</span></>}{h.payment && <Money amount={h.payment.amount} currency={h.payment.currency} className="text-sm font-normal" />}</p>
              <p className={when}>{e?.actorName && <span className="md:order-first">{t('by', { name: e.actorName })}</span>}<Time value={h.at} format="full" className="data order-first md:order-last md:w-44" /></p>
              {e?.note && <p className="mt-2 w-fit max-w-prose rounded-md bg-mist px-3 py-2 text-sm wrap-anywhere whitespace-pre-wrap">{e.note}</p>}
              {e?.stage === 'SHIPPED' && o.carrier && o.trackingNumber && <Tracking carrier={o.carrier} number={o.trackingNumber} />}
            </Entry>
          );
        })}
        {upcoming.map((u, i) => (
          <Entry key={u.step?.stage ?? u.payment!.id} mark={i === 0 ? 'next' : 'later'} last={i === upcoming.length - 1}>
            <p className={cn('flex flex-wrap items-baseline gap-x-2', i === 0 ? 'font-medium' : 'text-steel')}>{u.step?.stage === 'PAID' && first ? label(first.label) : u.step ? s(`${u.step.stage}.next`) : label(u.payment!.label)}{u.payment && <Money amount={u.payment.amount} currency={u.payment.currency} className="text-sm" />}</p>
            <p className={when}>{u.step && !u.step.certain ? t('ifDesign') : who(u.step?.actor ?? 'BUYER')}</p>
          </Entry>
        ))}
      </ol>
    </>
  );
}
