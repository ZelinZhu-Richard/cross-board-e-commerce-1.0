'use client';
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, Check, CheckCheck, CircleAlert, Clock3, Reply } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { pickText, type ConversationDetail, type Locale, type MessageView } from '@zelo/shared';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/button';
import { ErrorState, Skeleton, useToast } from '@/components/ui/feedback';
import { formatTime, Time } from '@/components/ui/time';
import { useMe } from '@/components/shell/preferences';
import type { DealTab } from '../deals/deal-panel';
import { ReportButton } from '@/components/product/report-button';
import { Card, Files } from './cards';
import { MessageBody } from './message-body';
import { useSystemText } from './system-text';
import type { Thread } from './use-thread';

const NEAR_BOTTOM = 120;

const tool = 'grid size-10 shrink-0 place-items-center rounded-md text-steel opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 hover:bg-navy-tint pointer-coarse:opacity-100';

function SystemLine({ m }: { m: MessageView }) {
  const say = useSystemText();
  return m.system && <p className="mx-auto max-w-md py-1 text-center text-xs text-steel">{say(m.system)}</p>;
}

/** The scrolling conversation. Stays at the bottom while you are there, and never jumps while you read back. */
export function ThreadView({ thread, conversation: c, showBoth, jumpTo, onReply, onOpen }: { thread: Thread; conversation: ConversationDetail; showBoth: boolean; jumpTo: number | null; onReply: (m: MessageView) => void; onOpen: (tab: DealTab, id?: string) => void }) {
  const t = useTranslations('chat');
  const locale = useLocale() as Locale;
  const me = useMe()!;
  const toast = useToast();
  const box = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const before = useRef<{ height: number; first: number } | null>(null);
  const [behind, setBehind] = useState(0);
  const { messages, pending } = thread;
  // Orders accepted before 2026-12-25 have no person on their card, only the company that accepted. Nobody left.
  const companyOf = (m: MessageView) => { const org = m.kind === 'ORDER' && [c.buyer, c.supplier].find((x) => x.id === m.senderOrgId); return org ? pickText(org.names, locale) || org.name : undefined; };
  const myOrg = me.org!.id;

  // Where "new" starts is fixed when the thread opens, so the line does not vanish as you read.
  const [newFrom] = useState(() => { const mine = c.participants.find((p) => p.userId === me.id)?.lastReadSeq ?? 0; return mine > 0 && mine < c.lastSeq ? mine : null; });
  const others = c.participants.filter((p) => p.orgId !== myOrg);
  const otherRead = Math.max(0, ...others.map((p) => p.lastReadSeq));
  // Which translation matters to the other side: the language most of them read.
  const otherLocale = useMemo<Locale | null>(() => (others.length ? others.toSorted((a, b) => others.filter((x) => x.locale === b.locale).length - others.filter((x) => x.locale === a.locale).length)[0]!.locale : null), [others]);

  const toBottom = useCallback((smooth = false) => { const el = box.current; if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'instant' }); setBehind(0); }, []);
  const first = messages[0]?.seq ?? 0;
  const last = messages.at(-1)?.seq ?? 0;
  const seen = useRef(0);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    if (before.current && before.current.first !== first) { el.scrollTop += el.scrollHeight - before.current.height; before.current = null; }
    else if (atBottom.current) toBottom();
    else if (last > seen.current && seen.current) setBehind((n) => n + messages.filter((m) => m.seq > seen.current && m.senderOrgId !== myOrg).length);
    seen.current = last;
  }, [messages, pending.length, first, last, myOrg, toBottom]);
  // Pictures and translations change heights after layout; keep the bottom in view when that is where we are.
  useEffect(() => {
    const el = box.current?.firstElementChild;
    if (!el) return;
    const ro = new ResizeObserver(() => { if (atBottom.current) toBottom(); });
    ro.observe(el);
    return () => ro.disconnect();
  }, [toBottom, thread.isLoading]);
  useEffect(() => { if (pending.some((p) => p.state === 'sending')) { atBottom.current = true; toBottom(); } }, [pending, toBottom]);

  // Read means: the window is in front and the newest message is on screen.
  const sent = useRef(0);
  const markRead = useCallback(() => {
    if (!last || last <= sent.current || !atBottom.current || document.visibilityState !== 'visible' || !document.hasFocus()) return;
    const previous = sent.current;
    sent.current = last;
    api.post(`/conversations/${c.id}/read`, { seq: last }).catch(() => { sent.current = previous; });
  }, [c.id, last]);
  useEffect(() => {
    const id = setTimeout(markRead, 400);
    window.addEventListener('focus', markRead);
    document.addEventListener('visibilitychange', markRead);
    return () => { clearTimeout(id); window.removeEventListener('focus', markRead); document.removeEventListener('visibilitychange', markRead); };
  }, [markRead]);

  const onScroll = () => {
    const el = box.current!;
    atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM;
    if (atBottom.current) { setBehind(0); markRead(); }
    if (el.scrollTop < 240 && thread.hasMoreBefore && !before.current) {
      before.current = { height: el.scrollHeight, first };
      thread.loadOlder().catch((e) => { before.current = null; toast.fail(e); });
    }
  };

  // Opened from search: page back until that message is here, then show it.
  const jumped = useRef<number | null>(null);
  const loadOlder = thread.loadOlder;
  useEffect(() => {
    if (!jumpTo || jumped.current === jumpTo || !messages.length) return;
    if (first > jumpTo) { atBottom.current = false; void loadOlder().catch(() => undefined); return; }
    jumped.current = jumpTo; atBottom.current = false;
    document.getElementById(`m-${jumpTo}`)?.scrollIntoView({ block: 'center' });
  }, [jumpTo, messages, first, loadOlder]);

  if (thread.isLoading) return <div role="status" className="flex flex-1 flex-col justify-end gap-4 p-6" aria-label={t('loading')}>{[60, 40, 70].map((w, i) => <Skeleton key={w} className={cn('h-16', i === 1 && 'self-end')} />)}</div>;
  if (thread.error && !messages.length) return <div className="flex-1 p-6"><ErrorState error={thread.error} onRetry={thread.reload} /></div>;

  let day = '';
  return (
    <div className="relative min-h-0 flex-1">
      <div ref={box} onScroll={onScroll} className="h-full overflow-y-auto overscroll-contain px-4 [overflow-anchor:none] md:px-6" tabIndex={0} role="log" aria-label={t('history')} aria-live="polite">
        <div className="mx-auto flex max-w-3xl flex-col py-6">
          {!messages.length && !pending.length && <p className="mx-auto max-w-md py-16 text-center text-steel">{t(otherLocale === locale ? 'blankSame' : 'blank')}</p>}
          {messages.map((m, i) => {
            const mine = m.senderOrgId === myOrg;
            const prev = messages[i - 1];
            const today = formatTime(m.createdAt, 'date', locale);
            const newDay = today !== day;
            day = today;
            const joined = !newDay && prev?.sender?.id === m.sender?.id && prev?.kind !== 'SYSTEM' && m.kind !== 'SYSTEM' && Date.parse(m.createdAt) - Date.parse(prev!.createdAt) < 300_000;
            const lastOfMine = mine && !messages.slice(i + 1).some((x) => x.senderOrgId === myOrg && x.kind !== 'SYSTEM');
            return (
              <Fragment key={m.id}>
                {newDay && <p className="my-4 text-center text-xs font-medium text-steel">{today}</p>}
                {newFrom !== null && m.seq > newFrom && (prev?.seq ?? 0) <= newFrom && <p className="my-3 flex items-center gap-3 text-xs font-medium text-navy before:h-px before:flex-1 before:bg-navy after:h-px after:flex-1 after:bg-navy">{t('new')}</p>}
                {m.kind === 'SYSTEM' ? <SystemLine m={m} /> : (
                  <article id={`m-${m.seq}`} className={cn('group flex max-w-[92%] flex-col md:max-w-[80%]', mine ? 'items-end self-end' : 'items-start self-start', joined ? 'mt-1' : 'mt-4', jumpTo === m.seq && 'rounded-lg outline-2 outline-offset-4 outline-navy')}>
                    {!joined && <p className="mb-1 flex items-baseline gap-2 text-xs text-steel"><span className="font-medium text-ink">{m.sender?.id === me.id ? t('you') : (m.sender?.name ?? companyOf(m) ?? t('someone'))}</span><Time value={m.createdAt} format="time" /></p>}
                    <div className={cn('flex max-w-full items-center gap-1', mine && 'flex-row-reverse')}>
                      <div className={cn('flex min-w-0 flex-col gap-2', mine && 'items-end')}>
                        {m.card && <Card card={m.card} message={m} onOpen={onOpen} />}
                        {(m.text || m.files.length > 0) && (
                          <div className={cn('min-w-0 rounded-lg px-4 py-2.5', mine ? 'rounded-br-sm bg-navy-tint' : 'rounded-bl-sm border bg-white')}>
                            {m.replyTo && <a href={`#m-${m.replyTo.seq}`} className="mb-2 block border-l-2 border-navy pl-2.5 text-xs text-steel"><span className="font-medium">{m.replyTo.senderName}</span><span className="line-clamp-2">{m.replyTo.excerpt}</span></a>}
                            <Files files={m.files} />
                            {m.text && <div className={cn(m.files.length > 0 && 'mt-2')}><MessageBody message={m} mine={mine} otherLocale={otherLocale} showBoth={showBoth} onTranslation={(x) => thread.setTranslation(m.id, x)} /></div>}
                          </div>
                        )}
                      </div>
                      {m.text && <button onClick={() => onReply(m)} aria-label={t('reply')} title={t('reply')} className={tool}><Reply className="size-4" aria-hidden /></button>}
                      {!mine && <ReportButton type="MESSAGE" id={m.id} className={tool} />}
                    </div>
                    {lastOfMine && !pending.length && <p className="mt-1 flex items-center gap-1 text-xs text-steel">{otherRead >= m.seq ? <><CheckCheck className="size-3.5 text-navy" aria-hidden />{t('read')}</> : <><Check className="size-3.5" aria-hidden />{t('sent')}</>}</p>}
                  </article>
                )}
              </Fragment>
            );
          })}
          {pending.map((p) => (
            <article key={p.clientId} className="mt-2 flex max-w-[92%] flex-col items-end self-end md:max-w-[80%]">
              <div className={cn('rounded-lg rounded-br-sm bg-navy-tint px-4 py-2.5', p.state !== 'failed' && 'opacity-70')}><Files files={p.files} />{(p.input.text ?? p.input.sampleRequest?.note) && <p className="break-words whitespace-pre-wrap">{p.input.text ?? p.input.sampleRequest?.note}</p>}</div>
              {p.state !== 'failed' ? <p className="mt-1 flex items-center gap-1 text-xs text-steel"><Clock3 className="size-3.5" aria-hidden />{t(p.state)}</p> : (
                <div className="mt-1 flex items-center gap-1 text-xs text-alert"><CircleAlert className="size-3.5" aria-hidden />{t('notSent')}<Button size="sm" variant="quiet" className="h-8 px-2 text-xs" onClick={() => void thread.retry(p.clientId).catch(toast.fail)}>{t('tryAgain')}</Button><Button size="sm" variant="quiet" className="h-8 px-2 text-xs" onClick={() => thread.discard(p.clientId)}>{t('discard')}</Button></div>
              )}
            </article>
          ))}
        </div>
      </div>
      {behind > 0 && <Button size="sm" className="absolute bottom-3 left-1/2 -translate-x-1/2 shadow-float" icon={<ArrowDown className="size-4" />} onClick={() => { atBottom.current = true; toBottom(true); }}>{t('newMessages', { count: behind })}</Button>}
    </div>
  );
}
