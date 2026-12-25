'use client';
import { useRef, useState, type ReactNode } from 'react';
import { MessageSquareText } from 'lucide-react';
import type { ConversationDetail } from '@zelo/shared';
import { usePathname, useRouter } from '@/i18n/routing';
import { api, newId } from '@/lib/api';
import { Button, type ButtonProps } from '@/components/ui/button';
import { useToast } from '@/components/ui/feedback';
import { useMe } from '@/components/shell/preferences';

/** Opens the conversation with a supplier, about a product if given. Visitors sign in first and come back here. */
export function StartChat({ productId, supplierOrgId, children, ...button }: { productId?: string; supplierOrgId?: string; children: ReactNode } & Omit<ButtonProps, 'onClick' | 'asChild'>) {
  const me = useMe();
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const clientId = useRef(newId());
  if (me?.org?.type === 'SUPPLIER') return null;
  const go = async () => {
    if (!me) { router.push(`/login?next=${encodeURIComponent(pathname)}`); return; }
    setBusy(true);
    try { const c = await api.post<ConversationDetail>('/conversations', { productId, supplierOrgId, clientId: clientId.current }); router.push(`/messages/${c.id}`); } catch (e) { toast.fail(e); setBusy(false); }
  };
  return <Button icon={<MessageSquareText className="size-4.5" aria-hidden />} busy={busy} onClick={() => void go()} {...button}>{children}</Button>;
}
