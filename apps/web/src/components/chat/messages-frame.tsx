'use client';
import type { ReactNode } from 'react';
import { useParams } from 'next/navigation';
import { cn } from '@/lib/cn';
import { ConversationList } from './conversation-list';
import { useChatSync } from './use-thread';

/** Fills the window under the header: list, thread, deal. One at a time on phones. */
export function MessagesFrame({ children }: { children: ReactNode }) {
  const { id } = useParams<{ id?: string }>();
  useChatSync();
  return (
    <div className="flex h-[calc(100dvh-4rem-1px)] min-h-0 overflow-hidden">
      <ConversationList activeId={id} className={cn('w-full shrink-0 lg:w-80 lg:border-r', id && 'hidden lg:flex')} />
      <div className={cn('min-w-0 flex-1', id ? 'flex' : 'hidden lg:flex')}>{children}</div>
    </div>
  );
}
