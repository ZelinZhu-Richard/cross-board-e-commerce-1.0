'use client';
import { useTranslations } from 'next-intl';
import type { QuoteView } from '@zelo/shared';
import { Badge } from '@/components/ui/misc';
import { useMe } from '@/components/shell/preferences';

export function QuoteStatusBadge({ quote }: { quote: Pick<QuoteView, 'status' | 'waitingFor'> }) {
  const t = useTranslations('deals.quote.status');
  const side = useMe()?.org?.type;
  if (quote.status === 'OPEN' && quote.waitingFor) return quote.waitingFor === side ? <Badge tone="solid">{t('yourTurn')}</Badge> : <Badge>{t('waiting')}</Badge>;
  return <Badge tone={quote.status === 'ACCEPTED' ? 'ok' : quote.status === 'OPEN' ? 'neutral' : 'alert'}>{t(quote.status)}</Badge>;
}
