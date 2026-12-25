import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { pickText, splitByPercent, type ConversationDetail, type DesignView, type Locale, type QuoteRevisionView } from '@zelo/shared';
import { cn } from '@/lib/cn';
import { AiMark, Badge } from '@/components/ui/misc';
import { Money } from '@/components/ui/money';
import { Time } from '@/components/ui/time';
import { compareOffers } from './offer-diff';
import { LeadTime, Place, Words } from './offer-words';

export type OfferContext = Pick<ConversationDetail, 'designs' | 'product'>;
/** The designs an offer names, with their pictures. */
export const designsOn = (ids: string[], designs: DesignView[]) => ids.flatMap((id) => designs.flatMap((d) => d.versions.filter((v) => v.id === id).map((version) => ({ design: d, version }))));

/** One offer in full. With `before`, everything that is different from that offer is marked and shows what it was. */
export function OfferDetail({ r, before, context }: { r: QuoteRevisionView; before?: QuoteRevisionView; context: OfferContext }) {
  const t = useTranslations('deals.quote');
  const locale = useLocale() as Locale;
  const format = useFormatter();
  const steps = (x: QuoteRevisionView) => format.list(x.milestones.map((m) => `${t(`steps.${m.label}`)} ${m.percent}%`));
  const changed = compareOffers(r, before);
  const parts = splitByPercent(r.total, r.milestones.map((m) => m.percent));
  const was = (old: React.ReactNode) => <div className="text-xs font-normal text-steel">{t('was')} {old}</div>;
  const isNew = before && <div className="text-xs font-semibold text-ink">{t('added')}</div>;
  const removed = <span className="font-semibold text-ink">{t('removedItem')}</span>;
  const row = (key: string, label: React.ReactNode, value: React.ReactNode, old?: React.ReactNode | false) => (
    <div key={key} className="flex items-baseline justify-between gap-4 py-1.5"><dt className="min-w-0 text-steel wrap-anywhere">{label}</dt><dd className={cn('data max-w-[62%] shrink-0 text-right wrap-anywhere', !!old && 'font-semibold')}>{value}{old}</dd></div>
  );
  const price = (x: QuoteRevisionView, i: QuoteRevisionView['items'][number]) => <span className="data">{format.number(i.quantity)} × <Money amount={i.unitPrice} currency={x.currency} /></span>;
  const words = (x: QuoteRevisionView, text: string) => <Words text={text} translations={x.translations} />;
  const feeName = (x: QuoteRevisionView, f: QuoteRevisionView['fees'][number]) => <>{!(f.label && f.kind === 'CUSTOM') && t(`feeKinds.${f.kind}`)}{f.label && <div className="text-ink">{words(x, f.label)}</div>}</>;
  const shipping = (x: QuoteRevisionView) => (x.shippingCost ? <Money amount={x.shippingCost} currency={x.currency} /> : t('notIncluded'));
  const delivery = (x: QuoteRevisionView) => <>{x.incoterm}{x.incotermPlace && <> <Place text={x.incotermPlace} translations={x.translations} /></>}</>;
  const sheet = (x: QuoteRevisionView) => (x.specVersion ? t('version', { n: x.specVersion }) : t('none'));
  return (
    <div className="text-sm">
      {changed.currency && <p className="mb-3 rounded-md bg-alert-tint px-3 py-2 font-medium text-alert">{t('currencyChanged', { from: before!.currency, to: r.currency })}</p>}
      <ul className="divide-y border-y">
        {changed.items.map(({ now, was: old }, n) => {
          if (!now) return <li key={n} className="py-2.5 text-steel"><div className="font-medium wrap-anywhere">{removed} {words(before!, old!.description)}</div><p className="mt-0.5">{price(before!, old!)}</p></li>;
          const cost = !!old && (changed.currency || old.unitPrice !== now.unitPrice || old.quantity !== now.quantity);
          const named = !!old && old.description !== now.description;
          return (
            <li key={n} className="py-2.5">
              <div className="flex justify-between gap-4"><div className={cn('min-w-0 wrap-anywhere', named || !old ? 'font-semibold' : 'font-medium')}>{words(r, now.description)}{!old && isNew}</div><Money amount={now.quantity * now.unitPrice} currency={r.currency} className="shrink-0" /></div>
              {named && <div className="text-xs text-steel wrap-anywhere">{t('was')} {words(before!, old.description)}</div>}
              <p className={cn('mt-0.5', cost ? 'font-semibold text-ink' : 'text-steel')}>{price(r, now)}</p>
              {cost && <p className="text-xs text-steel">{t('was')} {price(before!, old)}</p>}
              {now.productId && <p className="mt-0.5 text-steel">{t('listed', { title: pickText(context.product?.title, locale) || t('listedHere') })}</p>}
              {old && (old.productId ?? null) !== (now.productId ?? null) && <p className="text-xs font-semibold">{now.productId ? t('nowListed') : t('notListed')}</p>}
            </li>
          );
        })}
      </ul>
      <dl className="mt-2">
        {changed.fees.map(({ now, was: old }, n) => (now
          ? row(`fee${n}`, <>{feeName(r, now)}{old && (old.kind !== now.kind || old.label !== now.label) && was(feeName(before!, old))}</>, <Money amount={now.amount} currency={r.currency} />, old ? (changed.currency || old.amount !== now.amount) && was(<Money amount={old.amount} currency={before!.currency} />) : isNew)
          : row(`fee${n}`, feeName(before!, old!), t('removed'), was(<Money amount={old!.amount} currency={before!.currency} />))))}
        {row('shipping', t('shipping'), shipping(r), changed.shipping && was(shipping(before!)))}
        <div className="mt-1 flex items-baseline justify-between border-t pt-3 pb-2"><dt className="font-semibold">{t('total')}</dt><dd className="text-right"><Money amount={r.total} currency={r.currency} className="text-xl font-semibold" />{changed.total && was(<Money amount={before!.total} currency={before!.currency} />)}</dd></div>
        {row('lead', t('leadTime'), <LeadTime days={r.leadTimeDays} from={r.leadTimeFrom} />, changed.leadTime && was(<LeadTime days={before!.leadTimeDays} from={before!.leadTimeFrom} />))}
        {row('delivery', t('incoterm'), delivery(r), changed.delivery && was(delivery(before!)))}
        {r.milestones.map((m, n) => row(`step${n}`, `${t(`steps.${m.label}`)} ${m.percent}%`, <Money amount={parts[n]!} currency={r.currency} />))}
        {changed.milestones && row('steps', t('paymentChanged'), null, was(steps(before!)))}
        {row('valid', t('validUntil'), <Time value={r.validUntil} format="full" />, changed.validUntil && was(<Time value={before!.validUntil} format="full" />))}
        {(r.specVersion > 0 || changed.specVersion) && row('sheet', t('sheet'), sheet(r), changed.specVersion && was(sheet(before!)))}
      </dl>
      {changed.designs.length > 0 && (
        <div className="mt-2 border-t pt-3">
          <p className="mb-2 text-steel">{t('designs')}</p>
          <ul className="flex flex-col gap-2">
            {changed.designs.map(({ now, was: old }) => designsOn([(now ?? old)!], context.designs).map(({ design, version: v }) => (
              <li key={v.id} className="flex items-center gap-3">
                {v.file && <a href={v.file.url} target="_blank" rel="noopener noreferrer" className="relative size-14 shrink-0 overflow-hidden rounded-md border bg-mist"><img src={v.file.url} alt={t('designNamed', { title: design.title, n: v.version })} className="size-full object-cover" />{(v.source === 'AI' || v.file.isAi) && <AiMark />}</a>}
                <div className="min-w-0 wrap-anywhere"><p className={cn(!now && 'text-steel')}>{!now && <>{removed} </>}{t('designNamed', { title: design.title, n: v.version })}</p>{now && !old && isNew}{now && v.approvedBy.length < 2 && <p className="text-xs font-medium text-alert">{t('designOpen')}</p>}</div>
              </li>
            )))}
          </ul>
        </div>
      )}
      {(r.note || changed.note) && (
        <div className="mt-3 rounded-md bg-mist px-3 py-2.5 wrap-anywhere">
          {r.note && <><p className="mb-1 flex flex-wrap items-center gap-2 text-xs text-steel">{t('note')}{changed.note && !before!.note && <Badge>{t('added')}</Badge>}</p><div>{words(r, r.note)}</div></>}
          {changed.note && before!.note && <div className={cn('text-xs text-steel', r.note && 'mt-2 border-t pt-2')}><p className="font-semibold text-ink">{r.note ? t('noteWas') : t('noteGone')}</p><div className="mt-1">{words(before!, before!.note)}</div></div>}
        </div>
      )}
    </div>
  );
}
