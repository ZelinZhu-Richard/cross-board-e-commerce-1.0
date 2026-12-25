'use client';
import type { ReactNode } from 'react';
import { CircleAlert, CircleCheck } from 'lucide-react';
import { cn } from '@/lib/cn';

export type Said = { tone: 'ok' | 'alert'; text: string } | null;

/** The save buttons stay in reach at the bottom. The answer to a save is told here, because a floating message would cover the buttons. */
export function SaveBar({ said, state, dirty, children }: { said: Said; state: ReactNode; dirty: boolean; children: ReactNode }) {
  const Icon = said?.tone === 'alert' ? CircleAlert : CircleCheck;
  return (
    <div className="sticky bottom-0 z-30 -mx-4 mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t bg-white px-4 py-3 md:-mx-8 md:px-8">
      <p aria-live="polite" className={cn('min-w-0 text-sm text-steel', (dirty || said) && 'font-medium text-ink', said?.tone === 'alert' && 'text-alert')}>
        {said ? <span className="flex items-start gap-2"><Icon className={cn('mt-0.5 size-4.5 shrink-0', said.tone === 'ok' && 'text-ok')} aria-hidden />{said.text}</span> : state}
      </p>
      <div className="ml-auto flex gap-2">{children}</div>
    </div>
  );
}
