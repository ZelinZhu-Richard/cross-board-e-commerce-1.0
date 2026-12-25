'use client';
import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { pickText, type Locale } from '@zelo/shared';
import { cn } from '@/lib/cn';
import { StartChat } from '@/components/chat/start-chat';
import { Button } from '@/components/ui/button';
import { Money } from '@/components/ui/money';
import { useBuy } from './buy-context';

/** Phones only: keeps the main action in reach once the panel's own buttons have scrolled away. */
export function BuyBar() {
  const t = useTranslations('product.buy');
  const locale = useLocale() as Locale;
  const { product: p, mode, variant, offer, words, quantity, stock, viewer, busy, add, actions } = useBuy();
  const [away, setAway] = useState(false);
  const can = viewer === 'BUYER' || viewer === 'VISITOR';
  useEffect(() => {
    const el = actions.current;
    if (!el) { setAway(false); return; }
    const watch = new IntersectionObserver(([e]) => setAway(!e!.isIntersecting));
    watch.observe(el);
    return () => watch.disconnect();
  }, [actions, mode, can]);
  if (!can) return null;
  const buys = mode === 'retail' && p.retailPrice !== null;
  const price = mode !== 'custom' || p.customizable ? offer.unitPrice : null;
  return (
    <div role="region" aria-label={t('bar')} inert={!away} className={cn('sticky bottom-0 z-30 -mx-4 mt-10 flex items-center gap-3 border-t bg-white px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] transition-opacity duration-150 lg:hidden', !away && 'pointer-events-none opacity-0')}>
      <div className="min-w-0 flex-1">
        {price !== null && <p className="leading-tight font-semibold"><Money amount={price} currency={p.currency} /> <span className="text-xs font-normal text-steel">{words.each}</span></p>}
        <p className="truncate text-xs text-steel">{[quantity && words.amount(quantity), variant?.options.color && pickText(variant.options.color, locale), variant?.options.size].filter(Boolean).join(', ')}</p>
      </div>
      {buys ? <Button busy={busy === 'cart'} disabled={stock === 'SOLD_OUT' || quantity === null} onClick={() => void add()}>{t('add')}</Button> : <StartChat productId={p.id}>{mode === 'retail' ? t('ask') : t('chat')}</StartChat>}
    </div>
  );
}
