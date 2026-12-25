'use client';
import { Tabs } from 'radix-ui';
import { useTranslations } from 'next-intl';
import type { ConversationDetail, SendMessageInput, SpecFields } from '@zelo/shared';
import { AssistPanel } from './assist-panel';
import { DesignPanel } from './design-panel';
import { OverviewPanel } from './overview-panel';
import { QuotePanel } from './quote-panel';
import type { ChatQuote } from './quote-start';
import { SpecPanel } from './spec-panel';

export const DEAL_TABS = ['overview', 'spec', 'quotes', 'designs', 'assist'] as const;
export type DealTab = (typeof DEAL_TABS)[number];
export interface DealState { tab: DealTab; focusId?: string; specDraft: SpecFields | null; quoteDraft: ChatQuote | null }

/** Everything the two sides are agreeing on, next to the words they use to agree it. */
export function DealPanel({ conversation: c, state, setState, onText, onJump, onSend }: { conversation: ConversationDetail; state: DealState; setState: (change: Partial<DealState>) => void; onText: (text: string) => void; onJump: (seq: number) => void; onSend: (m: Omit<SendMessageInput, 'clientId'>) => Promise<void> }) {
  const t = useTranslations('deals.tabs');
  const waiting = c.quotes.some((q) => q.waitingFor === c.mySide);
  return (
    <Tabs.Root value={state.tab} onValueChange={(v) => setState({ tab: v as DealTab, focusId: undefined })} className="flex h-full min-h-0 flex-col">
      <Tabs.List aria-label={t('label')} className="flex shrink-0 overflow-x-auto border-b px-3">
        {DEAL_TABS.map((k) => (
          <Tabs.Trigger key={k} value={k} className="relative h-12 shrink-0 px-2.5 text-sm font-medium text-steel outline-offset-[-2px] transition-colors hover:text-ink data-[state=active]:text-navy data-[state=active]:after:absolute data-[state=active]:after:inset-x-2.5 data-[state=active]:after:bottom-0 data-[state=active]:after:h-0.5 data-[state=active]:after:bg-navy">
            {t(k)}{k === 'quotes' && waiting && <span className="absolute top-2.5 right-0.5 size-2 rounded-full bg-navy"><span className="sr-only">{t('yourTurn')}</span></span>}
          </Tabs.Trigger>
        ))}
      </Tabs.List>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-5 pb-8" key={state.tab}>
        <Tabs.Content value="overview"><OverviewPanel conversation={c} onSend={onSend} /></Tabs.Content>
        <Tabs.Content value="spec"><SpecPanel conversation={c} draft={state.specDraft} onDraftDone={() => setState({ specDraft: null })} /></Tabs.Content>
        <Tabs.Content value="quotes"><QuotePanel conversation={c} focusId={state.focusId} draft={state.quoteDraft} onDraftDone={() => setState({ quoteDraft: null })} /></Tabs.Content>
        <Tabs.Content value="designs"><DesignPanel conversation={c} focusId={state.focusId} /></Tabs.Content>
        <Tabs.Content value="assist"><AssistPanel conversation={c} onText={onText} onJump={onJump} onSpec={(specDraft) => setState({ tab: 'spec', specDraft })} onQuote={(quoteDraft) => setState({ tab: 'quotes', quoteDraft })} /></Tabs.Content>
      </div>
    </Tabs.Root>
  );
}
