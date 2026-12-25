'use client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ProductCard, SupplierCard } from '@zelo/shared';
import { usePathname, useRouter } from '@/i18n/routing';
import { api } from '@/lib/api';
import { useToast } from '@/components/ui/feedback';
import { useMe } from '@/components/shell/preferences';

export interface SavedItems { products: ProductCard[]; suppliers: SupplierCard[] }

/** Changes go out one after another, so a quick on and off ends the way the person left it. */
let queue: Promise<unknown> = Promise.resolve();

/** Everything the signed-in buyer saved, and a switch for one item. Visitors are sent to sign in. */
export function useSaved() {
  const me = useMe();
  const client = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  const query = useQuery({ queryKey: ['saved'], queryFn: ({ signal }) => api.get<SavedItems>('/saved', signal), enabled: me?.org?.type === 'BUYER' });
  const set = async <K extends keyof SavedItems>(kind: K, item: SavedItems[K][number], on: boolean) => {
    if (!me) { router.push(`/login?next=${encodeURIComponent(pathname + window.location.search)}`); return; }
    // A list still on its way was read before this change and would undo it on the screen.
    await client.cancelQueries({ queryKey: ['saved'] });
    const known = !!client.getQueryData<SavedItems>(['saved']);
    const show = (saved: boolean) => client.setQueryData<SavedItems>(['saved'], (s) => { if (!s) return s; const others = (s[kind] as { id: string }[]).filter((x) => x.id !== item.id); return { ...s, [kind]: saved ? [item, ...others] : others }; });
    show(on);
    const sent = queue.then(() => (on ? api.put(`/saved/${kind}/${item.id}`) : api.delete(`/saved/${kind}/${item.id}`)));
    queue = sent.catch(() => undefined);
    let failed = false;
    // Only this one goes back. Others may have changed meanwhile.
    try { await sent; } catch (e) { failed = true; show(!on); toast.fail(e); }
    if (failed || !known) void client.invalidateQueries({ queryKey: ['saved'] });
  };
  return { ...query, canSave: !me || me.org?.type === 'BUYER', has: (kind: keyof SavedItems, id: string) => query.data?.[kind].some((x) => x.id === id) ?? false, set };
}
