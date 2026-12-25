'use client';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, CircleAlert, FlaskConical } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { formatMoney, pickText, type Address, type AddressInput, type CartGroup, type CheckoutInput, type Locale } from '@zelo/shared';
import { Link, useRouter } from '@/i18n/routing';
import { api, ApiFailure, newId } from '@/lib/api';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorState, Skeleton, useErrorText, useToast } from '@/components/ui/feedback';
import { Checkbox } from '@/components/ui/field';
import { AiMark, Badge, PageHeading, T } from '@/components/ui/misc';
import { Money } from '@/components/ui/money';
import { useMe } from '@/components/shell/preferences';
import { AddressFields, AddressText, EMPTY_ADDRESS, focusFirstProblem, readAddress, serverProblems, type AddressProblems } from './address-form';
import { SupplierName } from './company';
import { thumb, VariantText } from './options';
import { GroupTotals } from './totals';
import { cartKey, groupKey, isBlocked, useCartQuery } from './use-cart';

type Trouble = { kind: 'changed' | 'stock' | 'network' } | { kind: 'other'; error: unknown };

function OrderGoods({ group: g }: { group: CartGroup }) {
  const t = useTranslations('buying.cart');
  const format = useFormatter();
  return (
    <ul className="divide-y">
      {g.lines.map((l) => (
        <li key={l.id} className="flex gap-4 py-3.5">
          {l.product.image ? <span className="relative size-16 shrink-0"><img src={thumb(l.product.image.url)} alt="" className="size-16 rounded-md bg-mist object-cover" />{l.product.image.isAi && <AiMark />}</span> : <div className="size-16 shrink-0 rounded-md bg-mist" />}
          <div className="min-w-0 flex-1 text-sm"><p className="font-medium"><T text={l.product.title} /></p><p className="mt-0.5 flex flex-wrap gap-x-2 text-steel"><VariantText options={l.variant.options} /><span>{t(`priceKind.${l.priceKind}`)}</span></p><p className="data mt-0.5">{format.number(l.quantity)} × <Money amount={l.unitPrice} currency={g.currency} /></p></div>
          <Money amount={l.lineTotal} currency={g.currency} className="shrink-0 text-sm font-medium" />
        </li>
      ))}
    </ul>
  );
}

export function CheckoutScreen({ addresses }: { addresses: Address[] }) {
  const t = useTranslations('buying.checkout');
  const a = useTranslations('buying.address');
  const s = useTranslations('buying.cart');
  const locale = useLocale() as Locale;
  const client = useQueryClient();
  const router = useRouter();
  const toast = useToast();
  const errorText = useErrorText();
  const cart = useCartQuery();
  const me = useMe();
  const [chosen, setChosen] = useState<string>(addresses[0]?.id ?? 'new');
  const [draft, setDraft] = useState({ ...EMPTY_ADDRESS, recipient: me?.name ?? '' });
  const [problems, setProblems] = useState<AddressProblems>({});
  const [save, setSave] = useState(true);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const [placing, setPlacing] = useState(false);
  const [placed, setPlaced] = useState(false);
  // One key for one purchase, kept through every retry, so a lost answer can never order twice. A changed address
  // or choice of suppliers is a new purchase: with the old key the server would answer with the old one.
  const attempt = useRef({ key: '', what: '' });
  // Totals the buyer has seen before. When one changes, the old amount stays visible next to the new one.
  const [seen, setSeen] = useState<Record<string, number>>(() => Object.fromEntries(cart.data?.groups.map((g) => [groupKey(g), g.total]) ?? []));
  const alertBox = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => { if (trouble) alertBox.current?.focus(); }, [trouble]);

  if (placed) return <div role="status" className="flex flex-col gap-4 py-10"><p className="text-lg font-semibold">{t('placing')}</p><Skeleton className="h-64" /></div>;
  if (cart.isPending) return <Skeleton className="h-96" />;
  if (!cart.data) return <ErrorState error={cart.error} onRetry={() => void cart.refetch()} />;
  const { groups } = cart.data;
  if (!groups.length) return <><PageHeading title={t('title')} /><EmptyState title={s('emptyTitle')} body={s('emptyBody')} action={<div className="flex flex-wrap gap-2"><Button asChild><Link href="/market">{s('browse')}</Link></Button><Button asChild variant="secondary"><Link href="/orders">{s('seeOrders')}</Link></Button></div>} /></>;

  const open = groups.filter((g) => !isBlocked(g));
  const buying = open.filter((g) => !skipped.includes(groupKey(g)));
  const changed = groups.filter((g) => { const before = seen[groupKey(g)]; return before !== undefined && before !== g.total; });
  const nameOf = (g: CartGroup) => pickText(g.supplier.names, locale) || g.supplier.name;

  const place = async (e: FormEvent) => {
    e.preventDefault();
    if (placing || !buying.length) return;
    let address: AddressInput;
    if (chosen === 'new') {
      const r = readAddress(draft);
      if (!r.address) { setProblems(r.problems); focusFirstProblem(form.current); return; }
      address = { ...r.address, isDefault: save && !addresses.length };
    } else {
      const { id: _id, ...stored } = addresses.find((x) => x.id === chosen)!;
      address = stored;
    }
    setPlacing(true); setTrouble(null); setProblems({});
    const what = { address, saveAddress: chosen === 'new' && save, expected: buying.map((g) => ({ supplierOrgId: g.supplier.id, currency: g.currency, total: g.total })) };
    if (attempt.current.what !== JSON.stringify(what)) attempt.current = { key: newId(), what: JSON.stringify(what) };
    const input: CheckoutInput = { idempotencyKey: attempt.current.key, ...what };
    try {
      const { orderIds } = await api.post<{ orderIds: string[] }>('/checkout', input);
      setPlaced(true);
      toast.ok(orderIds.length === 1 ? t('placedOne') : t('placedMany', { count: orderIds.length }));
      void client.invalidateQueries({ queryKey: ['me'] });
      client.removeQueries({ queryKey: cartKey });
      router.replace(orderIds.length === 1 ? `/orders/${orderIds[0]}` : '/orders?status=AWAITING_PAYMENT');
    } catch (error) {
      setPlacing(false);
      const found = chosen === 'new' ? serverProblems(error, draft) : null;
      if (found) { setProblems(found); focusFirstProblem(form.current); return; }
      const code = error instanceof ApiFailure ? (error.status === 0 ? 'NETWORK' : error.code) : null;
      // Show the cart as it is now, next to what was agreed to a moment ago.
      setSeen((x) => ({ ...x, ...Object.fromEntries(buying.map((g) => [groupKey(g), g.total])) }));
      if (code !== 'NETWORK') await cart.refetch();
      setTrouble(code === 'PRICE_CHANGED' ? { kind: 'changed' } : code === 'OUT_OF_STOCK' || code === 'BELOW_MOQ' ? { kind: 'stock' } : code === 'NETWORK' ? { kind: 'network' } : { kind: 'other', error });
    }
  };

  return (
    <form ref={form} noValidate onSubmit={(e) => void place(e)}>
      <Link href="/cart" className="-ml-1 inline-flex min-h-10 items-center gap-1.5 px-1 text-sm text-navy underline-offset-4 hover:underline"><ArrowLeft className="size-4" aria-hidden />{t('backToCart')}</Link>
      <h1 className="mt-2 mb-8 text-2xl">{t('title')}</h1>
      {trouble && (
        <div ref={alertBox} tabIndex={-1} role="alert" className="mb-8 flex gap-3 rounded-lg bg-alert-tint px-5 py-4 outline-offset-2">
          <CircleAlert className="mt-0.5 size-5 shrink-0 text-alert" aria-hidden />
          <div className="min-w-0 text-sm">
            <p className="text-base font-semibold text-alert">{trouble.kind === 'other' ? errorText(trouble.error) : t(`${trouble.kind}Title`)}</p>
            {trouble.kind !== 'other' && <p className="mt-1">{t(`${trouble.kind}Body`)}</p>}
            {trouble.kind === 'changed' && changed.length > 0 && <ul className="mt-2">{changed.map((g) => <li key={groupKey(g)} className="font-medium">{t('changedRow', { name: nameOf(g), before: formatMoney(seen[groupKey(g)]!, g.currency, locale), after: formatMoney(g.total, g.currency, locale) })}</li>)}</ul>}
          </div>
        </div>
      )}
      <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-14">
        <div className="flex min-w-0 flex-col gap-12">
          <section aria-labelledby="ship-to">
            <h2 id="ship-to" className="mb-4 text-lg">{t('shipTo')}</h2>
            {addresses.length > 0 && (
              <fieldset className="mb-5 min-w-0 divide-y rounded-lg border">
                <legend className="sr-only">{t('saved')}</legend>
                {addresses.map((x) => (
                  <label key={x.id} className="flex cursor-pointer gap-3.5 px-4 py-3.5 nth-2:rounded-t-lg last:rounded-b-lg has-checked:bg-navy-tint">
                    <input type="radio" name="address" value={x.id} checked={chosen === x.id} onChange={() => setChosen(x.id)} className="mt-0.5 size-5 shrink-0 accent-navy" />
                    <span className="min-w-0 flex-1">{(x.label || x.isDefault) && <span className="mb-1 flex flex-wrap items-center gap-2 text-sm font-semibold">{x.label}{x.isDefault && <Badge className="bg-white">{a('default')}</Badge>}</span>}<AddressText address={x} /></span>
                  </label>
                ))}
                <label className="flex min-h-12 cursor-pointer items-center gap-3.5 rounded-b-lg px-4 has-checked:bg-navy-tint"><input type="radio" name="address" value="new" checked={chosen === 'new'} onChange={() => setChosen('new')} className="size-5 shrink-0 accent-navy" /><span className="text-sm font-medium">{a('new')}</span></label>
              </fieldset>
            )}
            {chosen === 'new' && <><AddressFields value={draft} problems={problems} onChange={setDraft} withLabel={save} /><Checkbox className="mt-4 min-h-10" label={a('save')} checked={save} onChange={(e) => setSave(e.target.checked)} /></>}
          </section>

          <section aria-labelledby="your-order">
            <h2 id="your-order" className="mb-4 text-lg">{t('yourOrder', { count: Math.max(1, buying.length) })}</h2>
            <div className="flex flex-col gap-8">
              {groups.map((g) => {
                const k = groupKey(g);
                const out = isBlocked(g);
                const included = buying.includes(g);
                const before = seen[k];
                return (
                  <article key={k}>
                    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b-2 border-ink pb-2">
                      <h3 className="text-base"><SupplierName supplier={g.supplier} /></h3>
                      {/* Every orderable supplier keeps its box, also when it is the only one left, or one left out could never come back. */}
                      {!out && groups.length > 1 && <Checkbox className="min-h-10" label={t('include')} aria-label={t('includeName', { name: nameOf(g) })} checked={included} onChange={() => setSkipped(included ? [...skipped, k] : skipped.filter((x) => x !== k))} />}
                      {out && <Badge tone="alert">{t('blocked')}</Badge>}
                    </div>
                    {included || out ? <OrderGoods group={g} /> : <p className="py-3.5 text-sm text-steel">{t('leftInCart')}</p>}
                    {out ? <p className="flex flex-wrap items-center gap-x-3 rounded-md bg-alert-tint px-4 py-2.5 text-sm"><span className="min-w-0 flex-1 basis-60">{t('blockedBody')}</span><Link href="/cart" className="inline-block py-2.5 font-medium text-navy underline underline-offset-4">{t('fix')}</Link></p>
                      : included && <div className="flex justify-end border-t pt-4"><div className="w-full max-w-xs"><GroupTotals group={g} />{before !== undefined && before !== g.total && <p className="mt-1 text-right text-sm text-alert">{t('was', { price: formatMoney(before, g.currency, locale) })}</p>}</div></div>}
                  </article>
                );
              })}
            </div>
          </section>
        </div>

        <aside aria-label={t('summary')} className="flex flex-col gap-5 rounded-lg bg-mist p-6 lg:sticky lg:top-36">
          <h2 className="text-lg">{t('summary')}</h2>
          {buying.length ? <ul className="divide-y border-y" aria-live="polite">{buying.map((g) => <li key={groupKey(g)} className="flex items-baseline justify-between gap-4 py-3"><span className="min-w-0 text-sm"><T text={g.supplier.names} fallback={g.supplier.name} /></span><Money amount={g.total} currency={g.currency} approx className={cn('text-right font-semibold whitespace-normal', buying.length === 1 && 'text-xl')} /></li>)}</ul> : <p className="text-sm font-medium text-alert">{open.length ? t('nothing') : s('blockedAll')}</p>}
          {buying.length > 1 && <p className="-mt-2 text-xs text-steel">{s('perSupplier')}</p>}
          <div className="flex gap-3 rounded-md border border-line-strong bg-white p-4 text-sm"><FlaskConical className="mt-0.5 size-5 shrink-0 text-navy" aria-hidden /><div><p className="font-semibold">{t('simulatedTitle')}</p><p className="mt-1 text-steel">{t('simulatedBody')}</p></div></div>
          <Button type="submit" size="lg" className="w-full" busy={placing} disabled={!buying.length}>{t('place', { count: Math.max(1, buying.length) })}</Button>
          {Object.keys(problems).length > 0 && <p className="text-sm font-medium text-alert">{t('fixAddress')}</p>}
        </aside>
      </div>
    </form>
  );
}
