'use client';
import type { ReactNode } from 'react';
import { usePathname } from '@/i18n/routing';

/** Leaves its children out on the chat pages, which use the whole window. */
export function OutsideChat({ children }: { children: ReactNode }) {
  return usePathname().startsWith('/messages') ? null : children;
}
