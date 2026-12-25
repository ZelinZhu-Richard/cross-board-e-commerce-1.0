'use client';
import { useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import type { Locale, MessageView } from '@zelo/shared';
import { isAutomatic } from './automatic';
import type { Pending } from './pending-store';
import { uploading } from './pending-row';
import { useSystemText } from './system-text';

/** How long to wait for the reader's language before reading out the original. */
const PATIENCE = 15_000;

/**
 * Says new messages, and what becomes of one's own, to people who listen to the page. The thread itself stays
 * silent: older pages and finished translations change it too, and those are not news.
 */
export function Announcer({ messages, pending, loaded, myOrg }: { messages: MessageView[]; pending: readonly Pending[]; loaded: boolean; myOrg: string }) {
  const t = useTranslations('chat');
  const locale = useLocale() as Locale;
  const system = useSystemText();
  const [news, setNews] = useState('');
  const from = useRef<number | null>(null);
  useEffect(() => {
    if (!loaded) return;
    from.current ??= messages.at(-1)?.seq ?? 0;
    const words: string[] = [];
    for (const m of messages.slice(messages.findLastIndex((x) => x.seq <= from.current!) + 1)) {
      const mine = m.translations[locale];
      if (m.senderOrgId !== myOrg) {
        if (mine?.status === 'PENDING' && Date.now() - Date.parse(m.createdAt) < PATIENCE) break;
        words.push(m.system ? system(m.system) : t('announce', { name: m.sender?.name ?? t(isAutomatic(m) ? 'automatic' : 'someone'), text: (m.text && (mine?.text ?? m.text)) || t(`list.kinds.${m.kind}`) }));
      }
      from.current = m.seq;
    }
    if (words.length) setNews(words.join(' '));
  }, [messages, loaded, myOrg, locale, t, system]);
  const last = pending.at(-1);
  const mine = pending.some((p) => p.state === 'failed') ? t('notSent') : last?.state === 'waiting' ? t('waiting') : last && uploading(last) ? t('uploading') : '';
  return <div className="sr-only"><p role="status">{news}</p><p role="status">{mine}</p></div>;
}
