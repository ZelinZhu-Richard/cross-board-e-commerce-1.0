import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/routing';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/feedback';

export default function NotFound() {
  const t = useTranslations('common.notFound');
  return <div className="shell py-20"><EmptyState heading title={t('title')} body={t('body')} action={<Button asChild><Link href="/market">{t('action')}</Link></Button>} /></div>;
}
