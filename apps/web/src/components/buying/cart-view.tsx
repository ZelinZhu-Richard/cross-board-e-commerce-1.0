'use client';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Link, useRouter } from '@/i18n/routing';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorState, Skeleton, useToast } from '@/components/ui/feedback';
import { Badge, PageHeading, T } from '@/components/ui/misc';
import { Money } from '@/components/ui/money';
import { useRowFocus } from '@/components/ui/use-row-focus';
import { StartChat } from '@/components/chat/start-chat';
import { CartLineRow } from './cart-line';
import { SupplierName } from './company';
import { GroupTotals } from './totals';
import { groupKey, isBlocked, useCart } from './use-cart';

export function CartScreen() {
  const t = useTranslations('buying.cart');
  const cart = useCart();
  const router = useRouter();
  const toast = useToast();
  const [going, setGoing] = useState(false);
  useRowFocus();
  if (cart.isPending) return <Skeleton className="h-96" />;
  if (!cart.data) return <ErrorState error={cart.error} onRetry={() => void cart.refetch()} />;
  const { groups } = cart.data;
  if (!groups.length) {
    return <><PageHeading title={t('title')} /><EmptyState title={t('emptyTitle')} body={t('emptyBody')} action={<div className="flex flex-wrap gap-2"><Button asChild><Link href="/market">{t('browse')}</Link></Button><Button asChild variant="secondary"><Link href="/orders">{t('seeOrders')}</Link></Button></div>} /></>;
  }
  const blocked = groups.filter(isBlocked).length;
  const checkout = async () => {
    setGoing(true);
    // The checkout page must open with the numbers on this screen, also when they were typed a moment ago.
    if (await cart.flush()) router.push('/checkout');
    else setGoing(false);
  };
  const remove = async (id: string) => { try { await cart.remove(id); toast.ok(t('removed')); } catch (e) { toast.fail(e); throw e; } };
  return (
    <>
      <PageHeading title={t('title')} body={t('lines', { count: groups.reduce((n, g) => n + g.lines.length, 0), suppliers: new Set(groups.map((g) => g.supplier.id)).size })} />
      <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-14">
        <div className="flex min-w-0 flex-col gap-12">
          {groups.map((g) => (
            <section key={groupKey(g)} aria-labelledby={`g-${groupKey(g)}`}>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-ink pb-2">
                <h2 id={`g-${groupKey(g)}`} className="text-lg"><SupplierName supplier={g.supplier} /></h2>
                <StartChat supplierOrgId={g.supplier.id} variant="quiet" size="sm" className="h-10">{t('ask')}</StartChat>
              </div>
              <ul className="divide-y">{g.lines.map((l) => <CartLineRow key={l.id} line={l} group={g} edit={cart.edits[l.id]} error={cart.errors[l.id]} onQuantity={(n) => cart.setQuantity(l.id, n)} onRemove={() => remove(l.id)} />)}</ul>
              {groups.length > 1 && <div className="flex justify-end border-t pt-4"><GroupTotals group={g} className={cn('w-full max-w-xs transition-opacity', cart.updating && 'opacity-55')} /></div>}
            </section>
          ))}
        </div>
        <aside aria-label={t('summary')} className="rounded-lg bg-mist p-6 lg:sticky lg:top-36">
          <h2 className="text-lg">{t('summary')}</h2>
          <div aria-live="polite" aria-busy={cart.updating} className={cn('mt-4 transition-opacity', cart.updating && 'opacity-55')}>
            {groups.length === 1 ? <GroupTotals group={groups[0]!} /> : (
              <>
                <ul className="divide-y border-y">{groups.map((g) => <li key={groupKey(g)} className="flex items-baseline justify-between gap-4 py-2.5 text-sm"><span className="min-w-0"><T text={g.supplier.names} fallback={g.supplier.name} />{isBlocked(g) && <Badge tone="alert" className="mt-1 flex w-fit">{t('needsFixing')}</Badge>}</span><Money amount={g.total} currency={g.currency} className="font-semibold" /></li>)}</ul>
                <p className="mt-3 text-xs text-steel">{t('perSupplier')}</p>
              </>
            )}
            {cart.updating && <span className="sr-only">{t('updating')}</span>}
          </div>
          {blocked > 0 && <p className="mt-4 text-sm font-medium text-alert">{blocked === groups.length ? t('blockedAll') : t('blockedSome', { count: blocked })}</p>}
          <Button size="lg" className="mt-5 w-full" busy={going} disabled={blocked === groups.length} onClick={() => void checkout()}>{t('checkout')}</Button>
          <p className="mt-3 text-xs text-steel">{t('simulated')}</p>
        </aside>
      </div>
    </>
  );
}
