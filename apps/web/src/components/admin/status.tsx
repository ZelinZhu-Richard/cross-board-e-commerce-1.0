import { useTranslations } from 'next-intl';
import type { ProductStatus, VerificationStatus } from '@zelo/shared';
import { Badge } from '@/components/ui/misc';

const TONE = { PENDING: 'solid', VERIFIED: 'ok', REJECTED: 'alert', UNVERIFIED: 'neutral', PUBLISHED: 'ok', DRAFT: 'neutral', ARCHIVED: 'neutral', BLOCKED: 'alert' } as const satisfies Record<VerificationStatus | ProductStatus, string>;
export function StatusBadge({ status }: { status: VerificationStatus | ProductStatus }) {
  const t = useTranslations('admin.status');
  return <Badge tone={TONE[status]}>{t(status)}</Badge>;
}
export function DemoBadge() {
  const t = useTranslations('common');
  return <Badge><span title={t('demoHint')}>{t('demo')}</span></Badge>;
}
