'use client';
import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import type { ConversationDetail, Locale, QuoteRevisionView, QuoteView, SpecView } from '@zelo/shared';
import { Link } from '@/i18n/routing';
import { ApiFailure, api } from '@/lib/api';
import { dayOf } from '@/lib/parse';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorState, useToast } from '@/components/ui/feedback';
import { Money } from '@/components/ui/money';
import { Dialog } from '@/components/ui/overlay';
import { Time } from '@/components/ui/time';
import { designsOn, OfferDetail } from './offer-detail';
import { SpecRows } from './spec-rows';
import { QuoteForm } from './quote-form';
import { priceHints, quoteStart, type ChatQuote } from './quote-start';
import { QuoteStatusBadge } from './quote-status';

function OneQuote({ quote: q, conversation, highlighted, onChanged }: { quote: QuoteView; conversation: ConversationDetail; highlighted: boolean; onChanged: () => void }) {
  const { spec, mySide: side } = conversation;
  const t = useTranslations('deals.quote');
  const c = useTranslations('common');
  const format = useFormatter();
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
  const earlier = q.revisions.find((r) => r.version === shown.version - 1);
  // The server refuses an offer whose design lost an approval, so the button does not pretend otherwise.
  const undecided = designsOn(shown.designVersionIds, conversation.designs).filter((d) => d.version.approvedBy.length < 2);
  const others = conversation.designs.flatMap((d) => d.versions.filter((v) => v.id === d.agreedVersionId && !d.agreedInOrder && !shown.designVersionIds.includes(v.id)).map((v) => t('designNamed', { title: d.title, n: v.version })));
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
      <OfferDetail r={latest} before={q.revisions[1]} context={conversation} />
      <div className="mt-4 flex flex-wrap gap-2">
        {open && !mine && <><Button onClick={() => setAsk('accept')}>{t('accept')}</Button><Button variant="secondary" onClick={() => setAsk('counter')}>{t('counter')}</Button><Button variant="quiet" onClick={() => setAsk('decline')}>{t('decline')}</Button></>}
        {open && mine && <><Button size="sm" variant="secondary" onClick={() => setAsk('counter')}>{t('change')}</Button><Button size="sm" variant="quiet" onClick={() => setAsk('withdraw')}>{t('withdraw')}</Button></>}
        {q.orderId && <Button asChild><Link href={`/orders/${q.orderId}`}>{t('openOrder')}</Link></Button>}
        {q.revisions.length > 1 && <Button size="sm" variant="quiet" className="h-11" aria-expanded={history} onClick={() => setHistory(!history)}>{history ? t('hideHistory') : t('showHistory', { count: q.revisions.length - 1 })}</Button>}
      </div>
      {history && <ol className="mt-4 flex flex-col gap-6 border-t pt-4">{q.revisions.slice(1).map((r, n) => <li key={r.id}><p className="mb-2 text-xs text-steel">{t('offerBy', { n: r.version, name: r.createdBy.name })} <Time value={r.createdAt} format="full" /></p><OfferDetail r={r} before={q.revisions[n + 2]} context={conversation} /></li>)}</ol>}

      <Dialog open={ask === 'accept'} onOpenChange={(o) => !o && setAsk(null)} title={t('acceptTitle')} description={side === 'BUYER' ? t('acceptBuyer') : t('acceptSupplier')} footer={<><Button variant="quiet" onClick={() => setAsk(null)}>{c('cancel')}</Button><Button busy={busy} disabled={outdated || undecided.length > 0 || (shown.specVersion > 0 && !sheet)} onClick={() => void decide('accept')}>{t('acceptConfirm')} <Money amount={shown.total} currency={shown.currency} /></Button></>}>{outdated && <p role="alert" className="mb-4 rounded-md bg-alert-tint px-3 py-2 text-sm text-alert">{t('outdated')}</p>}{(spec?.version ?? 0) !== shown.specVersion && !outdated && <p role="alert" className="mb-4 rounded-md bg-alert-tint px-3 py-2 text-sm text-alert">{shown.specVersion ? t('sheetMoved', { n: shown.specVersion, latest: spec?.version ?? 0 }) : t('sheetNone')}</p>}{undecided.length > 0 && <p role="alert" className="mb-4 rounded-md bg-alert-tint px-3 py-2 text-sm text-alert">{t('designBlocks')}</p>}<OfferDetail r={shown} before={earlier} context={conversation} />{others.length > 0 && <p className="mt-3 rounded-md bg-mist px-3 py-2 text-sm">{t('designsLeftOut', { names: format.list(others) })}</p>}{older && sheets.error && <ErrorState error={sheets.error} onRetry={() => void sheets.refetch()} />}{sheet && shown.specVersion > 0 && <details open className="mt-4 border-t pt-3"><summary className="min-h-10 text-sm font-medium">{t('withSheet', { n: sheet.version })}</summary><SpecRows className="mt-2" fields={sheet.fields} translations={sheet.translations[locale]} /></details>}</Dialog>
      <Dialog open={ask === 'decline' || ask === 'withdraw'} onOpenChange={(o) => !o && setAsk(null)} title={ask === 'withdraw' ? t('withdrawTitle') : t('declineTitle')} footer={<><Button variant="quiet" onClick={() => setAsk(null)}>{c('cancel')}</Button><Button variant="danger" busy={busy} disabled={outdated} onClick={() => void decide(ask === 'withdraw' ? 'withdraw' : 'decline')}>{ask === 'withdraw' ? t('withdraw') : t('decline')}</Button></>}><p>{outdated ? t('outdated') : ask === 'withdraw' ? t('withdrawBody') : t('declineBody')}</p></Dialog>
      <Dialog open={ask === 'counter'} onOpenChange={(o) => !o && setAsk(null)} title={mine ? t('changeTitle') : t('counterTitle')} description={t('counterBody')} className="md:w-[min(94vw,44rem)]">
        {outdated && <p role="alert" className="mb-4 rounded-md bg-alert-tint px-3 py-2 text-sm text-alert">{t('outdated')}</p>}
        <QuoteForm start={{ ...shown, validUntil: dayOf(shown.validUntil), validMoment: shown.validUntil }} conversation={conversation} onMoved={onChanged} target={{ quoteId: q.id, baseVersion: shown.version }} onCancel={() => setAsk(null)} onStale={() => { setAsk(null); onChanged(); }} onDone={() => { setAsk(null); onChanged(); }} />
      </Dialog>
    </section>
  );
}

export function QuotePanel({ conversation: c, focusId, draft, onDraftDone }: { conversation: ConversationDetail; focusId?: string; draft: ChatQuote | null; onDraftDone: () => void }) {
  const t = useTranslations('deals.quote');
  const client = useQueryClient();
  const [writing, setWriting] = useState(false);
  const refresh = () => void client.invalidateQueries({ queryKey: ['conversation', c.id] });
  const close = () => { setWriting(false); onDraftDone(); };
  const locale = useLocale() as Locale;
  const start = draft?.quote ?? quoteStart(c, locale);
  const supplier = c.mySide === 'SUPPLIER';
  return (
    <div className="flex flex-col gap-8">
      {supplier && c.quotes.length > 0 && <Button size="sm" variant="secondary" className="self-start" onClick={() => setWriting(true)}>{t('new')}</Button>}
      {c.quotes.map((q) => <OneQuote key={q.id} quote={q} conversation={c} highlighted={q.id === focusId} onChanged={refresh} />)}
      {!c.quotes.length && <EmptyState title={t('emptyTitle')} body={supplier ? t('emptySupplier') : t('emptyBuyer')} action={supplier ? <Button onClick={() => setWriting(true)}>{t('new')}</Button> : undefined} className="px-5 py-6 md:px-5" />}
      <Dialog open={writing || !!draft} onOpenChange={(o) => !o && close()} title={t('newTitle')} description={draft ? t('fromChat') : t('newBody')} className="md:w-[min(94vw,44rem)]">
        <QuoteForm start={start} notInChat={draft?.notInChat} hintsFor={(quantity) => priceHints(c, quantity)} conversation={c} onMoved={refresh} target={{ conversationId: c.id }} onCancel={close} onStale={() => { close(); refresh(); }} onDone={() => { close(); refresh(); }} />
      </Dialog>
    </div>
  );
}
