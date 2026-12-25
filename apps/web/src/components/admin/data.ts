import 'server-only';
import { cache } from 'react';
import { notFound } from 'next/navigation';
import type { AdminOverview, Me } from '@zelo/shared';
import { getMe, serverGet } from '@/lib/server-api';

/** Everyone else sees the ordinary 404, so the page says nothing about itself. The API checks again on every call. */
export async function requireAdmin(): Promise<Me> {
  const me = await getMe();
  if (!me?.isAdmin) notFound();
  return me;
}
/** The side navigation and the overview show the same numbers from one request. */
export const getOverview = cache(() => serverGet<AdminOverview>('/admin/overview'));
