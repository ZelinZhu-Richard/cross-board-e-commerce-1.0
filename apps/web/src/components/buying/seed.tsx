import type { ReactNode } from 'react';
import { dehydrate, HydrationBoundary, QueryClient, type QueryKey } from '@tanstack/react-query';

/**
 * Puts what the server already loaded into the browser's cache, so the page arrives with content and stays live.
 * `readAt` is the moment before the data was read. A page can take a while to finish after that, and stamping
 * it later would let an older copy replace a change that reached the browser in between.
 */
export function Seed({ data, readAt, children }: { data: [QueryKey, unknown][]; readAt: number; children: ReactNode }) {
  return <HydrationBoundary state={seedState(data, readAt)}>{children}</HydrationBoundary>;
}

export function seedState(data: [QueryKey, unknown][], readAt: number) {
  const client = new QueryClient();
  for (const [key, value] of data) client.setQueryData(key, value, { updatedAt: readAt });
  return dehydrate(client);
}
