'use client';
import { useId, useState } from 'react';
import { CircleAlert, Trash2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { pickText, type CartGroup, type CartLine as Line, type Locale } from '@zelo/shared';
import { Link } from '@/i18n/routing';
import { cn } from '@/lib/cn';
import { Button, IconButton } from '@/components/ui/button';
import { useErrorText } from '@/components/ui/feedback';
import { Badge, T } from '@/components/ui/misc';
import { Money } from '@/components/ui/money';
import { thumb, VariantText } from './options';
import { QuantityInput } from './quantity-input';

/** The server's limits: five samples of a kind, ten million of anything else. */
const MAX = { sample: 5, other: 10_000_000 };

/** What to change this line to so that it can be bought. Variants of a product count together towards the minimum. */
export function fixFor(line: Line, group: CartGroup): number | null {
  const others = (keep: (l: Line) => boolean) => group.lines.filter((l) => l.id !== line.id && keep(l)).reduce((n, l) => n + l.quantity, 0);
  if (line.issue === 'BELOW_MOQ') return Math.max(1, line.product.moq - others((l) => l.product.id === line.product.id && !l.isSample));
  if (line.issue === 'OUT_OF_STOCK') { const left = line.variant.stock - others((l) => l.variant.id === line.variant.id); return left > 0 ? left : null; }
  return null;
}

export function CartLineRow({ line, group, edit, error, onQuantity, onRemove }: { line: Line; group: CartGroup; edit: number | undefined; error: unknown; onQuantity: (n: number) => void; onRemove: () => Promise<void> }) {
  const t = useTranslations('buying.cart');
  const c = useTranslations('common');
  const errorText = useErrorText();
  const locale = useLocale() as Locale;
  const [removing, setRemoving] = useState(false);
  const noteId = useId();
  const p = line.product;
  const title = [pickText(p.title, locale), pickText(line.variant.options.color, locale), line.variant.options.size].filter(Boolean).join(', ');
  const quantity = edit ?? line.quantity;
  const updating = edit !== undefined;
  const fix = fixFor(line, group);
  const wholesaleHint = line.priceKind === 'RETAIL' && !line.issue && quantity < p.moq;
  const image = p.image ? <img src={thumb(p.image.url)} alt="" className="aspect-square w-full rounded-md bg-mist object-cover" /> : <div className="aspect-square w-full rounded-md bg-mist" />;
  return (
    <li className={cn('grid grid-cols-[5rem_1fr] gap-x-4 gap-y-3 py-5 md:grid-cols-[6.5rem_minmax(0,1fr)_auto_7.5rem] md:gap-x-6', removing && 'opacity-55')}>
      <div className="relative">{line.issue === 'UNAVAILABLE' ? image : <Link href={`/product/${p.slug}`} tabIndex={-1} aria-hidden>{image}</Link>}{p.image?.isAi && <Badge className="absolute bottom-1 left-1 bg-white">{c('aiImage')}</Badge>}</div>
      <div className="min-w-0">
        <p className="leading-snug font-medium">{line.issue === 'UNAVAILABLE' ? <T text={p.title} /> : <Link href={`/product/${p.slug}`} className="-my-2.5 inline-block py-2.5 underline-offset-4 hover:underline"><T text={p.title} /></Link>}</p>
        <p className="mt-1 text-sm text-steel"><VariantText options={line.variant.options} /></p>
        {line.issue !== 'UNAVAILABLE' && <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm"><Badge tone={line.priceKind === 'RETAIL' ? 'neutral' : 'solid'}>{t(`priceKind.${line.priceKind}`)}</Badge><span className={cn('data', updating && 'opacity-55')}><Money amount={line.unitPrice} currency={group.currency} /> <span className="text-steel">{t('each')}</span></span></p>}
        {wholesaleHint && <p className="mt-2 text-sm"><Link href={`/product/${p.slug}`} className="-my-2.5 inline-block py-2.5 text-navy underline underline-offset-4">{t('wholesaleFrom', { count: p.moq })}</Link></p>}
      </div>
      <div className="col-start-2 flex items-start justify-between gap-3 md:col-start-3">
        <QuantityInput value={quantity} max={line.isSample ? MAX.sample : MAX.other} title={title} describedBy={line.issue || error ? noteId : undefined} invalid={!!line.issue || !!error} onChange={onQuantity} />
        <IconButton label={t('removeLine', { title })} aria-disabled={removing || undefined} className="md:-mr-2" onClick={() => { if (removing) return; setRemoving(true); void onRemove().catch(() => setRemoving(false)); }}><Trash2 className="size-5" /></IconButton>
      </div>
      <p className={cn('col-start-2 font-semibold md:col-start-4 md:pt-2.5 md:text-right', updating && 'opacity-55')}>{line.issue === 'UNAVAILABLE' ? null : <Money amount={line.lineTotal} currency={group.currency} />}</p>
      {(line.issue || !!error) && (
        <div id={noteId} className="col-span-full flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md bg-alert-tint px-4 py-2.5 text-sm md:col-start-2">
          <CircleAlert className="size-4.5 shrink-0 text-alert" aria-hidden />
          {error ? <><p className="min-w-0 flex-1 basis-48">{t('notSaved')} {errorText(error)}</p><Button size="sm" variant="secondary" className="h-10" onClick={() => onQuantity(quantity)}>{c('tryAgain')}</Button></>
            : line.issue === 'BELOW_MOQ' ? <><p className="min-w-0 flex-1 basis-48">{t('issues.belowMoq', { count: p.moq })}</p>{fix !== null && fix !== quantity && <Button size="sm" variant="secondary" className="h-10" onClick={() => onQuantity(fix)}>{t('issues.raise', { count: fix })}</Button>}</>
            : line.issue === 'OUT_OF_STOCK' && fix !== null ? <><p className="min-w-0 flex-1 basis-48">{t('issues.outOfStock', { count: line.variant.stock })}</p>{fix !== quantity && <Button size="sm" variant="secondary" className="h-10" onClick={() => onQuantity(fix)}>{t('issues.lower', { count: fix })}</Button>}</>
            : <><p className="min-w-0 flex-1 basis-48">{line.issue === 'OUT_OF_STOCK' ? t('issues.soldOut') : t('issues.unavailable')}</p>{line.issue === 'UNAVAILABLE' && group.supplierOpen && <Link href={`/suppliers/${group.supplier.slug}`} className="inline-block py-2.5 text-navy underline underline-offset-4">{t('issues.similar')}</Link>}</>}
        </div>
      )}
    </li>
  );
}
