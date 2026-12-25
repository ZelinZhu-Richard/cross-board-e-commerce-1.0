'use client';
import { ErrorState } from '@/components/ui/feedback';

export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  return <div className="shell py-20"><ErrorState error={error} onRetry={reset} /></div>;
}
