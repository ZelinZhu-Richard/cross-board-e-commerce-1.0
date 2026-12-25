'use client';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { CURRENCIES, type CategoryNode, type Currency, type Locale, type Page, type RfqDetail, type SupplierCard } from '@zelo/shared';
import { Link, useRouter } from '@/i18n/routing';
import { ApiFailure, api } from '@/lib/api';
import { dayFromNow, endOfDay, toCount } from '@/lib/parse';
import { Button, IconButton } from '@/components/ui/button';
import { useErrorText, useToast } from '@/components/ui/feedback';
import { Field, Input, Select, Textarea } from '@/components/ui/field';
import { Badge, T } from '@/components/ui/misc';
import { useRowFocus } from '@/components/ui/use-row-focus';
import { usePreferences } from '@/components/shell/preferences';
import { DETAIL_FIELDS, DETAIL_KEYS, fieldOf, forgetDraft, keepDraft, loadDraft, MAX_SUPPLIERS, toRfqInput, type RfqDraft, type RfqField } from './draft';
import type { SupplierFilter } from './supplier-path';
import { SupplierPicker } from './supplier-picker';

const LONG = new Set<string>(['materials', 'logo', 'packaging']);
/** Order on the page, so the first problem is the one that gets the focus. */
const ORDER: RfqField[] = ['title', 'details', 'productId', 'quantity', 'targetPrice', 'deliverBy', 'closesAt', ...DETAIL_KEYS, 'supplierOrgIds'];

export function RequestForm({ start, blank, origin, categories, suppliers, notFound }: {
  start: RfqDraft; blank: RfqDraft; origin: string; categories: CategoryNode[]; suppliers: { filter: SupplierFilter; page: Page<SupplierCard> } | null;
  /** Something in the link that is no longer on sale. */
  notFound: boolean;
}) {
  const t = useTranslations('requests.new');
  const c = useTranslations('common');
  const locale = useLocale() as Locale;
  const format = useFormatter();
  const { me, currency } = usePreferences();
  const who = me?.id ?? null;
  const router = useRouter();
  const client = useQueryClient();
  const toast = useToast();
  const errorText = useErrorText();
  const [d, setD] = useState<RfqDraft>({ ...start, currency });
  const [touched, setTouched] = useState(false);
  const [restored, setRestored] = useState(false);
  const [wrong, setWrong] = useState<RfqField[]>([]);
  const [failure, setFailure] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  // Known only in the browser: the server is in another time zone.
  const [today, setToday] = useState<string>();
  const form = useRef<HTMLFormElement>(null);
  const pickHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    setToday(dayFromNow(0));
    const kept = loadDraft(who, origin, blank);
    if (kept) { setD(kept); setRestored(true); }
    // Only when the page opens: later the form itself is the newest copy.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { if (touched) keepDraft(who, origin, d); }, [touched, who, origin, d]);

  const change = (patch: Partial<RfqDraft>, field?: RfqField) => { setTouched(true); setD((x) => ({ ...x, ...patch })); if (field) setWrong((w) => w.filter((x) => x !== field)); };
  const text = (name: keyof RfqDraft, field: RfqField) => ({ name: field, value: d[name] as string, onChange: (e: { target: { value: string } }) => change({ [name]: e.target.value }, field) });
  const err = (f: RfqField) => (wrong.includes(f) ? t(`errors.${f}`) : null);
  const show = (fields: RfqField[]) => {
    setWrong(fields);
    const first = ORDER.find((f) => fields.includes(f));
    if (first === 'supplierOrgIds' || first === 'productId') { (first === 'productId' ? form.current?.querySelector<HTMLElement>('[data-product]') : pickHeading.current)?.focus(); return; }
    const el = first && form.current?.elements.namedItem(first);
    if (el instanceof HTMLElement) el.focus();
  };
  const pick = (s: SupplierCard) => {
    const on = d.suppliers.some((x) => x.id === s.id);
    if (!on && d.suppliers.length >= MAX_SUPPLIERS) return;
    change({ suppliers: on ? d.suppliers.filter((x) => x.id !== s.id) : [...d.suppliers, { id: s.id, slug: s.slug, name: s.name, names: s.names, minOrderQty: s.minOrderQty }] }, 'supplierOrgIds');
  };
  useRowFocus();
  const startOver = () => { forgetDraft(who); setTouched(false); setRestored(false); setWrong([]); setFailure(null); setD({ ...blank, currency }); form.current?.querySelector<HTMLElement>('[name=title]')?.focus(); };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setFailure(null);
    const made = toRfqInput(d, locale, dayFromNow(0), endOfDay);
    if ('wrong' in made) { show(made.wrong); return; }
    const signIn = () => { keepDraft(who, origin, d); router.push(`/login?next=${encodeURIComponent(`/rfqs/new${origin}`)}`); };
    if (!me) { signIn(); return; }
    setBusy(true);
    try {
      const r = await api.post<RfqDetail>('/rfqs', made.input);
      setTouched(false);
      forgetDraft(who);
      for (const k of ['me', 'rfqs', 'conversations']) void client.invalidateQueries({ queryKey: [k] });
      toast.ok(t('sent', { count: r.responses.length }));
      router.push(`/rfqs/${r.id}`);
    } catch (x) {
      // Signed out in another tab, or the session ran out.
      if (x instanceof ApiFailure && x.status === 401) { signIn(); return; }
      setFailure(x);
      if (x instanceof ApiFailure && x.fields) show(Object.keys(x.fields).map(fieldOf).filter((f) => ORDER.includes(f)));
      setBusy(false);
    }
  };

  const quantity = toCount(d.quantity);
  return (
    <form ref={form} noValidate onSubmit={(e) => void submit(e)} className="grid gap-x-16 gap-y-12 lg:grid-cols-[minmax(0,1fr)_21rem]">
      <div className="flex min-w-0 flex-col gap-12">
        {(restored || notFound) && (
          <div role="status" className="-mb-6 flex flex-wrap items-center justify-between gap-x-4 rounded-md bg-mist px-4 py-1.5 text-sm">
            <p className="py-1.5">{restored ? t('restored') : t('gone')}</p>
            {restored && <Button size="sm" variant="quiet" className="h-10" onClick={startOver}>{t('startOver')}</Button>}
          </div>
        )}
        <section aria-labelledby="what-heading" className="flex flex-col gap-5">
          <h2 id="what-heading" className="text-xl">{t('what')}</h2>
          {d.product && (
            <div data-product tabIndex={-1} className="flex items-center gap-4 border-y py-3">
              {d.product.image && <span className="relative shrink-0"><img src={d.product.image.url.replace('w=1200&h=1200', 'w=300&h=300')} alt="" className="size-20 rounded-md object-cover" />{d.product.image.isAi && <Badge className="absolute bottom-1 left-1 bg-white">{c('aiImage')}</Badge>}</span>}
              <div className="min-w-0 flex-1 text-sm">
                <Link href={`/product/${d.product.slug}`} target="_blank" className="font-medium underline-offset-4 hover:underline"><T text={d.product.title} /><span className="sr-only">, {t('newTab')}</span></Link>
                <p className="mt-0.5 text-steel">{t('productNote')}</p>
                {err('productId') && <p role="alert" className="text-xs font-medium text-alert">{err('productId')}</p>}
              </div>
              <IconButton label={t('removeProduct')} onClick={() => change({ product: null }, 'productId')}><X className="size-5" /></IconButton>
            </div>
          )}
          <Field label={t('title')} error={err('title')}><Input {...text('title', 'title')} maxLength={200} placeholder={t('titleExample')} autoComplete="off" /></Field>
          <Field label={t('details')} hint={t('detailsHint')} error={err('details')}><Textarea {...text('details', 'details')} maxLength={4000} rows={6} placeholder={t('detailsExample')} /></Field>
        </section>

        <section aria-labelledby="terms-heading" className="flex flex-col gap-5">
          <h2 id="terms-heading" className="text-xl">{t('terms')}</h2>
          <div className="grid items-start gap-5 sm:grid-cols-2">
            <Field label={t('quantity')} error={err('quantity')} hint={d.product && quantity && quantity < d.product.moq ? <span className="font-medium text-alert">{t('belowMoq', { count: d.product.moq })}</span> : t('quantityHint')}><Input {...text('quantity', 'quantity')} inputMode="numeric" placeholder="500" autoComplete="off" /></Field>
            <div className="grid grid-cols-[1fr_6.5rem] items-start gap-2">
              <Field label={t('targetPrice')} optional={c('optional')} error={err('targetPrice')} hint={t('targetPriceHint')}><Input {...text('price', 'targetPrice')} inputMode="decimal" placeholder="4.50" autoComplete="off" /></Field>
              <Field label={c('currency')}><Select name="currency" value={d.currency} onChange={(e) => change({ currency: e.target.value as Currency })}>{CURRENCIES.map((x) => <option key={x}>{x}</option>)}</Select></Field>
            </div>
            <Field label={t('deliverBy')} optional={c('optional')} error={err('deliverBy')}><Input {...text('deliverBy', 'deliverBy')} type="date" min={today} /></Field>
            <Field label={t('closesOn')} optional={c('optional')} error={err('closesAt')} hint={t('closesOnHint')}><Input {...text('closesOn', 'closesAt')} type="date" min={today} /></Field>
          </div>
        </section>

        <section aria-labelledby="sheet-heading">
          <h2 id="sheet-heading" className="text-xl">{t('sheet')}</h2>
          <p className="mt-1 text-sm text-steel">{t('sheetBody')}</p>
          <div className="mt-4 border-t">
            {DETAIL_KEYS.map((k) => (
              <Field key={k} label={t(`fields.${k}`)} error={err(k)} className="border-b py-2.5 sm:grid sm:grid-cols-[10rem_minmax(0,1fr)] sm:items-center sm:gap-x-4 sm:[&>p]:col-start-2">
                {LONG.has(k) ? <Textarea {...text(k, k)} rows={1} maxLength={DETAIL_FIELDS[k]} placeholder={t(`examples.${k}`)} className="field-sizing-content min-h-11" /> : <Input {...text(k, k)} maxLength={DETAIL_FIELDS[k]} placeholder={t(`examples.${k}`)} autoComplete="off" />}
              </Field>
            ))}
          </div>
        </section>

        <SupplierPicker filter={{ category: d.category, capability: d.capability, quantity }} initial={suppliers} categories={categories} picked={d.suppliers} error={err('supplierOrgIds')} headingRef={pickHeading} onFilter={(f) => change(f)} onToggle={pick} />
      </div>

      <aside aria-labelledby="send-heading" className="lg:sticky lg:top-36 lg:max-h-[calc(100dvh-10rem)] lg:self-start lg:overflow-y-auto">
        <h2 id="send-heading" className="text-lg">{t('goesTo')}</h2>
        {d.suppliers.length ? (
          <ul className="mt-2 divide-y border-y">
            {d.suppliers.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-2 py-1">
                <span className="min-w-0 text-sm"><span className="font-medium"><T text={s.names} fallback={s.name} /></span>{s.minOrderQty !== null && quantity !== null && quantity < s.minOrderQty && <span className="data block text-xs text-alert">{t('needsMore', { count: s.minOrderQty })}</span>}</span>
                <IconButton label={t('removeSupplier', { name: s.name })} onClick={() => change({ suppliers: d.suppliers.filter((x) => x.id !== s.id) })}><X className="size-4.5" /></IconButton>
              </li>
            ))}
          </ul>
        ) : <p className="mt-2 text-sm text-steel">{t('nobodyYet')}</p>}
        <ul className="mt-5 flex list-disc flex-col gap-2 pl-4 text-sm marker:text-line-strong">
          <li>{t('private')}</li><li>{t('hidden')}</li><li>{t('language')}</li><li>{t('noOrder')}</li>
        </ul>
        <div className="mt-6 flex flex-col gap-2">
          <Button type="submit" size="lg" busy={busy} className="w-full">{!me ? t('signInToSend') : d.suppliers.length ? t('send', { count: d.suppliers.length }) : t('sendNone')}</Button>
          {!me && <p className="text-xs text-steel">{t('signInHint')}</p>}
          {(failure || wrong.length > 0) ? <p role="alert" className="text-sm font-medium text-alert">{failure ? errorText(failure) : t('fix', { count: wrong.length, fields: format.list(ORDER.filter((f) => wrong.includes(f)).map((f) => t(`names.${f}`))) })}</p> : null}
        </div>
      </aside>
    </form>
  );
}
