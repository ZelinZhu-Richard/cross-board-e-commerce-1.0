'use client';
import { createContext, useCallback, useContext, useMemo, useOptimistic, useTransition, type ReactNode } from 'react';
import { useRouter } from '@/i18n/routing';
import { cn } from '@/lib/cn';
import { change, hrefOf, type Params } from './query';

type Patch = Parameters<typeof change>[1];
interface Nav { params: Params; pending: boolean; href: (patch: Patch) => string; go: (patch: Patch) => void; open: (params: Params) => void }
const Ctx = createContext<Nav | null>(null);

/** Filters live in the address, so every change is a visit: it can be shared, and Back undoes it. */
export function FilterNav({ path, params: arrived, children }: { path: '/market' | '/suppliers'; params: Params; children: ReactNode }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  // A box ticks at once; the address and the results follow.
  const [params, expect] = useOptimistic(arrived);
  const open = useCallback((next: Params) => start(() => { expect(next); router.push(hrefOf(path, next), { scroll: false }); }), [router, path, expect]);
  const value = useMemo<Nav>(() => ({ params, pending, open, href: (patch) => hrefOf(path, change(params, patch)), go: (patch) => open(change(params, patch)) }), [params, pending, open, path]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export function useFilterNav() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useFilterNav needs FilterNav');
  return ctx;
}
/** The old results stay in place, faded, until the new ones arrive. */
export function Results({ children, className }: { children: ReactNode; className?: string }) {
  const { pending } = useFilterNav();
  return <div aria-busy={pending} className={cn('transition-opacity duration-150', pending && 'opacity-50', className)}>{children}</div>;
}
