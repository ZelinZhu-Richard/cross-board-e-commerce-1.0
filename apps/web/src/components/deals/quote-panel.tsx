'use client';
import { Fragment, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import type { ConversationDetail, Locale, QuoteDraft, QuoteRevisionView, QuoteView, SpecView } from '@zelo/shared';
import { splitByPercent } from '@zelo/shared';
import { Link } from '@/i18n/routing';
import { ApiFailure, api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorState, useToast } from '@/components/ui/feedback';
import { Money } from '@/components/ui/money';
import { Dialog } from '@/components/ui/overlay';
import { Time } from '@/components/ui/time';
import { SpecRows } from './spec-rows';
import { QuoteForm } from './quote-form';
import { QuoteStatusBadge } from './quote-status';

/** One offer in full. With `before`, whatever changed since that offer is marked in words and weight. */
export function OfferDetail({ r, before }: { r: QuoteRevisionView; before?: QuoteRevisionView }) {
  const t = useTranslations('deals.quote');
  const chat = useTranslations('chat.translation');
  const locale = useLocale() as Locale;
  const format = useFormatter();
  const parts = splitByPercent(r.total, r.milestones.map((m) => m.percent));
  const row = (label: string, value: React.ReactNode, changed: boolean, old?: React.ReactNode) => (
    <div className="flex items-baseline justify-between gap-4 py-1.5"><dt className="text-steel">{label}</dt><dd className={cn('data text-right', changed && 'font-semibold')}>{value}{changed && old !== undefined && <span className="block text-xs font-normal text-steel">{t('was')} {old}</span>}</dd></div>
  );
  const same = <K extends keyof QuoteRevisionView>(k: K) => !before || JSON.stringify(before[k]) === JSON.stringify(r[k]);
  const note = r.note ? { lead: r.noteTranslations[locale] ?? r.note, original: r.noteTranslations[locale] && r.noteLocale !== locale ? r.note : null } : null;
  return (
    <div className="text-sm">
      <ul className="divide-y border-y">
        {r.items.map((i, n) => {
          const was = before?.items[n];
          const priceChanged = !!was && (was.unitPrice !== i.unitPrice || was.quantity !== i.quantity);
          return (
            <li key={n} className="py-2.5">
              <div className="flex justify-between gap-4"><span className="min-w-0 font-medium break-words">{i.description}</span><Money amount={i.quantity * i.unitPrice} currency={r.currency} className="shrink-0" /></div>
              <p className={cn('data mt-0.5 text-steel', priceChanged && 'font-semibold text-ink')}>{format.number(i.quantity)} × <Money amount={i.unitPrice} currency={r.currency} /></p>
              {priceChanged && <p className="data text-xs text-steel">{t('was')} {format.number(was.quantity)} × <Money amount={was.unitPrice} currency={before!.currency} /></p>}
            </li>
          );
        })}
      </ul>
      <dl className="mt-2">
        {r.fees.map((f, n) => <Fragment key={n}>{row(f.label || t(`feeKinds.${f.kind}`), <Money amount={f.amount} currency={r.currency} />, !same('fees'))}</Fragment>)}
        {row(t('shipping'), r.shippingCost ? <Money amount={r.shippingCost} currency={r.currency} /> : t('notIncluded'), !same('shippingCost'), before && <Money amount={before.shippingCost} currency={before.currency} />)}
        <div className="mt-1 flex items-baseline justify-between border-t pt-3 pb-2"><dt className="font-semibold">{t('total')}</dt><dd className="text-right"><Money amount={r.total} currency={r.currency} className="text-xl font-semibold" />{before && before.total !== r.total && <span className="data block text-xs text-steel">{t('was')} <Money amount={before.total} currency={before.currency} /></span>}</dd></div>
        {row(t('leadTime'), t('days', { count: r.leadTimeDays }), !same('leadTimeDays'), before && t('days', { count: before.leadTimeDays }))}
        {row(t('incoterm'), [r.incoterm, r.incotermPlace].filter(Boolean).join(' '), !same('incoterm') || !same('incotermPlace'), before && [before.incoterm, before.incotermPlace].filter(Boolean).join(' '))}
        {r.milestones.map((m, n) => <Fragment key={n}>{row(`${t(`steps.${m.label}`)} ${m.percent}%`, <Money amount={parts[n]!} currency={r.currency} />, !same('milestones'))}</Fragment>)}
        {row(t('validUntil'), <Time value={r.validUntil} />, false)}
      </dl>
      {note && <div className="mt-2 rounded-md bg-mist px-3 py-2.5"><p className="whitespace-pre-wrap">{note.lead}</p>{note.original && <p className="mt-1 text-xs whitespace-pre-wrap text-steel">{note.original}</p>}{!note.original && r.noteLocale !== locale && <p className="mt-1 text-xs text-steel">{chat('unavailable')}</p>}</div>}
    </div>
  );
}

function OneQuote({ quote: q, spec, side, highlighted, onChanged }: { quote: QuoteView; spec: SpecView | null; side: 'BUYER' | 'SUPPLIER'; highlighted: boolean; onChanged: () => void }) {
  const t = useTranslations('deals.quote');
  const c = useTranslations('common');
  const locale = useLocale() as Locale;
  const toast = useToast();
  // The offer as it was when the dialog opened. A person only ever decides on what they are looking at.
  const [asked, setAsked] = useState<{ what: 'accept' | 'counter' | 'decline' | 'withdraw'; offer: QuoteRevisionView } | null>(null);
  const ask = asked?.what ?? null;
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState(false);
  const box = useRef<HTMLElement>(null);
  useEffect(() => { if (highlighted) box.current?.scrollIntoView({ block: 'start' }); }, [highlighted]);
  const latest = q.revisions[0]!;
  const setAsk = (what: NonNullable<typeof asked>['what'] | null) => setAsked(what && { what, offer: latest });
  const shown = asked?.offer ?? latest;
  const outdated = shown.version !== latest.version || q.status !== 'OPEN';
  // The order takes the sheet the offer was made on, which may be older than the newest one.
  const older = shown.specVersion > 0 && shown.specVersion !== spec?.version;
  const sheets = useQuery({ queryKey: ['conversation', q.conversationId, 'spec-history', spec?.version ?? 0], queryFn: ({ signal }) => api.get<SpecView[]>(`/conversations/${q.conversationId}/spec/history`, signal), enabled: ask === 'accept' && older });
  const sheet = older ? sheets.data?.find((v) => v.version === shown.specVersion) : spec;
  const mine = latest.proposedBy === side;
  const open = q.status === 'OPEN';
  const decide = async (what: 'accept' | 'decline' | 'withdraw') => {
    setBusy(true);
    try {
      await api.post(`/quotes/${q.id}/${what}`, { version: shown.version });
      toast.ok(t(`done.${what}`));
      setAsk(null);
    } catch (e) {
      toast.fail(e);
      if (e instanceof ApiFailure && e.status === 409) setAsk(null);
    } finally { setBusy(false); onChanged(); }
  };
  return (
    <section ref={box} className="scroll-mt-4">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div><h3 className="data text-base">{q.number}</h3><p className="text-xs text-steel">{t('offerBy', { n: latest.version, name: latest.createdBy.name })} <Time value={latest.createdAt} format="full" /></p></div>
        <QuoteStatusBadge quote={q} />
      </div>
      <OfferDetail r={latest} before={q.revisions[1]} />
      <div className="mt-4 flex flex-wrap gap-2">
        {open && !mine && <><Button onClick={() => setAsk('accept')}>{t('accept')}</Button><Button variant="secondary" onClick={() => setAsk('counter')}>{t('counter')}</Button><Button variant="quiet" onClick={() => setAsk('decline')}>{t('decline')}</Button></>}
        {open && mine && <><Button size="sm" variant="secondary" onClick={() => setAsk('counter')}>{t('change')}</Button><Button size="sm" variant="quiet" onClick={() => setAsk('withdraw')}>{t('withdraw')}</Button></>}
        {q.orderId && <Button asChild><Link href={`/orders/${q.orderId}`}>{t('openOrder')}</Link></Button>}
        {q.revisions.length > 1 && <Button size="sm" variant="quiet" className="h-11" aria-expanded={history} onClick={() => setHistory(!history)}>{history ? t('hideHistory') : t('showHistory', { count: q.revisions.length - 1 })}</Button>}
      </div>
      {history && <ol className="mt-4 flex flex-col gap-6 border-t pt-4">{q.revisions.slice(1).map((r, n) => <li key={r.id}><p className="mb-2 text-xs text-steel">{t('offerBy', { n: r.version, name: r.createdBy.name })} <Time value={r.createdAt} format="full" /></p><OfferDetail r={r} before={q.revisions[n + 2]} /></li>)}</ol>}

      <Dialog open={ask === 'accept'} onOpenChange={(o) => !o && setAsk(null)} title={t('acceptTitle')} description={side === 'BUYER' ? t('acceptBuyer') : t('acceptSupplier')} footer={<><Button variant="quiet" onClick={() => setAsk(null)}>{c('cancel')}</Button><Button busy={busy} disabled={outdated || (shown.specVersion > 0 && !sheet)} onClick={() => void decide('accept')}>{t('acceptConfirm')} <Money amount={shown.total} currency={shown.currency} /></Button></>}>{outdated && <p role="alert" className="mb-4 rounded-md bg-alert-tint px-3 py-2 text-sm text-alert">{t('outdated')}</p>}{(spec?.version ?? 0) !== shown.specVersion && !outdated && <p role="alert" className="mb-4 rounded-md bg-alert-tint px-3 py-2 text-sm text-alert">{shown.specVersion ? t('sheetMoved', { n: shown.specVersion, latest: spec?.version ?? 0 }) : t('sheetNone')}</p>}<OfferDetail r={shown} />{older && sheets.error && <ErrorState error={sheets.error} onRetry={() => void sheets.refetch()} />}{sheet && shown.specVersion > 0 && <details open className="mt-4 border-t pt-3"><summary className="min-h-10 text-sm font-medium">{t('withSheet', { n: sheet.version })}</summary><SpecRows className="mt-2" fields={sheet.fields} translations={sheet.translations[locale]} /></details>}</Dialog>
      <Dialog open={ask === 'decline' || ask === 'withdraw'} onOpenChange={(o) => !o && setAsk(null)} title={ask === 'withdraw' ? t('withdrawTitle') : t('declineTitle')} footer={<><Button variant="quiet" onClick={() => setAsk(null)}>{c('cancel')}</Button><Button variant="danger" busy={busy} disabled={outdated} onClick={() => void decide(ask === 'withdraw' ? 'withdraw' : 'decline')}>{ask === 'withdraw' ? t('withdraw') : t('decline')}</Button></>}><p>{outdated ? t('outdated') : ask === 'withdraw' ? t('withdrawBody') : t('declineBody')}</p></Dialog>
      <Dialog open={ask === 'counter'} onOpenChange={(o) => !o && setAsk(null)} title={mine ? t('changeTitle') : t('counterTitle')} description={t('counterBody')} className="md:w-[min(94vw,44rem)]">
        {outdated && <p role="alert" className="mb-4 rounded-md bg-alert-tint px-3 py-2 text-sm text-alert">{t('outdated')}</p>}
        <QuoteForm start={shown} spec={spec} onMoved={onChanged} target={{ quoteId: q.id, baseVersion: shown.version }} onCancel={() => setAsk(null)} onStale={() => { setAsk(null); onChanged(); }} onDone={() => { setAsk(null); onChanged(); }} />
      </Dialog>
    </section>
  );
}

export function QuotePanel({ conversation: c, focusId, draft, onDraftDone }: { conversation: ConversationDetail; focusId?: string; draft: QuoteDraft | null; onDraftDone: () => void }) {
  const t = useTranslations('deals.quote');
  const client = useQueryClient();
  const [writing, setWriting] = useState(false);
  const refresh = () => void client.invalidateQueries({ queryKey: ['conversation', c.id] });
  const close = () => { setWriting(false); onDraftDone(); };
  const start: QuoteDraft = draft ?? {
    currency: c.spec?.fields.targetPrice?.currency ?? 'USD', leadTimeDays: 30,
    items: c.spec?.fields.product || c.product ? [{ description: c.spec?.fields.product ?? c.product!.title.en ?? c.product!.title.zh ?? '', quantity: c.spec?.fields.quantity ?? c.product?.moq ?? 1, unitPrice: 0 }] : undefined,
  };
  const supplier = c.mySide === 'SUPPLIER';
  return (
    <div className="flex flex-col gap-8">
      {supplier && c.quotes.length > 0 && <Button size="sm" variant="secondary" className="self-start" onClick={() => setWriting(true)}>{t('new')}</Button>}
      {c.quotes.map((q) => <OneQuote key={q.id} quote={q} spec={c.spec} side={c.mySide} highlighted={q.id === focusId} onChanged={refresh} />)}
      {!c.quotes.length && <EmptyState title={t('emptyTitle')} body={supplier ? t('emptySupplier') : t('emptyBuyer')} action={supplier ? <Button onClick={() => setWriting(true)}>{t('new')}</Button> : undefined} className="px-5 py-6 md:px-5" />}
      <Dialog open={writing || !!draft} onOpenChange={(o) => !o && close()} title={t('newTitle')} description={draft ? t('fromChat') : t('newBody')} className="md:w-[min(94vw,44rem)]">
        <QuoteForm start={start} spec={c.spec} onMoved={refresh} target={{ conversationId: c.id }} onCancel={close} onStale={() => { close(); refresh(); }} onDone={() => { close(); refresh(); }} />
      </Dialog>
    </div>
  );
}
