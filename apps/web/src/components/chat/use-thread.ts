'use client';
import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ConversationDetail, ConversationRow, MessageView, SendMessageInput, TranslationView } from '@zelo/shared';
import { api, newId } from '@/lib/api';
import { useMe } from '@/components/shell/preferences';
import { useRealtime } from '@/components/shell/realtime';
import type { Attachment } from './attachments';
import { keys, sessionOf } from './chat-session';
import { EMPTY, type ThreadState } from './thread-state';

export const useChatSession = () => sessionOf(useQueryClient(), useMe()!.id);
/** Without a live connection, ask every few seconds instead. */
const POLL = 5000;
const SLOW_POLL = 15_000;

/** Mounted once around the message pages. Writes live events into every cached thread and the inbox. */
export function useChatSync() {
  const client = useQueryClient();
  const session = useChatSession();
  const { socket } = useRealtime();
  useEffect(() => {
    if (!socket) return;
    const onMessage = (m: MessageView) => { session.receive(m); void client.invalidateQueries({ queryKey: keys.list }); void client.invalidateQueries({ queryKey: keys.search }); };
    const onTranslation = (e: { conversationId: string; messageId: string; translation: TranslationView }) => {
      session.translated(e.conversationId, e.messageId, e.translation);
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
    // Back from another page of the site, where nobody listened.
    if (socket.connected) onConnect();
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
  }, [socket, client, session]);
}

export function useThread(id: string) {
  const session = useChatSession();
  const { status } = useRealtime();
  const { data, error, refetch } = useQuery<ThreadState>({
    queryKey: keys.thread(id), queryFn: ({ signal }) => session.load(id, signal), staleTime: 0, gcTime: 30 * 60_000,
    refetchInterval: status === 'live' ? false : POLL,
  });
  const state = data ?? EMPTY;
  const pending = useSyncExternalStore(session.store.subscribe, () => session.store.of(id), () => session.store.of(id));

  const older = useCallback((to?: number) => session.older(id, to), [session, id]);
  const send = useCallback((input: Omit<SendMessageInput, 'clientId' | 'fileIds'>, files: readonly Attachment[] = []) => session.outbox(id).add({ clientId: newId(), input, files: [...files] }), [session, id]);
  const retry = useCallback((clientId: string) => session.outbox(id).retry(clientId), [session, id]);
  const discard = useCallback((clientId: string) => session.outbox(id).discard(clientId), [session, id]);
  const setTranslation = useCallback((messageId: string, t: TranslationView) => session.translated(id, messageId, t), [session, id]);
  const reload = useCallback(() => void refetch(), [refetch]);
  return useMemo(() => ({ ...state, pending, error: state.loaded ? null : error, reload, older, send, retry, discard, setTranslation }), [state, pending, error, reload, older, send, retry, discard, setTranslation]);
}
export type Thread = ReturnType<typeof useThread>;

export const useConversation = (id: string) => {
  const { status } = useRealtime();
  return useQuery({ queryKey: keys.detail(id), queryFn: ({ signal }) => api.get<ConversationDetail>(`/conversations/${id}`, signal), refetchInterval: status === 'live' ? false : SLOW_POLL });
};
