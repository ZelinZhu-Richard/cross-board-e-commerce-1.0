'use client';
import { useFormatter, useTranslations } from 'next-intl';
import type { SupplierOverview } from '@zelo/shared';
import { Link } from '@/i18n/routing';
import { BRAND } from '@/lib/brand';
import { useLiveMe } from '@/components/shell/header';
import { Button } from '@/components/ui/button';
import { T } from '@/components/ui/misc';

export function VisitorOpening() {
  const t = useTranslations('home.visitor');
  return (
    <div className="grid grid-cols-1 gap-x-16 gap-y-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:items-end">
      {/* Chinese breaks between clauses, never inside a word. */}
      <h1 className="text-[2.5rem] leading-[1.06] md:text-4xl xl:text-[4.5rem] xl:leading-none">{t('title').split(/(?<=，)/).map((clause) => <span key={clause} className="inline-block">{clause}</span>)}</h1>
      <div>
        <p className="max-w-prose text-lg text-navy-tint">{t('body')}</p>
        <div className="mt-6 flex flex-wrap items-center gap-2">
          <Button asChild className="bg-white text-navy hover:bg-navy-tint"><Link href="/market">{t('browse')}</Link></Button>
          <Button asChild variant="secondary" className="border-line-strong bg-transparent text-white hover:border-white hover:bg-navy"><Link href="/rfqs/new">{t('request')}</Link></Button>
          <Link href="/register?as=supplier" className="inline-flex min-h-11 items-center text-sm font-medium text-white underline-offset-4 hover:underline sm:px-3">{t('sell', { brand: BRAND })}</Link>
        </div>
      </div>
    </div>
  );
}

export function BuyerOpening() {
  const t = useTranslations('home.buyer');
  const me = useLiveMe();
  if (!me) return null;
  const unread = me.unread.messages;
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
      <div><h1 className="text-2xl">{t('title', { name: me.name })}</h1><p className="mt-1 text-steel">{unread ? t('unread', { count: unread }) : t('body')}</p></div>
      <div className="flex flex-wrap gap-2">
        <Button asChild variant={unread ? 'primary' : 'secondary'}><Link href="/messages">{t('messages')}</Link></Button>
        <Button asChild variant={unread ? 'secondary' : 'primary'}><Link href="/rfqs/new">{t('request')}</Link></Button>
      </div>
    </div>
  );
}

/** What is waiting for this company, as a short work list. `overview` is null when it could not be loaded. */
export function SupplierOpening({ overview, listed }: { overview: SupplierOverview | null; listed: number | null }) {
  const t = useTranslations('home.supplier');
  const format = useFormatter();
  const me = useLiveMe();
  if (!me?.org) return null;
  const work = overview && [
    { key: 'reply', n: overview.waitingReply, href: '/messages' },
    { key: 'quotes', n: overview.openQuotes, href: '/messages' },
    { key: 'orders', n: overview.openOrders, href: '/orders' },
  ];
  return (
    <div className="grid grid-cols-1 gap-x-14 gap-y-8 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
      <div>
        <h1 className="text-2xl"><T text={me.org.names} fallback={me.org.name} /></h1>
        <p className="mt-1 max-w-prose text-steel">{listed === 0 ? t('bodyNew') : t('body')}</p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Button asChild variant={listed === 0 ? 'primary' : 'secondary'}><Link href="/selling/products">{listed === 0 ? t('addFirst') : t('products')}</Link></Button>
          <Button asChild variant="secondary"><Link href={`/suppliers/${me.org.slug}`}>{t('storefront')}</Link></Button>
          <Button asChild variant="quiet"><Link href="/dashboard">{t('dashboard')}</Link></Button>
        </div>
      </div>
      {work ? (
        <ul className="divide-y self-start border-y">
          {work.map((w) => (
            <li key={w.key}><Link href={w.href} className="flex min-h-12 items-baseline gap-4 py-3 hover:bg-mist"><span className="data w-7 shrink-0 text-lg font-semibold">{w.n > 0 && format.number(w.n)}</span><span className={w.n ? 'font-medium' : 'text-steel'}>{t(`work.${w.key}`, { count: w.n })}</span></Link></li>
          ))}
          {overview.lowStock.length > 0 && (
            <li className="py-3">
              <p className="flex items-baseline gap-4"><span className="data w-7 shrink-0 text-lg font-semibold">{overview.lowStock.length}</span><span className="font-medium">{t('work.stock', { count: overview.lowStock.length })}</span></p>
              <ul className="mt-1 pl-11 text-sm">{overview.lowStock.slice(0, 3).map((v) => <li key={v.variantId}><Link href="/selling/products" className="flex min-h-8 items-center justify-between gap-4 text-steel hover:text-ink hover:underline"><span className="truncate"><T text={v.title} fallback={v.sku} /></span><span className="data shrink-0">{t('left', { count: v.stock })}</span></Link></li>)}</ul>
            </li>
          )}
        </ul>
      ) : <p className="self-start text-sm text-steel">{t('noOverview')}</p>}
    </div>
  );
}
