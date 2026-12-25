import createMiddleware from 'next-intl/middleware';
import { NextRequest } from 'next/server';
import { routing } from './i18n/routing';

const intl = createMiddleware(routing);

/**
 * Scripts run only when they carry this response's one-time number, so text a visitor manages to
 * place on a page stays text. Development needs `eval` and a second port, so it goes without.
 */
function policy(nonce: string) {
  const live = process.env.NEXT_PUBLIC_WS_URL ? ` ${process.env.NEXT_PUBLIC_WS_URL} ${process.env.NEXT_PUBLIC_WS_URL.replace(/^http/, 'ws')}` : '';
  return [
    "default-src 'self'", `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`, "style-src 'self' 'unsafe-inline'", `connect-src 'self'${live}`,
    "img-src 'self' data: blob: https://images.unsplash.com https://images.pexels.com https://upload.wikimedia.org", "font-src 'self'",
    "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
  ].join('; ');
}

export default function proxy(request: NextRequest) {
  if (process.env.NODE_ENV !== 'production') return intl(request);
  const csp = policy(btoa(crypto.randomUUID()));
  // Next.js reads the number from the request and puts it on its own scripts.
  const headers = new Headers(request.headers);
  headers.set('content-security-policy', csp);
  const response = intl(new NextRequest(request, { headers }));
  response.headers.set('content-security-policy', csp);
  return response;
}

export const config = { matcher: ['/((?!api|_next|_vercel|.*\\..*).*)'] };
