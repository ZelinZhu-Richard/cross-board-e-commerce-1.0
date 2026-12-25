'use client';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { ConversationDetail, ConversationRow, FileView, MessagePage, MessageView, SendMessageInput, TranslationView } from '@zelo/shared';
import { api, newId } from '@/lib/api';
import { useRealtime } from '@/components/shell/realtime';
import { addPage, drop, EMPTY, hasGap, solidUntil, translate, upsert, type ThreadState } from './thread-state';
import { Outbox } from './outbox';

export const keys = {
  thread: (id: string) => ['thread', id] as const,
  detail: (id: string) => ['conversation', id] as const,
  list: ['conversations'] as const,
};
const PAGE = 50;
const patch = (client: QueryClient, id: string, fn: (s: ThreadState) => ThreadState) => client.setQueryData<ThreadState>(keys.thread(id), (s) => fn(s ?? EMPTY));

/** One outbox per conversation, kept outside the page so that leaving a chat does not stop what is still going out. */
const outboxes = new WeakMap<QueryClient, Map<string, Outbox>>();
function outboxOf(client: QueryClient, id: string): Outbox {
  let all = outboxes.get(client);
  if (!all) outboxes.set(client, (all = new Map()));
  let box = all.get(id);
  if (!box) all.set(id, (box = new Outbox({ read: () => client.getQueryData<ThreadState>(keys.thread(id)) ?? EMPTY, change: (fn) => void patch(client, id, fn), post: (input) => api.post<MessageView>(`/conversations/${id}/messages`, input) })));
  return box;
}
const unsent = (client: QueryClient) => client.getQueriesData<ThreadState>({ queryKey: ['thread'] }).some(([, s]) => s?.pending.some((p) => p.state !== 'failed'));

/** Load the newest page, or, when some of the thread is already here, only what came after it. */
async function loadThread(client: QueryClient, id: string, signal?: AbortSignal): Promise<ThreadState> {
  const held = () => client.getQueryData<ThreadState>(keys.thread(id)) ?? EMPTY;
  if (!held().messages.length) return addPage(held(), await api.get<MessagePage>(`/conversations/${id}/messages?limit=${PAGE}`, signal), 'latest');
  let after = solidUntil(held().messages);
  for (;;) {
    const page = await api.get<MessagePage>(`/conversations/${id}/messages?after=${after}&limit=100`, signal);
    // Read the cache again: live messages may have landed while this was loading.
    const next = addPage(held(), page, 'after');
    if (page.items.length < 100) return next;
    after = page.items.at(-1)!.seq;
    client.setQueryData(keys.thread(id), next);
  }
}

/** Mounted once around the message pages. Writes live events into every cached thread and the inbox. */
export function useChatSync() {
  const client = useQueryClient();
  const { socket } = useRealtime();
  // Closing the tab would lose what has not gone out yet, so the browser asks first.
  useEffect(() => {
    const ask = (e: BeforeUnloadEvent) => { if (unsent(client)) e.preventDefault(); };
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [client]);
  useEffect(() => {
    if (!socket) return;
    const onMessage = (m: MessageView) => {
      if (client.getQueryData(keys.thread(m.conversationId))) {
        patch(client, m.conversationId, (s) => upsert(s, [m]));
        const now = client.getQueryData<ThreadState>(keys.thread(m.conversationId));
        if (now && hasGap(now.messages)) void client.invalidateQueries({ queryKey: keys.thread(m.conversationId) });
      }
      void client.invalidateQueries({ queryKey: keys.list });
    };
    const onTranslation = (e: { conversationId: string; messageId: string; translation: TranslationView }) => {
      if (client.getQueryData(keys.thread(e.conversationId))) patch(client, e.conversationId, (s) => translate(s, e.messageId, e.translation));
      void client.invalidateQueries({ queryKey: keys.list });
    };
    const onRead = (e: { conversationId: string; userId: string; seq: number }) => {
      client.setQueryData<ConversationDetail>(keys.detail(e.conversationId), (d) => d && { ...d, participants: d.participants.map((p) => (p.userId === e.userId ? { ...p, lastReadSeq: Math.max(p.lastReadSeq, e.seq) } : p)) });
      void client.invalidateQueries({ queryKey: keys.list });
    };
    const onChanged = (e: { conversationId: string }) => { void client.invalidateQueries({ queryKey: keys.detail(e.conversationId) }); void client.invalidateQueries({ queryKey: keys.list }); };
    const onPresence = (e: { orgId: string; online: boolean }) => {
      client.setQueriesData<ConversationRow[]>({ queryKey: keys.list }, (rows) => rows?.map((r) => (r.other.orgId === e.orgId ? { ...r, other: { ...r.other, online: e.online } } : r)));
      void client.invalidateQueries({ queryKey: ['conversation'] });
    };
    // Every (re)connection: fetch whatever happened while we were away.
    const onConnect = () => { for (const k of ['thread', 'conversation', 'conversations']) void client.invalidateQueries({ queryKey: [k] }); };
    socket.on('connect', onConnect);
    socket.on('message:upsert', onMessage);
    socket.on('translation:update', onTranslation);
    socket.on('conversation:read', onRead);
    socket.on('conversation:changed', onChanged);
    socket.on('presence', onPresence);
    return () => {
      socket.off('connect', onConnect); socket.off('message:upsert', onMessage); socket.off('translation:update', onTranslation);
      socket.off('conversation:read', onRead); socket.off('conversation:changed', onChanged); socket.off('presence', onPresence);
    };
  }, [socket, client]);
}

export function useThread(id: string) {
  const client = useQueryClient();
  const { status } = useRealtime();
  const query = useQuery({
    queryKey: keys.thread(id), queryFn: ({ signal }) => loadThread(client, id, signal), staleTime: 0, gcTime: 30 * 60_000,
    // Without a live connection, fall back to asking every few seconds.
    refetchInterval: status === 'live' ? false : 5000,
  });
  const state = query.data ?? EMPTY;

  // Back online, by any sign: send what is waiting at once.
  useEffect(() => {
    const nudge = () => outboxOf(client, id).nudge();
    if (status === 'live') nudge();
    window.addEventListener('online', nudge);
    return () => window.removeEventListener('online', nudge);
  }, [status, client, id]);

  const older = useRef(false);
  const loadOlder = useCallback(async () => {
    const s = client.getQueryData<ThreadState>(keys.thread(id));
    if (older.current || !s?.hasMoreBefore) return;
    older.current = true;
    try {
      const page = await api.get<MessagePage>(`/conversations/${id}/messages?before=${s.messages[0]!.seq}&limit=${PAGE}`);
      patch(client, id, (x) => addPage(x, page, 'before'));
    } finally { older.current = false; }
  }, [client, id]);

  return useMemo(() => ({
    ...state, isLoading: query.isPending, error: query.error, reload: () => void query.refetch(), loadOlder,
    send: (input: Omit<SendMessageInput, 'clientId'>, files: FileView[] = []) => { const clientId = newId(); return outboxOf(client, id).add({ clientId, input: { ...input, clientId }, files, createdAt: new Date().toISOString() }); },
    retry: (clientId: string) => outboxOf(client, id).retry(clientId),
    discard: (clientId: string) => patch(client, id, (s) => drop(s, clientId)),
    setTranslation: (messageId: string, t: TranslationView) => patch(client, id, (s) => translate(s, messageId, t)),
  }), [state, query, loadOlder, client, id]);
}
export type Thread = ReturnType<typeof useThread>;

export const useConversation = (id: string) => useQuery({ queryKey: keys.detail(id), queryFn: ({ signal }) => api.get<ConversationDetail>(`/conversations/${id}`, signal) });
