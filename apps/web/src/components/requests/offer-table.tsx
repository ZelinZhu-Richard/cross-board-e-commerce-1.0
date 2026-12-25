'use client';
import type { ReactNode } from 'react';
import { MessageSquareText } from 'lucide-react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import type { ConversationRow, Locale, QuoteRevisionView } from '@zelo/shared';
import { Link } from '@/i18n/routing';
import { Button } from '@/components/ui/button';
import { Badge, T, Verified } from '@/components/ui/misc';
import { Money } from '@/components/ui/money';
import { Time } from '@/components/ui/time';
import { useMe } from '@/components/shell/preferences';
import { LeadTime, Place, ShortWords } from '@/components/deals/offer-words';
import { QuoteStatusBadge } from '@/components/deals/quote-status';
import { useSystemText } from '@/components/chat/system-text';
import { compareOffers, type Compared, type Response } from './offers';

function Who({ r }: { r: Response }) {
  const c = useTranslations('common');
  const s = r.supplier;
  return (
    <>
      <Link href={`/suppliers/${s.slug}`} className="font-semibold underline-offset-4 [font-stretch:100%] hover:underline"><T text={s.names} fallback={s.name} /></Link>
      <span className="flex flex-wrap items-center gap-x-2 text-xs font-normal text-steel">{c.has(`countries.${s.country}`) ? c(`countries.${s.country}`) : s.country}{s.verified && <Verified />}{s.isDemo && <Badge>{c('demo')}</Badge>}</span>
    </>
  );
}
function Total({ x }: { x: Compared }) {
  const t = useTranslations('requests.offers');
  const o = x.offer!;
  return (
    <>
      <Money amount={o.asked.total} currency={o.asked.currency} approx={o.live} className={o.live ? 'text-lg font-semibold' : 'text-steel'} />
      {x.lowest && <span className="mt-1 block"><Badge>{t('lowest')}</Badge></span>}
      {o.counter && <span className="mt-0.5 block text-xs text-steel">{t('yourCounter')} <Money amount={o.counter.total} currency={o.counter.currency} /></span>}
    </>
  );
}
/** One line per item: a quote for two sizes has two prices, and an average would hide that. */
function Prices({ r }: { r: QuoteRevisionView }) {
  const t = useTranslations('requests.offers');
  return <>{r.items.map((i, n) => <span key={n} className="block"><Money amount={i.unitPrice} currency={r.currency} /><span className="block text-xs text-steel">{t('forPieces', { count: i.quantity })}</span>{r.items.length > 1 && <span className="block max-w-52 text-xs wrap-anywhere"><ShortWords text={i.description} translations={r.translations} /></span>}</span>)}</>;
}
function Delivery({ r }: { r: QuoteRevisionView }) {
  const t = useTranslations('requests.offers');
  return <>{r.incoterm}{r.incotermPlace && <> <Place text={r.incotermPlace} translations={r.translations} /></>}<span className="block text-xs text-steel">{r.shippingCost ? <>{t('shippingIncluded')} <Money amount={r.shippingCost} currency={r.currency} /></> : t('shippingNot')}</span></>;
}

function LastMessage({ r, row }: { r: Response; row: ConversationRow | undefined }) {
  const t = useTranslations('requests.offers');
  const locale = useLocale() as Locale;
  const me = useMe();
  const say = useSystemText();
  const m = row?.lastMessage;
  if (!r.replied) return <p className="text-sm text-steel">{t('noReply')}</p>;
  if (!m) return <p className="text-sm text-steel">{t('replied')}</p>;
  const words = m.text ? (m.translations[locale] ?? m.text) : m.system ? say(m.system) : t(`kinds.${m.kind}`);
  return <p className="line-clamp-2 text-sm break-words">{m.senderOrgId === null || m.kind === 'SYSTEM' ? words : t(m.senderOrgId === me?.org?.id ? 'you' : 'them', { text: words })} <Time value={m.at} format="day" className="ml-1 text-xs whitespace-nowrap text-steel" /></p>;
}
function Open({ r, unread }: { r: Response; unread: number }) {
  const t = useTranslations('requests.offers');
  return (
    <div className="flex flex-wrap items-center gap-2">
      {r.quote?.orderId && <Button asChild size="sm" variant="quiet" className="h-10"><Link href={`/orders/${r.quote.orderId}`}>{t('order')}</Link></Button>}
      <Button asChild size="sm" variant="secondary" className="h-10"><Link href={`/messages/${r.conversationId}`}><MessageSquareText className="size-4" aria-hidden />{t('open')}<span className="sr-only"> {r.supplier.name}</span>{unread > 0 && <span className="rounded-full bg-navy px-1.5 text-xs text-white">{unread}<span className="sr-only"> {t('unread')}</span></span>}</Link></Button>
    </div>
  );
}

/** Every supplier who was asked, with what they offer in the same order, so the eye can run down a column. */
export function OfferTable({ responses, conversations }: { responses: Response[]; conversations: ConversationRow[] }) {
  const t = useTranslations('requests.offers');
  const format = useFormatter();
  const { rows, currencies, offers } = compareOffers(responses);
  const of = (r: Response) => conversations.find((x) => x.id === r.conversationId);
  const th = 'py-2 pr-5 text-left text-xs font-medium text-steel';
  const columns = ['total', 'unitPrice', 'leadTime', 'delivery', 'validUntil', 'status'] as const;
  const cell = (x: Compared, k: (typeof columns)[number]): ReactNode => {
    const o = x.offer!;
    if (k === 'total') return <Total x={x} />;
    if (k === 'unitPrice') return <Prices r={o.asked} />;
    if (k === 'leadTime') return <LeadTime days={o.asked.leadTimeDays} from={o.asked.leadTimeFrom} />;
    if (k === 'delivery') return <Delivery r={o.asked} />;
    if (k === 'validUntil') return <Time value={o.asked.validUntil} format="full" />;
    return <QuoteStatusBadge quote={o.quote} />;
  };
  return (
    <section aria-labelledby="offers-heading">
      <h2 id="offers-heading" className="text-xl">{t('title')}</h2>
      <p className="mt-1 max-w-prose text-sm text-steel">{offers === 0 ? t('waiting', { count: responses.length }) : t('body')}{currencies > 1 && ` ${t('mixed', { currencies: format.list([...new Set(rows.flatMap((x) => (x.offer?.live ? [x.offer.asked.currency] : [])))]) })}`}</p>

      <table className="data mt-5 w-full border-t text-sm max-lg:hidden">
        <thead className="border-b"><tr><th scope="col" className={th}>{t('supplier')}</th>{columns.map((k) => <th key={k} scope="col" className={th}>{t(k)}</th>)}</tr></thead>
        {rows.map((x) => (
          <tbody key={x.response.conversationId} className="border-b align-top">
            <tr>
              <th scope="row" className="max-w-60 pt-4 pr-5 text-left text-base">{<Who r={x.response} />}</th>
              {x.offer ? columns.map((k) => <td key={k} className="pt-4 pr-5">{cell(x, k)}</td>) : <td colSpan={columns.length} className="pt-4 text-steel">{t('noOffer')}</td>}
            </tr>
            <tr><td colSpan={columns.length + 1} className="pt-2 pb-4"><div className="flex items-center justify-between gap-8 [font-stretch:100%]"><div className="min-w-0 max-w-prose"><LastMessage r={x.response} row={of(x.response)} /></div><Open r={x.response} unread={of(x.response)?.unread ?? 0} /></div></td></tr>
          </tbody>
        ))}
      </table>

      <ul className="mt-5 border-t lg:hidden">
        {rows.map((x) => (
          <li key={x.response.conversationId} className="flex flex-col gap-3 border-b py-5">
            <div className="flex items-start justify-between gap-3"><h3 className="min-w-0 text-base">{<Who r={x.response} />}</h3>{x.offer && cell(x, 'status')}</div>
            {x.offer ? (
              <dl className="data grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-3">
                {columns.filter((k) => k !== 'status').map((k) => <div key={k} className={k === 'total' ? 'col-span-full' : undefined}><dt className="text-xs text-steel">{t(k)}</dt><dd>{cell(x, k)}</dd></div>)}
              </dl>
            ) : <p className="text-sm text-steel">{t('noOffer')}</p>}
            <LastMessage r={x.response} row={of(x.response)} />
            <Open r={x.response} unread={of(x.response)?.unread ?? 0} />
          </li>
        ))}
      </ul>
    </section>
  );
}
