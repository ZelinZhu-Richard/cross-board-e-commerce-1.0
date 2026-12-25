'use client';
import { useTranslations } from 'next-intl';
import type { OrderStatus } from '@zelo/shared';
import { Badge } from '@/components/ui/misc';

const TONE = { AWAITING_PAYMENT: 'solid', IN_PROGRESS: 'neutral', SHIPPED: 'neutral', DELIVERED: 'ok', CANCELLED: 'alert' } as const;
export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const t = useTranslations('buying.statuses');
  return <Badge tone={TONE[status]}>{t(status)}</Badge>;
}
