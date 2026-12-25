'use client';
import { useMemo, useRef, useState, type FormEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { CURRENCIES, FEE_KINDS, INCOTERMS, formatMoney, quoteTotals, type Currency, type Locale, type QuoteDraft, type QuoteInput, type QuoteView, type SpecView } from '@zelo/shared';
import { ApiFailure, api, newId } from '@/lib/api';
import { dayFromNow, dayOf, endOfDay, fromMinor, toCount, toMinor } from '@/lib/parse';
import { Button, IconButton } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/field';
import { useToast } from '@/components/ui/feedback';
import { Money } from '@/components/ui/money';
import type { PriceHint } from './quote-start';
import { SpecRows } from './spec-rows';

type Steps = QuoteInput['milestones'];
const TERMS: Record<string, Steps> = {
  full: [{ label: 'FULL', percent: 100 }],
  d30: [{ label: 'DEPOSIT', percent: 30 }, { label: 'BEFORE_SHIPMENT', percent: 70 }],
  d50: [{ label: 'DEPOSIT', percent: 50 }, { label: 'BEFORE_SHIPMENT', percent: 50 }],
};
const line = (i?: { description?: string; quantity?: number; unitPrice?: number }) => ({ key: newId(), description: i?.description ?? '', quantity: i?.quantity ? String(i.quantity) : '', price: fromMinor(i?.unitPrice || undefined) });
const fee = (f?: { kind: (typeof FEE_KINDS)[number]; label?: string; amount: number }) => ({ key: newId(), kind: f?.kind ?? ('SAMPLE' as (typeof FEE_KINDS)[number]), label: f?.label ?? '', amount: fromMinor(f?.amount) });

/** One form for a first quote and for a counteroffer. The total is worked out as you type and again by the server. */
export function QuoteForm({ start, spec, target, hintsFor, onDone, onCancel, onStale, onMoved }: { start: QuoteDraft; spec: SpecView | null; /** Known prices for a first quote about one product. */ hintsFor?: (quantity: number | null) => PriceHint[]; target: { conversationId: string } | { quoteId: string; baseVersion: number }; onDone: (q: QuoteView) => void; onCancel: () => void; onStale: () => void; onMoved: () => void }) {
  const t = useTranslations('deals.quote');
  const c = useTranslations('common');
  const locale = useLocale() as Locale;
  const toast = useToast();
  const [currency, setCurrency] = useState<Currency>(start.currency ?? 'USD');
  const [items, setItems] = useState(() => (start.items?.length ? start.items : [undefined]).map((i) => line(i)));
  const [fees, setFees] = useState(() => (start.fees ?? []).map((f) => fee(f)));
  const [shipping, setShipping] = useState(fromMinor(start.shippingCost || undefined));
  const startTerm = Object.entries(TERMS).find(([, v]) => JSON.stringify(v) === JSON.stringify(start.milestones))?.[0];
  const [term, setTerm] = useState(startTerm ?? (start.milestones ? 'same' : 'd30'));
  // The offer is made on one version of the details sheet: the one its author has read.
  const [read, setRead] = useState(spec?.version ?? 0);
  const moved = (spec?.version ?? 0) !== read;
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);

  const parsed = useMemo(() => ({
    items: items.map((i) => ({ description: i.description.trim(), quantity: toCount(i.quantity), unitPrice: toMinor(i.price) })),
    fees: fees.map((f) => ({ kind: f.kind, label: f.label.trim(), amount: toMinor(f.amount) })),
    shipping: shipping.trim() ? toMinor(shipping) : 0,
  }), [items, fees, shipping]);
  const okItem = (i: (typeof parsed.items)[number]) => !!i.description && !!i.quantity && !!i.unitPrice;
  const valid = parsed.items.every(okItem) && parsed.fees.every((f) => f.amount !== null) && parsed.shipping !== null;
  const totals = quoteTotals({ items: parsed.items.map((i) => ({ description: '', quantity: i.quantity ?? 0, unitPrice: i.unitPrice ?? 0 })), fees: parsed.fees.map((f) => ({ ...f, amount: f.amount ?? 0 })), shippingCost: parsed.shipping ?? 0 });
  const set = <R extends { key: string }>(put: (fn: (rows: R[]) => R[]) => void, key: string, change: Partial<R>) => put((rows) => rows.map((r) => (r.key === key ? { ...r, ...change } : r)));

  // With several lines nobody knows which of them the known prices are about.
  const hints = items.length === 1 ? (hintsFor?.(parsed.items[0]!.quantity) ?? []) : [];
  const price = useRef<HTMLInputElement>(null);

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setTried(true);
    if (!valid) { toast.fail(t('fixFields')); return; }
    const data = new FormData(e.currentTarget);
    const note = String(data.get('note') ?? '').trim();
    const place = String(data.get('place') ?? '').trim();
    const body: QuoteInput = {
      currency, items: parsed.items.map((i) => ({ description: i.description, quantity: i.quantity!, unitPrice: i.unitPrice! })), fees: parsed.fees.map((f) => ({ ...f, amount: f.amount! })), shippingCost: parsed.shipping!,
      incoterm: data.get('incoterm') as QuoteInput['incoterm'], incotermPlace: place || undefined, leadTimeDays: Number(data.get('lead')), validUntil: endOfDay(String(data.get('valid'))),
      milestones: term === 'same' ? start.milestones! : TERMS[term]!, note: note || undefined, noteLocale: note ? locale : undefined, specVersion: read,
    };
    setBusy(true);
    try {
      const q = 'quoteId' in target ? await api.post<QuoteView>(`/quotes/${target.quoteId}/revisions`, { ...body, baseVersion: target.baseVersion }) : await api.post<QuoteView>(`/conversations/${target.conversationId}/quotes`, body);
      toast.ok('quoteId' in target ? t('counterSent') : t('sent'));
      onDone(q);
    } catch (err) {
      toast.fail(err);
      if (err instanceof ApiFailure && ['QUOTE_CHANGED', 'QUOTE_CLOSED', 'QUOTE_EXPIRED'].includes(err.code)) onStale();
      else if (err instanceof ApiFailure && err.code === 'CONFLICT') onMoved();
    } finally { setBusy(false); }
  };

  return (
    <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-5" noValidate={false}>
      {spec && (moved
        ? <div role="alert" className="flex flex-col gap-3 rounded-md bg-alert-tint px-4 py-3 text-sm"><p className="font-medium text-alert">{t('sheetNew', { n: spec.version })}</p><SpecRows fields={spec.fields} translations={spec.translations[locale]} /><Button size="sm" variant="secondary" className="self-start" onClick={() => setRead(spec.version)}>{t('sheetRead', { n: spec.version })}</Button></div>
        : <details className="rounded-md bg-mist px-4 py-2 text-sm"><summary className="flex min-h-10 items-center font-medium">{t('onSheet', { n: spec.version })}</summary><SpecRows className="mt-2 mb-2" fields={spec.fields} translations={spec.translations[locale]} /></details>)}
      <Field label={c('currency')} className="w-40"><Select value={currency} onChange={(e) => setCurrency(e.target.value as Currency)}>{CURRENCIES.map((x) => <option key={x}>{x}</option>)}</Select></Field>
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-2 text-sm font-semibold">{t('items')}</legend>
        {items.map((i, n) => (
          <div key={i.key} className="grid grid-cols-[1fr_1fr_auto] gap-2 rounded-md bg-mist p-3">
            <Field label={t('description')} className="col-span-3" error={tried && !parsed.items[n]!.description ? t('required') : null}><Input value={i.description} maxLength={300} onChange={(e) => set(setItems, i.key, { description: e.target.value })} /></Field>
            <Field label={t('quantity')} error={tried && !parsed.items[n]!.quantity ? t('badQuantity') : null}><Input value={i.quantity} inputMode="numeric" onChange={(e) => set(setItems, i.key, { quantity: e.target.value })} /></Field>
            <Field label={t('unitPrice')} error={tried && !parsed.items[n]!.unitPrice ? t('badPrice') : null}><Input ref={n === 0 ? price : undefined} value={i.price} inputMode="decimal" onChange={(e) => set(setItems, i.key, { price: e.target.value })} /></Field>
            <IconButton label={t('removeItem')} className="mt-6.5" disabled={items.length === 1} onClick={() => setItems((r) => r.filter((x) => x.key !== i.key))}><Trash2 className="size-4.5" /></IconButton>
            {hints.length > 0 && (
              <ul className="col-span-3 mt-1 flex flex-col divide-y rounded-md border bg-white px-3 text-sm">
                {hints.map((h) => (
                  <li key={h.kind} className="flex min-h-12 flex-wrap items-center justify-between gap-x-3 py-1">
                    <span>{h.kind === 'TARGET' ? t('hint.TARGET') : t('hint.LIST', { count: parsed.items[0]!.quantity! })} <Money amount={h.amount} currency={h.currency} className="ml-1 font-semibold" /></span>
                    {/* An amount in another currency is only shown: taking it would change what the number means. */}
                    {h.currency === currency
                      ? <Button size="sm" variant="secondary" className="h-10" aria-label={t('hint.useThis', { price: formatMoney(h.amount, h.currency, locale) })} onClick={() => { set(setItems, i.key, { price: fromMinor(h.amount) }); price.current?.focus(); }}>{t('hint.use')}</Button>
                      : <span className="text-xs text-steel">{t('hint.otherCurrency')}</span>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
        {items.length < 20 && <Button size="sm" variant="quiet" className="self-start" icon={<Plus className="size-4" />} onClick={() => setItems((r) => [...r, line()])}>{t('addItem')}</Button>}
      </fieldset>
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-2 text-sm font-semibold">{t('fees')}</legend>
        {fees.map((f, n) => (
          <div key={f.key} className="grid grid-cols-[1fr_1fr_auto] gap-2">
            <Field label={t('feeKind')}><Select value={f.kind} onChange={(e) => set(setFees, f.key, { kind: e.target.value as (typeof FEE_KINDS)[number] })}>{FEE_KINDS.map((k) => <option key={k} value={k}>{t(`feeKinds.${k}`)}</option>)}</Select></Field>
            <Field label={t('amount')} error={tried && parsed.fees[n]!.amount === null ? t('badPrice') : null}><Input value={f.amount} inputMode="decimal" onChange={(e) => set(setFees, f.key, { amount: e.target.value })} /></Field>
            <IconButton label={t('removeFee')} className="mt-6.5" onClick={() => setFees((r) => r.filter((x) => x.key !== f.key))}><Trash2 className="size-4.5" /></IconButton>
          </div>
        ))}
        {fees.length < 10 && <Button size="sm" variant="quiet" className="self-start" icon={<Plus className="size-4" />} onClick={() => setFees((r) => [...r, fee()])}>{t('addFee')}</Button>}
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('shipping')} hint={t('shippingHint')} error={tried && parsed.shipping === null ? t('badPrice') : null}><Input value={shipping} inputMode="decimal" onChange={(e) => setShipping(e.target.value)} placeholder="0" /></Field>
        <Field label={t('leadTime')} hint={t('leadTimeHint')}><Input name="lead" type="number" min={1} max={365} required defaultValue={start.leadTimeDays ?? 30} /></Field>
        <Field label={t('incoterm')}><Select name="incoterm" defaultValue={start.incoterm ?? 'FOB'}>{INCOTERMS.map((x) => <option key={x} value={x}>{t(`incoterms.${x}`)}</option>)}</Select></Field>
        <Field label={t('place')} optional={c('optional')}><Input name="place" maxLength={80} defaultValue={start.incotermPlace ?? ''} placeholder={t('placeExample')} /></Field>
        <Field label={t('payment')}><Select value={term} onChange={(e) => setTerm(e.target.value)}>{term === 'same' || (start.milestones && !startTerm) ? <option value="same">{t('terms.same')}</option> : null}{Object.keys(TERMS).map((k) => <option key={k} value={k}>{t(`terms.${k}`)}</option>)}</Select></Field>
        <Field label={t('validUntil')}><Input name="valid" type="date" required min={dayFromNow(0)} defaultValue={start.validUntil && new Date(start.validUntil) > new Date() ? dayOf(start.validUntil) : dayFromNow(14)} /></Field>
      </div>
      <Field label={t('note')} optional={c('optional')} hint={t('noteHint')}><Textarea name="note" maxLength={2000} rows={3} defaultValue={'quoteId' in target ? '' : (start.note ?? '')} /></Field>
      <div className="sticky -bottom-5 -mx-5 -mb-5 flex flex-wrap items-center justify-between gap-3 border-t bg-white px-5 py-3">
        <p className="data"><span className="text-sm text-steel">{t('total')}</span> <span className="ml-1 text-lg font-semibold" aria-live="polite">{formatMoney(totals.total, currency, locale)}</span></p>
        <div className="flex gap-2"><Button variant="quiet" onClick={onCancel}>{c('cancel')}</Button><Button type="submit" busy={busy} disabled={moved}>{'quoteId' in target ? t('sendCounter') : t('send')}</Button></div>
      </div>
    </form>
  );
}
