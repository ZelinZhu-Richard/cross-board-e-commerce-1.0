'use client';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { ArrowDown } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { pickText, type ConversationDetail, type Locale, type MessageView } from '@zelo/shared';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/button';
import { ErrorState, Skeleton, useToast } from '@/components/ui/feedback';
import { formatTime } from '@/components/ui/time';
import { useMe } from '@/components/shell/preferences';
import type { DealTab } from '../deals/deal-panel';
import { Announcer } from './announcer';
import { MessageRow } from './message-row';
import { PendingRow } from './pending-row';
import { isAutomatic } from './automatic';
import type { Pending } from './pending-store';
import { solidUntil } from './thread-state';
import type { Thread } from './use-thread';

const NEAR_BOTTOM = 120;

/** The scrolling conversation. Stays at the bottom while you are there, and never jumps while you read back. */
export function ThreadView({ thread, conversation: c, showBoth, jumpTo, seen, onReply, onOpen, onJump, onEdit }: { thread: Thread; conversation: ConversationDetail; showBoth: boolean; jumpTo: number | null; /** Filled with the last message that was on screen. */ seen: RefObject<number>; onReply: (m: MessageView) => void; onOpen: (tab: DealTab, id?: string) => void; onJump: (seq: number) => void; onEdit: (p: Pending) => void }) {
  const t = useTranslations('chat');
  const locale = useLocale() as Locale;
  const me = useMe()!;
  const toast = useToast();
  const box = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const [behind, setBehind] = useState(0);
  const { messages, loaded, older, setTranslation } = thread;
  // A message that was just saved can be in both for a moment.
  const pending = useMemo(() => { const saved = new Set(thread.pending.length ? messages.map((m) => m.clientId) : []); return thread.pending.filter((p) => !saved.has(p.clientId)); }, [thread.pending, messages]);
  const myOrg = me.org!.id;

  // Where "new" starts is fixed when the thread opens, so the line does not vanish as you read.
  const [newFrom] = useState(() => { const mine = c.participants.find((p) => p.userId === me.id)?.lastReadSeq ?? 0; return mine > 0 && mine < c.lastSeq ? mine : null; });
  const others = useMemo(() => c.participants.filter((p) => p.orgId !== myOrg), [c.participants, myOrg]);
  const otherRead = Math.max(0, ...others.map((p) => p.lastReadSeq));
  // Which translation matters to the other side: the language most of them read.
  const otherLocale = useMemo<Locale | null>(() => (others.length ? others.toSorted((a, b) => others.filter((x) => x.locale === b.locale).length - others.filter((x) => x.locale === a.locale).length)[0]!.locale : null), [others]);

  const toBottom = useCallback((smooth = false) => { const el = box.current; if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'instant' }); setBehind(0); }, []);
  const first = messages[0]?.seq ?? 0;
  const last = loaded ? (messages.at(-1)?.seq ?? 0) : 0;
  // With a hole in the thread, only what lies before it can have been read.
  const read = useMemo(() => (loaded ? solidUntil(messages) : 0), [messages, loaded]);
  const counted = useRef(0);
  const [stuck, setStuck] = useState(false);
  /** The oldest message drawn last time and where it was, so that what goes in above it does not move the reader. */
  const anchor = useRef<{ seq: number; top: number } | null>(null);
  const topOf = (seq: number) => document.getElementById(`m-${seq}`)?.offsetTop ?? 0;
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    if (atBottom.current) { toBottom(); if (document.visibilityState === 'visible') seen.current = Math.max(seen.current, read); }
    else {
      if (anchor.current) el.scrollTop += topOf(anchor.current.seq) - anchor.current.top;
      if (last > counted.current && counted.current) setBehind((n) => n + messages.filter((m) => m.seq > counted.current && m.senderOrgId !== myOrg).length);
    }
    anchor.current = first ? { seq: first, top: topOf(first) } : null;
    counted.current = last;
  }, [messages, pending.length, first, last, read, stuck, myOrg, seen, toBottom]);
  // Pictures and translations change heights after layout; keep the bottom in view when that is where we are.
  useEffect(() => {
    const el = box.current?.firstElementChild;
    if (!el) return;
    const ro = new ResizeObserver(() => { if (atBottom.current) toBottom(); });
    ro.observe(el);
    return () => ro.disconnect();
  }, [toBottom]);
  // Something of mine was added: show it. Later changes to it leave the reader alone.
  const newest = pending.at(-1)?.at ?? 0;
  const shown = useRef(0);
  useEffect(() => { if (newest > shown.current) { shown.current = newest; atBottom.current = true; toBottom(); } }, [newest, toBottom]);

  // Read means: the window is in front and the newest message is on screen.
  const sent = useRef(0);
  const markRead = useCallback(() => {
    if (!read || !atBottom.current || document.visibilityState !== 'visible') return;
    seen.current = Math.max(seen.current, read);
    if (read <= sent.current || !document.hasFocus()) return;
    const previous = sent.current;
    sent.current = read;
    api.post(`/conversations/${c.id}/read`, { seq: read }).catch(() => { sent.current = previous; });
  }, [c.id, read, seen]);
  useEffect(() => {
    const id = setTimeout(markRead, 400);
    window.addEventListener('focus', markRead);
    document.addEventListener('visibilitychange', markRead);
    return () => { clearTimeout(id); window.removeEventListener('focus', markRead); document.removeEventListener('visibilitychange', markRead); };
  }, [markRead]);

  // One request at a time. After a failure the person asks again, so a small scroll does not start the next one.
  const busy = useRef(false);
  const loadOlder = useCallback(async (to?: number) => {
    if (busy.current) return;
    busy.current = true;
    setStuck(false);
    try { await older(to); } catch { setStuck(true); } finally { busy.current = false; }
  }, [older]);
  const onScroll = () => {
    const el = box.current!;
    atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM;
    if (atBottom.current) { setBehind(0); markRead(); }
    if (el.scrollTop < 240 && thread.hasMoreBefore && !stuck) void loadOlder();
  };

  // From search, a quote or the assistant: load back to that message if needed, then show it.
  const jumped = useRef<number | null>(null);
  const finding = jumpTo !== null && loaded && !stuck && first > jumpTo;
  useEffect(() => {
    if (jumpTo === null) { jumped.current = null; return; }
    if (jumped.current === jumpTo || !messages.length || !loaded) return;
    atBottom.current = false;
    if (first > jumpTo) { if (!stuck) void loadOlder(jumpTo); return; }
    jumped.current = jumpTo;
    const el = document.getElementById(`m-${jumpTo}`);
    el?.scrollIntoView({ block: 'center' });
    el?.focus({ preventScroll: true });
  }, [jumpTo, messages, first, loaded, stuck, loadOlder]);

  const rows = useMemo(() => {
    let day = '';
    const lastOfMine = messages.findLast((m) => m.senderOrgId === myOrg && m.kind !== 'SYSTEM')?.id;
    // Orders accepted before 2026-12-25 have no person on their card, only the company that accepted. Nobody left.
    const companyOf = (m: MessageView) => { const org = m.kind === 'ORDER' && [c.buyer, c.supplier].find((x) => x.id === m.senderOrgId); return org ? pickText(org.names, locale) || org.name : undefined; };
    return messages.map((m, i) => {
      const prev = messages[i - 1];
      const today = formatTime(m.createdAt, 'date', locale);
      const newDay = today !== day;
      day = today;
      return {
        m, mine: m.senderOrgId === myOrg, day: newDay ? today : null, last: m.id === lastOfMine,
        author: m.sender?.id === me.id ? t('you') : (m.sender?.name ?? companyOf(m) ?? t(isAutomatic(m) ? 'automatic' : 'someone')),
        isNew: newFrom !== null && m.seq > newFrom && (prev?.seq ?? 0) <= newFrom,
        joined: !newDay && prev?.sender?.id === m.sender?.id && prev?.kind !== 'SYSTEM' && m.kind !== 'SYSTEM' && Date.parse(m.createdAt) - Date.parse(prev!.createdAt) < 300_000,
      };
    });
  }, [messages, locale, myOrg, me.id, newFrom, c.buyer, c.supplier, t]);

  return (
    <div className="relative min-h-0 flex-1">
      <Announcer messages={messages} pending={pending} loaded={loaded} myOrg={myOrg} />
      <div ref={box} onScroll={onScroll} className="relative h-full overflow-y-auto overscroll-contain px-4 [overflow-anchor:none] md:px-6" tabIndex={0} role="log" aria-label={t('history')} aria-live="off" aria-busy={!loaded && !thread.error}>
        <div className="mx-auto flex max-w-3xl flex-col py-6">
          {!loaded && (thread.error ? <ErrorState error={thread.error} onRetry={thread.reload} /> : <div role="status" className="flex flex-col gap-4" aria-label={t('loading')}>{[60, 40, 70].map((w, i) => <Skeleton key={w} className={cn('h-16 w-3/5', i === 1 && 'self-end')} />)}</div>)}
          {loaded && !messages.length && !pending.length && <p className="mx-auto max-w-md py-16 text-center text-steel">{t(otherLocale === locale ? 'blankSame' : 'blank')}</p>}
          {stuck && <div role="status" className="mb-4 flex flex-wrap items-center justify-center gap-x-2 text-sm text-steel">{t('olderFailed')}<Button size="sm" variant="quiet" className="min-h-10" onClick={() => void loadOlder(jumpTo !== null && jumpTo < first ? jumpTo : undefined)}>{t('tryAgain')}</Button></div>}
          {loaded && rows.map(({ m, last: isLast, ...row }) => <MessageRow key={m.id} m={m} {...row} receipt={isLast && !pending.length ? (otherRead >= m.seq ? 'read' : 'sent') : null} marked={jumpTo === m.seq} otherLocale={otherLocale} showBoth={showBoth} onReply={onReply} onOpen={onOpen} onJump={onJump} onTranslation={setTranslation} />)}
          {pending.map((p) => <PendingRow key={p.clientId} p={p} onRetry={() => void thread.retry(p.clientId).catch(toast.fail)} onEdit={() => onEdit(p)} onDiscard={() => thread.discard(p.clientId)} />)}
        </div>
      </div>
      {finding && <p role="status" className="absolute top-3 left-1/2 -translate-x-1/2 rounded-md bg-ink px-3 py-2 text-sm text-white shadow-float">{t('finding')}</p>}
      {behind > 0 && <Button size="sm" className="absolute bottom-3 left-1/2 -translate-x-1/2 shadow-float" icon={<ArrowDown className="size-4" />} onClick={() => { atBottom.current = true; toBottom(true); }}>{t('newMessages', { count: behind })}</Button>}
    </div>
  );
}
