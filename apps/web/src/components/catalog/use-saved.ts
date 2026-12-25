'use client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ProductCard, SupplierCard } from '@zelo/shared';
import { usePathname, useRouter } from '@/i18n/routing';
import { api } from '@/lib/api';
import { useToast } from '@/components/ui/feedback';
import { useMe } from '@/components/shell/preferences';

export interface SavedItems { products: ProductCard[]; suppliers: SupplierCard[] }

/** Everything the signed-in buyer saved, and a switch for one item. Visitors are sent to sign in. */
export function useSaved() {
  const me = useMe();
  const client = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  const query = useQuery({ queryKey: ['saved'], queryFn: ({ signal }) => api.get<SavedItems>('/saved', signal), enabled: me?.org?.type === 'BUYER' });
  const set = async <K extends keyof SavedItems>(kind: K, item: SavedItems[K][number], on: boolean) => {
    if (!me) { router.push(`/login?next=${encodeURIComponent(pathname)}`); return; }
    // A list still on its way was read before this change and would undo it on the screen.
    await client.cancelQueries({ queryKey: ['saved'] });
    const before = client.getQueryData<SavedItems>(['saved']);
    client.setQueryData<SavedItems>(['saved'], (s) => s && { ...s, [kind]: on ? [item, ...s[kind]] : (s[kind] as { id: string }[]).filter((x) => x.id !== item.id) });
    try { await (on ? api.put(`/saved/${kind}/${item.id}`) : api.delete(`/saved/${kind}/${item.id}`)); } catch (e) { client.setQueryData(['saved'], before); toast.fail(e); }
    if (!before) void client.invalidateQueries({ queryKey: ['saved'] });
  };
  return { ...query, canSave: me?.org?.type !== 'SUPPLIER', has: (kind: keyof SavedItems, id: string) => query.data?.[kind].some((x) => x.id === id) ?? false, set };
}
