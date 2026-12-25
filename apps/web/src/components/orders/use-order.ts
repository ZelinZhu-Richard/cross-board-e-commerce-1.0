'use client';
import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { NotificationView, OrderDetail } from '@zelo/shared';
import { api } from '@/lib/api';
import { useRouter } from '@/i18n/routing';
import { useRealtime } from '@/components/shell/realtime';

export const orderKey = (id: string) => ['order', id] as const;

/** One order, kept current: the other company's steps arrive over the socket, through its chat or as a notification. */
export function useOrder(id: string) {
  const client = useQueryClient();
  const { socket, status } = useRealtime();
  const query = useQuery({ queryKey: orderKey(id), queryFn: ({ signal }) => api.get<OrderDetail>(`/orders/${id}`, signal), staleTime: 0, refetchInterval: status === 'live' || status === 'off' ? false : 15_000 });
  const conversationId = query.data?.conversationId;
  useEffect(() => {
    if (!socket) return;
    const refresh = () => void client.invalidateQueries({ queryKey: orderKey(id) });
    const onChanged = (e: { conversationId: string }) => { if (e.conversationId === conversationId) refresh(); };
    const onNotice = (n: NotificationView) => { if (n.href === `/orders/${id}`) refresh(); };
    socket.on('conversation:changed', onChanged);
    socket.on('notification', onNotice);
    // After a lost connection, fetch whatever happened meanwhile.
    socket.on('connect', refresh);
    return () => { socket.off('conversation:changed', onChanged); socket.off('notification', onNotice); socket.off('connect', refresh); };
  }, [socket, client, id, conversationId]);
  return query;
}

const ABOUT_ORDERS = new Set(['ORDER_PLACED', 'ORDER_UPDATED', 'PAYMENT_MADE', 'QUOTE_RECEIVED', 'QUOTE_ACCEPTED', 'QUOTE_DECLINED', 'NEW_MESSAGE']);
/** For pages rendered on the server: load them again when something in them changed. */
export function LiveRefresh() {
  const router = useRouter();
  const { socket } = useRealtime();
  useEffect(() => {
    if (!socket) return;
    let wait: ReturnType<typeof setTimeout> | undefined;
    const onNotice = (n: NotificationView) => { if (ABOUT_ORDERS.has(n.type)) { clearTimeout(wait); wait = setTimeout(() => router.refresh(), 400); } };
    socket.on('notification', onNotice);
    return () => { clearTimeout(wait); socket.off('notification', onNotice); };
  }, [socket, router]);
  return null;
}
