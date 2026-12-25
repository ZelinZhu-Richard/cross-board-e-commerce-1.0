import type { MessageView, SendMessageInput } from '@zelo/shared';
import { ApiFailure } from '@/lib/api';
import { lostFiles, type NewPending, type Pending, type PendingStore } from './pending-store';

export interface OutboxDeps {
  store: PendingStore;
  conversationId: string;
  post: (input: SendMessageInput, signal: AbortSignal) => Promise<MessageView>;
  /** The server has it: show it in the thread. */
  saved: (m: MessageView) => void;
  /** False while somebody else is signed in to this browser. */
  allowed?: () => boolean;
  /** Overridden in tests. */
  delay?: (tries: number) => number;
  timeout?: number;
}
/** Nobody answered, or a proxy answered for a server that is restarting. Trying again is right, however long it takes. */
const unreachable = (e: unknown) => e instanceof ApiFailure && !noRoom(e) && [0, 408, 429, 502, 503, 504].includes(e.status);
/** The server is there and takes no files for now. The words behind this one need not wait for that. */
const noRoom = (e: unknown) => e instanceof ApiFailure && e.code === 'UPLOADS_PAUSED';
/** The server no longer has a file that was uploaded: it keeps one for a day without its message. */
const fileGone = (e: unknown) => e instanceof ApiFailure && !!e.fields?.fileIds;
/** The server broke on it. Worth a few more tries, but one message must not block the rest for ever. */
const broken = (e: unknown) => !(e instanceof ApiFailure) || e.status >= 500;
const MAX_BROKEN_TRIES = 6;
const TIMEOUT = 20_000;
/** A request this old when the connection comes back was probably sent into the void. */
const OLD_REQUEST = 5000;
/** How long another tab may be silent before this one takes over. Uploads get longer: browsers slow the timers of hidden tabs. */
const SILENCE = TIMEOUT + 5000;
const UPLOAD_SILENCE = 90_000;
const UPLOAD_SIGN = 10_000;

/**
 * Sends one conversation's messages strictly one after another, so a later one can never overtake an earlier one.
 * Without a connection it keeps waiting and trying. Each message keeps its client id, so a try that did get
 * through unnoticed is never saved twice. Every tab goes through the same queue in the same order, and leaves a
 * message alone while another tab is working on it.
 */
export class Outbox {
  private running = false;
  private wake: (() => void) | null = null;
  private watching = false;
  private request: { clientId: string; since: number; abort: AbortController } | null = null;
  private readonly waiting = new Map<string, { resolve: () => void; reject: (e: unknown) => void }>();
  private readonly store: PendingStore;
  constructor(private readonly deps: OutboxDeps) {
    this.store = deps.store;
    this.store.subscribe(() => { if (this.watching) this.wake?.(); });
  }

  /** Resolves once saved, rejects when the server refuses it. The message shows in the thread either way. */
  add(p: Omit<NewPending, 'conversationId'>): Promise<void> {
    this.store.add({ ...p, conversationId: this.deps.conversationId });
    return this.settle(p.clientId);
  }
  retry(clientId: string): Promise<void> {
    this.store.update(clientId, { state: 'sending', by: this.store.tab, tried: Date.now() });
    return this.settle(clientId);
  }
  /** Go on with whatever is there. */
  start() { this.wake?.(); void this.run(); }
  /** Something suggests the connection is back: do not sit out the pause, and do not wait for an answer that will not come. */
  nudge() {
    if (this.request && Date.now() - this.request.since > OLD_REQUEST) this.request.abort.abort();
    this.start();
  }
  /** The person does not want it sent. */
  discard(clientId: string) { this.store.discard(clientId); this.settled(clientId); }
  /** Seen in the thread: nothing left to do for it, even if its request is still open. */
  drop(clientId: string) { this.store.remove(clientId); this.settled(clientId); }

  private settled(clientId: string) {
    this.finish(clientId);
    if (this.request?.clientId === clientId) this.request.abort.abort();
  }

  private settle(clientId: string) {
    const done = new Promise<void>((resolve, reject) => this.waiting.set(clientId, { resolve, reject }));
    this.start();
    return done;
  }
  private finish(clientId: string, error?: unknown) {
    const w = this.waiting.get(clientId);
    this.waiting.delete(clientId);
    if (error === undefined) w?.resolve(); else w?.reject(error);
  }
  private async pause(ms: number, watching = false) {
    this.watching = watching;
    await new Promise<void>((resolve) => { const t = setTimeout(resolve, ms); this.wake = () => { clearTimeout(t); resolve(); }; });
    this.wake = null;
    this.watching = false;
  }
  /** How long to leave this message to the tab that has it. */
  private leave(p: Pending): number {
    // The other tab finished with it. If the thread does not show it yet, asking under the same id brings it here.
    if (p.by === this.store.tab || p.gone) return 0;
    return p.tried + (p.files.some((f) => !f.view) ? UPLOAD_SILENCE : SILENCE) - Date.now();
  }

  private async run() {
    if (this.running) return;
    this.running = true;
    let tries = 0;
    let breaks = 0;
    try {
      for (;;) {
        this.store.sync();
        const p = this.store.of(this.deps.conversationId).find((x) => x.state !== 'failed');
        if (!p) return;
        const ms = this.leave(p);
        if (ms > 0) { await this.pause(ms, true); continue; }
        if (this.deps.allowed?.() === false) { await this.pause(10_000); continue; }
        this.store.update(p.clientId, { by: this.store.tab, tried: Date.now() });
        try {
          this.deps.saved(await this.deliver(p));
          this.drop(p.clientId);
          tries = breaks = 0;
        } catch (e) {
          // The live copy may have arrived although the answer got lost, or the person threw it away.
          if (!this.store.get(p.clientId)) { this.finish(p.clientId); tries = breaks = 0; continue; }
          if (unreachable(e) || (broken(e) && !noRoom(e) && ++breaks < MAX_BROKEN_TRIES)) {
            this.store.update(p.clientId, { state: 'waiting', tried: Date.now() });
            await this.pause(this.deps.delay?.(tries) ?? Math.min(1000 * 2 ** tries, 10_000));
            tries++;
          } else {
            this.store.update(p.clientId, { state: 'failed', ...(fileGone(e) ? { files: p.files.map(({ key, name }) => ({ key, name, view: null })) } : {}) });
            this.finish(p.clientId, e);
            tries = breaks = 0;
          }
        }
      }
    } finally { this.running = false; }
  }

  private async deliver(p: Pending): Promise<MessageView> {
    const abort = new AbortController();
    const cut = new Promise<never>((_, reject) => abort.signal.addEventListener('abort', () => reject(new ApiFailure(0, 'INTERNAL', 'No answer'))));
    // An upload may take long, so only throwing the message away cuts it short.
    this.request = { clientId: p.clientId, since: Infinity, abort };
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const files = await Promise.race([this.uploaded(p), cut]);
      this.request.since = Date.now();
      timer = setTimeout(() => abort.abort(), this.deps.timeout ?? TIMEOUT);
      const saved = await Promise.race([this.deps.post({ ...p.input, clientId: p.clientId, fileIds: files.length ? files : undefined }, abort.signal), cut]);
      // A hotel or airport sign-in page can answer "OK" for the server.
      if (saved?.clientId !== p.clientId) throw new ApiFailure(0, 'INTERNAL', 'Not the server');
      return saved;
    } finally { clearTimeout(timer); this.request = null; }
  }
  /** The ids of its files, once all are on the server. */
  private async uploaded(p: Pending): Promise<string[]> {
    if (lostFiles(p).length) throw new ApiFailure(400, 'VALIDATION', 'The file is no longer here');
    if (p.files.every((f) => f.view)) return p.files.map((f) => f.view!.id);
    const sign = setInterval(() => this.store.update(p.clientId, { tried: Date.now() }), UPLOAD_SIGN);
    try {
      const files = await Promise.all(p.files.map(async (f) => { const view = f.view ?? (await f.upload!()); return { ...f, view }; }));
      this.store.update(p.clientId, { files, tried: Date.now() });
      return files.map((f) => f.view.id);
    } finally { clearInterval(sign); }
  }
}
