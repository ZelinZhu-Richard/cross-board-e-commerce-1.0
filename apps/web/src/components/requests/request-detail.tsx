'use client';
import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { SPEC_FIELDS, SPEC_TEXT_FIELDS, type ConversationRow, type RfqDetail } from '@zelo/shared';
import { Link } from '@/i18n/routing';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/feedback';
import { T } from '@/components/ui/misc';
import { Dialog } from '@/components/ui/overlay';
import { Time } from '@/components/ui/time';
import { SpecRows } from '@/components/deals/spec-rows';
import { OrderStatusBadge } from '@/components/orders/status';
import { OfferTable } from './offer-table';
import { RequestState } from './request-state';
import { useLive } from './use-live';

export function RequestDetail({ initial, conversations: rows }: { initial: RfqDetail; conversations: ConversationRow[] }) {
  const t = useTranslations('requests.detail');
  const c = useTranslations('common');
  const client = useQueryClient();
  const toast = useToast();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  useLive('rfq', 'conversations');
  const { data: r } = useQuery({ queryKey: ['rfq', initial.id], queryFn: ({ signal }) => api.get<RfqDetail>(`/rfqs/${initial.id}`, signal), initialData: initial, staleTime: 0 });
  // The same entry the inbox uses, so both always show the same last message.
  const { data: conversations } = useQuery({ queryKey: ['conversations', { q: '', archived: false }], queryFn: ({ signal }) => api.get<ConversationRow[]>('/conversations', signal), initialData: rows, staleTime: 0 });
  const closeButton = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  // The dialog has no trigger of its own to return the focus to.
  const leave = () => { setAsking(false); setTimeout(() => (closeButton.current ?? heading.current)?.focus()); };
  const close = async () => {
    setBusy(true);
    try {
      client.setQueryData(['rfq', r.id], await api.post<RfqDetail>(`/rfqs/${r.id}/close`));
      void client.invalidateQueries({ queryKey: ['rfqs'] });
      toast.ok(t('closedDone'));
      leave();
    } catch (e) { toast.fail(e); } finally { setBusy(false); }
  };
  const ordered = r.orders.filter((o) => o.status !== 'CANCELLED');
  const lang = r.locale === 'zh' ? 'zh-Hans' : 'en';
  // The name of the product is the title already.
  const shown = SPEC_FIELDS.filter((f) => r.fields[f] !== undefined && !(f === 'product' && r.fields.product === r.title));
  // These are the buyer's own words, so they are shown as written, without a note about a missing translation.
  const asWritten = Object.fromEntries(SPEC_TEXT_FIELDS.flatMap((f) => (r.fields[f] ? [[f, r.fields[f]]] : [])));
  return (
    <div className="shell wrap-anywhere py-8 md:py-10">
      <Link href="/rfqs" className="-ml-1 inline-flex min-h-10 items-center rounded-sm px-1 text-sm font-medium text-navy underline-offset-4 hover:underline">{t('all')}</Link>
      <header className="mt-2 flex flex-wrap items-start justify-between gap-4 border-b pb-6">
        <div className="min-w-0 max-w-3xl">
          <h1 ref={heading} tabIndex={-1} lang={lang} className="text-2xl break-words">{r.title}</h1>
          <p className="data mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-steel">
            <RequestState state={r.state} /><span>{r.number}</span>
            <span>{t('sent')} <Time value={r.createdAt} /></span>{r.closesAt && <span>{t('answerBy')} <Time value={r.closesAt} /></span>}
          </p>
        </div>
        {!r.closed && <Button ref={closeButton} variant="secondary" onClick={() => setAsking(true)}>{t('close')}</Button>}
      </header>
      {ordered.length > 0 && (
        <section aria-labelledby="ordered-heading" className="mt-6 rounded-md bg-ok-tint px-4 py-3 md:px-5">
          <h2 id="ordered-heading" className="text-base">{t('ordered')}</h2>
          <ul className="mt-1">{ordered.map((o) => <li key={o.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm"><Link href={`/orders/${o.id}`} className="inline-flex min-h-10 items-center font-medium underline-offset-4 hover:underline"><T text={o.supplier.names} fallback={o.supplier.name} /><span className="data ml-3 font-normal">{o.number}</span></Link><OrderStatusBadge status={o.status} /></li>)}</ul>
          {!r.closed && r.responses.length > 1 && <p className="mt-1 max-w-prose text-sm">{t('stillOpen')}</p>}
        </section>
      )}
      <section aria-label={t('request')} className="grid gap-x-16 gap-y-8 py-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <p lang={lang} className="max-w-prose break-words whitespace-pre-wrap">{r.details}</p>
        {shown.length > 0 && <SpecRows fields={r.fields} translations={asWritten} only={shown} className="content-start" />}
      </section>
      <OfferTable responses={r.responses} conversations={conversations} />
      <Dialog open={asking} onOpenChange={(o) => !o && leave()} title={t('closeTitle')} footer={<><Button variant="quiet" onClick={leave}>{c('cancel')}</Button><Button busy={busy} onClick={() => void close()}>{t('close')}</Button></>}><p>{t('closeBody')}</p></Dialog>
    </div>
  );
}
