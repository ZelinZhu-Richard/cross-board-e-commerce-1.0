import type { FileView, MessagePage, MessageView, SendMessageInput, TranslationView } from '@zelo/shared';

/** Something typed here that the server has not confirmed yet. Waiting: no connection, sent by itself later. Failed: refused, a person decides. */
export interface Pending { clientId: string; input: SendMessageInput; files: FileView[]; createdAt: string; state: 'sending' | 'waiting' | 'failed' }
export interface ThreadState { messages: MessageView[]; pending: Pending[]; hasMoreBefore: boolean }
export const EMPTY: ThreadState = { messages: [], pending: [], hasMoreBefore: false };

function mergeOne(old: MessageView | undefined, next: MessageView): MessageView {
  if (!old) return next;
  // The answer to "send" can arrive after the live translation. A finished translation must not go back to waiting.
  const translations = { ...next.translations };
  for (const [locale, was] of Object.entries(old.translations) as [keyof typeof translations, TranslationView][]) {
    const now = translations[locale];
    if (!now || (now.status === 'PENDING' && was.status !== 'PENDING')) translations[locale] = was;
  }
  return { ...next, translations };
}

/** Add or refresh messages from any source, in any order, without duplicates. */
export function upsert(state: ThreadState, incoming: MessageView[]): ThreadState {
  if (!incoming.length) return state;
  const byId = new Map(state.messages.map((m) => [m.id, m]));
  for (const m of incoming) byId.set(m.id, mergeOne(byId.get(m.id), m));
  const confirmed = new Set(incoming.map((m) => m.clientId));
  return { ...state, messages: [...byId.values()].sort((a, b) => a.seq - b.seq), pending: state.pending.filter((p) => !confirmed.has(p.clientId)) };
}
export function addPage(state: ThreadState, page: MessagePage, direction: 'latest' | 'before' | 'after'): ThreadState {
  const next = upsert(state, page.items);
  const oldest = next.messages[0]?.seq ?? 1;
  return { ...next, hasMoreBefore: direction === 'after' ? next.hasMoreBefore : oldest > 1 };
}
export function translate(state: ThreadState, messageId: string, t: TranslationView): ThreadState {
  return { ...state, messages: state.messages.map((m) => (m.id === messageId ? { ...m, translations: { ...m.translations, [t.locale]: t } } : m)) };
}
export const queue = (state: ThreadState, p: Pending): ThreadState => ({ ...state, pending: [...state.pending, p] });
/** Changes the state in place, so what was typed first also goes first. */
export const setPending = (state: ThreadState, clientId: string, to: Pending['state']): ThreadState => ({ ...state, pending: state.pending.map((p) => (p.clientId === clientId ? { ...p, state: to } : p)) });
export const drop = (state: ThreadState, clientId: string): ThreadState => ({ ...state, pending: state.pending.filter((p) => p.clientId !== clientId) });

/** Highest number up to which nothing is missing, counting from the oldest message we hold. */
export function solidUntil(messages: MessageView[]): number {
  let last = messages[0]?.seq ?? 0;
  for (const m of messages) { if (m.seq > last + 1) return last; last = m.seq; }
  return last;
}
export const hasGap = (messages: MessageView[]) => messages.length > 0 && solidUntil(messages) < messages.at(-1)!.seq;
