import 'server-only';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import type { Me, PublicConfig } from '@zelo/shared';
import { ApiFailure, readResponse } from './api';

const BASE = process.env.API_INTERNAL_URL ?? 'http://localhost:4000';

/** Server component calls, carrying the visitor's session. */
export async function serverGet<T>(path: string): Promise<T> {
  const cookie = (await cookies()).toString();
  const res = await fetch(`${BASE}/api${path}`, { headers: cookie ? { cookie } : {}, cache: 'no-store' });
  return readResponse<T>(res);
}

/** Same, but a missing record shows the 404 page. */
export async function serverGetOr404<T>(path: string): Promise<T> {
  try {
    return await serverGet<T>(path);
  } catch (e) {
    if (e instanceof ApiFailure && e.status === 404) notFound();
    throw e;
  }
}

export const getMe = cache(async (): Promise<Me | null> => {
  try {
    return await serverGet<Me>('/auth/me');
  } catch (e) {
    if (e instanceof ApiFailure && e.status === 401) return null;
    throw e;
  }
});

export const getConfig = cache(() => serverGet<PublicConfig>('/auth/config'));
