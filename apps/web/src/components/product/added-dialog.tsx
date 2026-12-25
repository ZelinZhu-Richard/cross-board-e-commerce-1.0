'use client';
import { useLocale, useTranslations } from 'next-intl';
import { pickText, type Locale } from '@zelo/shared';
import { Link } from '@/i18n/routing';
import { Button } from '@/components/ui/button';
import { Badge, T } from '@/components/ui/misc';
import { Money } from '@/components/ui/money';
import { Dialog } from '@/components/ui/overlay';
import { useBuy, type Added } from './buy-context';
import { imageAt } from './images';

/** What the cart now holds, in the server's own figures, and where to go from here. */
export function AddedDialog() {
  const t = useTranslations('product.added');
  const { added, closeAdded } = useBuy();
  return (
    <Dialog open={!!added} onOpenChange={(o) => !o && closeAdded()} title={t('title')} footer={<><Button variant="secondary" onClick={closeAdded}>{t('stay')}</Button><Button asChild><Link href="/cart">{t('cart')}</Link></Button></>}>
      {added && <Line {...added} />}
    </Dialog>
  );
}
function Line({ line: l, currency }: Added) {
  const t = useTranslations('product.added');
  const common = useTranslations('common');
  const locale = useLocale() as Locale;
  const { words } = useBuy();
  return (
    <>
      <div className="flex gap-4">
        {l.product.image && <img src={imageAt(l.product.image.url, 300)} alt="" className="size-20 shrink-0 rounded-md object-cover" />}
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium"><T text={l.product.title} /></p>
          <p className="mt-0.5 flex flex-wrap items-center gap-2 text-sm text-steel">{[l.variant.options.color && pickText(l.variant.options.color, locale), l.variant.options.size].filter(Boolean).join(', ')}{l.isSample && <Badge>{t('sample')}</Badge>}{l.product.image?.isAi && <Badge>{common('aiImage')}</Badge>}</p>
        </div>
      </div>
      <dl className="data mt-4 flex items-baseline justify-between gap-4 border-t pt-3 text-sm">
        <dt>{t('inCart')} <span className="font-semibold">{words.amount(l.quantity)}</span></dt>
        <dd className="text-right"><Money amount={l.lineTotal} currency={currency} className="text-lg font-semibold" /><span className="block text-xs text-steel">{t('each', { price: words.price(l.unitPrice), each: words.each })}</span></dd>
      </dl>
      {l.issue && <p role="alert" className="mt-4 rounded-md bg-alert-tint px-4 py-3 text-sm text-alert">{t(`issue.${l.issue}`)}</p>}
    </>
  );
}
