'use client';
import { useTranslations } from 'next-intl';
import { Link, usePathname } from '@/i18n/routing';
import { cn } from '@/lib/cn';

const ITEMS = [
  ['/admin', 'overview'], ['/admin/suppliers', 'suppliers'], ['/admin/products', 'products'], ['/admin/users', 'users'], ['/admin/reports', 'reports'], ['/admin/audit', 'audit'],
] as const;

/** Down the side on a wide screen, two rows of three on a phone. A number means that many are waiting. */
export function AdminNav({ waiting }: { waiting: { suppliers: number; reports: number } }) {
  const t = useTranslations('admin.nav');
  const pathname = usePathname();
  return (
    <nav aria-label={t('label')} className="lg:sticky lg:top-34">
      <p className="mb-3 hidden px-3 text-sm font-semibold lg:block">{t('label')}</p>
      <ul className="grid grid-cols-3 gap-1 lg:flex lg:flex-col">
        {ITEMS.map(([href, key]) => {
          const n = key === 'suppliers' || key === 'reports' ? waiting[key] : 0;
          return (
            <li key={href}>
              <Link href={href} aria-current={pathname === href ? 'page' : undefined}
                className={cn('flex min-h-11 items-center justify-center gap-2 rounded-md px-2 text-sm font-medium text-steel transition-colors hover:bg-mist hover:text-ink lg:min-h-10 lg:justify-between lg:px-3', 'aria-[current=page]:bg-navy-tint aria-[current=page]:text-navy')}>
                {t(key)}
                {n > 0 && <span className="data rounded-sm bg-navy px-1.5 text-xs leading-5 text-white"><span className="sr-only">{t('waiting')} </span>{n}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
