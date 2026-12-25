'use client';
import { useRef } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { formatMoney, type Locale, type OrderDetail, type PaymentView } from '@zelo/shared';
import { newId } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/misc';
import { Money } from '@/components/ui/money';
import { Dialog } from '@/components/ui/overlay';
import { useOrderAction } from './use-order-action';

/** Asks once before a payment is recorded, and says plainly that it is not a real one. */
export function PayDialog({ order, payment, onClose }: { order: OrderDetail; payment: PaymentView | null; onClose: () => void }) {
  const t = useTranslations('buying.payments');
  const m = useTranslations('buying.move');
  const c = useTranslations('common');
  const locale = useLocale() as Locale;
  const { busy, run } = useOrderAction(order.id);
  const key = useRef(newId());
  const now = payment && order.payments.find((p) => p.id === payment.id);
  const outdated = !!payment && now?.status !== 'DUE';
  const pay = async () => { const failed = await run('pay', { paymentId: payment!.id, idempotencyKey: `${key.current}-${payment!.sequence}` }, t('done')); if (!failed) onClose(); };
  const label = payment && (t.has(`labels.${payment.label}`) ? t(`labels.${payment.label}`) : payment.label);
  return (
    <Dialog open={!!payment} onOpenChange={(o) => !o && onClose()} title={t('confirmTitle')} description={t('confirmBody')} footer={<><Button variant="quiet" onClick={onClose}>{c('cancel')}</Button><Button busy={busy} disabled={outdated} onClick={() => void pay()}>{payment && t('pay', { amount: formatMoney(payment.amount, payment.currency, locale) })}</Button></>}>
      {outdated && !busy && <p role="alert" className="mb-4 rounded-md bg-alert-tint px-3 py-2 text-sm text-alert">{m('outdated')}</p>}
      {payment && <div className="flex items-center justify-between gap-4"><span className="flex flex-wrap items-center gap-2">{label}<Badge>{t('simulated')}</Badge></span><Money amount={payment.amount} currency={payment.currency} className="text-xl font-semibold" /></div>}
    </Dialog>
  );
}
