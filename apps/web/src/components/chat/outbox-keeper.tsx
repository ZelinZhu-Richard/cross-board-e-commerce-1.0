'use client';
import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useMe } from '@/components/shell/preferences';
import { useRealtime } from '@/components/shell/realtime';
import { sessionOf } from './chat-session';

/** Mounted on every page. What was left unsent goes out as soon as the site is open and the server can be reached. */
export function OutboxKeeper() {
  const client = useQueryClient();
  const me = useMe();
  const { socket } = useRealtime();
  const userId = me?.id;
  useEffect(() => {
    if (!userId) return;
    const s = sessionOf(client, userId);
    const nudge = () => s.nudge();
    // Asleep, or kept by the browser behind another page: nobody told us what the other tabs did meanwhile.
    const back = () => { if (document.visibilityState === 'visible') { s.sync(); s.nudge(); } };
    const onStorage = (e: StorageEvent) => { if (e.key === null || e.key.startsWith('outbox:')) s.sync(); };
    const leave = () => s.store.release();
    const shown = () => { s.store.resume(); back(); };
    // On a phone nobody asks, which is why the messages are also on the device.
    const ask = (e: BeforeUnloadEvent) => { if (s.unsent()) e.preventDefault(); };
    s.open();
    window.addEventListener('online', nudge);
    window.addEventListener('pageshow', shown);
    document.addEventListener('visibilitychange', back);
    window.addEventListener('storage', onStorage);
    window.addEventListener('pagehide', leave);
    window.addEventListener('beforeunload', ask);
    return () => {
      window.removeEventListener('online', nudge); window.removeEventListener('pageshow', shown); document.removeEventListener('visibilitychange', back);
      window.removeEventListener('storage', onStorage); window.removeEventListener('pagehide', leave); window.removeEventListener('beforeunload', ask);
    };
  }, [client, userId]);
  useEffect(() => {
    if (!socket || !userId) return;
    const nudge = () => sessionOf(client, userId).nudge();
    socket.on('connect', nudge);
    return () => { socket.off('connect', nudge); };
  }, [socket, client, userId]);
  return null;
}
