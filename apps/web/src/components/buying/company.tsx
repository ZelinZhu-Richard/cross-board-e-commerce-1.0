'use client';
import { useTranslations } from 'next-intl';
import type { SupplierRef } from '@zelo/shared';
import { Link } from '@/i18n/routing';
import { cn } from '@/lib/cn';
import { Badge, T, Verified } from '@/components/ui/misc';

export function DemoBadge() {
  const t = useTranslations('common');
  return <span title={t('demoHint')}><Badge>{t('demo')}</Badge></span>;
}
/** A supplier's name as a link, with what a buyer should know about it at a glance. */
export function SupplierName({ supplier: s, demo, className }: { supplier: SupplierRef; demo: boolean; className?: string }) {
  return (
    <span className={cn('flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1', className)}>
      <Link href={`/suppliers/${s.slug}`} className="-my-2.5 inline-block min-w-0 py-2.5 font-semibold underline-offset-4 hover:underline"><T text={s.names} fallback={s.name} /></Link>
      {s.verified && <Verified />}{demo && <DemoBadge />}
    </span>
  );
}
