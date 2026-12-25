import { useTranslations } from 'next-intl';

/** Shown beside the list on wide screens until a conversation is chosen. */
export default function MessagesPage() {
  const t = useTranslations('chat');
  return <p className="m-auto max-w-sm p-8 text-center text-steel">{t('choose')}</p>;
}
