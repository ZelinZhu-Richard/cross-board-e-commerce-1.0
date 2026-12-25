'use client';
import { useState, type ComponentProps } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiFailure } from '@/lib/api';
import { ToastProvider } from '@/components/ui/feedback';
import { PreferencesProvider } from './preferences';
import { RealtimeProvider } from './realtime';

export function Providers(props: ComponentProps<typeof PreferencesProvider>) {
  const [client] = useState(() => new QueryClient({
    defaultOptions: { queries: { staleTime: 30_000, retry: (n, e) => n < 2 && !(e instanceof ApiFailure && e.status >= 400 && e.status < 500) } },
  }));
  return (
    <QueryClientProvider client={client}>
      <PreferencesProvider {...props}>
        <ToastProvider><RealtimeProvider>{props.children}</RealtimeProvider></ToastProvider>
      </PreferencesProvider>
    </QueryClientProvider>
  );
}
