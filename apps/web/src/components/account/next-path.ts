import { isLocale, type Me } from '@zelo/shared';

/**
 * Where ?next= may lead: a page of this site, without its language prefix, or null.
 * Browsers read "\" as "/" and drop tabs and line breaks, so "/\evil.example" would leave the site;
 * the value is checked again after the address has been worked out.
 */
export function safeNext(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 1000) return null;
  if (!/^\/(?!\/)/.test(value) || /[\\\u0000-\u0020\u007f-\u00a0\u2028\u2029]/.test(value)) return null;
  let url: URL;
  try { url = new URL(value, 'http://here.invalid'); } catch { return null; }
  if (url.origin !== 'http://here.invalid') return null;
  const [, first = '', ...rest] = url.pathname.split('/');
  const path = isLocale(first) ? `/${rest.join('/')}` : url.pathname;
  if (path.startsWith('//')) return null;
  // Signing in to land on the sign-in page helps nobody, and the API is not a page.
  if (/^\/(login|register|api)(\/|$)/.test(path)) return null;
  return path + url.search + url.hash;
}

/** Where a person starts when they did not ask for a page: sellers and staff at their work, buyers at the goods. */
export function homeFor(me: Pick<Me, 'isAdmin' | 'org'>): string {
  if (me.org?.type === 'SUPPLIER') return '/dashboard';
  return me.isAdmin && !me.org ? '/admin' : '/';
}
