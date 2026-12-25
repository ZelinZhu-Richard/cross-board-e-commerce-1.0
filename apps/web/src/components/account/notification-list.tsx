'use client';
import { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { formatMoney, type Locale, type NotificationView } from '@zelo/shared';
import { Link } from '@/i18n/routing';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorState, useToast } from '@/components/ui/feedback';
import { Time } from '@/components/ui/time';
import { useMe } from '@/components/shell/preferences';
import { useRealtime } from '@/components/shell/realtime';
import { describeNotification, withNotice } from './notification-text';

const KEY = ['notifications'];
/** The API returns this many at most. */
const LIMIT = 100;

export function useNotificationText() {
  const t = useTranslations('account.notifications');
  const locale = useLocale() as Locale;
  const own = useMe()?.org?.name;
  return (n: Pick<NotificationView, 'params'> & { type: string }) => {
    const d = describeNotification(n);
    const title = t(d.key, d.money ? { ...d.args, amount: formatMoney(d.money.amount, d.money.currency, locale) } : d.args);
    const detail = d.payment ? t(`payment.${d.payment}`) : d.detail && d.isReason ? t('reason', { reason: d.detail }) : d.detail;
    // A chat about no product is named after the supplier. Telling a supplier its own name says nothing.
    if (detail === own) return { title };
    return { title, detail };
  };
}

export function NotificationList({ initial }: { initial: NotificationView[] }) {
  const t = useTranslations('account.notifications');
  const text = useNotificationText();
  const me = useMe();
  const toast = useToast();
  const client = useQueryClient();
  const { socket, status } = useRealtime();
  const list = useQuery({ queryKey: KEY, queryFn: ({ signal }) => api.get<NotificationView[]>('/notifications', signal), initialData: initial, refetchOnMount: 'always' });
  // Rows stay in the group they were in when the page opened, so nothing jumps away under the pointer or the keyboard.
  const [fresh, setFresh] = useState(() => new Set(initial.filter((n) => !n.read).map((n) => n.id)));
  const [busy, setBusy] = useState(false);
  const [heard, setHeard] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const speak = useRef(text);
  speak.current = text;

  useEffect(() => {
    if (!socket) return;
    const add = (n: NotificationView) => {
      client.setQueryData<NotificationView[]>(KEY, (old) => withNotice(old ?? [], n));
      setHeard(speak.current(n).title);
    };
    socket.on('notification', add);
    return () => { socket.off('notification', add); };
  }, [socket, client]);
  // Notices sent while the connection was down are not repeated, so fetch once it is back.
  const wasLost = useRef(false);
  useEffect(() => {
    if (status === 'lost') wasLost.current = true;
    if (status === 'live' && wasLost.current) { wasLost.current = false; void client.invalidateQueries({ queryKey: KEY }); }
  }, [status, client]);
  useEffect(() => {
    const unread = list.data.filter((n) => !n.read && !fresh.has(n.id));
    if (unread.length) setFresh((s) => new Set([...s, ...unread.map((n) => n.id)]));
  }, [list.data, fresh]);

  const mark = async (ids?: string[]) => {
    await client.cancelQueries({ queryKey: KEY });
    const was = new Set(client.getQueryData<NotificationView[]>(KEY)?.filter((n) => !n.read && (!ids || ids.includes(n.id))).map((n) => n.id));
    client.setQueryData<NotificationView[]>(KEY, (old) => old?.map((n) => (!ids || ids.includes(n.id) ? { ...n, read: true } : n)));
    try { await api.post('/notifications/read', ids ? { ids } : {}); return true; } catch (e) { client.setQueryData<NotificationView[]>(KEY, (old) => old?.map((n) => (was.has(n.id) ? { ...n, read: false } : n))); toast.fail(e); return false; } finally { void client.invalidateQueries({ queryKey: ['me'] }); }
  };
  const markAll = async () => { setBusy(true); if (await mark()) { toast.ok(t('allRead')); heading.current?.focus(); } setBusy(false); };

  const groups = [['unread', list.data.filter((n) => fresh.has(n.id) || !n.read)], ['read', list.data.filter((n) => n.read && !fresh.has(n.id))]] as const;
  const supplier = me?.org?.type === 'SUPPLIER';
  return (
    <>
      <div className="mb-8 flex min-h-11 flex-wrap items-center justify-between gap-4">
        <h1 ref={heading} tabIndex={-1} className="text-2xl">{t('title')}</h1>
        {list.data.some((n) => !n.read) && <Button variant="secondary" busy={busy} onClick={() => void markAll()}>{t('markAll')}</Button>}
      </div>
      <p aria-live="polite" className="sr-only">{heard && t('arrived', { text: heard })}</p>
      {list.error && <div className="mb-6"><ErrorState error={list.error} onRetry={() => void list.refetch()} /></div>}
      {!list.data.length && (
        <EmptyState title={t('emptyTitle')} body={supplier ? t('emptySupplier') : t('emptyBuyer')} action={<Button asChild variant="secondary"><Link href={supplier ? '/selling/storefront' : '/market'}>{supplier ? t('storefront') : t('browse')}</Link></Button>} />
      )}
      {groups.map(([key, rows]) => rows.length > 0 && (
        <section key={key} aria-labelledby={`n-${key}`} className="mb-10">
          <h2 id={`n-${key}`} className="mb-2 text-sm text-steel">{t(key)}</h2>
          <ul className="divide-y border-y">{rows.map((n) => <Row key={n.id} n={n} text={text(n)} onRead={() => void mark([n.id])} />)}</ul>
        </section>
      ))}
      {list.data.length >= LIMIT && <p className="text-sm text-steel">{t('limit', { count: LIMIT })}</p>}
    </>
  );
}

function Row({ n, text: { title, detail }, onRead }: { n: NotificationView; text: { title: string; detail?: string }; onRead: () => void }) {
  const t = useTranslations('account.notifications');
  const line = useRef<HTMLElement>(null);
  const words = (
    <>
      {!n.read && <span className="absolute top-6 left-0 size-2 rounded-full bg-navy md:left-3" aria-hidden />}
      <span className={cn('block break-words', !n.read && 'font-semibold')}>{!n.read && <span className="sr-only">{t('isNew')} </span>}{title}</span>
      {detail && <span className="mt-0.5 line-clamp-2 text-sm break-words text-steel">{detail}</span>}
      <Time value={n.createdAt} format="full" className="data mt-0.5 block text-xs text-steel" />
    </>
  );
  const cls = 'block py-3.5 pr-2 pl-5 outline-offset-[-2px] md:pl-8';
  return (
    <li className={cn('relative flex items-center transition-colors', n.href && 'hover:bg-mist')}>
      <div className="min-w-0 flex-1">{n.href ? <Link ref={line as React.Ref<HTMLAnchorElement>} href={n.href} onClick={() => { if (!n.read) onRead(); }} className={cls}>{words}</Link> : <div ref={line as React.Ref<HTMLDivElement>} tabIndex={-1} className={cls}>{words}</div>}</div>
      {!n.read && <Button size="sm" variant="quiet" className="size-11 px-0 sm:h-10 sm:w-auto sm:px-3 md:mr-2" title={t('markRead')} aria-label={t('markReadOne', { text: title })} onClick={() => { line.current?.focus(); onRead(); }}><Check className="size-5 sm:hidden" aria-hidden /><span className="max-sm:hidden">{t('markRead')}</span></Button>}
    </li>
  );
}
