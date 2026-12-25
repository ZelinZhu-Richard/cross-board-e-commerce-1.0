'use client';
import type { FormEvent, ReactNode } from 'react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { pickText, type CategoryNode, type HomeFeed, type Locale, type ProductCard as Product, type SupplierCard, placeText } from '@zelo/shared';
import { Link, useRouter } from '@/i18n/routing';
import { cn } from '@/lib/cn';
import { ProductCard } from '@/components/catalog/product-card';
import { useCountryName } from '@/components/market/use-country-name';
import { useMe, usePreferences, type ShopMode } from '@/components/shell/preferences';
import { Thumb } from '@/components/selling/thumb';
import { Button } from '@/components/ui/button';
import { Field, Textarea } from '@/components/ui/field';
import { AiMark, Badge, DemoBadge, OrgMark, T, Verified } from '@/components/ui/misc';
import { Money, MoneyRange } from '@/components/ui/money';
import { photoOf, varied } from './varied';

const sized = (url: string, w: number, h = w) => url.replace('w=1200&h=1200', `w=${w}&h=${h}`);

function Heading({ title, body, href, link }: { title: string; body?: string; href?: string; link?: string }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
      <div><h2 className="text-xl">{title}</h2>{body && <p className="mt-1 max-w-prose text-steel">{body}</p>}</div>
      {href && <Link href={href} className="py-2 text-sm font-medium text-navy underline-offset-4 hover:underline">{link}</Link>}
    </div>
  );
}

/** Four photographs hung side by side, with the shelves of each aisle listed underneath. */
export function Categories({ categories }: { categories: CategoryNode[] }) {
  const t = useTranslations('home.categories');
  return (
    <section aria-labelledby="categories">
      <h2 id="categories" className="mb-6 text-xl">{t('title')}</h2>
      <ul className="grid grid-cols-2 gap-x-1 gap-y-8 lg:grid-cols-4">
        {categories.map((c) => (
          <li key={c.id} className="min-w-0">
            <Link href={`/market?category=${c.slug}`} className="group block">
              {c.imageUrl && <img src={sized(c.imageUrl, 700, 875)} alt="" width={700} height={875} loading="lazy" className="aspect-4/5 w-full bg-mist object-cover" />}
              <span className="mt-3 flex items-baseline gap-2"><span className="text-lg font-semibold group-hover:underline"><T text={c.names} /></span><span className="data text-sm text-steel">{t('count', { count: c.productCount })}</span></span>
            </Link>
            <ul className="mt-1 flex flex-wrap gap-x-4 pr-2">{c.children.filter((k) => k.productCount > 0).sort((a, b) => b.productCount - a.productCount).map((k, i) => <li key={k.id} className={cn(i >= 3 && 'max-md:hidden')}><Link href={`/market?category=${k.slug}`} className="inline-flex min-h-10 items-center text-sm text-steel underline-offset-4 hover:text-ink hover:underline md:min-h-8"><T text={k.names} /></Link></li>)}</ul>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Shelf({ title, body, products, href, link, mode }: { title: string; body?: string; products: Product[]; href?: string; link?: string; mode?: ShopMode }) {
  if (!products.length) return null;
  return (
    <section>
      <Heading title={title} body={body} href={href} link={link} />
      <ul className="grid grid-cols-2 gap-x-4 gap-y-9 md:grid-cols-3 lg:grid-cols-5">
        {products.slice(0, 5).map((p, i) => <li key={p.id} className={cn('min-w-0', i === 4 && 'max-lg:hidden', i === 3 && 'md:max-lg:hidden')}><ProductCard product={p} mode={mode} className="h-full" /></li>)}
      </ul>
    </section>
  );
}

/** Trade buyers read prices down a column, not across photographs. */
function BulkTable({ products, long }: { products: Product[]; long: boolean }) {
  const t = useTranslations('home.bulk');
  const c = useTranslations('common');
  const format = useFormatter();
  const locale = useLocale() as Locale;
  const rows = varied(products.filter((p) => p.tierRange), locale, long ? 8 : 5);
  if (!rows.length) return null;
  const num = 'data py-3 pl-6 text-right whitespace-nowrap';
  return (
    <section>
      <Heading title={t('title')} body={t('body')} href="/market?mode=wholesale" link={t('all')} />
      <table className="w-full text-sm">
        <caption className="sr-only">{t('title')}</caption>
        <thead className="border-b border-line-strong text-steel"><tr>
          <th scope="col" className="pb-2 text-left font-normal">{t('product')}</th>
          <th scope="col" className="hidden pb-2 pl-6 text-right font-normal md:table-cell">{c('card.minOrder')}</th>
          <th scope="col" className="hidden pb-2 pl-6 text-right font-normal md:table-cell">{t('first')}</th>
          <th scope="col" className="pb-2 pl-6 text-right font-normal whitespace-nowrap">{t('best')}</th>
          <th scope="col" className="hidden pb-2 pl-6 text-right font-normal lg:table-cell">{c('card.production')}</th>
        </tr></thead>
        <tbody>
          {rows.map((p) => (
            <tr key={p.id} className="group relative border-b transition-colors hover:bg-mist">
              <td className="py-3">
                <div className="flex items-center gap-4">
                  {p.image && <span className="relative size-16 shrink-0"><img src={sized(p.image.url, 160)} alt="" loading="lazy" className="size-16 rounded-sm bg-mist object-cover" />{p.image.isAi && <AiMark />}</span>}
                  <div className="min-w-0">
                    <Link href={`/product/${p.slug}`} className="line-clamp-2 font-medium after:absolute after:inset-0 group-hover:underline">{pickText(p.title, locale)}</Link>
                    <p className="text-xs text-steel"><T text={p.supplier.names} fallback={p.supplier.name} />{p.supplier.isDemo && <DemoBadge className="ml-2" />}<span className="data block md:hidden">{c('card.moq', { count: p.moq })}</span></p>
                  </div>
                </div>
              </td>
              <td className={cn(num, 'hidden md:table-cell')}>{format.number(p.moq)}</td>
              <td className={cn(num, 'hidden md:table-cell')}><Money amount={p.tierRange!.max} currency={p.currency} /></td>
              <td className={cn(num, 'text-base font-semibold')}><Money amount={p.tierRange!.min} currency={p.currency} /></td>
              <td className={cn(num, 'hidden lg:table-cell')}>{c('units.days', { count: p.leadTimeMaxDays })}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function MadeToOrder({ products }: { products: Product[] }) {
  const t = useTranslations('home.custom');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const send = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const q = String(new FormData(e.currentTarget).get('q') ?? '').trim();
    router.push(q ? `/rfqs/new?q=${encodeURIComponent(q)}` : '/rfqs/new');
  };
  const [lead, ...others] = products;
  return (
    <section className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-14">
      {lead?.image && (
        <Link href={`/product/${lead.slug}`} className="group relative block overflow-hidden rounded-md">
          <img src={sized(lead.image.url, 1100, 825)} alt={pickText(lead.image.alt, locale) || pickText(lead.title, locale)} width={1100} height={825} loading="lazy" className="aspect-4/3 size-full bg-mist object-cover" />
          {lead.image.isAi && <AiLabel />}
        </Link>
      )}
      <div className="self-center">
        <h2 className="text-2xl">{t('title')}</h2>
        <p className="mt-3 max-w-prose text-steel">{t('body')}</p>
        <form onSubmit={send} className="mt-6 flex flex-col items-start gap-3">
          <Field label={t('describe')} className="w-full"><Textarea name="q" rows={3} maxLength={400} placeholder={t('placeholder')} /></Field>
          <Button type="submit">{t('send')}</Button>
        </form>
        {others.length > 0 && (
          <div className="mt-8 border-t pt-5">
            <p className="mb-3 text-sm">{t('start')} <Link href="/market?mode=custom" className="font-medium text-navy underline underline-offset-2">{t('all')}</Link></p>
            <ul className="grid grid-cols-4 gap-2">{others.slice(0, 4).map((p) => p.image && <li key={p.id}><Link href={`/product/${p.slug}`} title={pickText(p.title, locale)} className="relative block"><img src={sized(p.image.url, 300)} alt={pickText(p.title, locale)} loading="lazy" className="aspect-square w-full rounded-sm bg-mist object-cover transition-opacity hover:opacity-85" />{p.image.isAi && <AiMark />}</Link></li>)}</ul>
          </div>
        )}
      </div>
    </section>
  );
}
function AiLabel() { const t = useTranslations('common'); return <Badge className="absolute bottom-2 left-2 bg-white">{t('aiImage')}</Badge>; }

/** One maker shown properly, the next few as a directory. */
export function Makers({ suppliers, title, body, shown = new Set() }: { suppliers: SupplierCard[]; title?: string; body?: string; shown?: ReadonlySet<string> }) {
  const t = useTranslations('home.makers');
  const c = useTranslations('common');
  const format = useFormatter();
  const country = useCountryName();
  const locale = useLocale() as Locale;
  // Someone with work to show leads; a company that has not said anything about itself yet waits its turn.
  const ready = suppliers.filter((s) => s.previewImages.length > 0 && pickText(s.tagline, locale));
  const list = ready.length > 3 ? ready : suppliers;
  const lead = list.find((s) => s.bannerUrl && !shown.has(photoOf(s.bannerUrl))) ?? list[0];
  if (!lead) return null;
  const rest = list.filter((s) => s !== lead);
  const photoFor = (s: SupplierCard) => s.previewImages.find((i) => !shown.has(photoOf(i.url))) ?? s.previewImages[0];
  const place = (s: SupplierCard) => placeText(s.city, country(s.country), locale);
  const photo = lead.bannerUrl ? { url: lead.bannerUrl, isAi: lead.aiImageUrls.includes(lead.bannerUrl) } : photoFor(lead);
  const demo = (s: SupplierCard) => s.isDemo && <DemoBadge />;
  return (
    <section>
      <Heading title={title ?? t('title')} body={body ?? t('body')} href="/suppliers" link={t('all')} />
      <div className="grid grid-cols-1 gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <article className="group relative">
          {photo && <div className="relative"><img src={photo.url} alt="" loading="lazy" className="aspect-16/9 w-full rounded-md bg-mist object-cover" />{photo.isAi && <Badge className="absolute bottom-3 left-3 bg-white">{c('aiImage')}</Badge>}</div>}
          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1"><h3 className="text-lg"><Link href={`/suppliers/${lead.slug}`} className="after:absolute after:inset-0 group-hover:underline"><T text={lead.names} fallback={lead.name} /></Link></h3>{lead.verified && <Verified />}{demo(lead)}</div>
          <p className="mt-1"><T text={lead.tagline} /></p>
          <p className="data mt-2 text-sm text-steel">{[place(lead), lead.foundedYear && t('since', { year: String(lead.foundedYear) }), lead.minOrderQty && c('units.moq', { count: lead.minOrderQty })].filter(Boolean).map((x, i) => <span key={i} className="mr-5 inline-block">{x}</span>)}</p>
        </article>
        <ul className="divide-y border-y">
          {rest.slice(0, 5).map((s) => (
            <li key={s.id} className="group relative flex items-center gap-4 py-3.5 transition-colors hover:bg-mist">
              {photoFor(s) ? <Thumb image={photoFor(s)} className="size-14" /> : <OrgMark name={pickText(s.names, locale) || s.name} logoUrl={s.logoUrl} logoIsAi={!!s.logoUrl && s.aiImageUrls.includes(s.logoUrl)} className="size-14" />}
              <div className="min-w-0 flex-1">
                <h3 className="text-base leading-snug"><Link href={`/suppliers/${s.slug}`} className="after:absolute after:inset-0 group-hover:underline"><T text={s.names} fallback={s.name} /></Link></h3>
                <p className="truncate text-sm text-steel"><T text={s.tagline} /></p>
                <p className="flex flex-wrap items-center gap-x-3 text-xs text-steel"><span>{place(s)}</span>{demo(s)}</p>
              </div>
              {s.minOrderQty !== null && <p className="hidden shrink-0 text-right text-xs text-steel sm:block">{c('card.minOrder')}<span className="data block text-sm font-medium text-ink">{format.number(s.minOrderQty)}</span></p>}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** What someone who came to buy one, to stock up or to have something made wants to see first. */
const ORDER = {
  retail: ['categories', 'now', 'custom', 'makers', 'bulk'],
  wholesale: ['bulk', 'categories', 'makers', 'custom', 'now'],
  custom: ['custom', 'makers', 'categories', 'bulk', 'now'],
} as const satisfies Record<ShopMode, readonly string[]>;

export function Browse({ feed, above = [] }: { feed: HomeFeed; above?: string[] }) {
  const t = useTranslations('home');
  const locale = useLocale() as Locale;
  const { mode } = usePreferences();
  // Each part leaves out photographs that stand higher on the page.
  const shown = new Set(above);
  const see = (urls: (string | null | undefined)[]) => { for (const u of urls) shown.add(photoOf(u)); };
  const draw: Record<(typeof ORDER)[ShopMode][number], () => ReactNode> = {
    categories: () => { see(feed.categories.map((c) => c.imageUrl)); return <Categories categories={feed.categories} />; },
    now: () => {
      const now = varied(feed.readyToShip.filter((p) => p.retailPrice !== null), locale, 5, shown);
      see(now.map((p) => p.image?.url));
      return <Shelf title={t('now.title')} body={t('now.body')} products={now} href="/market?mode=retail&readyToShip=true" link={t('now.all')} mode="retail" />;
    },
    bulk: () => <BulkTable products={feed.bulk} long={mode === 'wholesale'} />,
    custom: () => {
      const custom = varied(feed.customizable, locale, 5, shown);
      see(custom.map((p) => p.image?.url));
      return <MadeToOrder products={custom} />;
    },
    makers: () => <Makers suppliers={feed.suppliers} shown={shown} />,
  };
  return <div className="flex flex-col gap-20 md:gap-28">{ORDER[mode].map((k) => <div key={k}>{draw[k]()}</div>)}</div>;
}

/** For signed-in people: what they looked at, small, because they already know it. */
export function Recent({ products }: { products: Product[] }) {
  const t = useTranslations('home.recent');
  if (!products.length) return null;
  return (
    <section aria-labelledby="recent">
      <h2 id="recent" className="mb-4 text-lg">{t('title')}</h2>
      <ul className="grid grid-cols-1 gap-x-8 border-t sm:grid-cols-2 lg:grid-cols-4">
        {products.slice(0, 8).map((p, i) => (
          <li key={p.id} className={cn('group relative flex min-w-0 items-center gap-3 border-b py-3', i >= 4 && 'max-sm:hidden')}>
            {p.image && <span className="relative size-14 shrink-0"><img src={sized(p.image.url, 160)} alt="" className="size-14 rounded-sm bg-mist object-cover" />{p.image.isAi && <AiMark />}</span>}
            <div className="min-w-0">
              <Link href={`/product/${p.slug}`} className="block truncate text-sm font-medium after:absolute after:inset-0 group-hover:underline"><T text={p.title} /></Link>
              <p className="text-sm text-steel">{p.retailPrice !== null ? <Money amount={p.retailPrice} currency={p.currency} /> : p.tierRange && <MoneyRange min={p.tierRange.min} max={p.tierRange.max} currency={p.currency} />}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function SellHere() {
  const t = useTranslations('home.sell');
  if (useMe()) return null;
  return (
    <section className="flex flex-wrap items-center justify-between gap-6 border-t border-navy pt-8">
      <div><h2 className="text-xl">{t('title')}</h2><p className="mt-2 max-w-prose text-steel">{t('body')}</p></div>
      <Button asChild variant="secondary"><Link href="/register?as=supplier">{t('action')}</Link></Button>
    </section>
  );
}
