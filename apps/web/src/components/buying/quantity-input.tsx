'use client';
import { useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/cn';
import { toCount } from '@/lib/parse';

const button = 'grid h-11 w-10 shrink-0 place-items-center text-ink transition-colors hover:bg-navy-tint disabled:text-line-strong disabled:hover:bg-transparent';

/** Buttons for small changes, typing for large ones ("1,500" and "1.5万" both work). An unfinished entry is never sent. */
export function QuantityInput({ value, max, title, describedBy, invalid, onChange }: { value: number; max: number; title: string; describedBy?: string; invalid?: boolean; onChange: (n: number) => void }) {
  const t = useTranslations('buying.cart');
  const [text, setText] = useState<string | null>(null);
  const parsed = text === null ? value : toCount(text);
  const problem = parsed === null || parsed < 1 ? t('badQuantity') : parsed > max ? (max <= 100 ? t('sampleLimit', { count: max }) : t('tooMany')) : null;
  const type = (raw: string) => {
    setText(raw);
    const n = toCount(raw);
    if (n !== null && n >= 1 && n <= max && n !== value) onChange(n);
  };
  const step = (by: number) => { setText(null); onChange(Math.min(max, Math.max(1, value + by))); };
  return (
    <div className="flex flex-col gap-1">
      <div role="group" aria-label={t('quantityOf', { title })} className={cn('flex w-fit items-center overflow-hidden rounded-md border border-line-strong bg-white focus-within:border-navy', (problem || invalid) && 'border-alert')}>
        <button type="button" className={cn(button, 'outline-offset-[-2px]')} aria-label={t('less', { title })} disabled={value <= 1} onClick={() => step(-1)}><Minus className="size-4" aria-hidden /></button>
        <input inputMode="numeric" autoComplete="off" aria-label={t('quantityOf', { title })} aria-invalid={!!problem || invalid || undefined} aria-describedby={describedBy} value={text ?? String(value)}
          onChange={(e) => type(e.target.value)} onFocus={(e) => e.target.select()} onBlur={() => setText(null)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
          className="data h-11 w-16 bg-transparent text-center text-base outline-offset-[-2px]" />
        <button type="button" className={cn(button, 'outline-offset-[-2px]')} aria-label={t('more', { title })} disabled={value >= max} onClick={() => step(1)}><Plus className="size-4" aria-hidden /></button>
      </div>
      {problem && <p role="alert" className="max-w-40 text-xs font-medium text-alert">{problem}</p>}
    </div>
  );
}
