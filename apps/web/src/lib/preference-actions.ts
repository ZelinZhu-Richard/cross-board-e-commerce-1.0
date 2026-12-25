'use server';
import { cookies } from 'next/headers';
import { isCurrency } from '@zelo/shared';

const options = { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax', httpOnly: true } as const;

/** Remember display choices for the next visit. Neither value is sensitive. */
export async function rememberCurrency(value: string) {
  if (isCurrency(value)) (await cookies()).set('zelo_currency', value, options);
}
export async function rememberMode(value: string) {
  if (['retail', 'wholesale', 'custom'].includes(value)) (await cookies()).set('zelo_mode', value, options);
}
