'use client';
import { useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import type { OrderDetail, OrderStage } from '@zelo/shared';
import { ApiFailure } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/field';
import { Dialog } from '@/components/ui/overlay';
import { DesignPicture } from './design-picture';
import { canSkipSample } from './order-flow';
import { useOrderAction } from './use-order-action';

const CARRIERS = ['DHL Express', 'FedEx', 'UPS', 'SF Express 顺丰速运', 'EMS', 'Maersk', 'COSCO Shipping'];
export type StageAsk = { stage: OrderStage; skipSample?: boolean };

/** Moves the order one step on, with an optional word to the other side. Shipping also needs carrier and tracking number. */
export function StageDialog({ order, ask, onClose }: { order: OrderDetail; ask: StageAsk | null; onClose: () => void }) {
  return ask && <Form key={ask.stage} order={order} ask={ask} onClose={onClose} />;
}
function Form({ order, ask, onClose }: { order: OrderDetail; ask: StageAsk; onClose: () => void }) {
  const t = useTranslations('buying.move');
  const c = useTranslations('common');
  const { busy, run } = useOrderAction(order.id);
  const [errors, setErrors] = useState<Partial<Record<'note' | 'carrier' | 'trackingNumber', string>>>({});
  const { stage, skipSample } = ask;
  const ships = stage === 'SHIPPED';
  const outdated = !busy && (skipSample ? !canSkipSample(order) : order.nextStage !== stage);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const word = (k: string) => String(data.get(k) ?? '').trim();
    const missing = { ...(skipSample && !word('note') ? { note: t('skipRequired') } : {}), ...(ships && !word('carrier') ? { carrier: t('required') } : {}), ...(ships && !word('trackingNumber') ? { trackingNumber: t('required') } : {}) };
    setErrors(missing);
    const [first] = Object.keys(missing);
    if (first) { e.currentTarget.querySelector<HTMLElement>(`[name="${first}"]`)?.focus(); return; }
    const failed = await run('stage', { stage, note: word('note') || undefined, ...(ships ? { carrier: word('carrier'), trackingNumber: word('trackingNumber') } : {}) }, t('done'));
    if (!failed) onClose();
    else if (failed instanceof ApiFailure && failed.fields) setErrors(Object.fromEntries(Object.keys(failed.fields).map((k) => [k, t('required')])));
  };
  const title = skipSample ? t('skipTitle') : stage === 'DELIVERED' ? t('deliverTitle') : t(`mine.${stage as 'PACKING'}`);
  const body = skipSample ? t('skipBody') : stage === 'SAMPLE_PRODUCTION' ? t('body.SAMPLE_PRODUCTION_ONLY') : t(`body.${stage as 'PACKING'}`);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={title} description={body}
      footer={<><Button variant="quiet" onClick={onClose}>{c('cancel')}</Button><Button type="submit" form="stage-form" busy={busy} disabled={outdated}>{ships ? t('shipConfirm') : t(`act.${stage as 'PACKING'}`)}</Button></>}>
      <form id="stage-form" noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
        {outdated && <p role="alert" className="rounded-md bg-alert-tint px-3 py-2 text-sm text-alert">{t('outdated')}</p>}
        {stage === 'DESIGN_APPROVED' && <ul className="grid grid-cols-2 gap-4">{order.designs.map((d) => <li key={d.versionId}><DesignPicture design={d} /></li>)}</ul>}
        {ships && <>
          <Field label={t('carrier')} error={errors.carrier}><Input name="carrier" maxLength={60} list="carriers" placeholder={t('carrierExample')} autoComplete="off" /></Field>
          <datalist id="carriers">{CARRIERS.map((x) => <option key={x} value={x} />)}</datalist>
          <Field label={t('trackingNumber')} error={errors.trackingNumber}><Input name="trackingNumber" maxLength={60} autoComplete="off" spellCheck={false} className="data" /></Field>
        </>}
        <Field label={skipSample ? t('skipReason') : t('note')} optional={skipSample ? undefined : c('optional')} hint={t('noteHint')} error={errors.note}><Textarea name="note" maxLength={500} placeholder={skipSample ? t('skipExample') : undefined} /></Field>
      </form>
    </Dialog>
  );
}
