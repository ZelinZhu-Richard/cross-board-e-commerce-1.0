'use client';
import { useRef, useState, type KeyboardEvent } from 'react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { cn } from '@/lib/cn';
import { axisTop, formatUsd } from './format';

const HEIGHT = 140;
const TOP = 12;

/**
 * AI spend per UTC day, one series. Positions are percentages, so the drawing fits any width without
 * stretching its text. Every value is also in the table below it.
 */
export function SpendChart({ daily }: { daily: { date: string; costUsd: number }[] }) {
  const t = useTranslations('admin.overview.chart');
  const locale = useLocale();
  const format = useFormatter();
  const day = (d: string) => format.dateTime(new Date(`${d}T00:00:00Z`), { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const [shown, setShown] = useState<number | null>(null);
  const [stop, setStop] = useState(daily.length - 1);
  const bars = useRef<(SVGRectElement | null)[]>([]);
  const top = axisTop(Math.max(...daily.map((d) => d.costUsd)));
  const slot = 100 / daily.length;
  const y = (v: number) => TOP + (HEIGHT - TOP) * (1 - v / top);
  const move = (e: KeyboardEvent, i: number) => {
    const to = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: daily.length - 1 }[e.key];
    if (to === undefined || !daily[to]) return;
    e.preventDefault();
    setStop(to);
    bars.current[to]?.focus();
  };
  const now = shown === null ? null : daily[shown]!;
  const center = shown === null ? 0 : (shown + 0.5) * slot;
  return (
    <figure>
      <figcaption className="text-sm font-medium">{t('title')}</figcaption>
      <div className="mt-3 flex gap-3">
        <div aria-hidden className="data relative w-12 shrink-0 text-right text-xs text-steel" style={{ height: HEIGHT }}>
          {[top, top / 2, 0].map((v) => <span key={v} className="absolute right-0 -translate-y-1/2" style={{ top: y(v) }}>{v ? `$${v}` : '$0'}</span>)}
        </div>
        <div className="relative min-w-0 flex-1">
          <svg width="100%" height={HEIGHT + 1} role="group" aria-label={t('title')} className="block overflow-visible">
            {[top, top / 2, 0].map((v) => <line key={v} x1="0" x2="100%" y1={y(v)} y2={y(v)} className={v ? 'stroke-line' : 'stroke-line-strong'} />)}
            {/* The inner frame cuts the bars at the baseline, so only their tops are rounded. */}
            <svg width="100%" height={HEIGHT}>
              {daily.map((d, i) => d.costUsd > 0 && <rect key={d.date} x={`${(i + 0.14) * slot}%`} width={`${slot * 0.72}%`} y={Math.min(y(d.costUsd), HEIGHT - 2)} height={HEIGHT} rx={3} className={shown === i ? 'fill-navy-deep' : 'fill-navy'} />)}
            </svg>
            {daily.map((d, i) => (
              <rect key={d.date} ref={(n) => { bars.current[i] = n; }} x={`${i * slot}%`} width={`${slot}%`} y={0} height={HEIGHT} role="img" aria-label={`${day(d.date)}: ${formatUsd(d.costUsd, locale)}`} tabIndex={i === stop ? 0 : -1}
                className="fill-transparent outline-offset-0" onPointerEnter={() => setShown(i)} onPointerLeave={() => setShown(null)} onFocus={() => { setShown(i); setStop(i); }} onBlur={() => setShown(null)} onKeyDown={(e) => move(e, i)} />
            ))}
          </svg>
          {now && (
            <div aria-hidden className={cn('data pointer-events-none absolute -top-9 z-10 rounded-md bg-ink px-2.5 py-1.5 text-xs whitespace-nowrap text-white', center < 20 ? '' : center > 80 ? '-translate-x-full' : '-translate-x-1/2')} style={{ left: `${center}%` }}>
              <span className="font-semibold">{formatUsd(now.costUsd, locale)}</span> {day(now.date)}
            </div>
          )}
          <div aria-hidden className="data mt-2 flex justify-between text-xs text-steel"><span>{day(daily[0]!.date)}</span><span>{day(daily[Math.floor(daily.length / 2)]!.date)}</span><span>{day(daily.at(-1)!.date)}</span></div>
        </div>
      </div>
      <details className="mt-3 text-sm">
        <summary className="inline-flex min-h-10 items-center rounded-sm font-medium text-navy underline-offset-4 hover:underline">{t('table')}</summary>
        <table className="data mt-1 w-full max-w-xs">
          <thead><tr className="border-b text-left text-steel"><th scope="col" className="py-1.5 font-medium">{t('day')}</th><th scope="col" className="py-1.5 text-right font-medium">{t('cost')}</th></tr></thead>
          <tbody>{[...daily].reverse().map((d) => <tr key={d.date} className="border-b"><td className="py-1.5">{day(d.date)}</td><td className="py-1.5 text-right">{formatUsd(d.costUsd, locale)}</td></tr>)}</tbody>
        </table>
      </details>
    </figure>
  );
}
