import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/routing';
import { Button } from './button';

/** `href` builds the address of a page, so every page can be linked and opened in a new tab. */
export function Pager({ page, pageSize, total, href }: { page: number; pageSize: number; total: number; href: (page: number) => string }) {
  const t = useTranslations('common');
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages < 2) return null;
  return (
    <nav aria-label={t('page', { page, pages })} className="mt-12 flex items-center justify-center gap-4">
      {page > 1 ? <Button asChild variant="secondary"><Link href={href(page - 1)} rel="prev">{t('previous')}</Link></Button> : <Button variant="secondary" disabled>{t('previous')}</Button>}
      <span className="data text-sm text-steel">{t('page', { page, pages })}</span>
      {page < pages ? <Button asChild variant="secondary"><Link href={href(page + 1)} rel="next">{t('next')}</Link></Button> : <Button variant="secondary" disabled>{t('next')}</Button>}
    </nav>
  );
}
