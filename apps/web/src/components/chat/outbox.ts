import type { MessageView, SendMessageInput } from '@zelo/shared';
import { ApiFailure } from '@/lib/api';
import { queue, setPending, upsert, type Pending, type ThreadState } from './thread-state';

export interface OutboxDeps {
  read: () => ThreadState;
  change: (fn: (s: ThreadState) => ThreadState) => void;
  post: (input: SendMessageInput) => Promise<MessageView>;
  /** Overridden in tests. */
  delay?: (tries: number) => number;
}
/** The server could not be reached or was not well. Anything else is a "no" that trying again will not change. */
const temporary = (e: unknown) => !(e instanceof ApiFailure) || e.status === 0 || e.status === 429 || e.status >= 500;
const MAX_SERVER_TRIES = 6;

/**
 * Sends one conversation's messages strictly one after another, so a later one can never overtake an earlier one.
 * Without a connection it keeps waiting and trying. Each message keeps its client id, so a try that did get
 * through unnoticed is never saved twice.
 */
export class Outbox {
  private running = false;
  private wake: (() => void) | null = null;
  private readonly waiting = new Map<string, { resolve: () => void; reject: (e: unknown) => void }>();
  constructor(private readonly deps: OutboxDeps) {}

  /** Resolves once saved, rejects when the server refuses it. The message shows in the thread either way. */
  add(p: Omit<Pending, 'state'>): Promise<void> {
    this.deps.change((s) => queue(s, { ...p, state: 'sending' }));
    return this.settle(p.clientId);
  }
  retry(clientId: string): Promise<void> {
    this.deps.change((s) => setPending(s, clientId, 'sending'));
    return this.settle(clientId);
  }
  /** Something suggests the connection is back: do not sit out the pause. */
  nudge() { this.wake?.(); void this.run(); }

  private settle(clientId: string) {
    const done = new Promise<void>((resolve, reject) => this.waiting.set(clientId, { resolve, reject }));
    this.nudge();
    return done;
  }
  private finish(clientId: string, error?: unknown) {
    const w = this.waiting.get(clientId);
    this.waiting.delete(clientId);
    if (error === undefined) w?.resolve(); else w?.reject(error);
  }
  private async run() {
    if (this.running) return;
    this.running = true;
    let tries = 0;
    let refusals = 0;
    try {
      for (;;) {
        const p = this.deps.read().pending.find((x) => x.state !== 'failed');
        if (!p) return;
        try {
          const saved = await this.deps.post(p.input);
          this.deps.change((s) => upsert(s, [saved]));
          this.finish(p.clientId);
          tries = refusals = 0;
        } catch (e) {
          // The live copy may have arrived although the answer got lost, or the person discarded it.
          if (!this.deps.read().pending.some((x) => x.clientId === p.clientId)) { this.finish(p.clientId); tries = refusals = 0; continue; }
          const unreachable = e instanceof ApiFailure && e.status === 0;
          if (temporary(e) && (unreachable || ++refusals < MAX_SERVER_TRIES)) {
            this.deps.change((s) => setPending(s, p.clientId, 'waiting'));
            const ms = this.deps.delay?.(tries) ?? Math.min(1000 * 2 ** tries, 10_000);
            tries++;
            await new Promise<void>((resolve) => { const t = setTimeout(resolve, ms); this.wake = () => { clearTimeout(t); resolve(); }; });
            this.wake = null;
          } else {
            this.deps.change((s) => setPending(s, p.clientId, 'failed'));
            this.finish(p.clientId, e);
            tries = refusals = 0;
          }
        }
      }
    } finally { this.running = false; }
  }
}
