'use client';
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { ChevronLeft, ChevronRight, ZoomIn, ZoomOut } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { pickText, type ImageView, type Locale } from '@zelo/shared';
import { cn } from '@/lib/cn';
import { Button, IconButton } from '@/components/ui/button';
import { Badge } from '@/components/ui/misc';
import { Dialog } from '@/components/ui/overlay';
import { imageAt, srcSetOf } from './images';
import { useReturnFocus } from './use-return-focus';

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const round = 'absolute top-1/2 hidden -translate-y-1/2 rounded-full bg-white shadow-float hover:bg-navy-tint md:inline-flex';

/** Photographs of the goods. Swipe or scroll sideways, use the thumbnails, or open one to look closely. */
export function Gallery({ images, title }: { images: ImageView[]; title: string }) {
  const t = useTranslations('product.gallery');
  const common = useTranslations('common');
  const locale = useLocale() as Locale;
  const track = useRef<HTMLUListElement>(null);
  const [at, setAt] = useState(0);
  const [zoomed, setZoomed] = useState(false);
  const total = images.length;
  useReturnFocus(zoomed);
  const go = useCallback((n: number, smooth = true) => {
    const el = track.current;
    if (el) el.scrollTo({ left: n * el.clientWidth, behavior: smooth && !calm() ? 'smooth' : 'auto' });
    setAt(n);
  }, []);
  const settle = () => { const el = track.current; if (el?.clientWidth) setAt(Math.min(total - 1, Math.max(0, Math.round(el.scrollLeft / el.clientWidth)))); };
  if (!total) return <div className="grid aspect-square place-items-center rounded-lg bg-mist px-6 text-center text-steel">{t('none')}</div>;
  const current = images[at] ?? images[0]!;
  const altOf = (i: ImageView) => pickText(i.alt, locale) || title;
  return (
    <section aria-label={t('label')} className="min-w-0">
      <div className="relative">
        <ul ref={track} onScroll={settle} className="flex snap-x snap-mandatory [scrollbar-width:none] overflow-x-auto rounded-lg bg-mist">
          {images.map((i, n) => (
            <li key={`${n}-${i.url}`} className="relative w-full shrink-0 snap-center">
              <button type="button" onClick={() => { setAt(n); setZoomed(true); }} aria-label={`${t('open', { n: n + 1, total })}: ${altOf(i)}`} className="block w-full cursor-zoom-in focus-visible:-outline-offset-4">
                <img src={imageAt(i.url, 1000)} srcSet={srcSetOf(i.url, [480, 800, 1200, 1600])} sizes="(min-width: 64rem) 46rem, 100vw" alt="" width={1000} height={1000} loading={n ? 'lazy' : 'eager'} fetchPriority={n ? 'auto' : 'high'} className="aspect-square w-full object-cover" />
              </button>
              {i.isAi && <Badge className="pointer-events-none absolute bottom-3 left-3 bg-white">{common('aiImage')}</Badge>}
            </li>
          ))}
        </ul>
        {at > 0 && <IconButton label={t('previous')} onClick={() => go(at - 1)} className={cn(round, 'left-3')}><ChevronLeft className="size-5" /></IconButton>}
        {at < total - 1 && <IconButton label={t('next')} onClick={() => go(at + 1)} className={cn(round, 'right-3')}><ChevronRight className="size-5" /></IconButton>}
      </div>
      <div className="mt-2 flex flex-wrap justify-between gap-x-4 text-xs text-steel">
        <p>{current.isAi ? common('aiImageHint') : current.credit && t('credit', { name: current.credit })}</p>
        {total > 1 && <p className="data" aria-live="polite">{t('count', { n: at + 1, total })}</p>}
      </div>
      {total > 1 && (
        <ul className="mt-3 flex flex-wrap gap-2">
          {images.map((i, n) => (
            <li key={`${n}-${i.url}`}>
              <button type="button" onClick={() => go(n)} aria-label={`${t('show', { n: n + 1 })}${i.isAi ? `, ${common('aiImage')}` : ''}`} aria-current={n === at || undefined} className="relative block rounded-md border-2 border-transparent p-0.5 transition-colors hover:border-line-strong aria-current:border-navy">
                <img src={imageAt(i.url, 160)} alt="" width={64} height={64} loading="lazy" className="size-14 rounded-sm object-cover md:size-16" />
                {i.isAi && <span aria-hidden className="absolute bottom-1 left-1 rounded-sm bg-white px-1 text-xs leading-tight font-medium text-navy">{t('ai')}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      <Zoom images={images} at={at} open={zoomed} altOf={altOf} onMove={(n) => go(n, false)} onClose={() => setZoomed(false)} />
    </section>
  );
}

function Zoom({ images, at, open, altOf, onMove, onClose }: { images: ImageView[]; at: number; open: boolean; altOf: (i: ImageView) => string; onMove: (n: number) => void; onClose: () => void }) {
  const t = useTranslations('product.gallery');
  const common = useTranslations('common');
  const [close, setClose] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const i = images[at] ?? images[0]!;
  useEffect(() => setClose(false), [at, open]);
  // Zooming starts from the middle of the picture, where the product is.
  useEffect(() => { const el = box.current; if (close && el) el.scrollTo((el.scrollWidth - el.clientWidth) / 2, (el.scrollHeight - el.clientHeight) / 2); }, [close]);
  const keys = (e: KeyboardEvent) => {
    if (close) return; // The arrows move around inside the enlarged picture.
    if (e.key === 'ArrowLeft' && at > 0) { e.preventDefault(); onMove(at - 1); }
    if (e.key === 'ArrowRight' && at < images.length - 1) { e.preventDefault(); onMove(at + 1); }
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()} title={t('label')} className="md:w-[min(94vw,58rem)]">
      <div onKeyDown={keys}>
        <div ref={box} tabIndex={0} role="group" aria-label={altOf(i)} className="h-[min(62dvh,46rem)] overflow-auto rounded-md bg-mist focus-visible:-outline-offset-2">
          <img key={i.url} src={imageAt(i.url, 2000)} alt={altOf(i)} onClick={() => setClose(!close)} className={cn(close ? 'w-[220%] max-w-none cursor-zoom-out' : 'size-full cursor-zoom-in object-contain')} />
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button variant="secondary" aria-pressed={close} icon={close ? <ZoomOut className="size-4.5" aria-hidden /> : <ZoomIn className="size-4.5" aria-hidden />} onClick={() => setClose(!close)}>{close ? t('zoomOut') : t('zoomIn')}</Button>
          <p className="text-xs text-steel">{i.isAi ? <><Badge className="mr-2">{common('aiImage')}</Badge>{common('aiImageHint')}</> : i.credit && t('credit', { name: i.credit })}</p>
          {images.length > 1 && (
            <div className="ml-auto flex items-center gap-1">
              <span className="data mr-2 text-sm text-steel" aria-live="polite">{t('count', { n: at + 1, total: images.length })}</span>
              <IconButton label={t('previous')} disabled={at === 0} onClick={() => onMove(at - 1)}><ChevronLeft className="size-5" /></IconButton>
              <IconButton label={t('next')} disabled={at === images.length - 1} onClick={() => onMove(at + 1)}><ChevronRight className="size-5" /></IconButton>
            </div>
          )}
        </div>
      </div>
    </Dialog>
  );
}
