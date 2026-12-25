'use client';
import { FileText, ImageIcon, LoaderCircle } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { SPEC_FIELDS, type Currency, type FileView, type Locale, type MessageCard, type MessageView } from '@zelo/shared';
import { Link } from '@/i18n/routing';
import { cn } from '@/lib/cn';
import { Badge, T } from '@/components/ui/misc';
import { Money } from '@/components/ui/money';
import { Button } from '@/components/ui/button';
import { Time } from '@/components/ui/time';
import { Thumb } from '../selling/thumb';
import { ShortWords } from '../deals/offer-words';
import { SpecRows } from '../deals/spec-rows';
import { QuoteStatusBadge } from '../deals/quote-status';
import type { DealTab } from '../deals/deal-panel';

const size = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

export function Files({ files }: { files: FileView[] }) {
  const c = useTranslations('common');
  if (!files.length) return null;
  const pictures = files.filter((f) => f.mime.startsWith('image/'));
  const documents = files.filter((f) => !f.mime.startsWith('image/'));
  return (
    <div className="flex flex-col gap-2">
      {pictures.length > 0 && (
        <div className={cn('grid gap-1.5', pictures.length > 1 && 'grid-cols-2')}>
          {pictures.map((f) => (
            <a key={f.id} href={f.url} target="_blank" rel="noopener noreferrer" className="relative block overflow-hidden rounded-md bg-mist">
              <img src={f.url} alt={f.name} width={f.width ?? undefined} height={f.height ?? undefined} loading="lazy" className={cn('w-full object-cover', pictures.length > 1 ? 'aspect-square' : 'max-h-80')} />
              {f.isAi && <Badge className="absolute bottom-2 left-2 bg-white">{c('aiImage')}</Badge>}
            </a>
          ))}
        </div>
      )}
      {documents.map((f) => (
        <a key={f.id} href={f.url} download={f.name} className="flex min-h-12 items-center gap-3 rounded-md border bg-white px-3 py-2 hover:border-navy">
          <FileText className="size-5 shrink-0 text-navy" aria-hidden /><span className="min-w-0 flex-1 truncate text-sm font-medium">{f.name}</span><span className="data text-xs text-steel">{size(f.size)}</span>
        </a>
      ))}
    </div>
  );
}

const frame = 'w-[min(100%,27rem)] rounded-lg border bg-white p-4';
const Missing = () => { const t = useTranslations('chat.cards'); return <div className={cn(frame, 'text-sm text-steel')}>{t('gone')}</div>; };

/** Shared records inside the thread. They always show the live state, and open in the deal panel. */
export function Card({ card, message, onOpen }: { card: MessageCard; message: MessageView; onOpen: (tab: DealTab, id?: string) => void }) {
  const t = useTranslations('chat.cards');
  const locale = useLocale() as Locale;
  switch (card.type) {
    case 'PRODUCT':
    case 'SAMPLE_REQUEST': {
      if (card.type === 'SAMPLE_REQUEST') {
        return <div className={frame}><p className="font-semibold">{t('sampleRequest')}</p><p className="mt-1 text-sm"><T text={card.productTitle} /></p><p className="data mt-1 text-sm text-steel">{t('pieces', { count: card.quantity })}</p></div>;
      }
      const p = card.product;
      if (!p) return <Missing />;
      return (
        <Link href={`/product/${p.slug}`} className={cn(frame, 'flex gap-3 p-3 hover:border-navy')}>
          {p.image && <Thumb image={p.image} px={300} className="size-18 rounded-md" />}
          <span className="min-w-0 self-center"><span className="line-clamp-2 text-sm font-semibold"><T text={p.title} /></span><span className="data mt-1 block text-xs text-steel">{t('moq', { count: p.moq })}</span></span>
        </Link>
      );
    }
    case 'RFQ': {
      const r = card.rfq;
      if (!r) return <Missing />;
      return <div className={frame}><div className="flex items-start justify-between gap-3"><p className="font-semibold">{t('rfq')}</p><Badge>{r.number}</Badge></div>{!message.text && <p className="mt-1 text-sm">{r.title}</p>}<SpecRows className="mt-3" fields={r.fields} translations={card.fieldTranslations[locale]} only={SPEC_FIELDS.filter((f) => f !== 'notes' && !(f === 'product' && r.fields.product === r.title))} />{r.closed ? <p className="mt-3 text-sm font-medium">{t('rfqClosed')}</p> : r.closesAt && <p className="mt-3 text-xs text-steel">{t('answerBy')} <Time value={r.closesAt} /></p>}</div>;
    }
    case 'SPEC': {
      const s = card.spec;
      if (!s) return <Missing />;
      return (
        <div className={frame}>
          <div className="flex items-start justify-between gap-3"><p className="font-semibold">{t('spec')}</p><Badge>{t('version', { n: s.version })}</Badge></div>
          <SpecRows className="mt-3" fields={s.fields} translations={s.translations[locale]} only={card.changed.length ? card.changed : undefined} changed={s.version > 1 ? card.changed : undefined} />
          <Button size="sm" variant="secondary" className="mt-3" onClick={() => onOpen('spec')}>{t('openSpec')}</Button>
        </div>
      );
    }
    case 'QUOTE': {
      const q = card.quote;
      const r = q?.revisions.find((x) => x.version === card.version);
      if (!q || !r) return <Missing />;
      const latest = q.revisions[0]!.version === r.version;
      return (
        <div className={cn(frame, !latest && 'bg-mist')}>
          <div className="flex items-start justify-between gap-3">
            <div><p className="font-semibold">{r.version === 1 ? t('quote') : t('counter')}</p><p className="data text-xs text-steel">{q.number}, {t('version', { n: r.version })}</p></div>
            {latest ? <QuoteStatusBadge quote={q} /> : <Badge>{t('replaced')}</Badge>}
          </div>
          <ul className="mt-3 space-y-1 text-sm">{r.items.slice(0, 3).map((i, n) => <li key={n} className="flex justify-between gap-3"><span className="line-clamp-4 min-w-0 break-words"><ShortWords text={i.description} translations={r.translations} /></span><span className="data shrink-0">{i.quantity.toLocaleString()} × <Money amount={i.unitPrice} currency={r.currency} /></span></li>)}</ul>
          {r.items.length > 3 && <p className="mt-1 text-xs text-steel">{t('moreItems', { count: r.items.length - 3 })}</p>}
          <div className="mt-3 flex items-baseline justify-between border-t pt-3"><span className="text-sm text-steel">{t('total')}</span><Money amount={r.total} currency={r.currency} className="text-lg font-semibold" /></div>
          {latest && <Button size="sm" className="mt-3 w-full" variant={q.waitingFor ? 'primary' : 'secondary'} onClick={() => onOpen('quotes', q.id)}>{t('openQuote')}</Button>}
        </div>
      );
    }
    case 'DESIGN': {
      const v = card.version;
      if (!v || !card.design) return <Missing />;
      return (
        <div className={cn(frame, 'overflow-hidden p-0')}>
          <button className="block w-full bg-mist" onClick={() => onOpen('designs', card.design!.id)} aria-label={t('openDesign')}>
            {v.file ? <img src={v.file.url} alt={card.design.title} className="aspect-square w-full object-cover" loading="lazy" /> : <span className="grid aspect-video place-items-center text-steel">{v.status === 'GENERATING' ? <span className="flex items-center gap-2 text-sm"><LoaderCircle className="size-5 animate-spin" aria-hidden />{t('drawing')}</span> : <ImageIcon className="size-8" aria-hidden />}</span>}
          </button>
          <div className="p-4">
            <div className="flex items-start justify-between gap-3"><p className="font-semibold">{card.design.title}</p><Badge>{t('version', { n: v.version })}</Badge></div>
            {v.status === 'FAILED' && <p className="mt-1 text-sm text-alert">{t('drawFailed')}</p>}
            {(v.source === 'AI' || v.file?.isAi) && <p className="mt-1 text-xs text-steel">{t(v.automatic ? 'autoConcept' : 'concept')}</p>}
            <Button size="sm" variant="secondary" className="mt-3" onClick={() => onOpen('designs', card.design!.id)}>{t('openDesign')}</Button>
          </div>
        </div>
      );
    }
    case 'ORDER': {
      const o = card.order;
      if (!o) return <Missing />;
      return <div className={frame}><div className="flex items-start justify-between gap-3"><p className="font-semibold">{t('order')}</p><Badge tone={o.status === 'CANCELLED' ? 'alert' : 'ok'}>{t(`orderStatus.${o.status}`)}</Badge></div><p className="mt-1 text-sm"><T text={o.title} />{o.itemCount > 1 && <span className="block text-xs text-steel">{t('moreItems', { count: o.itemCount - 1 })}</span>}</p><div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-4"><span className="data text-sm text-steel">{o.number}</span><Money amount={o.total} currency={o.currency as Currency} className="text-lg font-semibold" /></div><Button asChild size="sm" variant="secondary" className="mt-3"><Link href={`/orders/${o.id}`}>{t('openOrder')}</Link></Button></div>;
    }
  }
  void message;
}
