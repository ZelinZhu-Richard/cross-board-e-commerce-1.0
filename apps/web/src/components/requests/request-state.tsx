'use client';
import { useTranslations } from 'next-intl';
import type { RfqState } from '@zelo/shared';
import { Badge } from '@/components/ui/misc';

const TONE = { OPEN: 'neutral', ORDERED: 'ok', DELIVERED: 'ok', CLOSED: 'neutral' } as const satisfies Record<RfqState, string>;
export function RequestState({ state }: { state: RfqState }) {
  const t = useTranslations('requests.states');
  return <Badge tone={TONE[state]}>{t(state)}</Badge>;
}
