'use client';
import { useDeferredValue, useState } from 'react';
import { Search } from 'lucide-react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import type { ConversationRow, Locale, MessageHit } from '@zelo/shared';
import { Link } from '@/i18n/routing';
import { api, toQuery } from '@/lib/api';
import { cn } from '@/lib/cn';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/feedback';
import { AiMark, Badge, DemoBadge, OrgMark, T } from '@/components/ui/misc';
import { Time } from '@/components/ui/time';
import { Button } from '@/components/ui/button';
import { useMe } from '@/components/shell/preferences';
import { useRealtime } from '@/components/shell/realtime';
import { keys } from './chat-session';
import { useSystemText } from './system-text';

const isToday = (iso: string) => new Date(iso).toDateString() === new Date().toDateString();

function Row({ row: r, active }: { row: ConversationRow; active: boolean }) {
  const t = useTranslations('chat.list');
  const locale = useLocale() as Locale;
  const me = useMe()!;
  const say = useSystemText();
  const m = r.lastMessage;
  const words = m ? (m.text ? m.translations[locale] ?? m.text : m.system ? say(m.system) : t(`kinds.${m.kind}`)) : t('noMessages');
  return (
    <Link href={`/messages/${r.id}`} aria-current={active ? 'page' : undefined} className={cn('flex gap-3 px-4 py-3.5 outline-offset-[-2px] transition-colors hover:bg-mist', active && 'bg-navy-tint hover:bg-navy-tint')}>
      <span className="relative shrink-0 self-start">{r.productImage ? <><img src={r.productImage.url} alt="" className="size-11 rounded-md object-cover" />{r.productImage.isAi && <AiMark />}</> : <OrgMark name={r.other.name} />}{r.other.online && <span className="absolute -right-0.5 -bottom-0.5 size-3 rounded-full border-2 border-white bg-ok"><span className="sr-only">{t('online')}</span></span>}</span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2"><span className="truncate text-sm font-semibold"><T text={r.other.names} fallback={r.other.name} /></span><Time value={r.lastMessageAt} format={isToday(r.lastMessageAt) ? 'time' : 'day'} className="shrink-0 text-xs text-steel" /></span>
        <span className="flex items-center justify-between gap-2">{r.subject !== r.other.name && r.subject !== me.org?.name && <span className="min-w-0 truncate text-xs text-steel">{r.subject}</span>}{r.other.isDemo && <DemoBadge className="shrink-0" />}</span>
        <span className="mt-1 flex items-center gap-2"><span className={cn('min-w-0 flex-1 truncate text-sm', r.unread ? 'font-medium' : 'text-steel')}>{m?.senderOrgId === me.org?.id && m?.text ? t('you', { text: words }) : words}</span>{r.stage !== 'TALKING' && !r.unread && <Badge tone={r.stage === 'ORDERED' ? 'ok' : 'neutral'}>{t(`stages.${r.stage}`)}</Badge>}{r.unread > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-navy px-1.5 text-xs font-semibold text-white"><span aria-hidden>{r.unread > 99 ? '99+' : r.unread}</span><span className="sr-only">{t('unread', { count: r.unread })}</span></span>}</span>
      </span>
    </Link>
  );
}

export function ConversationList({ activeId, className }: { activeId?: string; className?: string }) {
  // Beside an open conversation, the conversation is the subject of the page.
  const Title = activeId ? 'h2' : 'h1';
  const t = useTranslations('chat.list');
  const me = useMe()!;
  const [text, setText] = useState('');
  const [archived, setArchived] = useState(false);
  const q = useDeferredValue(text.trim());
  const { status } = useRealtime();
  const rows = useQuery({ queryKey: ['conversations', { q, archived }], queryFn: ({ signal }) => api.get<ConversationRow[]>(`/conversations${toQuery({ q, archived: archived || undefined })}`, signal), placeholderData: keepPreviousData, refetchInterval: status === 'live' ? false : 15_000 });
  const hits = useQuery({ queryKey: [...keys.search, q], queryFn: ({ signal }) => api.get<MessageHit[]>(`/messages/search${toQuery({ q })}`, signal), enabled: q.length >= 2, placeholderData: keepPreviousData });
  return (
    <div className={cn('flex min-h-0 flex-col', className)}>
      <div className="flex flex-col gap-3 border-b px-4 py-3">
        <div className="flex items-center justify-between"><Title className="text-lg">{t('title')}</Title><button aria-pressed={archived} onClick={() => setArchived(!archived)} className="min-h-8 rounded-sm px-2 text-sm text-navy hover:bg-navy-tint">{archived ? t('showActive') : t('showArchived')}</button></div>
        <div className="relative"><Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-steel" aria-hidden /><input type="search" value={text} onChange={(e) => setText(e.target.value)} aria-label={t('search')} placeholder={t('search')} className="h-10 w-full rounded-md border border-line-strong pr-2 pl-9 text-base md:text-sm" /></div>
      </div>
      <nav aria-label={t('title')} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {rows.isPending ? <div className="flex flex-col gap-3 p-4">{[1, 2, 3, 4].map((n) => <Skeleton key={n} className="h-16" />)}</div>
          : rows.error ? <div className="p-4"><ErrorState error={rows.error} onRetry={() => void rows.refetch()} /></div>
          : rows.data.length ? <ul className="divide-y">{rows.data.map((r) => <li key={r.id}><Row row={r} active={r.id === activeId} /></li>)}</ul>
          : !q && <EmptyState className="m-4 px-5 py-6 md:px-5" title={archived ? t('noArchived') : t('emptyTitle')} body={archived ? undefined : me.org?.type === 'BUYER' ? t('emptyBuyer') : t('emptySupplier')} action={!archived && me.org?.type === 'BUYER' ? <Button asChild size="sm"><Link href="/market">{t('browse')}</Link></Button> : undefined} />}
        {q.length >= 2 && (hits.data?.length ?? 0) > 0 && <section className="border-t"><h2 className="px-4 pt-4 pb-1 text-sm text-steel">{t('inMessages')}</h2><ul className="divide-y">{hits.data!.map((h) => <li key={h.messageId}><Link href={`/messages/${h.conversationId}?at=${h.seq}`} className="block px-4 py-3 text-sm outline-offset-[-2px] hover:bg-mist"><span className="flex justify-between gap-2 text-xs text-steel"><span className="truncate">{h.otherName}, {h.subject}</span><Time value={h.at} format="day" /></span><span className="mt-0.5 line-clamp-2">{h.text}</span>{h.translation && <span className="line-clamp-1 text-steel">{h.translation}</span>}</Link></li>)}</ul></section>}
        {q && rows.data?.length === 0 && !hits.data?.length && !hits.isFetching && <p className="p-4 text-sm text-steel">{t('nothing', { q })}</p>}
      </nav>
    </div>
  );
}
