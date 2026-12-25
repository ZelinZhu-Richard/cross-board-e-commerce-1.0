/** Languages people can use Zelo in. Add one here, then add its message file and glossary column. */
export const LOCALES = ['en', 'zh'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'en';

export const LOCALE_META: Record<Locale, { bcp47: string; label: string; promptName: string }> = {
  en: { bcp47: 'en', label: 'English', promptName: 'English' },
  zh: { bcp47: 'zh-Hans', label: '简体中文', promptName: 'Simplified Chinese' },
};

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (LOCALES as readonly string[]).includes(value);
}

/**
 * Cheap, deterministic language detection for chat messages. Returns null when the text
 * has no words to translate (only digits, codes, emoji or links).
 */
export function detectLocale(text: string): Locale | null {
  const stripped = text.replace(/https?:\/\/\S+/g, ' ').replace(/\S+@\S+\.\S+/g, ' ');
  const han = (stripped.match(/\p{Script=Han}/gu) ?? []).length;
  const latinWords = (stripped.match(/[A-Za-z]{2,}/g) ?? []).filter((w) => !/^[A-Z]{2,}$/.test(w)).length;
  if (han === 0 && latinWords === 0) return null;
  // One Chinese character carries roughly the content of one English word.
  return han >= latinWords ? 'zh' : 'en';
}
