'use client';
import { useState, type ReactNode } from 'react';
import { ArrowLeft, MessageSquareText, RotateCcw } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import type { CartView, OrderDetail, PaymentView } from '@zelo/shared';
import { Link, useRouter } from '@/i18n/routing';
import { api, ApiFailure } from '@/lib/api';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/button';
import { ErrorState, Skeleton, useToast } from '@/components/ui/feedback';
import { Badge, DemoBadge, T } from '@/components/ui/misc';
import { Money } from '@/components/ui/money';
import { Time } from '@/components/ui/time';
import { StartChat } from '@/components/chat/start-chat';
import { Place, Words } from '@/components/deals/offer-words';
import { SpecRows } from '@/components/deals/spec-rows';
import { AddressText } from '../buying/address-form';
import { SupplierName } from '../buying/company';
import { VariantText } from '../buying/options';
import { Thumb } from '../selling/thumb';
import { DesignPicture } from './design-picture';
import { NextMove } from './next-move';
import { AddressDialog, CancelDialog, ReviewDialog } from './order-dialogs';
import { firstDue } from './order-flow';
import { PayDialog } from './pay-dialog';
import { StageDialog, type StageAsk } from './stage-dialog';
import { useReturnFocus } from './use-return-focus';
import { OrderStatusBadge } from './status';
import { Timeline } from './timeline';
import { useOrder } from './use-order';
import { useOrderAction } from './use-order-action';

/** What the order itself does not say, read from its conversation. */
export interface OrderExtras { specTranslations: Partial<Record<string, string>> }

const Block = ({ id, title, aside, children, className }: { id: string; title: string; aside?: ReactNode; children: ReactNode; className?: string }) => (
  <section aria-labelledby={id} className={className}><div className="mb-4 flex min-h-10 flex-wrap items-center justify-between gap-2 border-b-2 border-ink pb-1.5"><h2 id={id} className="text-lg">{title}</h2>{aside}</div>{children}</section>
);

function Items({ order: o, onReview }: { order: OrderDetail; onReview: (item: OrderDetail['items'][number]) => void }) {
  const t = useTranslations('buying.order');
  const r = useTranslations('buying.review');
  const k = useTranslations('buying.cart');
  const format = useFormatter();
  // One review per product, however many colors and sizes of it were bought.
  const lastOf = new Map(o.items.map((i) => [i.productId, i.id]));
  const reviewed = new Set(o.items.filter((i) => i.reviewed).map((i) => i.productId));
  const words = (text: string) => <Words text={text} translations={o.terms?.translations ?? {}} />;
  const row = (label: ReactNode, value: ReactNode, key?: string) => <div key={key} className="flex justify-between gap-4"><dt className="min-w-0 text-steel wrap-anywhere">{label}</dt><dd className="data text-right">{value}</dd></div>;
  return (
    <>
      <table className="w-full text-sm wrap-normal">
        <thead className="sr-only md:not-sr-only md:table-header-group"><tr className="text-left text-steel"><th scope="col" className="pb-2 font-normal">{t('columns.item')}</th><th scope="col" className="hidden pb-2 text-right font-normal md:table-cell">{t('columns.quantity')}</th><th scope="col" className="hidden pb-2 text-right font-normal md:table-cell">{t('columns.unit')}</th><th scope="col" className="pb-2 text-right font-normal">{t('columns.total')}</th></tr></thead>
        <tbody className="divide-y border-b">
          {o.items.map((i) => (
            <tr key={i.id} className="align-top">
              <td className="py-3.5 pr-4">
                <div className="flex gap-4">
                  <Thumb image={i.image} px={300} className="size-16 rounded-md" />
                  <div className="min-w-0">
                    <div className="font-medium wrap-anywhere">{i.productSlug ? <Link href={`/product/${i.productSlug}`} className="-my-2.5 inline-block py-2.5 underline-offset-4 hover:underline"><T text={i.title} /></Link> : i.description && !i.productId ? words(i.description) : <T text={i.title} />}</div>
                    {/* The product name says which goods these are. What was agreed about them stands below it. */}
                    {i.productId && i.description && !Object.values(i.title).includes(i.description) && <div className="mt-0.5 wrap-anywhere">{words(i.description)}</div>}
                    <p className="mt-0.5 text-steel"><VariantText options={i.options} /></p>
                    <p className="data mt-0.5 text-steel md:hidden">{format.number(i.quantity)} × <Money amount={i.unitPrice} currency={o.currency} /></p>
                    {o.mySide === 'BUYER' && o.status === 'DELIVERED' && i.productId && lastOf.get(i.productId) === i.id && (reviewed.has(i.productId) ? <Badge tone="ok" className="mt-2">{r('done')}</Badge> : <Button size="sm" variant="secondary" className="mt-2 h-10" onClick={() => onReview(i)}>{r('write')}</Button>)}
                  </div>
                </div>
              </td>
              <td className="data hidden py-3.5 pl-4 text-right md:table-cell">{format.number(i.quantity)}</td>
              <td className="hidden py-3.5 pl-4 text-right md:table-cell"><Money amount={i.unitPrice} currency={o.currency} /></td>
              <td className="py-3.5 pl-4 text-right font-medium"><Money amount={i.lineTotal} currency={o.currency} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="mt-4 ml-auto flex max-w-sm flex-col gap-1.5 text-sm">
        {row(t('goods'), <Money amount={o.subtotal} currency={o.currency} />)}
        {o.fees.map((f, n) => row(<>{f.kind === 'CUSTOM' && f.label ? null : t.has(`feeKinds.${f.kind}`) ? t(`feeKinds.${f.kind}`) : f.kind}{f.label && <div className="text-ink">{words(f.label)}</div>}</>, <Money amount={f.amount} currency={o.currency} />, `fee-${n}`))}
        {row(t('shipping'), o.shippingCost ? <Money amount={o.shippingCost} currency={o.currency} /> : o.quoteNumber ? t('notIncluded') : o.kind === 'WHOLESALE' ? k('shippingAgreed') : k('shippingFree'))}
        <div className="mt-1 flex items-baseline justify-between gap-4 border-t pt-3"><dt className="font-semibold">{t('total')}</dt><dd><Money amount={o.total} currency={o.currency} className="text-xl font-semibold" /></dd></div>
      </dl>
    </>
  );
}

/** The rest of the accepted offer: who delivers where, and what else was written on it. */
function Terms({ terms, incoterms }: { terms: NonNullable<OrderDetail['terms']>; incoterms: boolean }) {
  const t = useTranslations('buying.order');
  const q = useTranslations('deals.quote');
  return (
    <div className="flex flex-col gap-3 text-sm">
      <dl><dt className="text-steel">{q('incoterm')}</dt><dd className="mt-0.5 font-medium wrap-anywhere">{incoterms ? q(`incoterms.${terms.incoterm as 'FOB'}`) : terms.incoterm}{terms.place && <div><Place text={terms.place} translations={terms.translations} /></div>}</dd></dl>
      {terms.note && <div className="rounded-md bg-mist px-3 py-2.5 wrap-anywhere"><p className="mb-1 text-xs text-steel">{t('offerNote')}</p><div><Words text={terms.note} translations={terms.translations} /></div></div>}
    </div>
  );
}

function Designs({ order: o }: { order: OrderDetail }) {
  const t = useTranslations('buying.order');
  const c = useTranslations('common');
  const { busy, run } = useOrderAction(o.id);
  return (
    <>
      {o.designs.length > 0 && <ul className="grid grid-cols-2 gap-6 sm:grid-cols-3">{o.designs.map((d) => <li key={d.versionId}><DesignPicture design={d} /><p className="text-xs text-steel">{t('design')}{d.addedAt && <span className="block">{t('designAdded')} <Time value={d.addedAt} format="full" /></span>}</p>{d.image?.isAi && <p className="text-xs text-steel">{c('aiImageHint')}</p>}</li>)}</ul>}
      {o.designsToAdd.length > 0 && (
        <section aria-labelledby="designs-to-add" className={cn('rounded-md bg-mist px-4 py-4', o.designs.length > 0 && 'mt-6')}>
          <h3 id="designs-to-add" className="text-base">{t('designsToAdd')}</h3><p className="mt-1 max-w-prose text-sm text-steel">{t('designsToAddBody')}</p>
          <ul className="mt-4 grid grid-cols-2 gap-6 sm:grid-cols-3">{o.designsToAdd.map((d) => <li key={d.versionId}><DesignPicture design={d} /><Button size="sm" variant="secondary" className="mt-2 h-10" busy={busy} aria-label={t('addDesignNamed', { title: d.title, version: d.version })} onClick={() => void run('designs', { versionId: d.versionId }, t('designDone'))}>{t('addDesign')}</Button></li>)}</ul>
        </section>
      )}
    </>
  );
}

function Payments({ order: o, onPay }: { order: OrderDetail; onPay: (p: PaymentView) => void }) {
  const t = useTranslations('buying.payments');
  const due = firstDue(o.payments);
  return (
    <>
      <ul className="divide-y">
        {o.payments.map((p) => (
          <li key={p.id} className="py-3 first:pt-0">
            <div className="flex items-baseline justify-between gap-4"><span className="font-medium">{t.has(`labels.${p.label}`) ? t(`labels.${p.label}`) : p.label}</span><Money amount={p.amount} currency={p.currency} className={cn('font-semibold', p.status === 'VOID' && 'font-normal text-steel line-through')} /></div>
            <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-steel"><Badge tone={p.status === 'PAID' ? 'ok' : p.status === 'DUE' ? 'solid' : 'neutral'}>{t(`status.${p.status}`)}</Badge>{p.paidAt && <Time value={p.paidAt} />}</div>
            {p.status === 'DUE' && o.mySide === 'BUYER' && (p.id === due?.id ? <Button size="sm" variant="secondary" className="mt-2.5 h-10" onClick={() => onPay(p)}>{t('payNow')}</Button> : <p className="mt-1.5 text-xs text-steel">{t('earlierFirst')}</p>)}
          </li>
        ))}
      </ul>
      <p className="border-t pt-3 text-xs text-steel">{t('simulatedNote')}</p>
    </>
  );
}

export function OrderScreen({ id, extras }: { id: string; extras: OrderExtras }) {
  const t = useTranslations('buying.order');
  const kinds = useTranslations('buying.kinds');
  const pay = useTranslations('buying.payments');
  const query = useOrder(id);
  const client = useQueryClient();
  const router = useRouter();
  const toast = useToast();
  const [paying, setPaying] = useState<PaymentView | null>(null);
  const [stage, setStage] = useState<StageAsk | null>(null);
  const [open, setOpen] = useState<'cancel' | 'address' | null>(null);
  const [review, setReview] = useState<OrderDetail['items'][number] | null>(null);
  const [adding, setAdding] = useState(false);
  useReturnFocus(!!(paying || stage || open || review), 'next-move');
  if (query.isPending) return <Skeleton className="h-96" />;
  const o = query.data;
  if (!o) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  const buyer = o.mySide === 'BUYER';
  const again = async () => {
    setAdding(true);
    try {
      client.setQueryData(['cart'], await api.post<CartView>(`/orders/${id}/reorder`));
      void client.invalidateQueries({ queryKey: ['me'] });
      toast.ok(t('againDone'));
      router.push('/cart');
    } catch (e) { setAdding(false); toast.fail(e instanceof ApiFailure && e.code === 'OUT_OF_STOCK' ? t('againGone') : e); }
  };
  const addressOpen = o.status === 'AWAITING_PAYMENT' || o.status === 'IN_PROGRESS';
  const canReview = buyer && o.status === 'DELIVERED' && o.items.some((i) => i.productId && !o.items.some((x) => x.productId === i.productId && x.reviewed));
  const buyerName = <span className="flex flex-wrap items-center gap-2.5 font-semibold"><T text={o.buyer.names} fallback={o.buyer.name} />{o.buyer.isDemo && <DemoBadge />}</span>;
  const party = (label: string, name: ReactNode) => <div className="flex flex-wrap items-baseline gap-x-2 text-sm"><dt className="text-steel">{label}</dt><dd>{name}</dd></div>;
  const chat = o.conversationId ? <Button asChild variant="secondary"><Link href={`/messages/${o.conversationId}`}><MessageSquareText className="size-4.5" aria-hidden />{t('openChat')}</Link></Button>
    : o.mySide === 'ADMIN' ? null : <StartChat orderId={o.id} variant="secondary">{t(buyer ? 'askSupplier' : 'askBuyer')}</StartChat>;
  return (
    <>
      <Link href="/orders" className="-ml-1 inline-flex min-h-10 items-center gap-1.5 px-1 text-sm text-navy underline-offset-4 hover:underline"><ArrowLeft className="size-4" aria-hidden />{t('back')}</Link>
      <header className="mt-2 mb-7 flex flex-wrap items-start justify-between gap-x-8 gap-y-5">
        <div className="grid min-w-0 flex-1 basis-80 grid-cols-[5rem_minmax(0,1fr)] items-center gap-x-5 gap-y-3 md:grid-cols-[7rem_minmax(0,1fr)] md:gap-y-2">
          <Thumb image={o.image} px={300} className="size-20 rounded-md md:row-span-2 md:size-28" />
          <h1 className="text-xl md:self-end md:text-2xl"><T text={o.title} /></h1>
          <div className="col-span-2 min-w-0 md:col-span-1 md:col-start-2 md:self-start">
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm"><OrderStatusBadge status={o.status} /><span className="data font-medium">{t('number', { number: o.number })}</span><span>{kinds(o.kind)}</span><span className="text-steel">{t('placedOn')} <Time value={o.createdAt} /></span>{o.quoteNumber && <span className="data text-steel">{o.conversationId && o.mySide !== 'ADMIN' ? <Link href={`/messages/${o.conversationId}?tab=quotes`} className="-my-2.5 inline-block py-2.5 underline underline-offset-4">{t('fromQuote', { number: o.quoteNumber })}</Link> : t('fromQuote', { number: o.quoteNumber })}</span>}</p>
            <dl className="mt-2 flex flex-wrap gap-x-6 gap-y-1">
              {o.mySide !== 'SUPPLIER' && party(t('supplier'), <SupplierName supplier={o.supplier} />)}
              {!buyer && party(t('buyer'), buyerName)}
            </dl>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {chat}
          {buyer && !o.quoteNumber && <Button variant="secondary" busy={adding} icon={<RotateCcw className="size-4.5" aria-hidden />} onClick={() => void again()}>{t('again')}</Button>}
        </div>
      </header>
      {o.mySide === 'ADMIN' && <p className="mb-4 rounded-md border border-line-strong px-4 py-3 text-sm">{t('adminView')}</p>}
      <NextMove order={o} onPay={setPaying} onStage={setStage} onAddress={() => setOpen('address')} canReview={canReview} />

      <div className="mt-12 grid items-start gap-12 lg:grid-cols-[minmax(0,1fr)_21rem] lg:gap-16">
        <div className="flex min-w-0 flex-col gap-14">
          <Block id="progress" title={t('progress')}><Timeline order={o} /></Block>
          <Block id="items" title={t('items')}><Items order={o} onReview={setReview} /></Block>
          {(o.designs.length > 0 || o.designsToAdd.length > 0) && <Block id="designs" title={t('designs')}><Designs order={o} /></Block>}
          {o.spec && Object.keys(o.spec).length > 0 && (
            <Block id="agreed" title={t('agreed')}>
              <p className="-mt-1 mb-5 text-sm text-steel">{t('agreedBody')}</p>
              <SpecRows fields={o.spec} translations={extras.specTranslations} />
            </Block>
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-12">
          <Block id="payments" title={pay('title')}><Payments order={o} onPay={setPaying} /></Block>
          {o.terms && <Block id="terms" title={t('terms')}><Terms terms={o.terms} incoterms={['EXW', 'FOB', 'CIF', 'DAP', 'DDP'].includes(o.terms.incoterm)} /></Block>}
          <Block id="deliver-to" title={t('deliverTo')} aside={buyer && addressOpen && o.shippingAddress && <Button size="sm" variant="quiet" className="-mr-3 h-10" onClick={() => setOpen('address')}>{t('changeAddress')}</Button>}>
            {o.shippingAddress ? <AddressText address={o.shippingAddress} /> : <div className="flex flex-col items-start gap-3 text-sm"><p>{buyer ? t('noAddressBuyer') : o.mySide === 'SUPPLIER' ? t('noAddressSupplier') : t('noAddressAdmin')}</p>{buyer && addressOpen && <Button size="sm" variant="secondary" className="h-10" onClick={() => setOpen('address')}>{t('addAddress')}</Button>}</div>}
          </Block>
          {o.canCancel && <Button variant="danger" className="self-start" onClick={() => setOpen('cancel')}>{t('cancel')}</Button>}
        </div>
      </div>

      <PayDialog order={o} payment={paying} onClose={() => setPaying(null)} />
      <StageDialog order={o} ask={stage} onClose={() => setStage(null)} />
      {open === 'cancel' && <CancelDialog order={o} onClose={() => setOpen(null)} />}
      {open === 'address' && <AddressDialog order={o} onClose={() => setOpen(null)} />}
      {review && <ReviewDialog order={o} item={review} onClose={() => setReview(null)} />}
    </>
  );
}
