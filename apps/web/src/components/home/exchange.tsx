'use client';
import { Fragment, useCallback, useEffect, useId, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { LOCALE_META, LOCALES, type Locale, type ProductCard } from '@zelo/shared';
import { Link } from '@/i18n/routing';
import { cn } from '@/lib/cn';
import { StartChat } from '@/components/chat/start-chat';
import { Badge, T } from '@/components/ui/misc';
import { Money, MoneyRange } from '@/components/ui/money';
import { EXAMPLE_QUOTE, type Turn } from './example-talk';

interface Lit { turn: number; pair: number }

/** The line that ties a figure to its twin: under the words, across the gap, under the words again. */
function useThread(lit: Lit) {
  const box = useRef<HTMLOListElement>(null);
  const [path, setPath] = useState<string | null>(null);
  const measure = useCallback(() => {
    const root = box.current;
    const [a, b] = root?.querySelectorAll<HTMLElement>(`[data-fig="${lit.turn}-${lit.pair}"]`) ?? [];
    const [from, to] = [a?.closest('[data-cell]'), b?.closest('[data-cell]')];
    if (!root || !a || !b || !from || !to) return setPath(null);
    const o = root.getBoundingClientRect();
    const [ra, rb, fa, fb] = [a, b, from, to].map((e) => e.getBoundingClientRect()) as [DOMRect, DOMRect, DOMRect, DOMRect];
    // Stacked on a phone: the marks alone are close enough to see together.
    if (fb.left < fa.right) return setPath(null);
    const [ya, yb] = [ra.bottom - o.top + 1.5, rb.bottom - o.top + 1.5];
    const [x1, x2] = [fa.right - o.left + 4, fb.left - o.left - 4];
    const mid = (x1 + x2) / 2;
    setPath(`M ${ra.left - o.left} ${ya} H ${x1} C ${mid} ${ya} ${mid} ${yb} ${x2} ${yb} H ${rb.right - o.left}`);
  }, [lit]);
  useEffect(() => {
    measure();
    const watch = new ResizeObserver(measure);
    if (box.current) watch.observe(box.current);
    void document.fonts?.ready.then(measure);
    return () => watch.disconnect();
  }, [measure]);
  return { box, path };
}

/**
 * One conversation, set like a book with facing pages: each person in their own language, the same
 * figures in both. It reads top to bottom as plain text; the marks and the line only add to that.
 */
export function Exchange({ talk, product, heading }: { talk: Turn[]; product: ProductCard | null; heading: string }) {
  const t = useTranslations('home.exchange');
  const c = useTranslations('common');
  const format = useFormatter();
  const reader = useLocale() as Locale;
  const still = useReducedMotion();
  const id = useId();
  const [lit, setLit] = useState<Lit>({ turn: 0, pair: 0 });
  const { box, path } = useThread(lit);
  // The reader's own language comes first.
  const columns = [reader, ...LOCALES.filter((l) => l !== reader)];
  const person = (l: Locale) => t(l === 'en' ? 'buyer' : 'supplier');
  const q = EXAMPLE_QUOTE;

  return (
    <section aria-labelledby={`${id}-title`} className={cn('grid grid-cols-1 gap-x-10 gap-y-5', product && 'lg:grid-cols-[17rem_minmax(0,1fr)]')}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 lg:col-span-full"><h2 id={`${id}-title`} className="text-xl">{heading}</h2><Badge>{t('example')}</Badge></div>
      {product && (
        <div className="flex gap-4 lg:flex-col">
          {product.image && <div className="relative shrink-0 self-start lg:w-full"><img src={product.image.url.replace('w=1200&h=1200', 'w=600&h=600')} alt="" width={600} height={600} className="size-28 rounded-md bg-mist object-cover lg:aspect-square lg:size-auto lg:w-full" />{product.image.isAi && <Badge className="absolute bottom-2 left-2 bg-white">{c('aiImage')}</Badge>}</div>}
          <div className="min-w-0">
            <p className="text-sm leading-snug font-medium"><Link href={`/product/${product.slug}`} className="hover:underline"><T text={product.title} /></Link></p>
            {product.tierRange && <p className="mt-1 text-lg font-semibold"><MoneyRange min={product.tierRange.min} max={product.tierRange.max} currency={product.currency} /></p>}
            <p className="mb-3 text-xs text-steel">{c('card.moq', { count: product.moq })}</p>
            <StartChat productId={product.id} size="sm" className="h-10">{t('ask')}</StartChat>
          </div>
        </div>
      )}
      <div className="min-w-0">
        <ol ref={box} className="relative border-t">
          {talk.map((turn, n) => (
            <li key={n} className="grid gap-y-3 border-b py-4 md:grid-cols-2 md:gap-x-20">
              {columns.map((l, side) => {
                const wrote = turn.written === l;
                return (
                  <div key={l} data-cell className={cn('min-w-0', side === 1 && 'max-md:border-l-2 max-md:border-line max-md:pl-3')}>
                    <p className="mb-1 text-xs text-steel">{t(wrote ? 'wrote' : 'read', { name: person(l), language: t(`languages.${l}`) })}</p>
                    <p lang={LOCALE_META[l].bcp47} className={cn('text-lg leading-[1.7]', wrote && 'font-medium')}>
                      {turn.pieces[l].map((piece, i) => {
                        if (piece.pair === undefined) return <Fragment key={i}>{piece.text}</Fragment>;
                        const pair = piece.pair;
                        const other = columns[1 - side]!;
                        const light = () => setLit({ turn: n, pair });
                        return (
                          <span key={i} className="whitespace-nowrap"><button type="button" data-fig={`${n}-${pair}`} data-lit={lit.turn === n && lit.pair === pair} aria-describedby={`${id}-${n}-${pair}-${l}`} onPointerEnter={light} onFocus={light} onClick={light}
                            className="fig relative cursor-default transition-[color,box-shadow] duration-150 after:absolute after:-inset-x-1 after:-inset-y-2">
                            {piece.text}<span hidden id={`${id}-${n}-${pair}-${l}`}>{t('twin', { figure: turn.twins[pair]![other], language: t(`languages.${other}`) })}</span>
                          </button>{piece.tail}</span>
                        );
                      })}
                    </p>
                  </div>
                );
              })}
            </li>
          ))}
          {path && (
            <svg aria-hidden className="pointer-events-none absolute inset-0 size-full overflow-visible text-brass">
              <motion.path key={`${lit.turn}-${lit.pair}`} d={path} fill="none" stroke="currentColor" strokeWidth={1.5} initial={still ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: still ? 0 : 0.45, ease: [0.2, 0.8, 0.2, 1] }} />
            </svg>
          )}
        </ol>
        <div className="flex flex-wrap items-baseline gap-x-8 gap-y-2 rounded-b-md bg-mist px-4 py-4 md:px-5">
          <p className="font-semibold">{t('quote')}</p>
          <dl className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
            {[
              [t('quantity'), <span key="n" className="data">{format.number(q.quantity)}</span>],
              [t('each'), <Money key="e" amount={q.unitPrice} currency={q.currency} />],
              [t('total'), <Money key="t" amount={q.quantity * q.unitPrice} currency={q.currency} />],
              [t('production'), c('units.days', { count: q.days })],
            ].map(([k, v], i) => <div key={i} className="flex items-baseline gap-2"><dt className="text-steel">{k}</dt><dd className="font-semibold">{v}</dd></div>)}
          </dl>
        </div>
        <p className="mt-3 max-w-prose text-xs text-steel">{product ? t('honestProduct') : t('honest')}</p>
      </div>
    </section>
  );
}
