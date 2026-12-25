import type { Locale } from '@zelo/shared';

/** One file per area in messages/<locale>/. The file name is the namespace. */
export const NAMESPACES = ['common', 'home', 'market', 'product', 'chat', 'deals', 'requests', 'buying', 'selling', 'account', 'admin', 'info'] as const;

export async function loadMessages(locale: Locale) {
  const entries = await Promise.all(
    NAMESPACES.map(async (ns) => [ns, (await import(`../../messages/${locale}/${ns}.json`)).default] as const),
  );
  return Object.fromEntries(entries);
}
