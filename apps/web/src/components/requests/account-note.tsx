import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/routing';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/feedback';

/** For people whose account works differently: says where the same thing lives for them. */
export function AccountNote({ kind }: { kind: 'supplier' | 'none' | 'noDesigns' }) {
  const t = useTranslations('requests.account');
  const supplier = kind === 'supplier';
  return (
    <div className="shell py-10">
      <h1 className="mb-6 text-2xl">{t(kind === 'noDesigns' ? 'designs' : 'requests')}</h1>
      <EmptyState title={t(`${kind}.title`)} body={t(`${kind}.body`)} action={<Button asChild><Link href={supplier ? '/messages' : '/market'}>{t(supplier ? 'openMessages' : 'browse')}</Link></Button>} />
    </div>
  );
}
