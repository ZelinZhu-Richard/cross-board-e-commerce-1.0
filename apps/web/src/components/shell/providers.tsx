'use client';
import { useState, type ComponentProps } from 'react';
import { useLocale } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiFailure } from '@/lib/api';
import { OutboxKeeper } from '@/components/chat/outbox-keeper';
import { ToastProvider } from '@/components/ui/feedback';
import { PreferencesProvider } from './preferences';
import { RealtimeProvider } from './realtime';

const makeClient = () => new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: (n, e) => n < 2 && !(e instanceof ApiFailure && e.status >= 400 && e.status < 500) } },
});
let kept: { userId: string | undefined; locale: string; client: QueryClient } | undefined;
/**
 * One client per person for as long as the tab is open. Changing the language draws the whole page again, and
 * messages that are still going out, which hang on the client, must not vanish with it. Everything else is read again,
 * threads too: opening one is what asks for the translations that the new language is missing.
 */
function clientFor(userId: string | undefined, locale: string): QueryClient {
  if (typeof window === 'undefined') return makeClient();
  if (kept?.userId !== userId || !kept) kept = { userId, locale, client: makeClient() };
  if (kept.locale !== locale) { kept.locale = locale; kept.client.removeQueries(); }
  return kept.client;
}

export function Providers(props: ComponentProps<typeof PreferencesProvider>) {
  const locale = useLocale();
  const [client] = useState(() => clientFor(props.me?.id, locale));
  return (
    <QueryClientProvider client={client}>
      <PreferencesProvider {...props}>
        <ToastProvider><RealtimeProvider><OutboxKeeper />{props.children}</RealtimeProvider></ToastProvider>
      </PreferencesProvider>
    </QueryClientProvider>
  );
}
