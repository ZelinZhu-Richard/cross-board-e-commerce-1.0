/*
 * Unfinished work kept in this browser tab. Every entry carries the person's id, so whoever signs in next on the same
 * computer does not see it, also when the last person's session ran out instead of being ended.
 */
const PREFIX = 'draft-of:';
const keyOf = (userId: string | null, name: string) => `${PREFIX}${userId ?? ''}:${name}`;

export function readDraft(userId: string | null, name: string): string | null { try { return sessionStorage.getItem(keyOf(userId, name)); } catch { return null; } }
export function writeDraft(userId: string | null, name: string, value: string) { try { sessionStorage.setItem(keyOf(userId, name), value); } catch { /* full, or a private window */ } }
export function dropDraft(userId: string | null, name: string) { try { sessionStorage.removeItem(keyOf(userId, name)); } catch { /* private window */ } }

/** What a visitor wrote before signing in goes with them, once. */
export function adoptGuestDraft(userId: string, name: string) {
  const raw = readDraft(null, name);
  if (raw === null) return;
  dropDraft(null, name);
  writeDraft(userId, name, raw);
}

/** For sign-out: nothing this person left in the tab stays, their comparison list included. */
export function forgetDrafts() { try { sessionStorage.clear(); } catch { /* private window */ } }
