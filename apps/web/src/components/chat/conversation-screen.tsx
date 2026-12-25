'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Archive, ArchiveRestore, ArrowLeft, Languages, PanelRight, WifiOff } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { ConversationDetail, MessageView } from '@zelo/shared';
import { Link, useRouter } from '@/i18n/routing';
import { ApiFailure, api } from '@/lib/api';
import { IconButton } from '@/components/ui/button';
import { EmptyState, ErrorState, Skeleton, useToast } from '@/components/ui/feedback';
import { T } from '@/components/ui/misc';
import { Sheet } from '@/components/ui/overlay';
import { useMe } from '@/components/shell/preferences';
import { useRealtime } from '@/components/shell/realtime';
import { DEAL_TABS, DealPanel, type DealState, type DealTab } from '../deals/deal-panel';
import { Composer } from './composer';
import { ThreadView } from './thread-view';
import { useConversation, useThread } from './use-thread';

const useWide = () => {
  const [wide, setWide] = useState(true);
  useEffect(() => { const q = matchMedia('(min-width: 80rem)'); const f = () => setWide(q.matches); f(); q.addEventListener('change', f); return () => q.removeEventListener('change', f); }, []);
  return wide;
};

/** Names of people on the other side who are typing now. */
function useTyping(conversationId: string, myId: string) {
  const { socket } = useRealtime();
  const [names, setNames] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!socket) return;
    const timers = new Map<string, ReturnType<typeof setTimeout>>();
    const stop = (id: string) => { clearTimeout(timers.get(id)); timers.delete(id); setNames(({ [id]: _, ...rest }) => rest); };
    const onTyping = (e: { conversationId: string; userId: string; name: string; typing: boolean }) => {
      if (e.conversationId !== conversationId || e.userId === myId) return;
      if (!e.typing) return stop(e.userId);
      clearTimeout(timers.get(e.userId));
      timers.set(e.userId, setTimeout(() => stop(e.userId), 6000));
      setNames((n) => ({ ...n, [e.userId]: e.name }));
    };
    const onMessage = (m: MessageView) => { if (m.conversationId === conversationId && m.sender) stop(m.sender.id); };
    socket.on('conversation:typing', onTyping);
    socket.on('message:upsert', onMessage);
    return () => { socket.off('conversation:typing', onTyping); socket.off('message:upsert', onMessage); timers.forEach(clearTimeout); setNames({}); };
  }, [socket, conversationId, myId]);
  return Object.values(names);
}

function Loaded({ c }: { c: ConversationDetail }) {
  const t = useTranslations('chat');
  const me = useMe()!;
  const router = useRouter();
  const client = useQueryClient();
  const toast = useToast();
  const { status } = useRealtime();
  const wide = useWide();
  const query = useSearchParams();
  const at = Number(query.get('at')) || null;
  const asked = DEAL_TABS.find((x) => x === query.get('tab'));
  const thread = useThread(c.id);
  const typing = useTyping(c.id, me.id);
  const [replyTo, setReplyTo] = useState<MessageView | null>(null);
  const [insert, setInsert] = useState<{ text: string; at: number } | null>(null);
  const [jump, setJump] = useState<number | null>(at);
  useEffect(() => setJump(at), [at]);
  const [sheet, setSheet] = useState(!!asked);
  const [showBoth, setShowBoth] = useState(false);
  useEffect(() => { try { setShowBoth(localStorage.getItem('showBoth') === '1'); } catch { /* private window */ } }, []);
  const [deal, setDealState] = useState<DealState>({ tab: asked ?? (c.quotes.some((q) => q.waitingFor === c.mySide) ? 'quotes' : 'overview'), specDraft: null, quoteDraft: null });
  const setDeal = useCallback((change: Partial<DealState>) => setDealState((s) => ({ ...s, ...change })), []);
  const open = useCallback((tab: DealTab, focusId?: string) => { setDeal({ tab, focusId }); setSheet(true); }, [setDeal]);
  const panelToggle = useRef<HTMLButtonElement>(null);

  const other = c.mySide === 'BUYER' ? c.supplier : c.buyer;
  const online = c.participants.some((p) => p.orgId === other.id && p.online);
  const both = () => { const next = !showBoth; setShowBoth(next); try { localStorage.setItem('showBoth', next ? '1' : '0'); } catch { /* private window */ } };
  const archive = async () => {
    try { await api.patch(`/conversations/${c.id}`, { archived: !c.archived }); toast.ok(c.archived ? t('unarchived') : t('archived')); void client.invalidateQueries({ queryKey: ['conversations'] }); if (!c.archived) router.push('/messages'); else void client.invalidateQueries({ queryKey: ['conversation', c.id] }); } catch (e) { toast.fail(e); }
  };
  const panel = <DealPanel conversation={c} state={deal} setState={setDeal} onSend={(m) => { setSheet(false); return thread.send(m); }} onText={(text) => { setInsert({ text, at: Date.now() }); setSheet(false); }} onJump={(seq) => { setJump(null); setTimeout(() => setJump(seq)); setSheet(false); }} />;
  return (
    <>
      <section aria-label={other.name} className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 shrink-0 items-center gap-1 border-b px-2 md:px-4">
          <Link href="/messages" aria-label={t('back')} className="grid size-11 place-items-center rounded-md hover:bg-navy-tint lg:hidden"><ArrowLeft className="size-5" aria-hidden /></Link>
          <div className="min-w-0 flex-1 px-1"><h1 className="truncate text-base leading-tight"><T text={other.names} fallback={other.name} /></h1><p className="truncate text-xs text-steel" aria-live="polite">{typing.length ? t('typing', { name: typing[0]! }) : online ? t('onlineNow') : c.product ? <T text={c.product.title} fallback={c.subject} /> : c.subject === c.supplier.name ? '' : c.subject}</p></div>
          <IconButton label={showBoth ? t('showOne') : t('showBoth')} aria-pressed={showBoth} className="aria-pressed:bg-navy-tint aria-pressed:text-navy" onClick={both}><Languages className="size-5" /></IconButton>
          <IconButton label={c.archived ? t('unarchive') : t('archive')} className="hidden sm:inline-flex" onClick={() => void archive()}>{c.archived ? <ArchiveRestore className="size-5" /> : <Archive className="size-5" />}</IconButton>
          {!wide && <button ref={panelToggle} onClick={() => setSheet(true)} className="flex h-11 items-center gap-2 rounded-md px-3 text-sm font-medium text-navy hover:bg-navy-tint"><PanelRight className="size-5" aria-hidden />{t('deal')}</button>}
        </header>
        {status === 'lost' && <p role="status" className="flex items-center gap-2 bg-navy-tint px-4 py-2 text-sm"><WifiOff className="size-4 shrink-0" aria-hidden />{t('reconnecting')}</p>}
        <ThreadView thread={thread} conversation={c} showBoth={showBoth} jumpTo={jump} onReply={setReplyTo} onOpen={open} />
        <Composer conversationId={c.id} replyTo={replyTo} onCancelReply={() => setReplyTo(null)} insert={insert} onSend={(m, files) => { setJump(null); return thread.send(m, files); }} />
      </section>
      {wide ? <aside aria-label={t('deal')} className="w-100 shrink-0 border-l">{panel}</aside> : (
        <Sheet open={sheet} onOpenChange={setSheet} title={t('deal')} className="w-full max-w-120 *:last:p-0"><div className="h-full">{panel}</div></Sheet>
      )}
    </>
  );
}

export function ConversationScreen({ id }: { id: string }) {
  const t = useTranslations('chat');
  const { data, error, refetch } = useConversation(id);
  if (data) return <Loaded key={id} c={data} />;
  if (error) return <div className="flex-1 p-6">{error instanceof ApiFailure && error.status === 404 ? <EmptyState title={t('missingTitle')} body={t('missingBody')} /> : <ErrorState error={error} onRetry={() => void refetch()} />}</div>;
  return <div className="flex flex-1 flex-col gap-4 p-6"><Skeleton className="h-10 w-60" /><Skeleton className="flex-1" /></div>;
}
