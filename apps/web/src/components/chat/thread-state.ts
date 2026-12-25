import type { MessagePage, MessageView, TranslationView } from '@zelo/shared';

/** What the server has saved. `loaded` turns true with the first page; live messages may be here before that. */
export interface ThreadState { messages: MessageView[]; hasMoreBefore: boolean; loaded: boolean }
export const EMPTY: ThreadState = { messages: [], hasMoreBefore: false, loaded: false };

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
  return { ...state, messages: [...byId.values()].sort((a, b) => a.seq - b.seq) };
}
/** A live message. One older than everything loaded is left out: it is fetched fresh when the reader scrolls to it. */
export const receive = (state: ThreadState, m: MessageView): ThreadState => (state.loaded && m.seq < (state.messages[0]?.seq ?? 0) ? state : upsert(state, [m]));
/** Only messages already here, so that a late answer cannot tear a hole in the thread. */
export function refresh(state: ThreadState, incoming: MessageView[]): ThreadState {
  const held = new Set(state.messages.map((m) => m.id));
  return upsert(state, incoming.filter((m) => held.has(m.id)));
}
export function addPage(state: ThreadState, page: MessagePage, direction: 'latest' | 'before' | 'after'): ThreadState {
  const next = upsert(state, page.items);
  const oldest = next.messages[0]?.seq ?? 1;
  return { ...next, loaded: next.loaded || direction === 'latest', hasMoreBefore: direction === 'after' ? next.hasMoreBefore : oldest > 1 };
}
export function translate(state: ThreadState, messageId: string, t: TranslationView): ThreadState {
  return { ...state, messages: state.messages.map((m) => (m.id === messageId ? { ...m, translations: { ...m.translations, [t.locale]: t } } : m)) };
}

/** Highest number up to which nothing is missing, counting from the oldest message we hold. */
export function solidUntil(messages: MessageView[]): number {
  let last = messages[0]?.seq ?? 0;
  for (const m of messages) { if (m.seq > last + 1) return last; last = m.seq; }
  return last;
}
export const hasGap = (messages: MessageView[]) => messages.length > 0 && solidUntil(messages) < messages.at(-1)!.seq;

const NEWEST = 50;
/** What may have changed while nobody told us: everything recent, every card, and every translation that was not finished. */
export const mayHaveChanged = (messages: MessageView[]): string[] =>
  messages.filter((m, i) => i >= messages.length - NEWEST || m.card !== null || Object.values(m.translations).some((t) => t.status === 'PENDING' || t.status === 'UNAVAILABLE' || t.status === 'FAILED')).map((m) => m.id);
