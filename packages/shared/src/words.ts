import type { Figure } from './figures.js';
import { detectLocale, type Locale } from './locale.js';

/** Words a person wrote, in another language. The original always stays beside it. */
export interface NoteTranslation {
  text: string;
  /** Figures that do not match the original. Shown as a warning, never hidden. */
  issues: { missing: Figure[]; unexpected: Figure[] } | null;
}
/** Translations of everything written on one offer, found by the exact words of the original. */
export type WordTranslations = Partial<Record<Locale, Record<string, NoteTranslation>>>;
/** The translation of these exact words, if there is one. "constructor" is a word people can write and a name every object answers to. */
export function translationOf(all: WordTranslations, to: Locale, text: string): NoteTranslation | undefined {
  const words = all[to];
  return words && Object.hasOwn(words, text) ? words[text] : undefined;
}

/** "Canvas tote / 帆布托特包": one person wrote it in both languages, so either reader can read it as it is. */
export function inTwoLanguages(text: string): boolean {
  const parts = text.split('/');
  return parts.slice(1).some((_, i) => {
    const [left, right] = [parts.slice(0, i + 1).join('/'), parts.slice(i + 1).join('/')];
    const [a, b] = [detectLocale(left), detectLocale(right)];
    return a !== null && b !== null && a !== b;
  });
}

/** The language a text needs translating from, or null when everyone can read it as it is. */
export const foreignTo = (text: string, reader: Locale): Locale | null => {
  const from = detectLocale(text);
  return from === null || from === reader || inTwoLanguages(text) ? null : from;
};
