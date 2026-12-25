'use client';
import { useState, type FormEvent } from 'react';
import { BookOpenText, FileText, LoaderCircle, MessageCircleQuestion, PenLine, ReceiptText, ScrollText } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import type { AssistResult, AssistTask, ConversationDetail, Locale, SpecFields } from '@zelo/shared';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/button';
import { Field, Textarea } from '@/components/ui/field';
import { ErrorState } from '@/components/ui/feedback';
import { usePreferences } from '@/components/shell/preferences';
import type { ChatQuote } from './quote-start';
import { SpecRows } from './spec-rows';

const TASKS: { task: AssistTask; icon: typeof FileText; asks?: boolean; only?: 'SUPPLIER' }[] = [
  { task: 'SUMMARIZE', icon: ScrollText }, { task: 'EXTRACT_SPEC', icon: FileText }, { task: 'QUESTIONS', icon: MessageCircleQuestion },
  { task: 'DRAFT_REPLY', icon: PenLine, asks: true }, { task: 'DRAFT_QUOTE', icon: ReceiptText, only: 'SUPPLIER' }, { task: 'EXPLAIN', icon: BookOpenText, asks: true },
];
export interface AssistHandlers { onText: (text: string) => void; onSpec: (f: SpecFields) => void; onQuote: (q: ChatQuote) => void; onJump: (seq: number) => void }

const List = ({ title, items }: { title: string; items: string[] }) => (items.length ? <div><p className="mb-1 font-semibold">{title}</p><ul className="list-disc space-y-1 pl-5">{items.map((x) => <li key={x}>{x}</li>)}</ul></div> : null);

function Result({ r, h }: { r: AssistResult; h: AssistHandlers }) {
  const t = useTranslations('deals.assist');
  const spec = useTranslations('deals.spec.fields');
  switch (r.task) {
    case 'SUMMARIZE':
      return <div className="flex flex-col gap-4"><p>{r.summary}</p><List title={t('agreed')} items={r.agreed} /><List title={t('open')} items={r.open} />{r.mismatches.length > 0 && <div className="rounded-md bg-alert-tint px-3 py-2.5"><p className="mb-1.5 font-semibold text-alert">{t('mismatch')}</p><ul className="space-y-2">{r.mismatches.map((m) => <li key={m.about}><span className="font-medium">{m.about}</span><span className="block text-steel">{t('buyerSays', { text: m.buyer })}</span><span className="block text-steel">{t('supplierSays', { text: m.supplier })}</span></li>)}</ul></div>}</div>;
    case 'EXTRACT_SPEC':
      return (
        <div className="flex flex-col gap-4">
          <SpecRows fields={r.fields} />
          {r.evidence.length > 0 && <div><p className="mb-1 font-semibold">{t('where')}</p><ul>{[...new Set(r.evidence.map((e) => e.field))].map((f) => <li key={f} className="flex flex-wrap items-center gap-x-3"><span className="text-steel">{spec.has(f) ? spec(f) : f}</span>{[...new Set(r.evidence.filter((e) => e.field === f).map((e) => e.seq))].sort((a, b) => a - b).map((seq) => <button key={seq} className="min-h-8 text-navy underline-offset-2 hover:underline" onClick={() => h.onJump(seq)}>{t('message', { n: seq })}</button>)}</li>)}</ul></div>}
          <List title={t('unclear')} items={r.unclear} />
          <Button size="sm" className="self-start" disabled={!Object.keys(r.fields).length} onClick={() => h.onSpec(r.fields)}>{t('useSpec')}</Button>
        </div>
      );
    case 'QUESTIONS':
      return <ul className="flex flex-col gap-2">{r.questions.map((q) => <li key={q}><button onClick={() => h.onText(q)} className="w-full rounded-md border bg-white px-3 py-2.5 text-left hover:border-navy">{q}</button></li>)}<li className="text-xs text-steel">{t('questionsHint')}</li></ul>;
    case 'DRAFT_REPLY':
      return <div className="flex flex-col gap-3"><p className="rounded-md bg-mist px-3 py-2.5 whitespace-pre-wrap">{r.text}</p><Button size="sm" className="self-start" onClick={() => h.onText(r.text)}>{t('useReply')}</Button></div>;
    case 'EXPLAIN':
      return <div className="flex flex-col gap-2"><p className="font-semibold">{r.term}</p><p>{r.explanation}</p>{r.example && <p className="text-steel">{r.example}</p>}</div>;
    case 'DRAFT_QUOTE':
      return <div className="flex flex-col gap-4"><p>{t('quoteReady')}</p><List title={t('missing')} items={r.missing} /><Button size="sm" className="self-start" onClick={() => h.onQuote(r)}>{t('useQuote')}</Button></div>;
  }
}

/** Private help for the person asking. Everything it writes is a draft: using it opens an editor, never sends. */
export function AssistPanel({ conversation: c, ...handlers }: { conversation: ConversationDetail } & AssistHandlers) {
  const t = useTranslations('deals.assist');
  const locale = useLocale() as Locale;
  const { config } = usePreferences();
  const [task, setTask] = useState<AssistTask | null>(null);
  const [state, setState] = useState<{ busy: boolean; result: AssistResult | null; error: unknown }>({ busy: false, result: null, error: null });
  const run = async (which: AssistTask, input?: string) => {
    setTask(which);
    setState({ busy: true, result: null, error: null });
    try { setState({ busy: false, result: await api.post<AssistResult>(`/conversations/${c.id}/assist`, { task: which, locale, input: input || undefined }), error: null }); } catch (error) { setState({ busy: false, result: null, error }); }
  };
  const submit = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); void run(task!, String(new FormData(e.currentTarget).get('input') ?? '').trim()); };
  const asks = TASKS.find((x) => x.task === task)?.asks;
  if (!config.ai.text) return <p className="rounded-md bg-mist px-4 py-3 text-sm">{t('off')}</p>;
  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm text-steel">{t('private')}</p>
      <div className="grid grid-cols-2 gap-2">
        {TASKS.filter((x) => !x.only || x.only === c.mySide).map(({ task: k, icon: Icon, asks: a }) => (
          <button key={k} disabled={state.busy} aria-pressed={task === k} onClick={() => { if (a) { setTask(k); setState({ busy: false, result: null, error: null }); } else void run(k); }} className={cn('flex min-h-18 flex-col items-start justify-between gap-2 rounded-md border bg-white p-3 text-left text-sm font-medium hover:border-navy disabled:opacity-60', task === k && 'border-navy bg-navy-tint')}>
            <Icon className="size-4.5 text-navy" aria-hidden />{t(`tasks.${k}`)}
          </button>
        ))}
      </div>
      {asks && <form key={task} onSubmit={submit} className="flex flex-col gap-3"><Field label={t(`ask.${task!}`)}><Textarea name="input" required maxLength={2000} rows={3} autoFocus placeholder={t(`askExample.${task!}`)} /></Field><Button type="submit" size="sm" className="self-start" busy={state.busy}>{t(`go.${task!}`)}</Button></form>}
      <div aria-live="polite" className="text-sm">
        {state.busy && <p className="flex items-center gap-2 text-steel"><LoaderCircle className="size-4 animate-spin" aria-hidden />{t('working')}</p>}
        {state.error ? <ErrorState error={state.error} /> : null}
        {state.result && <div className="flex flex-col gap-4"><Result r={state.result} h={handlers} /><p className="border-t pt-3 text-xs text-steel">{t('check')}</p></div>}
      </div>
    </div>
  );
}
