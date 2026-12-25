import type { Disk, PendingStore } from '../src/components/chat/pending-store';

/** localStorage for tests. Every change reaches the stores in `tabs` a moment later, like the storage event of a browser. */
export function fakeDisk(o: { full?: boolean } = {}): Disk & { tabs: PendingStore[] } {
  const data = new Map<string, string>();
  const tabs: PendingStore[] = [];
  const tell = () => { for (const t of tabs) setTimeout(() => t.sync()); };
  return {
    tabs,
    get length() { return data.size; },
    key: (i) => [...data.keys()][i] ?? null,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => { if (o.full) throw new DOMException('full', 'QuotaExceededError'); data.set(k, v); tell(); },
    removeItem: (k) => { if (data.delete(k)) tell(); },
  };
}
