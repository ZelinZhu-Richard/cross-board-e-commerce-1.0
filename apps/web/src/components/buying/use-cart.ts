'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { CartView } from '@zelo/shared';
import { api, ApiFailure } from '@/lib/api';
import { LatestSender } from './latest-sender';

export const cartKey = ['cart'] as const;
export const groupKey = (g: { supplier: { id: string }; currency: string }) => `${g.supplier.id}|${g.currency}`;
export const isBlocked = (g: CartView['groups'][number]) => g.lines.some((l) => l.issue);

/** Always asks again when a page opens, because the cart also changes on product and order pages. */
export const useCartQuery = () => useQuery({ queryKey: cartKey, queryFn: ({ signal }) => api.get<CartView>('/cart', signal), staleTime: 0 });

export function useCart() {
  const client = useQueryClient();
  const query = useCartQuery();
  /** What the person asked for and the server has not confirmed. Shown instead of the stored quantity. */
  const [edits, setEdits] = useState<Record<string, number>>({});
  const [errors, setErrors] = useState<Record<string, unknown>>({});
  const failed = useRef(new Set<string>());

  const take = useCallback(async (view: Promise<CartView>) => {
    const next = await view;
    // A refetch that began earlier would bring back the old numbers.
    await client.cancelQueries({ queryKey: cartKey });
    client.setQueryData(cartKey, next);
  }, [client]);

  const sender = useRef<LatestSender>(null);
  sender.current ??= new LatestSender(
    (id, quantity) => take(api.patch<CartView>(`/cart/${id}`, { quantity })),
    (id, { value, latest, error }) => {
      if (!latest) return;
      if (error) {
        if (error instanceof ApiFailure && error.status === 404) { setEdits(({ [id]: _, ...rest }) => rest); void client.invalidateQueries({ queryKey: cartKey }); return; }
        failed.current.add(id);
        setErrors((e) => ({ ...e, [id]: error }));
        return;
      }
      setEdits((e) => { if (e[id] !== value) return e; const { [id]: _, ...rest } = e; return rest; });
    },
  );
  const s = sender.current;

  const setQuantity = useCallback((id: string, quantity: number) => {
    failed.current.delete(id);
    setErrors(({ [id]: _, ...rest }) => rest);
    setEdits((e) => ({ ...e, [id]: quantity }));
    s.set(id, quantity);
  }, [s]);

  const remove = useCallback(async (id: string) => {
    s.drop(id);
    failed.current.delete(id);
    // Kept or gone, the line then shows what the server holds: a number that was still waiting is not sent any more.
    try { await s.run(() => take(api.delete<CartView>(`/cart/${id}`))); } catch (e) { void client.invalidateQueries({ queryKey: cartKey }); throw e; } finally {
      setEdits(({ [id]: _, ...rest }) => rest);
      setErrors(({ [id]: _, ...rest }) => rest);
    }
    void client.invalidateQueries({ queryKey: ['me'] });
  }, [s, take, client]);

  /** True when the server now holds every quantity on screen. */
  const flush = useCallback(async () => { await s.flush(); return failed.current.size === 0; }, [s]);

  useEffect(() => {
    // Closing the tab: these requests are allowed to outlive the page.
    const leave = () => { for (const [id, quantity] of s.waiting()) void fetch(`/api/cart/${id}`, { method: 'PATCH', keepalive: true, credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ quantity }) }); };
    window.addEventListener('pagehide', leave);
    return () => { window.removeEventListener('pagehide', leave); void s.flush(); };
  }, [s]);

  return { ...query, edits, errors, setQuantity, remove, flush, updating: Object.keys(edits).some((id) => !(id in errors)) };
}
