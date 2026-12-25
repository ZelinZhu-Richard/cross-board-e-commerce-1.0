'use client';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { ConversationDetail, ConversationRow, FileView, MessagePage, MessageView, SendMessageInput, TranslationView } from '@zelo/shared';
import { ApiFailure, api, newId } from '@/lib/api';
import { useRealtime } from '@/components/shell/realtime';
import { addPage, drop, EMPTY, hasGap, queue, solidUntil, translate, upsert, type ThreadState } from './thread-state';

export const keys = {
  thread: (id: string) => ['thread', id] as const,
  detail: (id: string) => ['conversation', id] as const,
  list: ['conversations'] as const,
};
const PAGE = 50;
const patch = (client: QueryClient, id: string, fn: (s: ThreadState) => ThreadState) => client.setQueryData<ThreadState>(keys.thread(id), (s) => fn(s ?? EMPTY));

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

  const attempt = useCallback(async (input: SendMessageInput, files: FileView[]) => {
    const createdAt = new Date().toISOString();
    patch(client, id, (s) => queue(s, { clientId: input.clientId, input, files, createdAt, state: 'sending' }));
    try {
      const saved = await api.post<MessageView>(`/conversations/${id}/messages`, input);
      patch(client, id, (s) => upsert(s, [saved]));
      return true;
    } catch (e) {
      patch(client, id, (s) => (s.messages.some((m) => m.clientId === input.clientId) ? s : queue(s, { clientId: input.clientId, input, files, createdAt, state: 'failed' })));
      // Offline is shown on the message itself and retried; anything else is worth telling.
      if (!(e instanceof ApiFailure && e.status === 0)) throw e;
      return false;
    }
  }, [client, id]);

  // Back online: send what is waiting. The client id makes this safe even if the first try did get through.
  const pendingRef = useRef(state.pending);
  pendingRef.current = state.pending;
  useEffect(() => {
    if (status !== 'live') return;
    void (async () => { for (const p of pendingRef.current.filter((x) => x.state === 'failed')) await attempt(p.input, p.files).catch(() => undefined); })();
  }, [status, attempt]);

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
    send: (input: Omit<SendMessageInput, 'clientId'>, files: FileView[] = []) => attempt({ ...input, clientId: newId() }, files),
    retry: (clientId: string) => { const p = state.pending.find((x) => x.clientId === clientId); return p ? attempt(p.input, p.files) : Promise.resolve(false); },
    discard: (clientId: string) => patch(client, id, (s) => drop(s, clientId)),
    setTranslation: (messageId: string, t: TranslationView) => patch(client, id, (s) => translate(s, messageId, t)),
  }), [state, query, loadOlder, attempt, client, id]);
}
export type Thread = ReturnType<typeof useThread>;

export const useConversation = (id: string) => useQuery({ queryKey: keys.detail(id), queryFn: ({ signal }) => api.get<ConversationDetail>(`/conversations/${id}`, signal) });
