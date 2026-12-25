'use client';
import { useState, type FormEvent } from 'react';
import { BadgeCheck, CircleAlert, Clock3, ShieldQuestion } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ManagedStorefront, VerificationStatus } from '@zelo/shared';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { useToast } from '@/components/ui/feedback';
import { Badge } from '@/components/ui/misc';
import { Section } from './form-parts';

const LOOK = { UNVERIFIED: { icon: ShieldQuestion, tone: 'neutral' }, PENDING: { icon: Clock3, tone: 'neutral' }, VERIFIED: { icon: BadgeCheck, tone: 'ok' }, REJECTED: { icon: CircleAlert, tone: 'alert' } } as const;

export function VerificationBadge({ status }: { status: VerificationStatus }) {
  const t = useTranslations('selling.verify.status');
  const { icon: Icon, tone } = LOOK[status];
  return <Badge tone={tone}><Icon className="size-3.5" aria-hidden />{t(status)}</Badge>;
}

/** Where the company stands, what the administrator said, and the number to send. */
export function Verification({ shop, isDemo, canEdit, renaming, onChanged }: { shop: ManagedStorefront; isDemo: boolean; canEdit: boolean; renaming: boolean; onChanged: () => Promise<unknown> }) {
  const t = useTranslations('selling.verify');
  const err = useTranslations('selling.errors');
  const c = useTranslations('common');
  const toast = useToast();
  const [again, setAgain] = useState(false);
  const [number, setNumber] = useState('');
  const [bad, setBad] = useState(false);
  const [busy, setBusy] = useState(false);
  const { status } = shop;
  const asks = status === 'UNVERIFIED' || status === 'REJECTED' || again;
  const send = async (e: FormEvent) => {
    e.preventDefault();
    const n = number.trim();
    if (n.length < 5) { setBad(true); return; }
    setBusy(true);
    try {
      const r = await api.post<{ status: VerificationStatus }>('/manage/verification', { licenseNumber: n });
      // A number that is already on file leaves a verified company verified.
      toast.ok(r.status === 'VERIFIED' ? t('unchanged') : t('sent'));
      setNumber('');
      setAgain(false);
      await onChanged();
    } catch (x) { toast.fail(x); } finally { setBusy(false); }
  };
  return (
    <Section id="verification" title={t('title')} aside={<VerificationBadge status={status} />}>
      <p className="max-w-prose">{t(status)}</p>
      {status === 'REJECTED' && <blockquote className="mt-4 max-w-prose rounded-md bg-alert-tint px-4 py-3 text-sm"><p className="font-semibold text-alert">{t('note')}</p><p className="mt-1 whitespace-pre-wrap">{shop.statusNote || t('noNote')}</p></blockquote>}
      {shop.licenseNumber && <p className="mt-4 text-sm"><span className="text-steel">{t('onFile')}</span> <span className="data font-medium break-all">{shop.licenseNumber}</span></p>}
      {isDemo ? <p className="mt-4 text-sm text-steel">{t('demo')}</p> : !canEdit ? <p className="mt-4 text-sm text-steel">{t('role')}</p> : renaming ? <p className="mt-4 text-sm font-medium">{t('saveFirst')}</p> : asks ? (
        <form onSubmit={(e) => void send(e)} noValidate className="mt-5 flex max-w-xl flex-wrap items-start gap-3">
          <Field label={t('license')} hint={t('licenseHint')} error={bad ? err('licenseBad') : null} className="min-w-60 flex-1"><Input className="data" value={number} maxLength={60} autoComplete="off" autoFocus={again} onChange={(e) => { setNumber(e.target.value); setBad(false); }} /></Field>
          <div className="flex gap-2 sm:mt-6.5"><Button type="submit" busy={busy}>{t('send')}</Button>{again && <Button variant="quiet" onClick={() => { setAgain(false); setBad(false); }}>{c('cancel')}</Button>}</div>
        </form>
      ) : <Button variant="secondary" size="sm" className="mt-4 h-10" onClick={() => setAgain(true)}>{t('change')}</Button>}
    </Section>
  );
}
