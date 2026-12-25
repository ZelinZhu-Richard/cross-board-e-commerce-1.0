import type { SendMessageInput } from '@zelo/shared';
import { newId } from '@/lib/api';
import type { Attachment } from './attachments';

/**
 * Something typed here that the server has not confirmed yet. Waiting: the server cannot be reached, sent by
 * itself later. Failed: refused, a person decides. `at` gives the order; it only ever goes up.
 */
export interface Pending {
  clientId: string;
  conversationId: string;
  input: Omit<SendMessageInput, 'fileIds' | 'clientId'>;
  files: Attachment[];
  at: number;
  state: 'sending' | 'waiting' | 'failed';
  /** The tab that is sending it, and when that tab last showed a sign of life. */
  by: string;
  tried: number;
  /** Also on disk, so closing the tab does not lose it. False in a full or blocked storage. */
  kept: boolean;
  /** Another tab finished with it, or its owner signed out: do not write it to the disk again. */
  gone?: boolean;
}
export type NewPending = Pick<Pending, 'clientId' | 'conversationId' | 'input' | 'files'>;
export type Disk = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

const PREFIX = 'outbox:';
const NONE: readonly Pending[] = [];
/** Its page closed during the upload, or the server dropped it because the message waited too long. The words are safe, the file is not here. */
export const lostFiles = (p: Pending) => p.files.filter((f) => !f.view && !f.upload);

/** A day after it was thrown away, no tab can still be holding a message. */
const THROWN_AWAY_FOR = 24 * 3600_000;
const thrownAway = (raw: string | null) => /^\d+$/.test(raw ?? '');

function parse(raw: string | null): Omit<Pending, 'kept'> | null {
  try {
    const p = JSON.parse(raw ?? '') as Partial<Pending> | null;
    return p && typeof p.clientId === 'string' && typeof p.conversationId === 'string' && typeof p.at === 'number' && p.input && Array.isArray(p.files) ? (p as Pending) : null;
  } catch { return null; }
}

/**
 * One person's unsent messages, in memory and in localStorage. Every message has an entry of its own there, so
 * two tabs writing at once cannot wipe out each other's. All tabs see the same queue in the same order.
 */
export class PendingStore {
  readonly tab = newId();
  private items: readonly Pending[] = [];
  private views = new Map<string, readonly Pending[]>();
  private readonly listeners = new Set<() => void>();
  private readonly prefix: string;
  /** Set while the page goes away: a request cut off by that still ends here, and must not look like a sign of life. */
  private left = false;
  constructor(userId: string, private readonly disk: Disk | null, private readonly now: () => number = Date.now) {
    this.prefix = `${PREFIX}${userId}:`;
    for (const id of this.ids()) { const raw = this.read(id); if (thrownAway(raw) && this.now() - Number(raw) > THROWN_AWAY_FOR) this.erase(id); }
    this.sync();
  }

  all = () => this.items;
  /** The same array until something changes. */
  of = (conversationId: string): readonly Pending[] => {
    let view = this.views.get(conversationId);
    if (!view) this.views.set(conversationId, (view = this.items.filter((p) => p.conversationId === conversationId)));
    return view.length ? view : NONE;
  };
  get = (clientId: string) => this.items.find((p) => p.clientId === clientId);
  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => void this.listeners.delete(fn); };

  add(p: NewPending): Pending {
    this.sync();
    const at = Math.max(this.now(), (this.items.at(-1)?.at ?? 0) + 1);
    const full: Pending = { ...p, at, state: 'sending', by: this.tab, tried: this.now(), kept: false };
    const saved = { ...full, kept: this.write(full) };
    this.set([...this.items, saved]);
    return saved;
  }
  update(clientId: string, change: Partial<Pick<Pending, 'state' | 'files' | 'by' | 'tried'>>) {
    const old = this.get(clientId);
    if (!old) return;
    const next = { ...old, ...change, ...(this.left && change.tried ? { tried: 0 } : {}) };
    if (!old.gone && (!old.kept || parse(this.read(clientId)))) next.kept = this.write(next);
    this.set(this.items.map((p) => (p === old ? next : p)));
  }
  /** The server has it. */
  remove(clientId: string) {
    this.erase(clientId);
    if (this.get(clientId)) this.set(this.items.filter((p) => p.clientId !== clientId));
  }
  /** The person does not want it sent. Leaves a mark, so that no other tab sends it after all. */
  discard(clientId: string) {
    this.remove(clientId);
    try { this.disk?.setItem(this.prefix + clientId, String(this.now())); } catch { /* full or blocked */ }
  }
  /** Sign-out: nothing of this person stays behind. */
  clear() { for (const p of this.items) this.remove(p.clientId); for (const id of this.ids()) this.erase(id); }

  /** Takes over what other tabs wrote. A message another tab has finished with is marked `gone`. */
  sync() {
    const unwanted = new Set<string>();
    const found = new Map(this.ids().flatMap((id) => { const raw = this.read(id); if (thrownAway(raw)) unwanted.add(id); const p = parse(raw); return p ? [[p.clientId, p] as const] : []; }));
    let changed = false;
    const next = this.items.flatMap((mine): Pending[] => {
      if (unwanted.has(mine.clientId)) { changed = true; return []; }
      const theirs = found.get(mine.clientId);
      found.delete(mine.clientId);
      if (!theirs) {
        if (!mine.kept || mine.gone) return [mine];
        changed = true;
        // Set aside, or not ours to send: the other tab decided. Anything else stays until the thread shows it was saved.
        return mine.state === 'failed' || lostFiles(mine).length ? [] : [{ ...mine, gone: true }];
      }
      // What this tab wrote itself is never news.
      if (theirs.by === this.tab || (theirs.by === mine.by && theirs.tried === mine.tried && theirs.state === mine.state)) return [mine];
      changed = true;
      return [{ ...mine, ...theirs, files: mine.files.map((f, i) => ({ ...f, view: f.view ?? theirs.files[i]?.view ?? null })), kept: true }];
    });
    for (const p of found.values()) { changed = true; next.push({ ...p, kept: true }); }
    if (changed) this.set(next);
  }
  /** This tab is going away: whoever is next need not wait to see whether it still works on them. */
  release() {
    this.left = true;
    for (const p of this.items) if (p.by === this.tab && p.state !== 'failed') this.update(p.clientId, { tried: 0 });
  }
  /** The browser kept the page and shows it again. */
  resume() { this.left = false; }

  private set(items: readonly Pending[]) {
    this.items = [...items].sort((a, b) => a.at - b.at || (a.clientId < b.clientId ? -1 : 1));
    this.views = new Map();
    this.listeners.forEach((l) => l());
  }
  private ids(): string[] {
    try { return Array.from({ length: this.disk?.length ?? 0 }, (_, i) => this.disk!.key(i) ?? '').filter((k) => k.startsWith(this.prefix)).map((k) => k.slice(this.prefix.length)); } catch { return []; }
  }
  private erase(clientId: string) { try { this.disk?.removeItem(this.prefix + clientId); } catch { /* blocked */ } }
  private read(clientId: string) { try { return this.disk?.getItem(this.prefix + clientId) ?? null; } catch { return null; } }
  private write({ kept: _kept, gone: _gone, ...p }: Pending) {
    if (!this.disk) return false;
    try { this.disk.setItem(this.prefix + p.clientId, JSON.stringify(p)); return true; } catch { return false; }
  }
}
