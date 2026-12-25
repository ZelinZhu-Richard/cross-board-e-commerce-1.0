import type { QueryClient } from '@tanstack/react-query';
import type { MessagePage, MessageView, TranslationView } from '@zelo/shared';
import { api } from '@/lib/api';
import { attached } from './attachments';
import { Outbox } from './outbox';
import { PendingStore } from './pending-store';
import { addPage, EMPTY, hasGap, mayHaveChanged, receive, refresh, solidUntil, translate, type ThreadState } from './thread-state';

export const keys = {
  thread: (id: string) => ['thread', id] as const,
  detail: (id: string) => ['conversation', id] as const,
  list: ['conversations'] as const,
  search: ['message-search'] as const,
};
const PAGE = 50;
/** The most the server gives at once. */
const FULL = 100;
const AT_ONCE = 6;
/** Who is signed in to this browser, so that a page left open by one person never sends under the name of the next. */
const WHO = 'chat-user';
/** A question that gets no answer is asked again, not waited for. */
const inTime = (signal?: AbortSignal) => { const limit = AbortSignal.timeout(20_000); return signal && 'any' in AbortSignal ? AbortSignal.any([signal, limit]) : (signal ?? limit); };
const disk = () => { try { return window.localStorage; } catch { return null; } };

/** Everything the chat keeps for the person signed in, outside the page: what is still going out, and how threads are loaded. */
export class ChatSession {
  readonly store: PendingStore;
  private readonly boxes = new Map<string, Outbox>();
  /** Translations finished while a thread was opening: its first page may have been read just before. */
  private readonly early = new Map<string, { messageId: string; t: TranslationView }[]>();
  constructor(private readonly client: QueryClient, private readonly userId: string) { this.store = new PendingStore(userId, disk()); }

  outbox(id: string): Outbox {
    let box = this.boxes.get(id);
    if (!box) this.boxes.set(id, (box = new Outbox({
      store: this.store, conversationId: id, allowed: this.isMe,
      post: (input, signal) => api.post<MessageView>(`/conversations/${id}/messages`, input, signal),
      saved: (m) => this.receive(m),
    })));
    return box;
  }
  private isMe = () => { try { const who = disk()?.getItem(WHO); return who == null || who === this.userId; } catch { return true; } };
  private waiting = () => new Set(this.store.all().filter((p) => p.state !== 'failed').map((p) => p.conversationId));

  /** The site is open: whatever was left unsent goes out now, on whichever page that is. */
  open() { try { disk()?.setItem(WHO, this.userId); } catch { /* full or blocked */ } this.nudge(); }
  nudge() { for (const id of this.waiting()) this.outbox(id).nudge(); }
  /** Another tab wrote to the queue, or this one was asleep. */
  sync() {
    this.store.sync();
    // Signed out in another tab, where the person was told that these are deleted. They must not go out after the next sign-in.
    if (!this.isMe()) { for (const p of this.store.all()) if (p.gone) this.outbox(p.conversationId).drop(p.clientId); return; }
    const gone = new Set(this.store.all().filter((p) => p.gone).map((p) => p.conversationId));
    for (const id of this.waiting()) {
      // Sent by another tab: the thread shows it as soon as it is read again.
      if (gone.has(id)) void this.client.refetchQueries({ queryKey: keys.thread(id) }).then(() => this.outbox(id).start());
      else this.outbox(id).start();
    }
  }
  /** Leaving now would cost the person something: a message has not gone out, or is nowhere but here. */
  unsent = () => this.store.all().some((p) => p.state !== 'failed' || !p.kept);
  /** Signed out: nothing still going out stays on this device. The text in the boxes goes with `forgetDrafts`. */
  forget() {
    // First, so that the other tabs know why the messages go.
    try { disk()?.setItem(WHO, ''); } catch { /* blocked */ }
    this.store.clear();
    attached.clear();
  }

  // ---------------------------------------------------------------- threads

  held = (id: string) => this.client.getQueryData<ThreadState>(keys.thread(id)) ?? EMPTY;
  /** The only way messages get into a thread. What is there is no longer waiting. */
  put(id: string, fn: (s: ThreadState) => ThreadState): ThreadState {
    const next = this.client.setQueryData<ThreadState>(keys.thread(id), (s) => fn(s ?? EMPTY))!;
    const waiting = this.store.of(id);
    if (waiting.length) { const saved = new Set(next.messages.map((m) => m.clientId)); for (const p of waiting) if (saved.has(p.clientId)) this.outbox(id).drop(p.clientId); }
    return next;
  }
  /** A live message. A thread that is still loading takes it too; one that nobody opened is read from the server when it is. */
  receive(m: MessageView) {
    const id = m.conversationId;
    const query = this.client.getQueryState(keys.thread(id));
    if (!query) { if (this.store.get(m.clientId)) this.outbox(id).drop(m.clientId); return; }
    const now = this.put(id, (s) => receive(s, m));
    if (now.loaded ? hasGap(now.messages) : query.fetchStatus === 'idle') void this.client.invalidateQueries({ queryKey: keys.thread(id) });
  }

  translated(id: string, messageId: string, t: TranslationView) {
    this.early.get(id)?.push({ messageId, t });
    if (this.client.getQueryData(keys.thread(id))) this.put(id, (s) => translate(s, messageId, t));
  }

  private page = (id: string, query: string, signal?: AbortSignal) => api.get<MessagePage>(`/conversations/${id}/messages?${query}`, inTime(signal));

  /** The newest page, or, when the thread is here, what came after it and what may have changed in it. Always read the cache again after waiting: messages land while this loads. */
  async load(id: string, signal?: AbortSignal): Promise<ThreadState> {
    if (this.held(id).loaded) {
      await Promise.all([this.after(id, signal), this.changed(id, signal)]);
    } else {
      this.early.set(id, []);
      const page = await this.page(id, `limit=${PAGE}`, signal);
      const early = this.early.get(id) ?? [];
      this.early.delete(id);
      const now = this.put(id, (s) => early.reduce((x, e) => translate(x, e.messageId, e.t), addPage(s, page, 'latest')));
      if (hasGap(now.messages) || (now.messages.at(-1)?.seq ?? 0) < page.lastSeq) await this.after(id, signal);
    }
    return this.held(id);
  }
  private async after(id: string, signal?: AbortSignal) {
    let from = solidUntil(this.held(id).messages);
    for (;;) {
      const page = await this.page(id, `after=${from}&limit=${FULL}`, signal);
      this.put(id, (s) => addPage(s, page, 'after'));
      if (page.items.length < FULL) return;
      from = page.items.at(-1)!.seq;
    }
  }
  private async changed(id: string, signal?: AbortSignal) {
    const ids = mayHaveChanged(this.held(id).messages);
    for (let i = 0; i < ids.length; i += FULL) {
      const page = await this.page(id, `ids=${ids.slice(i, i + FULL).join(',')}`, signal);
      this.put(id, (s) => refresh(s, page.items));
    }
  }
  /** Reads back from the oldest message here, to `to` if given, without leaving a hole. Several requests at once, shown together. */
  async older(id: string, to?: number) {
    const first = this.held(id).messages[0]?.seq ?? 1;
    if (first <= 1) return;
    if (to === undefined || to >= first) { const page = await this.page(id, `before=${first}&limit=${PAGE}`); this.put(id, (s) => addPage(s, page, 'before')); return; }
    const starts: number[] = [];
    for (let at = Math.max(0, to - PAGE / 2); at < first - 1; at += FULL) starts.push(at);
    const pages: MessagePage[] = [];
    for (let i = 0; i < starts.length; i += AT_ONCE) pages.push(...(await Promise.all(starts.slice(i, i + AT_ONCE).map((at) => this.page(id, `after=${at}&limit=${Math.min(FULL, first - 1 - at)}`)))));
    this.put(id, (s) => addPage(s, { items: pages.flatMap((p) => p.items), hasMoreBefore: true, lastSeq: 0 }, 'before'));
  }
}

let current: { client: QueryClient; session: ChatSession } | null = null;
export function sessionOf(client: QueryClient, userId: string): ChatSession {
  // The server draws pages for many people at once and must not share one between them.
  if (typeof window === 'undefined') return new ChatSession(client, userId);
  if (current?.client !== client) current = { client, session: new ChatSession(client, userId) };
  return current.session;
}
/** For sign-out. */
export const hasUnsent = () => (current?.session.store.all().length ?? 0) > 0;
export const forgetChat = () => current?.session.forget();
