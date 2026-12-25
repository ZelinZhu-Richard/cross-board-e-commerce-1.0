import { useTranslations } from 'next-intl';

export default function MessagesPage() {
  const t = useTranslations('chat');
  return <p className="m-auto max-w-sm p-8 text-center text-steel">{t('choose')}</p>;
}
