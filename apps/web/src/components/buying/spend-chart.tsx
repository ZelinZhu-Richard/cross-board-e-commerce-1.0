'use client';
import { useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { formatMoney, type Currency, type Locale } from '@zelo/shared';
import { cn } from '@/lib/cn';

const H = 220, LEFT = 52, TOP = 26, BASE = 188, BAR = 24;

/** Round steps (1, 2, 2.5 or 5 times a power of ten) that cover the largest value in two to four steps. */
export function scale(max: number): number[] {
  if (max <= 0) return [0];
  const power = 10 ** Math.floor(Math.log10(max / 2));
  const step = [1, 2, 2.5, 5, 10].map((n) => n * power).find((s) => max / s <= 4)!;
  return Array.from({ length: Math.ceil(max / step - 1e-9) + 1 }, (_, i) => i * step);
}

/** Paid per month as columns. Each column answers to pointer and keyboard; the table holds the same numbers. */
export function SpendChart({ monthly, currency }: { monthly: { month: string; spend: number }[]; currency: Currency }) {
  const t = useTranslations('buying.dashboard');
  const locale = useLocale() as Locale;
  const [on, setOn] = useState<number | null>(null);
  // Drawn at its real width, so the lettering stays readable on a phone.
  const [W, setW] = useState(560);
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    const watch = new ResizeObserver(([e]) => { if (e && e.contentRect.width > 0) setW(Math.round(e.contentRect.width)); });
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);
  const lang = locale === 'zh' ? 'zh-CN' : 'en-US';
  const day = (m: string) => new Date(`${m}-01T00:00:00Z`);
  const short = (m: string) => new Intl.DateTimeFormat(lang, { month: 'short', timeZone: 'UTC' }).format(day(m));
  const full = (m: string) => new Intl.DateTimeFormat(lang, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(day(m));
  // The axis counts whole currency units; the data is in cents.
  const ticks = scale(Math.max(...monthly.map((m) => m.spend)) / 100);
  const top = ticks.at(-1)! || 1;
  const axis = (n: number) => new Intl.NumberFormat(lang, { style: 'currency', currency, notation: top >= 10_000 ? 'compact' : 'standard', minimumFractionDigits: 0, maximumFractionDigits: top >= 10_000 ? 1 : 0 }).format(n);
  const y = (n: number) => BASE - (n / top) * (BASE - TOP);
  const slot = (W - LEFT) / monthly.length;
  const peak = monthly.reduce((best, m, i) => (m.spend > monthly[best]!.spend ? i : best), 0);
  const named = on ?? peak;
  return (
    <figure ref={box}>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full overflow-visible" role="group" aria-label={t('spend')} onPointerLeave={() => setOn(null)}>
        {ticks.map((n) => <g key={n} aria-hidden><line x1={LEFT} x2={W} y1={y(n)} y2={y(n)} strokeWidth="1" className={n === 0 ? 'stroke-line-strong' : 'stroke-line'} /><text x={LEFT - 8} y={y(n) + 4} textAnchor="end" className="data fill-steel text-[12px]">{axis(n)}</text></g>)}
        {monthly.map((m, i) => {
          const x = LEFT + slot * i + (slot - BAR) / 2;
          const h = BASE - y(m.spend / 100);
          const r = Math.min(4, h);
          return (
            <g key={m.month} role="img" tabIndex={0} aria-label={`${full(m.month)}: ${formatMoney(m.spend, currency, locale)}`} onPointerEnter={() => setOn(i)} onFocus={() => setOn(i)} onBlur={() => setOn(null)}>
              <rect x={LEFT + slot * i} y={0} width={slot} height={H} fill="transparent" />
              {h > 0 && <path d={`M${x} ${BASE}V${BASE - h + r}q0 ${-r} ${r} ${-r}h${BAR - 2 * r}q${r} 0 ${r} ${r}V${BASE}Z`} className={cn('fill-navy transition-opacity', on !== null && on !== i && 'opacity-45')} />}
              <text x={x + BAR / 2} y={BASE + 20} textAnchor="middle" className={cn('text-[12px]', on === i ? 'fill-ink font-semibold' : 'fill-steel')}>{short(m.month)}</text>
              {named === i && <text x={Math.min(W - 34, x + BAR / 2)} y={BASE - h - 8} textAnchor="middle" className="data fill-ink text-[13px] font-semibold">{formatMoney(m.spend, currency, locale)}</text>}
            </g>
          );
        })}
      </svg>
      <details className="mt-3 text-sm">
        <summary className="inline-flex min-h-10 items-center text-navy underline-offset-4 hover:underline">{t('spendTable')}</summary>
        <table className="data mt-1 w-full max-w-xs"><thead><tr className="text-left text-steel"><th scope="col" className="py-1 font-normal">{t('month')}</th><th scope="col" className="py-1 text-right font-normal">{t('paid')}</th></tr></thead><tbody className="divide-y border-y">{monthly.map((m) => <tr key={m.month}><th scope="row" className="py-1.5 text-left font-normal">{full(m.month)}</th><td className="py-1.5 text-right">{formatMoney(m.spend, currency, locale)}</td></tr>)}</tbody></table>
      </details>
    </figure>
  );
}
