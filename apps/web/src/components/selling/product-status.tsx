'use client';
import { useTranslations } from 'next-intl';
import type { ProductStatus } from '@zelo/shared';
import { Badge } from '@/components/ui/misc';

const TONE = { PUBLISHED: 'ok', DRAFT: 'neutral', ARCHIVED: 'neutral', BLOCKED: 'alert' } as const;
export function ProductStatusBadge({ status }: { status: ProductStatus }) {
  const t = useTranslations('selling.status');
  return <Badge tone={TONE[status]}>{t(status)}</Badge>;
}
