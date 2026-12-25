export const LEGAL_DOCS = ['terms', 'privacy', 'marketplace'] as const;
export type LegalDoc = (typeof LEGAL_DOCS)[number];
export const isLegalDoc = (v: string): v is LegalDoc => (LEGAL_DOCS as readonly string[]).includes(v);
/** Shown on every document. Change it together with the text. */
export const LEGAL_UPDATED = '2026-12-25';
/** Section keys in reading order. The words are in messages/<locale>/info.json under legal.<doc>. */
export const LEGAL_SECTIONS: Record<LegalDoc, string[]> = {
  terms: ['who', 'test', 'account', 'role', 'orders', 'payments', 'content', 'ai', 'conduct', 'ending', 'liability', 'law', 'changes'],
  privacy: ['who', 'collect', 'why', 'others', 'admins', 'openai', 'services', 'cookies', 'keep', 'security', 'rights', 'children', 'changes'],
  marketplace: ['scope', 'listings', 'prohibited', 'counterfeit', 'animals', 'claims', 'conduct', 'reviews', 'verification', 'enforcement', 'appeal'],
};
