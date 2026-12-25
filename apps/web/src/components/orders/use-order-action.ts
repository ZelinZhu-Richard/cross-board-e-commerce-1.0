'use client';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { OrderDetail } from '@zelo/shared';
import { api, ApiFailure } from '@/lib/api';
import { useToast } from '@/components/ui/feedback';
import { orderKey } from './use-order';

/** Runs one change to an order. When the order has moved on meanwhile, the page shows how it is now. */
export function useOrderAction(orderId: string) {
  const client = useQueryClient();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  /** Resolves to null when it worked, else to the error, which has been told already unless it is about a field. */
  const run = async (path: string, body: unknown, done: string): Promise<unknown> => {
    setBusy(true);
    try {
      const next = await api.post<OrderDetail>(`/orders/${orderId}/${path}`, body);
      await client.cancelQueries({ queryKey: orderKey(orderId) });
      client.setQueryData(orderKey(orderId), next);
      void client.invalidateQueries({ queryKey: ['me'] });
      toast.ok(done);
      return null;
    } catch (e) {
      if (!(e instanceof ApiFailure && e.fields)) toast.fail(e);
      if (e instanceof ApiFailure && (e.status === 409 || e.status === 403 || e.status === 404)) void client.invalidateQueries({ queryKey: orderKey(orderId) });
      return e;
    } finally { setBusy(false); }
  };
  return { busy, run };
}
