'use client';
import type { ReactNode } from 'react';
import { FileText, ShoppingBag } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/routing';
import { StartChat } from '@/components/chat/start-chat';
import type { ShopMode } from '@/components/shell/preferences';
import { Button } from '@/components/ui/button';
import { Money } from '@/components/ui/money';
import { useBuy } from './buy-context';
import { bulkFrom } from './buying';
import { QuantityField } from './quantity-field';
import { TierTable } from './tier-table';
import { VariantPicker } from './variant-picker';

const MODES: ShopMode[] = ['retail', 'wholesale', 'custom'];
const textButton = 'inline-flex min-h-10 items-center text-left font-medium text-navy underline underline-offset-4 hover:no-underline';

function ModeTabs() {
  const t = useTranslations('common.modes');
  const { mode, setMode } = useBuy();
  return (
    <div role="group" aria-label={t('label')} className="grid grid-cols-3 border-b">
      {MODES.map((m) => (
        <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)} className="-mb-px min-h-12 border-b-2 border-transparent px-1 text-sm font-medium text-steel transition-colors hover:text-ink aria-pressed:border-navy aria-pressed:font-semibold aria-pressed:text-navy">{t(m)}</button>
      ))}
    </div>
  );
}

const Lead = ({ children, note }: { children: ReactNode; note?: ReactNode }) => (
  <div><p className="flex flex-wrap items-baseline gap-x-2 text-2xl font-semibold">{children}</p>{note && <p className="mt-1 text-sm text-steel">{note}</p>}</div>
);
const Statement = ({ title, children }: { title: string; children: ReactNode }) => <div><p className="text-xl font-semibold">{title}</p><p className="mt-2 text-sm">{children}</p></div>;

function StockLine() {
  const t = useTranslations('product.buy');
  const { product: p, mode, variant, stock, words } = useBuy();
  if (!variant) return null;
  const amount = words.amount(variant.stock);
  const days = { min: p.leadTimeMinDays, max: p.leadTimeMaxDays };
  // For someone buying one, an empty shelf is the end of it. A bulk order can still be made, so there it is only news.
  if (mode !== 'retail' && (stock === 'SHORT' || stock === 'SOLD_OUT')) return <p aria-live="polite" className="text-sm">{stock === 'SHORT' ? t('shortBulk', { amount, ...days }) : t('noneBulk', days)}</p>;
  return (
    <p aria-live="polite" className={stock === 'SOLD_OUT' || stock === 'SHORT' ? 'text-sm font-medium text-alert' : stock === 'IN_STOCK' ? 'text-sm font-medium text-ok' : 'text-sm'}>
      {stock === 'TO_ORDER' ? t('toOrder', days) : stock === 'SOLD_OUT' ? t('soldOutBody') : stock === 'SHORT' ? t('short', { amount }) : t('inStock', { amount })}
    </p>
  );
}

/** One piece to look at first. The cart keeps samples apart from ordinary lines. */
function SampleLine() {
  const t = useTranslations('product.buy');
  const { product: p, variant, words, busy, add, viewer } = useBuy();
  if (p.samplePrice === null || !variant || (viewer !== 'BUYER' && viewer !== 'VISITOR')) return null;
  const gone = p.readyToShip && variant.stock <= 0;
  const price = words.price(Math.max(0, p.samplePrice + variant.priceDelta));
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t pt-4">
      <p className="min-w-40 flex-1 text-sm">{gone ? t('sampleGone') : p.retailShipping ? t('samplePrice', { price, shipping: words.price(p.retailShipping) }) : t('sampleShipped', { price })}</p>
      <Button variant="secondary" busy={busy === 'sample'} disabled={gone} onClick={() => void add(true)}>{t('sample')}</Button>
    </div>
  );
}

const quoteHref = (slug: string, quantity: number | null) => `/rfqs/new?product=${encodeURIComponent(slug)}${quantity ? `&quantity=${quantity}` : ''}`;
function QuotesButton() {
  const t = useTranslations('product.buy');
  const { product: p, quantity } = useBuy();
  return <Button asChild variant="secondary" className="w-full"><Link href={quoteHref(p.slug, quantity)}><FileText className="size-4.5" aria-hidden />{t('quotes')}</Link></Button>;
}

/** Says why this account cannot buy, instead of buttons that would fail. */
function CannotBuy() {
  const t = useTranslations('product.buy');
  const { viewer } = useBuy();
  return (
    <div className="rounded-md bg-mist px-4 py-3 text-sm">
      <p>{viewer === 'OWNER' ? t('own') : viewer === 'SUPPLIER' ? t('supplierViewing') : t('noCompany')}</p>
      {viewer === 'OWNER' && <Link href="/selling/products" className={textButton}>{t('manage')}</Link>}
    </div>
  );
}

function Retail() {
  const t = useTranslations('product.buy');
  const { product: p, setMode, offer, words, busy, add, stock, viewer, actions } = useBuy();
  const can = viewer === 'BUYER' || viewer === 'VISITOR';
  const from = bulkFrom(p);
  if (p.retailPrice === null) {
    return (
      <>
        <Statement title={t('notSingle')}>{t('notSingleBody', { amount: words.amount(from) })}</Statement>
        {can ? (
          <div ref={actions} className="flex flex-col gap-3"><StartChat productId={p.id} className="w-full" size="lg">{t('ask')}</StartChat><Button variant="secondary" onClick={() => setMode('wholesale')}>{t('seeWholesale')}</Button></div>
        ) : <CannotBuy />}
        <VariantPicker />
        <SampleLine />
      </>
    );
  }
  const first = p.priceTiers.length ? p.priceTiers.reduce((a, b) => (b.minQty < a.minQty ? b : a)) : null;
  return (
    <>
      <div>
        <Lead><Money amount={offer.unitPrice!} currency={p.currency} approx /></Lead>
        {first && <p className="mt-1 flex flex-wrap items-center gap-x-3 text-sm"><span>{t('wholesaleHint', { amount: words.amount(from), price: words.price(first.unitPrice), each: words.each })}</span><button type="button" onClick={() => setMode('wholesale')} className={textButton}>{t('seeWholesale')}</button></p>}
      </div>
      <VariantPicker />
      <div className="flex flex-col gap-2"><QuantityField /><StockLine /></div>
      {can ? (
        <div ref={actions} className="flex flex-col gap-3">
          <Button size="lg" className="w-full" icon={<ShoppingBag className="size-5" aria-hidden />} busy={busy === 'cart'} disabled={stock === 'SOLD_OUT'} onClick={() => void add()}>{t('add')}</Button>
          <StartChat productId={p.id} variant="secondary" className="w-full">{t('ask')}</StartChat>
        </div>
      ) : <CannotBuy />}
      <p className="text-sm text-steel">{p.retailShipping ? t('shipping', { price: words.price(p.retailShipping) }) : t('shippingFree')}</p>
    </>
  );
}

function Wholesale() {
  const t = useTranslations('product.buy');
  const { product: p, setText, offer, words, busy, add, quantity, stock, viewer, actions } = useBuy();
  const can = viewer === 'BUYER' || viewer === 'VISITOR';
  const from = bulkFrom(p);
  const listed = p.priceTiers.length > 0;
  // Straight to the cart only where the cart would take it: a listed price, enough on the shelf, not below the minimum.
  const orderable = quantity !== null && offer.kind !== 'BELOW_MINIMUM' && offer.unitPrice !== null && stock !== 'SOLD_OUT' && stock !== 'SHORT';
  return (
    <>
      {listed
        ? <Lead note={quantity ? t('at', { each: words.each, amount: words.amount(quantity) }) : words.each}><Money amount={offer.unitPrice!} currency={p.currency} approx /></Lead>
        : <Statement title={t('noTiers')}>{t('noTiersBody')}</Statement>}
      <VariantPicker />
      <div className="flex flex-col gap-2">
        <QuantityField />
        {quantity !== null && listed && quantity < from ? (
          <div className="rounded-md bg-mist px-4 py-3 text-sm" aria-live="polite">
            <p>{t(p.retailPrice === null ? 'belowOnly' : 'belowRetail', { amount: words.amount(from) })}</p>
            <button type="button" onClick={() => setText(String(from))} className={textButton}>{t('setMinimum')}</button>
          </div>
        ) : <StockLine />}
      </div>
      {listed && <div><TierTable />{p.variants.length > 1 && <p className="text-sm text-steel">{t('together')}</p>}</div>}
      {can ? (
        <div ref={actions} className="flex flex-col gap-3">
          <StartChat productId={p.id} size="lg" className="w-full">{t('chat')}</StartChat>
          <QuotesButton />
          {orderable && <Button variant="secondary" className="h-auto min-h-11 w-full py-2 whitespace-normal" icon={<ShoppingBag className="size-4.5" aria-hidden />} busy={busy === 'cart'} onClick={() => void add()}>{t('addAmount', { amount: words.amount(quantity) })}</Button>}
        </div>
      ) : <CannotBuy />}
      <p className="text-sm text-steel">{t('freight')}</p>
      <SampleLine />
    </>
  );
}

function Custom() {
  const t = useTranslations('product.buy');
  const abilities = useTranslations('product.capabilities');
  const { product: p, setText, offer, words, quantity, viewer, actions } = useBuy();
  const can = viewer === 'BUYER' || viewer === 'VISITOR';
  const from = bulkFrom(p);
  if (!p.customizable) {
    return (
      <>
        <Statement title={t('notCustom')}>{t('notCustomBody')}</Statement>
        {can ? <div ref={actions} className="flex flex-col gap-3"><StartChat productId={p.id} size="lg" className="w-full">{t('ask')}</StartChat><Button asChild variant="secondary"><Link href="/market?mode=custom">{t('findCustom')}</Link></Button></div> : <CannotBuy />}
        <VariantPicker /><SampleLine />
      </>
    );
  }
  return (
    <>
      <Statement title={t('custom')}>{t('customBody')}</Statement>
      <div className="flex flex-col gap-2">
        <QuantityField />
        {quantity !== null && quantity < from
          ? <div className="rounded-md bg-mist px-4 py-3 text-sm" aria-live="polite"><p>{t('belowOnly', { amount: words.amount(from) })}</p><button type="button" onClick={() => setText(String(from))} className={textButton}>{t('setMinimum')}</button></div>
          : quantity !== null && offer.kind === 'WHOLESALE' && <p className="text-sm" aria-live="polite">{t('customBase', { price: words.price(offer.unitPrice!), each: words.each, amount: words.amount(quantity) })}</p>}
        <p className="text-sm">{t('customTime', { min: p.leadTimeMinDays, max: p.leadTimeMaxDays })}</p>
      </div>
      {can ? <div ref={actions} className="flex flex-col gap-3"><StartChat productId={p.id} size="lg" className="w-full">{t('chat')}</StartChat><QuotesButton /></div> : <CannotBuy />}
      {p.supplierCard.capabilities.length > 0 && <div><p className="mb-2 text-sm font-medium">{t('customOffers')}</p><ul className="grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">{p.supplierCard.capabilities.map((c) => <li key={c}>{abilities(c)}</li>)}</ul></div>}
      <SampleLine />
    </>
  );
}

/** The same product seen three ways. The choice is the visitor's shopping mode, so it follows them around the site. */
export function BuyPanel() {
  const t = useTranslations('product.buy');
  const { mode } = useBuy();
  return (
    <section aria-label={t('title')} className="flex flex-col gap-5">
      <ModeTabs />
      {mode === 'retail' ? <Retail /> : mode === 'wholesale' ? <Wholesale /> : <Custom />}
    </section>
  );
}
