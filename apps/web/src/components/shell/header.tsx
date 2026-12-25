'use client';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Bell, CircleUserRound, Globe, Heart, Menu, MessageSquareText, Search, ShoppingBag } from 'lucide-react';
import { DropdownMenu as Drop } from 'radix-ui';
import { useLocale, useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CURRENCIES, LOCALES, LOCALE_META, type Me, type Locale } from '@zelo/shared';
import { Link, usePathname, useRouter } from '@/i18n/routing';
import { api, ApiFailure, toQuery } from '@/lib/api';
import { BRAND } from '@/lib/brand';
import { cn } from '@/lib/cn';
import { forgetDrafts } from '@/lib/drafts';
import { forgetChat, hasUnsent } from '@/components/chat/chat-session';
import { Button, IconButton } from '@/components/ui/button';
import { useToast } from '@/components/ui/feedback';
import { T } from '@/components/ui/misc';
import { Sheet } from '@/components/ui/overlay';
import { usePreferences, type ShopMode } from './preferences';
import { useRealtime } from './realtime';

export const CATEGORY_SLUGS = ['bags', 'hats', 'shirts', 'shoes'] as const;
const MODES: ShopMode[] = ['retail', 'wholesale', 'custom'];

/** Live unread and cart counts: starts from the server value, refreshed by socket events. */
export function useLiveMe(): Me | null {
  const { me } = usePreferences();
  const { socket } = useRealtime();
  const client = useQueryClient();
  const { data } = useQuery({ queryKey: ['me'], queryFn: ({ signal }) => api.get<Me>('/auth/me', signal), initialData: me ?? undefined, enabled: !!me });
  useEffect(() => {
    if (!socket) return;
    const refresh = () => void client.invalidateQueries({ queryKey: ['me'] });
    socket.on('notification', refresh);
    socket.on('message:upsert', refresh);
    socket.on('conversation:read', refresh);
    return () => { socket.off('notification', refresh); socket.off('message:upsert', refresh); socket.off('conversation:read', refresh); };
  }, [socket, client]);
  return me ? (data ?? me) : null;
}

function Count({ n }: { n: number }) {
  if (!n) return null;
  return <span className="absolute top-1 right-0.5 grid h-4.5 min-w-4.5 place-items-center rounded-full border-2 border-white bg-navy px-1 text-[0.6875rem] leading-none font-semibold text-white">{n > 99 ? '99+' : n}</span>;
}
function IconLink({ href, label, count = 0, children, className }: { href: string; label: string; count?: number; children: ReactNode; className?: string }) {
  return (
    <Link href={href} title={label} className={cn('relative grid size-11 place-items-center rounded-md transition-colors hover:bg-navy-tint', className)}>
      <span className="sr-only">{label}</span>{children}<Count n={count} />
    </Link>
  );
}

const item = 'flex min-h-10 cursor-pointer items-center rounded-sm px-3 text-sm outline-none data-highlighted:bg-navy-tint data-[state=checked]:font-semibold';
const panel = 'z-50 min-w-52 rounded-md border bg-white p-1.5 shadow-float';

function LocaleMenu() {
  const t = useTranslations('common');
  const locale = useLocale() as Locale;
  const { me, currency, setCurrency } = usePreferences();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const change = (next: string) => {
    if (me) api.patch('/auth/me', { locale: next }).catch(() => undefined);
    router.replace(`${pathname}${params.size ? `?${params}` : ''}`, { locale: next as Locale });
  };
  return (
    <Drop.Root>
      <Drop.Trigger asChild>
        <button title={t('languageAndCurrency')} className="flex h-11 items-center gap-1.5 rounded-md px-2.5 text-sm font-medium transition-colors hover:bg-navy-tint">
          <Globe className="size-5" aria-hidden /><span className="sr-only">{t('languageAndCurrency')}</span><span>{locale === 'zh' ? '中文' : 'EN'}</span><span className="text-steel">{currency}</span>
        </button>
      </Drop.Trigger>
      <Drop.Portal>
        <Drop.Content align="end" sideOffset={6} className={panel}>
          <Drop.Label className="px-3 pt-1.5 pb-1 text-xs text-steel">{t('language')}</Drop.Label>
          <Drop.RadioGroup value={locale} onValueChange={change}>
            {LOCALES.map((l) => <Drop.RadioItem key={l} value={l} lang={LOCALE_META[l].bcp47} className={item}>{LOCALE_META[l].label}</Drop.RadioItem>)}
          </Drop.RadioGroup>
          <Drop.Separator className="my-1.5 border-t" />
          <Drop.Label className="px-3 pt-1 pb-1 text-xs text-steel">{t('currency')}</Drop.Label>
          <Drop.RadioGroup value={currency} onValueChange={(v) => setCurrency(v as typeof currency)}>
            {CURRENCIES.map((c) => <Drop.RadioItem key={c} value={c} className={item}>{t(`currencies.${c}`)}</Drop.RadioItem>)}
          </Drop.RadioGroup>
        </Drop.Content>
      </Drop.Portal>
    </Drop.Root>
  );
}

type Role = 'visitor' | 'buyer' | 'supplier' | 'staff';
/** Administrators without a company neither buy nor sell. */
const roleOf = (me: Me | null): Role => (!me ? 'visitor' : me.org?.type === 'SUPPLIER' ? 'supplier' : me.org ? 'buyer' : 'staff');

const AISLES = CATEGORY_SLUGS.map((c) => ({ href: `/market?category=${c}`, key: `category.${c}` }));
const SUPPLIERS = { href: '/suppliers', key: 'suppliers' };
const MARKET = { href: '/market', key: 'market' };
/** Buyers get the aisles; suppliers get their own desk, because that is what they come back for. */
const MAIN_LINKS: Record<Role, { href: string; key: string }[]> = {
  visitor: [...AISLES, SUPPLIERS, { href: '/rfqs/new', key: 'requestQuotes' }],
  buyer: [...AISLES, SUPPLIERS, { href: '/rfqs/new', key: 'requestQuotes' }],
  supplier: [{ href: '/dashboard', key: 'dashboard' }, { href: '/orders', key: 'orders' }, { href: '/selling/products', key: 'products' }, { href: '/selling/storefront', key: 'storefront' }, MARKET],
  staff: [{ href: '/admin', key: 'admin' }, { href: '/orders', key: 'orders' }, MARKET, SUPPLIERS],
};

function accountLinks(me: Me): { href: string; key: string }[] {
  if (roleOf(me) === 'staff') return [...(me.isAdmin ? [{ href: '/admin', key: 'admin' }] : []), { href: '/orders', key: 'orders' }, { href: '/settings', key: 'settings' }];
  const links = [{ href: '/dashboard', key: 'dashboard' }, { href: '/orders', key: 'orders' }];
  if (me.org?.type === 'SUPPLIER') links.push({ href: '/selling/products', key: 'products' }, { href: '/selling/storefront', key: 'storefront' });
  else links.push({ href: '/rfqs', key: 'rfqs' }, { href: '/designs', key: 'designs' });
  links.push({ href: '/settings', key: 'settings' });
  if (me.isAdmin) links.push({ href: '/admin', key: 'admin' });
  return links;
}

function AccountMenu({ me }: { me: Me }) {
  const t = useTranslations('common.nav');
  const router = useRouter();
  const chat = useTranslations('chat');
  const toast = useToast();
  const signOut = async () => {
    if (hasUnsent() && !window.confirm(chat('signOutUnsent'))) return;
    // Not reached: still signed in, so say so and delete nothing. 401: the session was over already.
    try { await api.post('/auth/logout'); } catch (e) { if (!(e instanceof ApiFailure && e.status === 401)) { toast.fail(e); return; } }
    forgetChat();
    forgetDrafts();
    window.location.assign('/');
  };
  return (
    <Drop.Root>
      <Drop.Trigger asChild><IconButton label={t('account')}><CircleUserRound className="size-5.5" /></IconButton></Drop.Trigger>
      <Drop.Portal>
        <Drop.Content align="end" sideOffset={6} className={panel}>
          <div className="px-3 py-2"><p className="text-sm font-semibold">{me.name}</p><p className="text-xs text-steel">{me.org ? <T text={me.org.names} fallback={me.org.name} /> : me.email}</p></div>
          <Drop.Separator className="my-1 border-t" />
          {accountLinks(me).map((l) => <Drop.Item key={l.href} className={item} onSelect={() => router.push(l.href)}>{t(l.key)}</Drop.Item>)}
          <Drop.Separator className="my-1 border-t" />
          <Drop.Item className={item} onSelect={() => void signOut()}>{t('signOut')}</Drop.Item>
        </Drop.Content>
      </Drop.Portal>
    </Drop.Root>
  );
}

function SearchBox({ className }: { className?: string }) {
  const t = useTranslations('common');
  const { mode } = usePreferences();
  const router = useRouter();
  const params = useSearchParams();
  const pathname = usePathname();
  const current = pathname === '/market' ? (params.get('q') ?? '') : '';
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const q = String(new FormData(e.currentTarget).get('q') ?? '').trim();
    router.push(`/market${toQuery({ q, mode })}`);
  };
  return (
    <form role="search" onSubmit={submit} className={cn('relative', className)}>
      <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4.5 -translate-y-1/2 text-steel" aria-hidden />
      <input key={current} name="q" type="search" defaultValue={current} maxLength={200} aria-label={t('search')} placeholder={t(`searchPlaceholder.${mode}`)}
        className="h-11 w-full rounded-md border border-line-strong bg-white pr-3 pl-10 text-base placeholder:text-steel hover:border-steel focus:border-navy focus:outline-2 focus:outline-offset-0" />
    </form>
  );
}

function ModeSwitch({ className }: { className?: string }) {
  const t = useTranslations('common.modes');
  const { mode, setMode } = usePreferences();
  const pathname = usePathname();
  const params = useSearchParams();
  const router = useRouter();
  const choose = (m: ShopMode) => {
    setMode(m);
    if (pathname === '/market') { const q = new URLSearchParams(params); q.set('mode', m); q.delete('page'); router.push(`/market?${q}`); }
  };
  return (
    <div role="group" aria-label={t('label')} className={cn('flex gap-1', className)}>
      {MODES.map((m) => (
        <button key={m} aria-pressed={mode === m} onClick={() => choose(m)} className="h-9 rounded-sm px-3 text-sm font-medium text-steel transition-colors hover:text-ink aria-pressed:bg-navy-tint aria-pressed:text-navy">{t(m)}</button>
      ))}
    </div>
  );
}

export function Header() {
  const t = useTranslations('common.nav');
  const me = useLiveMe();
  const [menu, setMenu] = useState(false);
  const pathname = usePathname();
  useEffect(() => setMenu(false), [pathname]);
  const role = roleOf(me);
  const shops = role === 'visitor' || role === 'buyer';
  const links = MAIN_LINKS[role];
  const here = (href: string) => (pathname === href || (href !== '/market' && pathname.startsWith(`${href}/`)) ? 'page' as const : undefined);
  // Someone who sells picks a way to buy only while looking around the marketplace.
  const switchMode = shops || pathname === '/market';
  // The chat fills the window, so only the top bar stays.
  const compact = pathname.startsWith('/messages');
  return (
    <header className="sticky top-0 z-40 border-b bg-white">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:m-2 focus:rounded-md focus:bg-navy focus:px-4 focus:py-2 focus:text-white">{t('skip')}</a>
      <div className={cn('shell flex h-16 items-center gap-2 lg:gap-6', compact && 'max-w-none md:px-4')}>
        <IconButton label={t('menu')} className="-ml-2 lg:hidden" onClick={() => setMenu(true)}><Menu className="size-5.5" /></IconButton>
        <Link href="/" className="text-[1.625rem] leading-none font-bold tracking-tight text-navy [font-stretch:125%]">{BRAND}</Link>
        <SearchBox className="hidden max-w-2xl flex-1 lg:block" />
        <div className="ml-auto flex items-center">
          <div className="hidden sm:block"><LocaleMenu /></div>
          {me ? (
            <>
              <IconLink href="/messages" label={t('messages')} count={me.unread.messages}><MessageSquareText className="size-5.5" aria-hidden /></IconLink>
              <IconLink href="/notifications" label={t('notifications')} count={me.unread.notifications} className="hidden sm:grid"><Bell className="size-5.5" aria-hidden /></IconLink>
              {shops && <IconLink href="/saved" label={t('saved')} className="hidden md:grid"><Heart className="size-5.5" aria-hidden /></IconLink>}
              {shops && <IconLink href="/cart" label={t('cart')} count={me.cartCount}><ShoppingBag className="size-5.5" aria-hidden /></IconLink>}
              <AccountMenu me={me} />
            </>
          ) : (
            <div className="ml-2 flex items-center gap-2">
              <Button asChild variant="quiet" size="sm" className="hidden sm:inline-flex"><Link href="/login">{t('signIn')}</Link></Button>
              <Button asChild size="sm"><Link href="/register">{t('join')}</Link></Button>
            </div>
          )}
        </div>
      </div>
      {!compact && <div className="shell pb-3 lg:hidden"><SearchBox /></div>}
      <div className={cn('hidden border-t', !compact && 'lg:block')}>
        <div className="shell flex h-12 items-center justify-between">
          <nav aria-label={t(shops ? 'categories' : 'work')} className="-ml-3 flex">
            {links.map((l) => <Link key={l.href} href={l.href} aria-current={here(l.href)} className="flex h-10 items-center rounded-sm px-3 text-sm font-medium hover:bg-mist aria-[current]:text-navy aria-[current]:underline aria-[current]:decoration-2 aria-[current]:underline-offset-8">{t(l.key)}</Link>)}
          </nav>
          {switchMode && <ModeSwitch />}
        </div>
      </div>
      <Sheet open={menu} onOpenChange={setMenu} side="left" title={BRAND}>
        <div className="flex flex-col gap-6">
          {switchMode && <ModeSwitch />}
          <nav className="-mx-3 flex flex-col" aria-label={t('menu')}>
            {[...links, ...(me ? [{ href: '/notifications', key: 'notifications' }] : []), ...(role === 'buyer' ? [{ href: '/saved', key: 'saved' }] : []), ...(me ? [] : [{ href: '/login', key: 'signIn' }])].map((l) => (
              <Link key={l.href} href={l.href} aria-current={here(l.href)} className="flex items-center justify-between rounded-sm px-3 py-3 font-medium hover:bg-mist aria-[current]:bg-navy-tint aria-[current]:text-navy">
                {t(l.key)}{l.href === '/notifications' && !!me?.unread.notifications && <span className="data text-sm text-steel">{t('unread', { count: me.unread.notifications })}</span>}
              </Link>
            ))}
          </nav>
          <div className="-ml-2.5"><LocaleMenu /></div>
        </div>
      </Sheet>
    </header>
  );
}
