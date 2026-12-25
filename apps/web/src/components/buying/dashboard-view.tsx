'use client';
import type { ReactNode } from 'react';
import { ImageIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { formatMoney, pickText, type BuyerOverview, type ConversationRow, type DesignRow, type Locale, type OrderDetail, type RfqRow } from '@zelo/shared';
import { Link } from '@/i18n/routing';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/feedback';
import { Badge, OrgMark, PageHeading, T } from '@/components/ui/misc';
import { Money } from '@/components/ui/money';
import { Time } from '@/components/ui/time';
import { progress } from '../orders/order-flow';
import { OrderStatusBadge } from '../orders/status';
import { needsOf, type Need } from './needs';
import { thumb } from './options';
import { SpendChart } from './spend-chart';

const more = 'inline-flex min-h-10 items-center text-sm text-navy underline-offset-4 hover:underline';
function Part({ id, title, link, children }: { id: string; title: string; link?: { href: string; text: string }; children: ReactNode }) {
  return <section aria-labelledby={id} className="min-w-0"><div className="mb-1 flex min-h-11 flex-wrap items-center justify-between gap-x-4 border-b-2 border-ink"><h2 id={id} className="text-lg">{title}</h2>{link && <Link href={link.href} className={more}>{link.text}</Link>}</div>{children}</section>;
}
const Quiet = ({ children }: { children: ReactNode }) => <p className="py-4 text-sm text-steel">{children}</p>;
const Photo = ({ url }: { url: string | null }) => (url ? <img src={thumb(url)} alt="" className="size-14 shrink-0 rounded-md bg-mist object-cover" /> : <span className="grid size-14 shrink-0 place-items-center rounded-md bg-mist text-steel"><ImageIcon className="size-5" aria-hidden /></span>);

function NeedRow({ need: n, chat }: { need: Need; chat: ConversationRow | undefined }) {
  const t = useTranslations('buying.dashboard');
  const locale = useLocale() as Locale;
  const name = n.kind === 'QUOTE' ? (pickText(chat?.other.names, locale) || n.name.plain) : pickText(n.order.supplier.names, locale) || n.order.supplier.name;
  return (
    <li className="flex flex-wrap items-center gap-x-5 gap-y-3 py-4">
      {n.kind === 'QUOTE' && !chat?.productImage ? <OrgMark name={n.name.plain} className="size-14" /> : <Photo url={n.kind === 'QUOTE' ? chat!.productImage : n.order.imageUrl} />}
      <div className="min-w-0 flex-1 basis-48">
        <p className="font-medium">{t(`need.${n.kind}`, { name })}</p>
        <p className="mt-0.5 text-sm text-steel">{n.kind === 'QUOTE' ? t.rich('quoteLine', { number: n.number, when: () => <Time value={n.until} /> }) : <span className="flex flex-wrap gap-x-2.5"><T text={n.order.title} /><span className="data">{n.order.number}</span></span>}</p>
      </div>
      <div className="flex w-full items-center justify-between gap-5 pl-[4.75rem] sm:w-auto sm:pl-0"><Money amount={n.money.amount} currency={n.money.currency} className="font-semibold" /><Button asChild size="sm" className="h-10 sm:min-w-32"><Link href={n.href} aria-label={`${t(`act.${n.kind}`)}: ${t(`need.${n.kind}`, { name })}`}>{t(`act.${n.kind}`)}</Link></Button></div>
    </li>
  );
}

function ActiveOrder({ order: o }: { order: OrderDetail }) {
  const t = useTranslations('buying');
  const { done, total } = progress(o);
  return (
    <li className="group relative grid grid-cols-[3.5rem_minmax(0,1fr)] items-center gap-x-4 gap-y-2 py-4 hover:bg-mist md:grid-cols-[3.5rem_minmax(0,1.5fr)_minmax(0,1fr)_auto]">
      <Photo url={o.imageUrl} />
      <div className="min-w-0 text-sm"><p className="font-medium"><Link href={`/orders/${o.id}`} className="after:absolute after:inset-0 group-hover:underline"><T text={o.title} /></Link></p><p className="mt-0.5 flex flex-wrap gap-x-2.5 text-steel"><T text={o.supplier.names} fallback={o.supplier.name} /><span className="data">{o.number}</span></p></div>
      <div className="col-start-2 min-w-0 md:col-start-auto">
        <p className="flex flex-wrap items-center gap-x-2 text-sm">{o.status === 'IN_PROGRESS' ? <span className="font-medium">{t(`steps.${o.stage}.done`)}</span> : <OrderStatusBadge status={o.status} />}<span className="data text-xs text-steel">{t('dashboard.stepOf', { step: done, steps: total })}</span></p>
        <span aria-hidden className="mt-2 flex max-w-56 gap-0.5">{Array.from({ length: total }, (_, i) => <span key={i} className={i < done ? 'h-1.5 flex-1 bg-navy' : 'h-1.5 flex-1 bg-line'} />)}</span>
      </div>
      <Money amount={o.total} currency={o.currency} className="col-start-2 text-sm font-semibold md:col-start-auto md:min-w-28 md:pr-1 md:text-right" />
    </li>
  );
}

function Chat({ row: r }: { row: ConversationRow }) {
  const t = useTranslations('buying.dashboard');
  const locale = useLocale() as Locale;
  const m = r.lastMessage;
  return (
    <li><Link href={`/messages/${r.id}`} className="flex gap-3.5 py-3.5 hover:bg-mist">
      {r.productImage ? <img src={thumb(r.productImage)} alt="" className="size-11 shrink-0 rounded-md object-cover" /> : <OrgMark name={r.other.name} logoUrl={null} />}
      <span className="min-w-0 flex-1 text-sm"><span className="flex items-baseline justify-between gap-3"><span className="truncate font-medium"><T text={r.other.names} fallback={r.other.name} /></span><Time value={r.lastMessageAt} format="day" className="shrink-0 text-xs text-steel" /></span><span className="mt-0.5 flex items-center gap-2"><span className="min-w-0 flex-1 truncate text-steel">{m?.text ? m.translations[locale] ?? m.text : t(`noText.${m?.kind ?? 'NONE'}`)}</span>{r.unread > 0 && <Badge tone="solid" className="rounded-full"><span aria-hidden>{r.unread}</span><span className="sr-only">{t('unread', { count: r.unread })}</span></Badge>}</span></span>
    </Link></li>
  );
}

function Request({ rfq: r }: { rfq: RfqRow }) {
  const t = useTranslations('buying.dashboard');
  return <li className="relative py-3.5 text-sm hover:bg-mist"><p className="font-medium"><Link href={`/rfqs/${r.id}`} className="after:absolute after:inset-0 hover:underline">{r.title}</Link></p><p className="mt-0.5 flex flex-wrap justify-between gap-x-4 text-steel"><span>{t('quotesIn', { quotes: r.quotes, suppliers: r.suppliers })}</span>{r.bestTotal && <span>{t('best')} <Money amount={r.bestTotal.amount} currency={r.bestTotal.currency} className="font-medium text-ink" /></span>}</p></li>;
}

function Designs({ designs }: { designs: DesignRow[] }) {
  const t = useTranslations('buying.dashboard');
  const c = useTranslations('common');
  const shown = designs.flatMap((d) => { const v = [...d.versions].sort((a, b) => b.version - a.version).find((x) => x.file); return v ? [{ d, v }] : []; }).slice(0, 4);
  if (!shown.length) return <Quiet>{t('designsEmpty')}</Quiet>;
  return <ul className="grid grid-cols-2 gap-4 pt-4 sm:grid-cols-4 lg:grid-cols-2">{shown.map(({ d, v }) => <li key={d.id} className="group relative min-w-0 text-sm"><div className="relative"><img src={v.file!.url} alt="" loading="lazy" className="aspect-square w-full rounded-md border bg-mist object-cover" />{v.file!.isAi && <Badge className="absolute bottom-2 left-2 bg-white">{c('aiImage')}</Badge>}</div><p className="mt-2 truncate font-medium"><Link href={`/messages/${d.conversationId}`} className="after:absolute after:inset-0 group-hover:underline">{d.title}</Link></p><p className="truncate text-steel">{d.otherName}</p></li>)}</ul>;
}

export function BuyerDashboard({ overview: o, orders, chats, rfqs, designs }: { overview: BuyerOverview; orders: OrderDetail[]; chats: ConversationRow[]; rfqs: RfqRow[]; designs: DesignRow[] }) {
  const t = useTranslations('buying.dashboard');
  const cart = useTranslations('buying.cart');
  const locale = useLocale() as Locale;
  const needs = needsOf(o, orders);
  const spent = o.monthly.some((m) => m.spend > 0);
  const open = rfqs.filter((r) => !r.closed);
  if (!needs.length && !orders.length && !chats.length && !rfqs.length && !designs.length && !spent) {
    return <><PageHeading title={t('title')} /><EmptyState title={t('startTitle')} body={t('startBody')} action={<div className="flex flex-wrap gap-2"><Button asChild><Link href="/market">{cart('browse')}</Link></Button><Button asChild variant="secondary"><Link href="/rfqs/new">{t('newRequest')}</Link></Button></div>} /></>;
  }
  return (
    <>
      <PageHeading title={t('title')} />
      {needs.length ? (
        <section aria-labelledby="needs" className="rounded-lg bg-navy-tint px-5 pt-5 pb-2 md:px-7"><h2 id="needs" className="text-xl">{t('waiting', { count: needs.length })}</h2><ul className="mt-2 divide-y divide-line-strong/40">{needs.map((n) => <NeedRow key={n.id} need={n} chat={n.kind === 'QUOTE' ? chats.find((c) => c.id === n.conversationId) : undefined} />)}</ul></section>
      ) : <section className="rounded-lg bg-mist px-5 py-6 md:px-7"><h2 className="text-lg">{t('clear')}</h2><p className="mt-1 text-sm text-steel">{t('clearBody')}</p></section>}
      <div className="mt-14 grid gap-x-16 gap-y-14 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="flex min-w-0 flex-col gap-14">
          <Part id="active" title={t('active')} link={{ href: '/orders', text: t('allOrders') }}>
            {orders.length ? <ul className="divide-y border-b">{orders.map((x) => <ActiveOrder key={x.id} order={x} />)}</ul> : <div className="py-5 text-sm"><p className="font-medium">{t('noActive')}</p><p className="mt-1 text-steel">{t('noActiveBody')}</p></div>}
          </Part>
          <Part id="spend" title={t('spend')}>
            {spent ? <><p className="data mt-3 text-sm">{t('spend30', { amount: formatMoney(o.spend30d, o.currency, locale) })}</p><div className="mt-4 max-w-2xl"><SpendChart monthly={o.monthly} currency={o.currency} /></div><p className="mt-2 max-w-prose text-xs text-steel">{t('spendNote', { currency: o.currency })}</p></> : <Quiet>{t('noSpend')}</Quiet>}
          </Part>
        </div>
        <div className="flex min-w-0 flex-col gap-14">
          <Part id="chats" title={t('chats')} link={{ href: '/messages', text: t('allChats') }}>{chats.length ? <ul className="divide-y border-b">{chats.slice(0, 5).map((r) => <Chat key={r.id} row={r} />)}</ul> : <Quiet>{t('chatsEmpty')}</Quiet>}</Part>
          <Part id="requests" title={t('requests')} link={{ href: open.length ? '/rfqs' : '/rfqs/new', text: open.length ? t('allRequests') : t('newRequest') }}>{open.length ? <ul className="divide-y border-b">{open.slice(0, 4).map((r) => <Request key={r.id} rfq={r} />)}</ul> : <Quiet>{t('requestsEmpty')}</Quiet>}</Part>
          <Part id="designs" title={t('designs')} link={designs.length ? { href: '/designs', text: t('allDesigns') } : undefined}><Designs designs={designs} /></Part>
        </div>
      </div>
    </>
  );
}
