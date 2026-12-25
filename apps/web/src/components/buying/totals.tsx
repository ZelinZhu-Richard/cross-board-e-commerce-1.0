'use client';
import { useTranslations } from 'next-intl';
import type { CartGroup } from '@zelo/shared';
import { cn } from '@/lib/cn';
import { Money } from '@/components/ui/money';

/** One supplier's totals exactly as the server worked them out. */
export function GroupTotals({ group: g, className }: { group: CartGroup; className?: string }) {
  const t = useTranslations('buying.cart');
  const bulk = g.lines.some((l) => l.priceKind === 'WHOLESALE');
  const onlyBulk = bulk && g.lines.every((l) => l.priceKind === 'WHOLESALE');
  return (
    <div className={cn('text-sm', className)}>
      <dl className="flex flex-col gap-1.5">
        <div className="flex justify-between gap-4"><dt className="text-steel">{t('goods')}</dt><dd><Money amount={g.subtotal} currency={g.currency} /></dd></div>
        <div className="flex justify-between gap-4"><dt className="text-steel">{t('shipping')}</dt><dd className="data text-right">{onlyBulk ? t('shippingAgreed') : g.shipping ? <Money amount={g.shipping} currency={g.currency} /> : t('shippingFree')}</dd></div>
        <div className="flex items-baseline justify-between gap-4 border-t pt-2"><dt className="font-semibold">{t('total')}</dt><dd className="text-lg font-semibold"><Money amount={g.total} currency={g.currency} approx /></dd></div>
      </dl>
      {bulk && <p className="mt-2 text-xs text-steel">{t('wholesaleShipping')}</p>}
    </div>
  );
}
