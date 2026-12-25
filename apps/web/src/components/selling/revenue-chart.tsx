'use client';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { formatMoney, type Currency, type Locale, type SupplierOverview } from '@zelo/shared';
import { Money } from '@/components/ui/money';
import { formatTime } from '@/components/ui/time';
import { axisTicks, labelledDays, labelWidth } from './chart-scale';

const H = 208;
const TOP = 12;
const BOTTOM = 26;
const LEFT = 56;

/** One bar per day. Point at a bar, or move with the arrow keys, to read it; the table holds the same figures. */
export function RevenueChart({ daily, currency }: { daily: SupplierOverview['daily']; currency: Currency }) {
  const t = useTranslations('selling.overview');
  const locale = useLocale() as Locale;
  const format = useFormatter();
  const box = useRef<HTMLDivElement>(null);
  const hint = useId();
  const [width, setWidth] = useState(720);
  const [at, setAt] = useState<number | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const watch = new ResizeObserver(([e]) => setWidth(Math.max(240, Math.round(e!.contentRect.width))));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const day = (iso: string) => formatTime(`${iso}T00:00:00Z`, 'day', locale, 'UTC');
  const ticks = axisTicks(Math.max(...daily.map((d) => d.revenue)));
  const top = ticks.at(-1) || 1;
  const plot = width - LEFT;
  const slot = plot / daily.length;
  const bar = Math.min(24, Math.max(3, slot - 2));
  const y = (v: number) => TOP + (H - TOP - BOTTOM) * (1 - v / top);
  const axis = (v: number) => format.number(v / 100, { style: 'currency', currency, notation: top / 100 >= 10_000 ? 'compact' : 'standard', maximumFractionDigits: top < 1000 ? 2 : top / 100 >= 10_000 ? 1 : 0 });
  const labelled = new Set(labelledDays(daily.length, slot, Math.max(...daily.map((d) => labelWidth(day(d.date))))));
  const move = (e: KeyboardEvent) => {
    const to = { ArrowLeft: (at ?? daily.length) - 1, ArrowRight: (at ?? -1) + 1, Home: 0, End: daily.length - 1 }[e.key];
    if (e.key === 'Escape') setAt(null);
    if (to === undefined) return;
    e.preventDefault();
    setAt(Math.min(daily.length - 1, Math.max(0, to)));
  };
  const current = at === null ? null : daily[at]!;
  const label = t('chart', { from: day(daily[0]!.date), to: day(daily.at(-1)!.date) });
  const said = current && `${day(current.date)}: ${formatMoney(current.revenue, currency, locale)}. ${t('dayOrders', { count: current.orders })}`;
  return (
    <div>
      <div ref={box} role="group" tabIndex={0} aria-label={label} aria-describedby={hint} onKeyDown={move} onBlur={() => setAt(null)} onPointerLeave={() => setAt(null)} className="relative">
        <svg width={width} height={H} viewBox={`0 0 ${width} ${H}`} className="data block w-full text-xs" aria-hidden>
          {ticks.map((v) => <g key={v}><line x1={LEFT} x2={width} y1={y(v)} y2={y(v)} className={v ? 'stroke-line' : 'stroke-line-strong'} /><text x={LEFT - 10} y={y(v)} dy="0.32em" textAnchor="end" className="fill-steel" suppressHydrationWarning>{axis(v)}</text></g>)}
          {daily.map((d, i) => {
            const x = LEFT + slot * i + (slot - bar) / 2;
            const h = H - BOTTOM - y(d.revenue);
            const r = Math.min(4, h, bar / 2);
            return (
              <g key={d.date} onPointerEnter={() => setAt(i)} onPointerDown={() => setAt(i)}>
                <rect x={LEFT + slot * i} y={TOP} width={slot} height={H - TOP - BOTTOM} className={at === i ? 'fill-navy-tint' : 'fill-transparent'} />
                {d.revenue > 0 && <path d={`M${x},${H - BOTTOM} v${-(h - r)} q0,${-r} ${r},${-r} h${bar - 2 * r} q${r},0 ${r},${r} v${h - r} z`} className="fill-navy" />}
                {labelled.has(i) && <text x={i === daily.length - 1 ? width : x + bar / 2} y={H - 6} textAnchor={i === daily.length - 1 ? 'end' : 'middle'} className="fill-steel">{day(d.date)}</text>}
              </g>
            );
          })}
        </svg>
        {current && at !== null && (
          <div aria-hidden className="pointer-events-none absolute top-0 z-10 rounded-md border bg-white px-3 py-2 text-xs shadow-float" style={LEFT + slot * at > width / 2 ? { right: width - LEFT - slot * at + 6 } : { left: LEFT + slot * (at + 1) + 6 }}>
            <Money amount={current.revenue} currency={currency} className="block text-base font-semibold" />
            <span className="block text-steel">{day(current.date)}</span>
            <span className="block text-steel">{t('dayOrders', { count: current.orders })}</span>
          </div>
        )}
      </div>
      <p id={hint} className="sr-only">{t('chartHint')}</p>
      <p aria-live="polite" className="sr-only">{said}</p>
      <details className="mt-2 text-sm">
        <summary className="inline-flex min-h-10 items-center text-navy underline-offset-4 hover:underline">{t('asTable')}</summary>
        <table className="data mt-2 w-full max-w-md">
          <thead><tr className="border-b text-left text-steel"><th className="py-2 font-normal">{t('day')}</th><th className="py-2 text-right font-normal">{t('paid')}</th><th className="py-2 text-right font-normal">{t('newOrders')}</th></tr></thead>
          <tbody>{daily.map((d) => <tr key={d.date} className="border-b"><td className="py-1.5">{day(d.date)}</td><td className="py-1.5 text-right"><Money amount={d.revenue} currency={currency} /></td><td className="py-1.5 text-right">{format.number(d.orders)}</td></tr>)}</tbody>
        </table>
      </details>
    </div>
  );
}
