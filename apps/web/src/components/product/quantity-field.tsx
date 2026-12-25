'use client';
import { useId } from 'react';
import { Minus, Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { IconButton } from '@/components/ui/button';
import { useBuy } from './buy-context';
import { bulkFrom, MAX_QUANTITY } from './buying';

export function QuantityField() {
  const t = useTranslations('product.buy');
  const { product: p, mode, text, setText, quantity, error } = useBuy();
  const id = useId();
  const step = mode === 'retail' ? 1 : bulkFrom(p) >= 100 ? 50 : 10;
  const move = (by: number) => setText(String(Math.min(MAX_QUANTITY, Math.max(1, (quantity ?? 0) + by))));
  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-sm font-medium">{t('quantity')}</label>
      <div className="inline-flex items-center rounded-md border border-line-strong bg-white focus-within:border-navy">
        <IconButton label={t('fewer')} disabled={(quantity ?? 1) <= 1} onClick={() => move(-step)}><Minus className="size-4" /></IconButton>
        <input id={id} value={text} onChange={(e) => setText(e.target.value)} inputMode="numeric" autoComplete="off" maxLength={12} aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : undefined}
          onKeyDown={(e) => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); move(e.key === 'ArrowUp' ? step : -step); } }}
          className="data h-11 w-24 rounded-sm bg-transparent text-center text-base font-semibold focus:outline-2 focus:outline-offset-0 focus:outline-navy aria-invalid:text-alert" />
        <IconButton label={t('more')} disabled={quantity === MAX_QUANTITY} onClick={() => move(step)}><Plus className="size-4" /></IconButton>
      </div>
      {error && <p id={`${id}-error`} role="alert" className="mt-1.5 text-sm font-medium text-alert">{error}</p>}
    </div>
  );
}
