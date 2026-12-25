/** Questions in reading order, with the pages each answer leads to. The words are in messages/<locale>/info.json under help. */
export const HELP = {
  start: { account: { register: '/register' }, demo: {}, language: { settings: '/settings' }, password: {} },
  buyers: { find: { market: '/market' }, ask: { suppliers: '/suppliers' }, sample: { market: '/market' }, rfq: { rfq: '/rfqs/new' }, offer: { protection: '/protection#quotes' }, pay: { protection: '/protection#payments' }, shipping: {}, cancel: { orders: '/orders', protection: '/protection#cancel' }, review: { orders: '/orders' } },
  suppliers: { open: { register: '/register', storefront: '/selling/storefront' }, verify: { storefront: '/selling/storefront#verification' }, list: { products: '/selling/products' }, quote: { messages: '/messages' }, ship: { orders: '/orders' }, blocked: { products: '/selling/products', rules: '/legal/marketplace' }, team: { settings: '/settings' } },
  chat: { translation: { protection: '/protection#numbers' }, wrong: { messages: '/messages' }, files: {}, assistant: { privacy: '/legal/privacy#openai' }, design: {} },
  safety: { report: { rules: '/legal/marketplace' }, private: { privacy: '/legal/privacy#admins' }, delete: { settings: '/settings', privacy: '/legal/privacy#rights' } },
} as const satisfies Record<string, Record<string, Record<string, string>>>;
export type HelpSection = keyof typeof HELP;

/** Every word has to appear somewhere in the question or its answer. */
export function matches(text: string, q: string): boolean {
  const hay = text.toLowerCase();
  return q.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
}
