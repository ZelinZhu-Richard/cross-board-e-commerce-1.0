'use client';
import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useRealtime } from '@/components/shell/realtime';

/** Quotes, designs and messages arrive while the page is open; refetch what they touch. */
export function useLive(...keys: string[]) {
  const client = useQueryClient();
  const { socket } = useRealtime();
  const joined = keys.join(' ');
  useEffect(() => {
    if (!socket) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Several events arrive for one change, so they share one refetch.
    const refresh = () => { clearTimeout(timer); timer = setTimeout(() => { for (const k of joined.split(' ')) void client.invalidateQueries({ queryKey: [k] }); }, 250); };
    socket.on('connect', refresh); socket.on('conversation:changed', refresh); socket.on('message:upsert', refresh);
    return () => { clearTimeout(timer); socket.off('connect', refresh); socket.off('conversation:changed', refresh); socket.off('message:upsert', refresh); };
  }, [socket, client, joined]);
}
