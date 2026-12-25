'use client';
import { Check } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { cn } from '@/lib/cn';
import { Money } from '@/components/ui/money';
import { useBuy } from './buy-context';

/** Every listed price break. The one that applies to the typed quantity is marked in words, weight and color. */
export function TierTable() {
  const t = useTranslations('product.buy');
  const format = useFormatter();
  const { product: p, variant, offer, words, setText } = useBuy();
  const tiers = [...p.priceTiers].sort((a, b) => a.minQty - b.minQty);
  const delta = variant?.priceDelta ?? 0;
  const { next } = offer;
  return (
    <div>
      <table className="data w-full text-sm">
        <caption className="mb-1 text-left text-sm font-medium [font-stretch:100%]">{t('tiers')}</caption>
        <thead className="text-left text-steel"><tr><th scope="col" className="py-1.5 pl-3 font-normal">{t('tierQuantity')}</th><th scope="col" className="py-1.5 pr-3 text-right font-normal">{t('tierPrice', { each: words.each })}</th></tr></thead>
        <tbody>
          {tiers.map((x, i) => {
            const on = offer.tier?.minQty === x.minQty;
            const upTo = tiers[i + 1] && tiers[i + 1]!.minQty - 1;
            const range = upTo ? t('range', { min: format.number(x.minQty), max: format.number(upTo) }) : t('andUp', { min: format.number(x.minQty) });
            return (
              <tr key={x.minQty} aria-current={on || undefined} className={cn('border-t transition-colors', on ? 'bg-navy-tint font-semibold' : 'hover:bg-mist')}>
                <td className="p-0">
                  <button type="button" onClick={() => setText(String(x.minQty))} className="flex min-h-11 w-full items-center gap-2 pl-3 text-left focus-visible:-outline-offset-2">
                    {range}{on && <span className="inline-flex items-center gap-1 text-xs text-navy"><Check className="size-4" aria-hidden />{t('yours')}</span>}
                  </button>
                </td>
                <td className="pr-3 text-right"><Money amount={Math.max(0, x.unitPrice + delta)} currency={p.currency} /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div aria-live="polite" className="border-t pt-2 text-sm">
        {next && offer.kind === 'WHOLESALE' && (
          <p className="flex flex-wrap items-center gap-x-3">
            <span>{t('next', { more: words.amount(next.more), price: words.price(next.unitPrice), each: words.each, saving: words.price(next.saves) })}</span>
            <button type="button" onClick={() => setText(String(next.minQty))} className="inline-flex min-h-10 items-center font-medium text-navy underline underline-offset-4 hover:no-underline">{t('setQuantity', { amount: words.amount(next.minQty) })}</button>
          </p>
        )}
        {!next && offer.kind === 'WHOLESALE' && <p className="py-2">{t('lowest')}</p>}
      </div>
    </div>
  );
}
