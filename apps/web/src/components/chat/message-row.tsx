'use client';
import { memo } from 'react';
import { Check, CheckCheck, Reply } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { LOCALE_META, type Locale, type MessageView, type TranslationView } from '@zelo/shared';
import { cn } from '@/lib/cn';
import { Time } from '@/components/ui/time';
import { ReportButton } from '@/components/product/report-button';
import type { DealTab } from '../deals/deal-panel';
import { Card, Files } from './cards';
import { MessageBody } from './message-body';
import { useSystemText } from './system-text';

const tool = 'grid size-10 shrink-0 place-items-center rounded-md text-steel opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 hover:bg-navy-tint pointer-coarse:opacity-100';

export interface RowProps {
  m: MessageView;
  mine: boolean;
  author: string;
  /** Set on the first message of a day. */
  day: string | null;
  /** The line "new" goes above this one. */
  isNew: boolean;
  /** Follows shortly on a message of the same person. */
  joined: boolean;
  /** Only under my last message. */
  receipt: 'read' | 'sent' | null;
  marked: boolean;
  otherLocale: Locale | null;
  showBoth: boolean;
  onReply: (m: MessageView) => void;
  onOpen: (tab: DealTab, id?: string) => void;
  onJump: (seq: number) => void;
  onTranslation: (messageId: string, t: TranslationView) => void;
}

/** One message. Drawn again only when something about it changes: a long thread has thousands of these. */
export const MessageRow = memo(function MessageRow({ m, mine, author, day, isNew, joined, receipt, marked, otherLocale, showBoth, onReply, onOpen, onJump, onTranslation }: RowProps) {
  const t = useTranslations('chat');
  const reader = useLocale() as Locale;
  const say = useSystemText();
  const quote = m.replyTo && { ...m.replyTo, mine: m.replyTo.translations?.[reader] };
  return (
    <>
      {day && <p className="my-4 text-center text-xs font-medium text-steel">{day}</p>}
      {isNew && <p className="my-3 flex items-center gap-3 text-xs font-medium text-navy before:h-px before:flex-1 before:bg-navy after:h-px after:flex-1 after:bg-navy">{t('new')}</p>}
      {m.kind === 'SYSTEM' ? <p id={`m-${m.seq}`} className="mx-auto max-w-md py-1 text-center text-xs text-steel">{m.system && say(m.system)}</p> : (
        <article id={`m-${m.seq}`} tabIndex={-1} className={cn('group flex max-w-[92%] flex-col md:max-w-[80%]', mine ? 'items-end self-end' : 'items-start self-start', joined ? 'mt-1' : 'mt-4', marked ? 'rounded-lg outline-2 outline-offset-4 outline-navy' : 'outline-none')}>
          {!joined && <p className="mb-1 flex items-baseline gap-2 text-xs text-steel"><span className="font-medium text-ink">{author}</span><Time value={m.createdAt} format="time" /></p>}
          <div className={cn('flex max-w-full items-center gap-1', mine && 'flex-row-reverse')}>
            <div className={cn('flex min-w-0 flex-col gap-2', mine && 'items-end')}>
              {m.card && <Card card={m.card} message={m} onOpen={onOpen} />}
              {(m.text || m.files.length > 0) && (
                <div className={cn('min-w-0 rounded-lg px-4 py-2.5', mine ? 'rounded-br-sm bg-navy-tint' : 'rounded-bl-sm border bg-white')}>
                  {quote && <button type="button" title={t('goToQuote')} onClick={() => onJump(quote.seq)} className="mb-2 block min-h-10 w-full border-l-2 border-navy pl-2.5 text-left text-xs text-steel hover:text-navy"><span className="font-medium">{quote.senderName}</span><span lang={quote.mine ? LOCALE_META[reader].bcp47 : undefined} className="line-clamp-2">{quote.mine ?? quote.excerpt}</span></button>}
                  <Files files={m.files} />
                  {m.text && <div className={cn(m.files.length > 0 && 'mt-2')}><MessageBody message={m} mine={mine} otherLocale={otherLocale} showBoth={showBoth} onTranslation={(x) => onTranslation(m.id, x)} /></div>}
                </div>
              )}
            </div>
            {m.text && <button onClick={() => onReply(m)} aria-label={t('reply')} title={t('reply')} className={tool}><Reply className="size-4" aria-hidden /></button>}
            {!mine && <ReportButton type="MESSAGE" id={m.id} className={tool} />}
          </div>
          {receipt && <p className="mt-1 flex items-center gap-1 text-xs text-steel">{receipt === 'read' ? <CheckCheck className="size-3.5 text-navy" aria-hidden /> : <Check className="size-3.5" aria-hidden />}{t(receipt)}</p>}
        </article>
      )}
    </>
  );
});
