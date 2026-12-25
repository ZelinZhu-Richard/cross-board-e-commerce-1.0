'use client';
import { useMemo, useRef, useState, type FormEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { CURRENCIES, detectLocale, FEE_KINDS, foreignTo, INCOTERMS, LEAD_TIME_STARTS, formatMoney, pickText, quoteTotals, translationOf, type AssistQuote, type AssistQuoteField, type ConversationDetail, type Currency, type LeadTimeStart, type Locale, type QuoteInput, type QuoteView } from '@zelo/shared';
import { ApiFailure, api, newId } from '@/lib/api';
import { dayFromNow, fromMinor, toCount, toMinor } from '@/lib/parse';
import { Button, IconButton } from '@/components/ui/button';
import { Checkbox, Field, Input, Select, Textarea } from '@/components/ui/field';
import { useToast } from '@/components/ui/feedback';
import { AiMark } from '@/components/ui/misc';
import { Money } from '@/components/ui/money';
import { isListed, validMoment, type PriceHint } from './quote-start';
import { Place, Words } from './offer-words';
import { designsOn } from './offer-detail';
import { SpecRows } from './spec-rows';

type Steps = QuoteInput['milestones'];
const TERMS: Record<string, Steps> = {
  full: [{ label: 'FULL', percent: 100 }],
  d30: [{ label: 'DEPOSIT', percent: 30 }, { label: 'BEFORE_SHIPMENT', percent: 70 }],
  d50: [{ label: 'DEPOSIT', percent: 50 }, { label: 'BEFORE_SHIPMENT', percent: 50 }],
};
const line = (i?: { description?: string; quantity?: number; unitPrice?: number }, listed = false) => ({ key: newId(), description: i?.description ?? '', quantity: i?.quantity ? String(i.quantity) : '', price: fromMinor(i?.unitPrice || undefined), listed });
const fee = (f?: { kind: (typeof FEE_KINDS)[number]; label?: string; amount: number }) => ({ key: newId(), kind: f?.kind ?? ('SAMPLE' as (typeof FEE_KINDS)[number]), label: f?.label ?? '', amount: fromMinor(f?.amount) });

/** One form for a first quote and for a counteroffer. The total is worked out as you type and again by the server. */
export function QuoteForm({ start, notInChat = [], conversation, target, hintsFor, onDone, onCancel, onStale, onMoved }: { /** For a counteroffer, the offer it answers. */ start: AssistQuote & { /** The exact end of the offer it answers. A day nobody touched keeps it, whatever the time zones. */ validMoment?: string; translations?: QuoteView['revisions'][number]['translations'] }; /** Terms the assistant did not find in the chat. */ notInChat?: AssistQuoteField[]; conversation: ConversationDetail; /** Known prices for a first quote about one product. */ hintsFor?: (quantity: number | null) => PriceHint[]; target: { conversationId: string } | { quoteId: string; baseVersion: number }; onDone: (q: QuoteView) => void; onCancel: () => void; onStale: () => void; onMoved: () => void }) {
  const t = useTranslations('deals.quote');
  const c = useTranslations('common');
  const locale = useLocale() as Locale;
  const toast = useToast();
  const format = useFormatter();
  const { spec, product, designs } = conversation;
  const counter = 'quoteId' in target;
  const [currency, setCurrency] = useState<Currency>(start.currency ?? 'USD');
  const [items, setItems] = useState(() => (start.items?.length ? start.items : [undefined]).map((i) => line(i, !!i && (!!i.productId || (!counter && isListed(i.description, product))))));
  const [fees, setFees] = useState(() => (start.fees ?? []).map((f) => fee(f)));
  const [shipping, setShipping] = useState(fromMinor(start.shippingCost || undefined));
  const startTerm = Object.entries(TERMS).find(([, v]) => JSON.stringify(v) === JSON.stringify(start.milestones))?.[0];
  const [term, setTerm] = useState(startTerm ?? (start.milestones ? 'same' : 'd30'));
  // Approved designs go with the order only when the offer names them. A new quote starts with those no order has yet.
  // Words of the other side stay as they wrote them. The reader's language stands below, with a warning if a figure is wrong.
  const meaning = (text: string) => (start.translations && translationOf(start.translations, locale, text) ? <Words text={text} translations={start.translations} /> : undefined);
  const approved = designs.flatMap((d) => d.versions.filter((v) => v.approvedBy.length === 2 && (v.id === d.agreedVersionId || start.designVersionIds?.includes(v.id))).map((v) => ({ id: v.id, isNew: !d.agreedInOrder })));
  const [picked, setPicked] = useState(() => new Set(counter ? start.designVersionIds : approved.filter((v) => v.isNew).map((v) => v.id)));
  const [note, setNote] = useState(counter ? '' : (start.note ?? ''));
  // The offer is made on one version of the details sheet: the one its author has read.
  const [read, setRead] = useState(spec?.version ?? 0);
  const moved = (spec?.version ?? 0) !== read;
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);

  const parsed = useMemo(() => ({
    items: items.map((i) => ({ description: i.description.trim(), quantity: toCount(i.quantity), unitPrice: toMinor(i.price), productId: (i.listed && product?.id) || undefined })),
    fees: fees.map((f) => ({ kind: f.kind, label: f.label.trim(), amount: toMinor(f.amount) })),
    shipping: shipping.trim() ? toMinor(shipping) : 0,
  }), [items, fees, shipping]);
  const okItem = (i: (typeof parsed.items)[number]) => !!i.description && !!i.quantity && !!i.unitPrice;
  const okFee = (f: (typeof parsed.fees)[number]) => f.amount !== null && (f.kind !== 'CUSTOM' || !!f.label);
  const priced = parsed.items.every((i) => !!i.quantity && !!i.unitPrice) && parsed.fees.every((f) => f.amount !== null) && parsed.shipping !== null;
  const valid = priced && parsed.items.every(okItem) && parsed.fees.every(okFee);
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
    const words = note.trim();
    const place = String(data.get('place') ?? '').trim();
    const body: QuoteInput = {
      currency, items: parsed.items.map((i) => ({ description: i.description, quantity: i.quantity!, unitPrice: i.unitPrice!, productId: i.productId })), fees: parsed.fees.map((f) => ({ ...f, amount: f.amount! })), shippingCost: parsed.shipping!,
      incoterm: data.get('incoterm') as QuoteInput['incoterm'], incotermPlace: place || undefined, leadTimeDays: Number(data.get('lead')), leadTimeFrom: data.get('leadFrom') as LeadTimeStart, validUntil: validMoment(String(data.get('valid')), start),
      milestones: term === 'same' ? start.milestones! : TERMS[term]!, note: words || undefined, noteLocale: words ? (detectLocale(words) ?? locale) : undefined, specVersion: read,
      designVersionIds: approved.filter((v) => picked.has(v.id)).map((v) => v.id),
    };
    setBusy(true);
    try {
      const q = 'quoteId' in target ? await api.post<QuoteView>(`/quotes/${target.quoteId}/revisions`, { ...body, baseVersion: target.baseVersion }) : await api.post<QuoteView>(`/conversations/${target.conversationId}/quotes`, body);
      toast.ok(counter ? t('counterSent') : t('sent'));
      onDone(q);
    } catch (err) {
      toast.fail(err);
      if (err instanceof ApiFailure && ['QUOTE_CHANGED', 'QUOTE_CLOSED', 'QUOTE_EXPIRED'].includes(err.code)) onStale();
      else if (err instanceof ApiFailure && err.code === 'CONFLICT') onMoved();
    } finally { setBusy(false); }
  };

  return (
    <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-5" noValidate={false}>
      {notInChat.length > 0 && <div className="rounded-md bg-alert-tint px-4 py-3 text-sm"><p className="font-medium text-alert">{t('notInChat')}</p><ul className="mt-1 list-disc pl-5">{notInChat.map((f) => <li key={f}>{t(`draftFields.${f}`)}</li>)}</ul></div>}
      {spec && (moved
        ? <div role="alert" className="flex flex-col gap-3 rounded-md bg-alert-tint px-4 py-3 text-sm"><p className="font-medium text-alert">{t('sheetNew', { n: spec.version })}</p><SpecRows fields={spec.fields} translations={spec.translations[locale]} /><Button size="sm" variant="secondary" className="self-start" onClick={() => setRead(spec.version)}>{t('sheetRead', { n: spec.version })}</Button></div>
        : <details className="rounded-md bg-mist px-4 py-2 text-sm"><summary className="flex min-h-10 items-center font-medium">{t('onSheet', { n: spec.version })}</summary><SpecRows className="mt-2 mb-2" fields={spec.fields} translations={spec.translations[locale]} /></details>)}
      <Field label={c('currency')} className="w-40"><Select value={currency} onChange={(e) => setCurrency(e.target.value as Currency)}>{CURRENCIES.map((x) => <option key={x}>{x}</option>)}</Select></Field>
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-2 text-sm font-semibold">{t('items')}</legend>
        {items.map((i, n) => (
          <div key={i.key} className="grid grid-cols-[1fr_1fr_auto] gap-2 rounded-md bg-mist p-3">
            <Field label={t('description')} className="col-span-3" hint={meaning(i.description)} error={tried && !parsed.items[n]!.description ? t('required') : null}><Input value={i.description} maxLength={300} onChange={(e) => set(setItems, i.key, { description: e.target.value })} /></Field>
            <Field label={t('quantity')} error={tried && !parsed.items[n]!.quantity ? t('badQuantity') : null}><Input value={i.quantity} inputMode="numeric" onChange={(e) => set(setItems, i.key, { quantity: e.target.value })} /></Field>
            <Field label={t('unitPrice')} error={tried && !parsed.items[n]!.unitPrice ? t('badPrice') : null}><Input ref={n === 0 ? price : undefined} value={i.price} inputMode="decimal" onChange={(e) => set(setItems, i.key, { price: e.target.value })} /></Field>
            <IconButton label={t('removeItem')} className="mt-6.5" disabled={items.length === 1} onClick={() => setItems((r) => r.filter((x) => x.key !== i.key))}><Trash2 className="size-4.5" /></IconButton>
            {product && <Checkbox className="col-span-3" checked={i.listed} onChange={(e) => set(setItems, i.key, { listed: e.target.checked })} label={t('isListed', { title: pickText(product.title, locale) })} />}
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
            <Field label={t('feeKind')}><Select value={f.kind} onChange={(e) => set(setFees, f.key, { kind: e.target.value as (typeof FEE_KINDS)[number], label: '' })}>{FEE_KINDS.map((k) => <option key={k} value={k}>{t(`feeKinds.${k}`)}</option>)}</Select></Field>
            <Field label={t('amount')} error={tried && parsed.fees[n]!.amount === null ? t('badPrice') : null}><Input value={f.amount} inputMode="decimal" onChange={(e) => set(setFees, f.key, { amount: e.target.value })} /></Field>
            <IconButton label={t('removeFee')} className="mt-6.5" onClick={() => setFees((r) => r.filter((x) => x.key !== f.key))}><Trash2 className="size-4.5" /></IconButton>
            <Field label={t('feeName')} optional={f.kind === 'CUSTOM' ? undefined : c('optional')} className="col-span-3" hint={meaning(f.label)} error={tried && f.kind === 'CUSTOM' && !parsed.fees[n]!.label ? t('required') : null}><Input value={f.label} maxLength={120} onChange={(e) => set(setFees, f.key, { label: e.target.value })} /></Field>
          </div>
        ))}
        {fees.length < 10 && <Button size="sm" variant="quiet" className="self-start" icon={<Plus className="size-4" />} onClick={() => setFees((r) => [...r, fee()])}>{t('addFee')}</Button>}
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('shipping')} hint={t('shippingHint')} error={tried && parsed.shipping === null ? t('badPrice') : null}><Input value={shipping} inputMode="decimal" onChange={(e) => setShipping(e.target.value)} placeholder="0" /></Field>
        <Field label={t('leadTimeDays')}><Input name="lead" type="number" min={1} max={365} required defaultValue={start.leadTimeDays} /></Field>
        <Field label={t('leadTimeFrom')}><Select name="leadFrom" defaultValue={start.leadTimeFrom ?? 'FIRST_PAYMENT'}>{LEAD_TIME_STARTS.map((x) => <option key={x} value={x}>{t(`leadTimeStarts.${x}`)}</option>)}</Select></Field>
        <Field label={t('incoterm')}><Select name="incoterm" defaultValue={start.incoterm ?? 'FOB'}>{INCOTERMS.map((x) => <option key={x} value={x}>{t(`incoterms.${x}`)}</option>)}</Select></Field>
        <Field label={t('place')} optional={c('optional')} hint={start.incotermPlace && foreignTo(start.incotermPlace, locale) ? <Place text={start.incotermPlace} translations={start.translations ?? {}} /> : undefined}><Input name="place" maxLength={80} defaultValue={start.incotermPlace ?? ''} placeholder={t('placeExample')} /></Field>
        <Field label={t('payment')}><Select value={term} onChange={(e) => setTerm(e.target.value)}>{term === 'same' || (start.milestones && !startTerm) ? <option value="same">{format.list(start.milestones!.map((m) => `${t(`steps.${m.label}`)} ${m.percent}%`))}</option> : null}{Object.keys(TERMS).map((k) => <option key={k} value={k}>{t(`terms.${k}`)}</option>)}</Select></Field>
        <Field label={t('validUntil')} hint={t('validHint')}><Input name="valid" type="date" required min={dayFromNow(0)} defaultValue={start.validUntil && start.validUntil >= dayFromNow(0) ? start.validUntil : dayFromNow(14)} /></Field>
      </div>
      {designs.length > 0 && (
        <fieldset>
          <legend className="text-sm font-semibold">{t('designs')}</legend>
          {designsOn(approved.map((v) => v.id), designs).map(({ design, version: v }) => (
            <div key={v.id} className="flex items-center gap-3 py-1.5">
              {v.file && <span className="relative size-12 shrink-0 overflow-hidden rounded-md border bg-mist"><img src={v.file.url} alt="" className="size-full object-cover" />{(v.source === 'AI' || v.file.isAi) && <AiMark />}</span>}
              <Checkbox className="min-w-0 wrap-anywhere" checked={picked.has(v.id)} onChange={(e) => setPicked((old) => new Set(e.target.checked ? [...old, v.id] : [...old].filter((x) => x !== v.id)))} label={t('designNamed', { title: design.title, n: v.version })} />
            </div>
          ))}
          <p className="mt-1 text-xs text-steel">{approved.length ? t('designsHint') : t('designsNone')}</p>
        </fieldset>
      )}
      {counter && start.note && (
        <div className="rounded-md bg-mist px-4 py-3 text-sm wrap-anywhere">
          <p className="mb-1 text-xs text-steel">{t('earlierNote')}</p><div><Words text={start.note} translations={start.translations ?? {}} /></div>
          {note.trim() !== start.note && <Button size="sm" variant="secondary" className="mt-3" onClick={() => setNote(start.note!)}>{t('keepNote')}</Button>}
        </div>
      )}
      <Field label={t('note')} optional={c('optional')} hint={t('noteHint')}><Textarea name="note" maxLength={2000} rows={3} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      <div className="sticky -bottom-5 -mx-5 -mb-5 flex flex-wrap items-center justify-between gap-3 border-t bg-white px-5 py-3">
        <p className="data"><span className="text-sm text-steel">{t('total')}</span> <span className={priced ? 'ml-1 text-lg font-semibold' : 'ml-1 text-sm text-steel'} aria-live="polite">{priced ? formatMoney(totals.total, currency, locale) : t('totalPending')}</span></p>
        <div className="flex gap-2"><Button variant="quiet" onClick={onCancel}>{c('cancel')}</Button><Button type="submit" busy={busy} disabled={moved}>{counter ? t('sendCounter') : t('send')}</Button></div>
      </div>
    </form>
  );
}
