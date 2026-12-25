'use client';
import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { NotificationView, OrderDetail } from '@zelo/shared';
import { api } from '@/lib/api';
import { useRouter } from '@/i18n/routing';
import { useRealtime } from '@/components/shell/realtime';

export const orderKey = (id: string) => ['order', id] as const;

/** One order, kept current: every change by either company, colleagues included, arrives over the socket. */
export function useOrder(id: string) {
  const client = useQueryClient();
  const { socket, status } = useRealtime();
  const query = useQuery({ queryKey: orderKey(id), queryFn: ({ signal }) => api.get<OrderDetail>(`/orders/${id}`, signal), staleTime: 0, refetchInterval: status === 'live' || status === 'off' ? false : 15_000 });
  useEffect(() => {
    if (!socket) return;
    const refresh = () => void client.invalidateQueries({ queryKey: orderKey(id) });
    const onChanged = (e: { orderId: string }) => { if (e.orderId === id) refresh(); };
    socket.on('order:changed', onChanged);
    // After a lost connection, fetch whatever happened meanwhile.
    socket.on('connect', refresh);
    return () => { socket.off('order:changed', onChanged); socket.off('connect', refresh); };
  }, [socket, client, id]);
  return query;
}

const ABOUT_ORDERS = new Set(['ORDER_PLACED', 'QUOTE_RECEIVED', 'QUOTE_ACCEPTED', 'QUOTE_DECLINED', 'NEW_MESSAGE']);
/** For pages rendered on the server: load them again when something in them changed. */
export function LiveRefresh() {
  const router = useRouter();
  const { socket } = useRealtime();
  useEffect(() => {
    if (!socket) return;
    let wait: ReturnType<typeof setTimeout> | undefined;
    const soon = () => { clearTimeout(wait); wait = setTimeout(() => router.refresh(), 400); };
    const onNotice = (n: NotificationView) => { if (ABOUT_ORDERS.has(n.type)) soon(); };
    socket.on('notification', onNotice);
    socket.on('order:changed', soon);
    return () => { clearTimeout(wait); socket.off('notification', onNotice); socket.off('order:changed', soon); };
  }, [socket, router]);
  return null;
}
