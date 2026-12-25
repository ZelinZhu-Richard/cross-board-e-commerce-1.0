'use client';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '@zelo/shared';
import { api } from '@/lib/api';
import { useMe } from './preferences';

export type ZeloSocket = Socket<ServerToClientEvents, ClientToServerEvents>;
/** Empty means this site's own address: in production one proxy serves the pages and the live connection. */
const WS_URL = process.env.NEXT_PUBLIC_WS_URL || (process.env.NODE_ENV === 'development' ? 'http://localhost:4000' : '/');
export type RealtimeStatus = 'off' | 'connecting' | 'live' | 'lost';
const Ctx = createContext<{ socket: ZeloSocket | null; status: RealtimeStatus }>({ socket: null, status: 'off' });

/**
 * One socket per tab, only when signed in. Each connection attempt asks for a fresh single-use
 * ticket, so the socket works even when the API runs on another host.
 */
export function RealtimeProvider({ children }: { children: ReactNode }) {
  const me = useMe();
  const userId = me?.id;
  const [socket, setSocket] = useState<ZeloSocket | null>(null);
  const [status, setStatus] = useState<RealtimeStatus>('off');
  useEffect(() => {
    if (!userId) return;
    let wasLive = false;
    const s: ZeloSocket = io(WS_URL, {
      transports: ['websocket'],
      auth: (cb) => { api.post<{ ticket: string }>('/realtime/ticket').then((r) => cb({ ticket: r.ticket }), () => cb({ ticket: '' })); },
      reconnectionDelay: 500,
      reconnectionDelayMax: 8000,
    });
    let retry: ReturnType<typeof setTimeout> | undefined;
    s.on('connect', () => { wasLive = true; setStatus('live'); });
    s.on('disconnect', (reason) => {
      setStatus('lost');
      // The server closed it (restart, session change): socket.io will not retry by itself.
      if (reason === 'io server disconnect') retry = setTimeout(() => s.connect(), 1500);
    });
    s.on('connect_error', () => {
      setStatus(wasLive ? 'lost' : 'connecting');
      // A refused handshake (expired ticket) also stops automatic retries.
      if (!s.active) retry = setTimeout(() => s.connect(), 3000);
    });
    setStatus('connecting');
    setSocket(s);
    return () => { clearTimeout(retry); s.disconnect(); setSocket(null); setStatus('off'); };
  }, [userId]);
  return <Ctx.Provider value={{ socket, status }}>{children}</Ctx.Provider>;
}
export const useRealtime = () => useContext(Ctx);
